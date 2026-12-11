import NewVisitorFields, { newVisitorPayload } from "./NewVisitorFields";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import RecordDialog from "./RecordDialog";
import { button, control, displayName, Field, pageQuery, Pager, primary,
  RemoteState, useMutation, useResource, type CatalogItem, type Page, type ScreenProps, type Visit, type Visitor } from "./liveRecords";

export default function LiveVisitors({ token, permissions, onUnauthorized, role }: ScreenProps & { role: string | null }) {
  const canRead = permissions.includes("VIEW_VISITORS");
  const canCreate = permissions.includes("CREATE_VISITOR");
  const canUpdate = (role === "ADMIN" || role === "SUPER_ADMIN") && permissions.includes("UPDATE_VISITOR");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");

  useEffect(() => {
    const query = draft.trim();
    const timer = window.setTimeout(() => {
      setPage(1);
      setSearch(query);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [draft]);

  const [active, setActive] = useState("");
  const [type, setType] = useState("");
  const [selected, setSelected] = useState<Visitor | null>(null);
  const [form, setForm] = useState<"create" | "edit" | null>(null);
  const [history, setHistory] = useState(false);
  const [notice, setNotice] = useState("");
  const canSeeHistory = permissions.includes("VIEW_VISITS");
  const types = useResource<CatalogItem[]>(canRead ? "/visitor-types" : null, token, onUnauthorized);
  const provider = types.data?.find((item) => item.code === "PROVEEDOR");
  const list = useResource<Page<Visitor>>(canRead ? "/visitors?" + pageQuery(page, { search, is_active: active, visitor_type_id: type }) : null, token, onUnauthorized);
  const total = useResource<Page<Visitor>>(canRead ? "/visitors?page_size=1" : null, token, onUnauthorized);
  const activeTotal = useResource<Page<Visitor>>(canRead ? "/visitors?page_size=1&is_active=true" : null, token, onUnauthorized);
  const inactiveTotal = useResource<Page<Visitor>>(canRead ? "/visitors?page_size=1&is_active=false" : null, token, onUnauthorized);
  const providers = useResource<Page<Visitor>>(canRead && provider ? "/visitors?page_size=1&visitor_type_id=" + provider.id : null, token, onUnauthorized);
  const profileVisits = useResource<Page<Visit>>(canSeeHistory && selected && !history ? "/visits?page=1&page_size=1&visitor_id=" + selected.id : null, token, onUnauthorized);
  const metrics = [
    ["Total visitantes", total, "groups", "bg-success-soft text-brand-text"],
    ["Activos", activeTotal, "check_circle", "bg-success-soft text-brand-text"],
    ["Inactivos", inactiveTotal, "block", "bg-danger-soft text-danger-text"],
    ["Proveedores", providers, "apartment", "bg-amber-pale text-amber-text"],
  ] as const;

  function refreshVisitors() {
    list.reload();
    total.reload();
    activeTotal.reload();
    inactiveTotal.reload();
    providers.reload();
  }
  const mutation = useMutation(onUnauthorized);

  function select(visitor: Visitor | null) {
    setSelected(visitor);
    setForm(null);
    setHistory(false);
    setNotice("");
    mutation.clear();
  }

  function toggleActive() {
    if (!selected || !canUpdate) return;
    const next = !selected.is_active;
    void mutation.run(() => api<Visitor>(`/visitors/${selected.id}/${next ? "activate" : "deactivate"}`, { method: "POST" }, token), (saved) => {
      setSelected(saved);
      refreshVisitors();
      setNotice(next ? "Visitante activado." : "Visitante desactivado.");
    });
  }

  return <div className="space-y-4 text-foreground">
    {notice && <p role="status" className="text-sm text-brand-text">{notice}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      {canRead && <div role="group" aria-label="Tipo de visitante" className="flex flex-wrap gap-2">
        {[{ id: 0, name: "Todos" }, ...(types.data ?? [])].map((item) => {
          const value = item.id ? String(item.id) : "";
          return <button type="button" key={item.id} aria-pressed={type === value}
            className={"rounded-xl border px-3 py-1.5 text-xs font-semibold " + (type === value
              ? "border-ring bg-brand-action text-white" : "border-border bg-card text-muted-foreground hover:bg-secondary")}
            onClick={() => { setType(value); setPage(1); }}>{item.name}</button>;
        })}
      </div>}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {canRead && <>
          <select className="rounded-xl border border-border bg-card px-3 py-2 text-sm" aria-label="Estado del visitante"
            value={active} onChange={(event) => { setActive(event.target.value); setPage(1); }}>
            <option value="">Todos los estados</option><option value="true">Activos</option><option value="false">Inactivos</option>
          </select>
          <form role="search" className="flex items-center rounded-xl border border-border bg-card"
            onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(draft.trim()); }}>
            <button className="grid size-9 place-items-center text-muted-foreground" aria-label="Buscar visitante">
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">search</span>
            </button>
            <input type="search" className="w-40 bg-transparent py-2 pr-3 text-sm" aria-label="Buscar por nombre o identificación" placeholder="Buscar visitante…"
              maxLength={100} value={draft} onChange={(event) => {
                setDraft(event.target.value);
                if (!event.target.value.trim()) { setPage(1); setSearch(""); }
              }} />
          </form>
        </>}
        {canCreate && <button type="button" className="rounded-xl bg-brand-action px-4 py-2 text-sm font-bold text-white"
          aria-haspopup="dialog" disabled={mutation.pending} onClick={() => { select(null); setForm("create"); }}>+ Nuevo visitante</button>}
      </div>
    </div>
    <RemoteState {...types} />
    {canRead && <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {metrics.map(([label, resource, icon, style]) => <article key={label}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4">
        <span aria-hidden="true" className={"grid size-10 shrink-0 place-items-center rounded-xl " + style}>
          <span className="material-symbols-outlined text-[20px]">{icon}</span>
        </span>
        <div><p className="text-xl font-extrabold">{resource.data?.total ?? "—"}</p>
          <p className="text-xs text-muted-foreground">{label}</p></div>
        {resource.error && <RemoteState {...resource} />}
      </article>)}
    </div>}
    {form && <VisitorForm key={form === "create" ? "new" : selected?.id} visitor={form === "edit" ? selected : null}
      token={token} onUnauthorized={onUnauthorized} onClose={() => setForm(null)} onSaved={(visitor) => {
        const created = form === "create";
        setForm(null);
        setSelected(canRead ? visitor : null);
        if (created) setPage(1);
        refreshVisitors();
        setNotice(created ? `Visitante registrado. ID: ${visitor.id}.` : "Visitante actualizado.");
      }} />}
    {canRead && <section className="space-y-4" aria-label="Visitantes">
      <RemoteState {...list} />
      {list.data && <>
        {list.data.items.length > 0 ? <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {list.data.items.map((visitor) => <VisitorCard key={visitor.id} visitor={visitor}
            canSeeHistory={canSeeHistory} onOpen={() => select(visitor)} />)}
        </div> : <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">No hay visitantes para mostrar.</p>}
        <Pager page={page} total={list.data.total} onPage={setPage} />
      </>}
    </section>}
    {selected && !form && history && <VisitorHistory key={selected.id} visitor={selected} token={token}
      onUnauthorized={onUnauthorized} onClose={() => setHistory(false)} />}
    {selected && !form && !history && <RecordDialog title="Perfil de Visitante" appearance="profile"
      onClose={() => { if (!mutation.pending) select(null); }}>
      <header className="flex items-center gap-4">
        <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center rounded-full bg-brand-action text-xl font-bold text-white">
          {selected.first_name.charAt(0)}{selected.last_name.charAt(0)}
        </span>
        <div className="min-w-0">
          <h3 className="break-words text-lg font-bold">{displayName(selected)}</h3>
          {!selected.contact_masked && selected.email && <p className="break-all text-sm text-muted-foreground">{selected.email}</p>}
          {selected.visitor_type && <span className="inline-block rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-brand-text">{selected.visitor_type.name}</span>}
        </div>
      </header>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        {[
          ["Identificación", selected.identification], ["Teléfono", selected.contact_masked ? null : selected.phone],
          ["Correo Electrónico", selected.contact_masked ? null : selected.email], ["Empresa", selected.company],
          ...(canSeeHistory ? [
            ["Total Visitas", profileVisits.data?.total ?? selected.branch_visit_count],
            ["Última Visita", lastVisitLabel(profileVisits.data?.items[0]?.entry_at ?? selected.last_branch_visit_at)],
          ] : []),
          ["Estado", selected.is_active ? "Activo" : "Bloqueado"],
        ].map(([label, value]) => <div key={label} className="rounded-xl bg-surface-soft p-3">
          <dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words font-semibold">{value ?? "—"}</dd>
        </div>)}
      </dl>
      {canSeeHistory && <RemoteState {...profileVisits} />}
      {selected.contact_masked && <p className="text-sm text-muted-foreground">Datos de contacto protegidos.</p>}
      {mutation.error && <p role="alert" className="text-sm text-danger-text">{mutation.error}</p>}
      <div className="grid grid-cols-2 gap-3">
        {canSeeHistory && <button type="button" className={button + " rounded-xl py-2.5"} disabled={mutation.pending} onClick={() => setHistory(true)}>
          Ver Historial
        </button>}
        {canUpdate && <>
          <button type="button" className={(selected.is_active
            ? "rounded-xl bg-red-600 px-3 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
            : primary + " rounded-xl py-2.5")} disabled={mutation.pending} onClick={toggleActive}>
            {selected.is_active ? "Bloquear" : "Activar visitante"}
          </button>
          <button type="button" className={button + " col-span-2 rounded-xl py-2.5"} disabled={mutation.pending} onClick={() => setForm("edit")}>
            Editar visitante
          </button>
        </>}
      </div>
    </RecordDialog>}
  </div>;
}

const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo" });
const shortVisitDate = new Intl.DateTimeFormat("es-DO", { day: "2-digit", month: "short", timeZone: "America/Santo_Domingo" });

function lastVisitLabel(value: string | null | undefined) {
  if (!value) return "—";
  const day = new Date(value);
  const now = Date.now();
  if (localDay.format(day) === localDay.format(now)) return "Hoy";
  if (localDay.format(day) === localDay.format(now - 86_400_000)) return "Ayer";
  return shortVisitDate.format(day);
}

function VisitorCard({ visitor, canSeeHistory, onOpen }: {
  visitor: Visitor; canSeeHistory: boolean; onOpen: () => void;
}) {
  const type = visitor.visitor_type?.code;
  const typeTone = type === "CONTRATISTA" || type === "CONTRATISTA_PERMANENTE" ? "bg-amber-pale text-amber-text"
    : type === "PROVEEDOR" ? "bg-success-soft text-brand-text" : "bg-info-soft text-brand-text";
  return <article className="relative flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4 hover:shadow-md focus-within:ring-2 focus-within:ring-ring">
    <header className="flex items-start gap-3">
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-action text-sm font-bold text-white">
        {visitor.first_name.charAt(0)}{visitor.last_name.charAt(0)}
      </span>
      <div className="min-w-0 flex-1">
        <h3><button type="button" aria-haspopup="dialog" onClick={onOpen}
          className="break-words text-left text-sm font-bold after:absolute after:inset-0 after:cursor-pointer after:rounded-2xl">
          {displayName(visitor)}
        </button></h3>
        {visitor.company && <p className="break-words text-xs text-muted-foreground">{visitor.company}</p>}
      </div>
      {visitor.visitor_type && <span className={"max-w-[45%] rounded-full px-2.5 py-1 text-center text-xs font-semibold " + typeTone}>
        {visitor.visitor_type.name}
      </span>}
    </header>
    <dl className="my-4 grid gap-1.5 text-xs text-muted-foreground">
      {([["Identificación", visitor.identification, "badge"], ["Teléfono", visitor.phone, "call"], ["Correo", visitor.email, "mail"]] as const)
        .filter(([label, value]) => value && (!visitor.contact_masked || label === "Identificación"))
        .map(([label, value, icon]) => <div key={label} className="flex items-center gap-2">
          <dt><span className="sr-only">{label}</span><span aria-hidden="true" className="material-symbols-outlined text-[14px]">{icon}</span></dt>
          <dd className={"break-all" + (label === "Identificación" ? " font-mono" : "")}>{value}</dd>
        </div>)}
    </dl>
    <footer className="mt-auto grid grid-cols-3 items-center gap-2 border-t border-line-soft pt-3 text-xs">
      {canSeeHistory && <>
        <div className="text-center">
          <p className="text-sm font-extrabold text-brand-text">{visitor.branch_visit_count ?? "—"}</p>
          <p className="text-muted-foreground">Visitas</p>
        </div>
        <div className="text-center">
          <p className="text-sm font-bold">{lastVisitLabel(visitor.last_branch_visit_at)}</p>
          <p className="text-muted-foreground">Última visita</p>
        </div>
      </>}
      <span className={"col-start-3 justify-self-end rounded-full px-2.5 py-1 font-semibold " +
        (visitor.is_active ? "bg-success-soft text-brand-text" : "bg-danger-soft text-danger-text")}>
        {visitor.is_active ? "Activo" : "Inactivo"}
      </span>
    </footer>
  </article>;
}

function VisitorForm({ visitor, token, onUnauthorized, onSaved, onClose }: Omit<ScreenProps, "permissions"> & { visitor: Visitor | null; onSaved: (visitor: Visitor) => void; onClose: () => void }) {
  const types = useResource<CatalogItem[]>("/visitor-types", token, onUnauthorized);
  const mutation = useMutation(onUnauthorized);
  const contactEditable = !visitor || !visitor.contact_masked;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (!visitor) {
      void mutation.run(() => api<Visitor>("/visitors", {
        method: "POST", body: JSON.stringify(newVisitorPayload(fields)),
      }, token), onSaved);
      return;
    }
    const text = (name: string) => String(fields.get(name) ?? "").trim();
    const firstName = text("first_name");
    const lastName = text("last_name");
    if (!firstName || !lastName) return;
    const body: Record<string, string | number | null> = {};
    if (firstName !== visitor?.first_name) body.first_name = firstName;
    if (lastName !== visitor?.last_name) body.last_name = lastName;
    const id = text("identification");
    if (id || fields.has("clear_identification")) body.identification = id || null;
    const company = text("company");
    if (company !== (visitor?.company ?? "")) body.company = company;
    if (contactEditable) {
      const phone = text("phone");
      const email = text("email");
      if (phone !== (visitor?.phone ?? "")) body.phone = phone;
      if (email !== (visitor?.email ?? "")) body.email = email || null;
    }
    if (fields.has("visitor_type_id")) {
      const typeId = Number(fields.get("visitor_type_id")) || null;
      if (typeId !== (visitor?.visitor_type?.id ?? null)) body.visitor_type_id = typeId;
    }
    if (visitor && Object.keys(body).length === 0) { onSaved(visitor); return; }
    void mutation.run(() => api<Visitor>(visitor ? `/visitors/${visitor.id}` : "/visitors", {
      method: visitor ? "PATCH" : "POST", body: JSON.stringify(body),
    }, token), onSaved);
  }

  return <RecordDialog title={visitor ? "Editar visitante" : "Registrar Nuevo Visitante"} onClose={() => { if (!mutation.pending) onClose(); }}>
  <form className="space-y-4" onSubmit={submit}>
    <div className="grid gap-4 sm:grid-cols-2">
      {!visitor ? <NewVisitorFields types={types.data} /> : <>
      <Field label="Nombre"><input className={control} name="first_name" defaultValue={visitor?.first_name} required maxLength={100} pattern=".*\S.*" /></Field>
      <Field label="Apellido"><input className={control} name="last_name" defaultValue={visitor?.last_name} required maxLength={100} pattern=".*\S.*" /></Field>
      <Field label={visitor ? "Nueva identificación" : "Identificación"}><input className={control} name="identification" maxLength={50} /></Field>
      <Field label="Empresa"><input className={control} name="company" defaultValue={visitor?.company ?? ""} maxLength={200} /></Field>
      {contactEditable && <>
        <Field label="Teléfono"><input className={control} type="tel" name="phone" defaultValue={visitor?.phone ?? ""} maxLength={30} /></Field>
        <Field label="Correo"><input className={control} type="email" name="email" defaultValue={visitor?.email ?? ""} maxLength={254} /></Field>
      </>}
      {types.data && <Field label="Tipo de visitante"><select className={control} name="visitor_type_id" defaultValue={visitor?.visitor_type?.id ?? ""}>
        <option value="">Sin tipo</option>
        {visitor?.visitor_type && !types.data.some((type) => type.id === visitor.visitor_type?.id) &&
          <option value={visitor.visitor_type.id}>{visitor.visitor_type.name}</option>}
        {types.data.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
      </select></Field>}
      </>}
    </div>
    {visitor?.identification && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="clear_identification" /> Quitar identificación actual</label>}
    <RemoteState {...types} />
    {mutation.error && <p role="alert" className="text-sm text-danger-text">{mutation.error}</p>}
    <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
      <button className={primary} disabled={mutation.pending || (!visitor && !types.data?.length)}>{mutation.pending ? "Guardando…" : "Guardar visitante"}</button>
      <button className={button} type="button" disabled={mutation.pending} onClick={onClose}>Cancelar</button>
    </div>
  </form>
  </RecordDialog>;
}

const historyDate = new Intl.DateTimeFormat("es-DO", { day: "2-digit", month: "short", year: "numeric", timeZone: "America/Santo_Domingo" });
const historyTime = new Intl.DateTimeFormat("es-DO", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "America/Santo_Domingo" });

function VisitorHistory({ visitor, token, onUnauthorized, onClose }: Pick<ScreenProps, "token" | "onUnauthorized"> & {
  visitor: Visitor; onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const history = useResource<Page<Visit>>("/visits?" + pageQuery(page, { visitor_id: String(visitor.id) }), token, onUnauthorized);
  const total = history.data?.total ?? visitor.branch_visit_count;
  const subtitle = displayName(visitor) + (total == null ? "" : total === 1 ? " · 1 visita total" : ` · ${total} visitas totales`);
  return <RecordDialog title="Historial de Visitas" subtitle={subtitle} appearance="history" onClose={onClose}>
    <RemoteState {...history} />
    {history.data && <>
      {history.data.items.length ? <ul className="space-y-3">{history.data.items.map((visit) => {
        const details = visit.registration_details;
        const equipment = details?.equipment?.map((item) =>
          [item.type, item.brand, item.model, item.serial, item.description].filter(Boolean).join(" ")).filter(Boolean).join(", ");
        return <li key={visit.id} className="space-y-3 rounded-xl border border-border p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-bold">
              <span className="material-symbols-outlined text-[16px] text-brand-text" aria-hidden="true">event</span>
              <time dateTime={visit.entry_at}>{historyDate.format(new Date(visit.entry_at))}</time>
            </h3>
            {details?.badge_number && <span className="rounded bg-info-soft px-2 py-0.5 font-mono text-xs text-brand-text">{details.badge_number}</span>}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            {[
              ["Entrada", historyTime.format(new Date(visit.entry_at))],
              ["Salida", visit.exit_at ? historyTime.format(new Date(visit.exit_at)) : null],
              ["Piso", details?.floor],
              ["Persona a quien visita", visit.visited_person],
              ["Departamento", details?.department ?? visit.destination],
              ["Gerencia", details?.management],
              ["Motivo", visit.reason.name],
            ].map(([label, value]) => <div key={label} className="min-w-0">
              <dt className="text-muted-foreground">{label}</dt><dd className="break-words font-semibold">{value || "—"}</dd>
            </div>)}
          </dl>
          {equipment && <p className="flex items-start gap-2 rounded-lg bg-success-soft px-3 py-2 text-xs text-brand-text">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">work</span>
            <span className="min-w-0 break-words">Trajo equipo: {equipment}</span>
          </p>}
        </li>;
      })}</ul> : <p className="text-sm text-muted-foreground">No hay visitas de esta persona en la sucursal.</p>}
      {history.data.total > history.data.items.length && <Pager page={page} total={history.data.total} onPage={setPage} />}
    </>}
  </RecordDialog>;
}