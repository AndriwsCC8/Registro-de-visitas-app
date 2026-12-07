import { useState, type FormEvent } from "react";
import { api } from "../api";
import RecordDialog from "./RecordDialog";
import { button, control, displayName, Field, formatDate, pageQuery, Pager, primary,
  RemoteState, statuses, useMutation, useResource, type CatalogItem, type Page, type ScreenProps, type Visit, type Visitor } from "./liveRecords";

const statusColors: Record<string, string> = {
  ACTIVE: "bg-success-soft text-brand-text",
  COMPLETED: "bg-info-soft text-info-text",
  CANCELLED: "bg-danger-soft text-danger-text",
};

export default function LiveVisits({ token, permissions, onUnauthorized }: ScreenProps) {
  const canRead = permissions.includes("VIEW_VISITS");
  const canCreate = permissions.includes("CREATE_VISIT");
  const canUpdate = permissions.includes("UPDATE_VISIT");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Visit | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState("");
  const list = useResource<Page<Visit>>(canRead ? "/visits?" + pageQuery(page, { search, status }) : null, token, onUnauthorized);
  const mutation = useMutation(onUnauthorized);

  function select(visit: Visit | null) {
    setSelected(visit);
    setCancelling(false);
    mutation.clear();
  }

  function transition(action: "complete" | "cancel", reason?: string) {
    if (!selected || !canUpdate || selected.status !== "ACTIVE") return;
    const payload = action === "cancel" ? { cancellation_reason: reason } : {};
    void mutation.run(() => api(`/visits/${selected.id}/${action}`, {
      method: "POST", body: JSON.stringify(payload),
    }, token), () => {
      select(null);
      list.reload();
      setNotice(action === "cancel" ? "Visita cancelada." : "Salida registrada.");
    });
  }

  return <div className="space-y-4 text-foreground">
    {notice && <p role="status" className="text-sm text-brand-text">{notice}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      {canRead && <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
        {[["", "Todas"], ...Object.entries(statuses)].map(([code, label]) => <button type="button"
          key={code} aria-pressed={status === code} onClick={() => { setStatus(code); setPage(1); }}
          className={"rounded-xl border px-3 py-1.5 text-xs font-semibold " + (status === code
            ? "border-ring bg-brand-action text-white" : "border-border bg-card text-muted-foreground hover:bg-secondary")}>
          {label}
        </button>)}
      </div>}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
        {canRead && <form role="search" className="flex items-center rounded-xl border border-border bg-card focus-within:ring-2 focus-within:ring-ring"
          onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(draftSearch.trim()); }}>
          <button type="submit" className="grid size-9 place-items-center text-muted-foreground" aria-label="Buscar visitas">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">search</span>
          </button>
          <input type="search" className="w-40 bg-transparent py-2 pr-3 text-sm outline-none" aria-label="Buscar por visitante, identificación o destino"
            placeholder="Buscar…" maxLength={100} value={draftSearch} onChange={(event) => {
              setDraftSearch(event.target.value);
              if (!event.target.value.trim()) { setPage(1); setSearch(""); }
            }} />
        </form>}
        {canCreate && <button type="button" className="rounded-xl bg-brand-action px-4 py-2 text-sm font-bold text-white"
          aria-haspopup="dialog" onClick={() => { setNotice(""); setCreating(true); }}>
          <span aria-hidden="true" className="mr-2">+</span>Nueva Visita
        </button>}
      </div>
    </div>
    {creating && <CreateVisit token={token} permissions={permissions} onUnauthorized={onUnauthorized} onClose={() => setCreating(false)} onSaved={() => {
      setCreating(false); setPage(1); list.reload(); setNotice("Visita registrada.");
    }} />}
    {canRead && <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm" aria-label="Visitas registradas">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-soft text-muted-foreground"><tr>
            {["ID", "Visitante", "Identificación", "Anfitrión", "Destino", "Motivo", "Entrada", "Salida", "Estado", "Acción"].map((label) =>
              <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 text-xs font-semibold">{label}</th>)}
          </tr></thead>
          <tbody>
            {list.data?.items.map((visit) => <tr key={visit.id} className="border-t border-line hover:bg-surface-soft">
              <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">V-{String(visit.id).padStart(5, "0")}</td>
              <td className="px-4 py-3"><button type="button" className="flex items-center gap-2 whitespace-nowrap text-left font-semibold hover:text-brand-text"
                aria-haspopup="dialog" disabled={mutation.pending} onClick={() => select(visit)}>
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-action text-xs font-bold text-white">
                  {visit.visitor.first_name.charAt(0)}{visit.visitor.last_name.charAt(0)}
                </span>{displayName(visit.visitor)}
              </button></td>
              <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{visit.visitor.identification ?? "—"}</td>
              <td className="px-4 py-3">{visit.visited_person || "—"}</td>
              <td className="px-4 py-3 text-muted-foreground">{visit.destination || "—"}</td>
              <td className="px-4 py-3 text-muted-foreground">{visit.reason.name}</td>
              <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDate(visit.entry_at)}</td>
              <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{formatDate(visit.exit_at)}</td>
              <td className="px-4 py-3"><span className={"whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold " +
                (statusColors[visit.status] ?? "bg-neutral-soft text-muted-foreground")}>{statuses[visit.status] ?? visit.status}</span></td>
              <td className="px-4 py-3">{canUpdate && visit.status === "ACTIVE" ?
                <button type="button" className="whitespace-nowrap rounded-lg bg-success-soft px-2.5 py-1.5 text-xs font-semibold text-brand-text"
                  aria-haspopup="dialog" disabled={mutation.pending} onClick={() => select(visit)}>Registrar salida</button> : "—"}</td>
            </tr>)}
            {(list.loading || list.error) && <tr><td colSpan={10} className="p-5"><RemoteState {...list} /></td></tr>}
            {list.data?.items.length === 0 && <tr><td colSpan={10} className="p-5 text-sm text-muted-foreground">
              {search || status ? "No hay visitas que coincidan con los filtros." : "Aún no hay visitas registradas."}
            </td></tr>}
          </tbody>
        </table>
      </div>
      {!!list.data?.total && <div className="border-t border-line p-4"><Pager page={page} total={list.data.total} onPage={setPage} /></div>}
    </section>}
    {selected && <RecordDialog title={`Visita #${selected.id} · ${displayName(selected.visitor)}`} onClose={() => { if (!mutation.pending) select(null); }}>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {[
          ["Estado", statuses[selected.status] ?? selected.status], ["Motivo", selected.reason.name],
          ["Entrada", formatDate(selected.entry_at)], ["Salida", formatDate(selected.exit_at)],
          ["Destino", selected.destination], ["Persona visitada", selected.visited_person], ["Notas", selected.notes],
        ].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd>{value ?? "—"}</dd></div>)}
      </dl>
      {mutation.error && <p role="alert" className="text-sm text-danger-text">{mutation.error}</p>}
      {canUpdate && selected.status === "ACTIVE" && <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} disabled={mutation.pending || cancelling} onClick={() => transition("complete")}>Registrar salida</button>
          <button type="button" className={button} aria-expanded={cancelling} disabled={mutation.pending} onClick={() => setCancelling(!cancelling)}>Cancelar visita</button>
        </div>
        {cancelling && <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
          if (reason) transition("cancel", reason);
        }}>
          <Field label="Motivo de cancelación"><textarea className={control} name="reason" required maxLength={500} /></Field>
          <button className={primary} disabled={mutation.pending}>Confirmar cancelación</button>
        </form>}
      </div>}
    </RecordDialog>}
  </div>;
}

function CreateVisit({ token, permissions, onUnauthorized, onSaved, onClose }: ScreenProps & { onSaved: () => void; onClose: () => void }) {
  const canSearch = permissions.includes("VIEW_VISITORS");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [visitorId, setVisitorId] = useState("");
  const reasons = useResource<CatalogItem[]>("/visit-reasons", token, onUnauthorized);
  const visitors = useResource<Page<Visitor>>(canSearch ? "/visitors?" + pageQuery(1, { is_active: "true", search: term }) : null, token, onUnauthorized);
  const mutation = useMutation(onUnauthorized);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const id = canSearch ? Number(visitorId) : Number(fields.get("visitor_id"));
    const reasonId = Number(fields.get("reason_id"));
    if (!Number.isSafeInteger(id) || id <= 0 || !reasonId) return;
    void mutation.run(() => api("/visits", { method: "POST", body: JSON.stringify({
      visitor_id: id, reason_id: reasonId, destination: String(fields.get("destination") ?? "").trim() || null,
      visited_person: String(fields.get("visited_person") ?? "").trim() || null, notes: String(fields.get("notes") ?? "").trim() || null,
    }) }, token), onSaved);
  }

  return <RecordDialog title="Registrar Nueva Visita" onClose={() => { if (!mutation.pending) onClose(); }}>
    {canSearch && <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setTerm(search.trim()); setVisitorId(""); }}>
      <Field label="Buscar visitante activo"><input className={control} value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} /></Field>
      <button className={button}>Buscar visitante</button>
    </form>}
    {canSearch && <RemoteState {...visitors} />}
    <RemoteState {...reasons} />
    {reasons.data?.length === 0 && <p role="status" className="text-sm text-muted-foreground">No hay motivos de visita activos.</p>}
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        {canSearch ? <Field label="Visitante"><select className={control} required value={visitorId} onChange={(event) => setVisitorId(event.target.value)}>
          <option value="">{visitors.data?.items.length === 0 ? "Sin visitantes activos" : "Selecciona un visitante"}</option>
          {visitors.data?.items.map((visitor) => <option key={visitor.id} value={visitor.id}>{displayName(visitor)} · #{visitor.id}</option>)}
        </select></Field> : <Field label="ID de visitante"><input className={control} type="number" step={1} min={1} max={Number.MAX_SAFE_INTEGER} name="visitor_id" required /></Field>}
        <Field label="Motivo"><select className={control} name="reason_id" required defaultValue="">
          <option value="">Selecciona un motivo</option>
          {reasons.data?.map((reason) => <option key={reason.id} value={reason.id}>{reason.name}</option>)}
        </select></Field>
        <Field label="Destino"><input className={control} name="destination" maxLength={200} /></Field>
        <Field label="Persona visitada"><input className={control} name="visited_person" maxLength={200} /></Field>
      </div>
      <Field label="Notas"><textarea className={control} name="notes" maxLength={1000} /></Field>
      {mutation.error && <p role="alert" className="text-sm text-danger-text">{mutation.error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
      <button type="button" className={button} disabled={mutation.pending} onClick={onClose}>Cancelar</button>
      <button className={primary} disabled={mutation.pending || !reasons.data?.length || (canSearch && !visitorId)}>
        {mutation.pending ? "Registrando…" : "Registrar entrada"}
      </button>
      </div>
    </form>
  </RecordDialog>;
}
