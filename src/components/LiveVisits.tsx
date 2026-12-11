import { useEffect, useState } from "react";
import { api } from "../api";
import RecordDialog from "./RecordDialog";
import CreateVisit from "./CreateVisit";
import { button, control, displayName, Field, formatDate, pageQuery, Pager, primary,
  RemoteState, statuses, useMutation, useResource, type Page, type ScreenProps, type Visit, type Visitor } from "./liveRecords";

const statusColors: Record<string, string> = {
  ACTIVE: "bg-success-soft text-brand-text",
  COMPLETED: "bg-info-soft text-info-text",
  CANCELLED: "bg-danger-soft text-danger-text",
};

function visitDeadline(visit: Visit) {
  const details = visit.registration_details;
  if (visit.status !== "ACTIVE" || !details) return NaN;
  if (details.expected_end_date) {
    // The visit may continue through the end of the scheduled day in the Dominican Republic.
    return Date.parse(details.expected_end_date + "T04:00:00Z") + 86_400_000;
  }
  return details.estimated_minutes && details.estimated_minutes > 0
    ? Date.parse(visit.entry_at) + details.estimated_minutes * 60_000
    : NaN;
}

function formatEstimatedTime(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return minutes + " min";
  return [hours + (hours === 1 ? " hora" : " horas"), rest ? rest + " min" : ""].filter(Boolean).join(" ");
}

export default function LiveVisits({ token, permissions, onUnauthorized, branchCode, reviewVisitId, onReviewHandled }: ScreenProps & {
  branchCode?: string; reviewVisitId?: number; onReviewHandled: () => void;
}) {
  const canRead = permissions.includes("VIEW_VISITS");
  const canCreate = permissions.includes("CREATE_VISIT");
  const canUpdate = permissions.includes("UPDATE_VISIT");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!canRead) return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 15_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [canRead]);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Visit | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [confirmingExit, setConfirmingExit] = useState(false);
  const [badgeReturnedAtExit, setBadgeReturnedAtExit] = useState(false);
  const [confirmingBadgeReturn, setConfirmingBadgeReturn] = useState(false);
  const [notice, setNotice] = useState("");
  const list = useResource<Page<Visit>>(canRead ? "/visits?" + pageQuery(page, { search, status }) : null, token, onUnauthorized);
  const review = useResource<Visit>(canRead && reviewVisitId !== undefined ? "/visits/" + reviewVisitId : null, token, onUnauthorized);
  useEffect(() => {
    if (review.data) {
      setSelected(review.data);
      onReviewHandled();
    }
  }, [review.data, onReviewHandled]);
  const mutation = useMutation(onUnauthorized);
  const overdueVisits = list.data?.items.filter((visit) => visitDeadline(visit) <= now) ?? [];
  const selectedDeadline = selected ? visitDeadline(selected) : NaN;
  const canReadContact = permissions.includes("VIEW_VISITORS") && permissions.includes("VIEW_VISITOR_CONTACT");
  const visitorProfile = useResource<Visitor>(selected && !confirmingExit && canReadContact
    ? "/visitors/" + selected.visitor.id : null, token, onUnauthorized);
  const details = selected?.registration_details;
  const equipment = details?.equipment?.map((item) =>
    [item.type, item.brand, item.model, item.serial, item.description].filter(Boolean).join(" ")).filter(Boolean).join(", ");

  function select(visit: Visit | null, askExit = false) {
    setSelected(visit);
    setConfirmingExit(askExit);
    setBadgeReturnedAtExit(false);
    setConfirmingBadgeReturn(false);
    setCancelling(false);
    mutation.clear();
  }

  function returnBadge(visit: Visit) {
    void mutation.run(() => api<Visit>(`/visits/${visit.id}/return-badge`, { method: "POST" }, token), (updated) => {
      select(updated);
      list.reload();
      setNotice("Devolución del carnet registrada.");
    });
  }

  function transition(action: "complete" | "cancel", reason?: string) {
    if (!selected || !canUpdate || selected.status !== "ACTIVE") return;
    const returned = action === "complete" && selected.badge_return_pending && badgeReturnedAtExit;
    const payload = action === "cancel" ? { cancellation_reason: reason } : { badge_returned: returned };
    void mutation.run(() => api(`/visits/${selected.id}/${action}`, {
      method: "POST", body: JSON.stringify(payload),
    }, token), () => {
      select(null);
      list.reload();
      if (action === "cancel") setNotice("Visita cancelada.");
      else if (returned) setNotice("Salida y devolución del carnet registradas.");
      else setNotice(selected.badge_return_pending ? "Salida registrada. Carnet pendiente de devolución." : "Salida registrada.");
    });
  }

  return <div className="visit-register space-y-4 text-foreground">
    {(review.loading || review.error) && <RemoteState {...review} />}
    {notice && <p role="status" className="text-sm text-brand-text">{notice}</p>}
    {overdueVisits.length > 0 && <section aria-labelledby="overdue-visits-title"
      className="flex items-start gap-3 rounded-2xl border border-danger-text/30 bg-danger-soft px-5 py-4 text-danger-text">
      <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[22px]">warning</span>
      <div className="min-w-0 space-y-3">
        <div role="status">
          <h2 id="overdue-visits-title" className="text-base font-bold">
            {overdueVisits.length === 1
              ? "Hay 1 visita que excedió el tiempo estimado"
              : `Hay ${overdueVisits.length} visitas que excedieron el tiempo estimado`}
          </h2>
          <p className="mt-1 text-sm">
            {canUpdate ? "Verifica si el visitante aún permanece en las instalaciones y registra la salida manualmente."
              : "Consulta el detalle para revisar la visita."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {overdueVisits.map((visit) => <button key={visit.id} type="button" aria-haspopup="dialog"
            className="rounded-lg border border-danger-text/30 bg-card px-3 py-2 text-left text-sm font-semibold text-danger-text hover:border-danger-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-text"
            disabled={mutation.pending} onClick={() => select(visit)}>
            {displayName(visit.visitor)} · {canUpdate ? "Registrar salida" : "Ver detalle"}
          </button>)}
        </div>
      </div>
    </section>}
    <div className="visit-toolbar flex flex-wrap items-center justify-between gap-3">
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
    {creating && <CreateVisit token={token} branchCode={branchCode} permissions={permissions} onUnauthorized={onUnauthorized} onClose={() => setCreating(false)}
      onReviewVisit={(visit) => { setCreating(false); select(visit); }} onSaved={() => {
      setCreating(false); setPage(1); list.reload(); setNotice("Visita registrada.");
    }} />}
    {canRead && <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm" aria-label="Visitas registradas">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-soft text-muted-foreground"><tr>
            {["ID", "Visitante", "Identificación", "Anfitrión", "Destino", "Motivo", "Entrada", "Salida", "Gafete", "Estado", "Acción"].map((label) =>
              <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 text-xs font-semibold">{label}</th>)}
          </tr></thead>
          <tbody>
            {list.data?.items.map((visit) => <tr key={visit.id} className="cursor-pointer border-t border-line hover:bg-surface-soft"
              onClick={() => { if (!mutation.pending) select(visit); }}>
              <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">V-{String(visit.id).padStart(5, "0")}</td>
              <td className="px-4 py-3"><button type="button" className="flex items-center gap-2 whitespace-nowrap text-left font-semibold hover:text-brand-text"
                aria-haspopup="dialog" disabled={mutation.pending} onClick={(event) => { event.stopPropagation(); select(visit); }}>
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
              <td className="px-4 py-3 text-xs text-brand-text">{visit.registration_details?.badge_number ?? "—"}</td><td className="px-4 py-3"><span className={"whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold " +
                (statusColors[visit.status] ?? "bg-neutral-soft text-muted-foreground")}>{statuses[visit.status] ?? visit.status}</span>
                {visitDeadline(visit) <= now && <span className="mt-1 block whitespace-nowrap text-xs font-semibold text-amber-text">Tiempo vencido</span>}
              </td>
              <td className="px-4 py-3">{canUpdate && visit.status === "ACTIVE" ?
                <button type="button" className="whitespace-nowrap rounded-lg bg-success-soft px-2.5 py-1.5 text-xs font-semibold text-brand-text"
                  aria-haspopup="dialog" disabled={mutation.pending} onClick={(event) => { event.stopPropagation(); select(visit, true); }}>Registrar salida</button> : "—"}</td>
            </tr>)}
            {(list.loading || list.error) && <tr><td colSpan={11} className="p-5"><RemoteState {...list} /></td></tr>}
            {list.data?.items.length === 0 && <tr><td colSpan={11} className="p-5 text-sm text-muted-foreground">
              {search || status ? "No hay visitas que coincidan con los filtros." : "Aún no hay visitas registradas."}
            </td></tr>}
          </tbody>
        </table>
      </div>
      {!!list.data?.total && <div className="border-t border-line p-4"><Pager page={page} total={list.data.total} onPage={setPage} /></div>}
    </section>}
    {selected && confirmingExit && <RecordDialog title="Registrar salida" onClose={() => { if (!mutation.pending) select(null); }}>
      {mutation.error && <p role="alert" className="text-sm text-danger-text">{mutation.error}</p>}
      <p className="text-sm">¿Confirmas la salida de <strong>{displayName(selected.visitor)}</strong>?</p>
      {selected.badge_return_pending && <div className="space-y-1">
        <label className="flex items-start gap-2 text-sm font-semibold">
          <input type="checkbox" className="mt-0.5 size-4 accent-brand-action" checked={badgeReturnedAtExit}
            disabled={mutation.pending} onChange={(event) => setBadgeReturnedAtExit(event.currentTarget.checked)} />
          <span>Confirmo que recibí el carnet físico {selected.registration_details?.badge_number}.</span>
        </label>
        <p className="pl-6 text-xs text-muted-foreground">Si el carnet sigue con el visitante, deja la casilla sin marcar y registra la devolución más tarde desde el detalle.</p>
      </div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={mutation.pending}
          onClick={() => { setConfirmingExit(false); mutation.clear(); }}>Volver al detalle</button>
        <button type="button" className={primary} disabled={mutation.pending}
          onClick={() => transition("complete")}>{mutation.pending ? "Registrando…" : "Confirmar salida"}</button>
      </div>
    </RecordDialog>}
    {selected && !confirmingExit && <RecordDialog title="Detalle de Visita" appearance="visit"
      onClose={() => { if (!mutation.pending) select(null); }}>
      <div className="flex items-center gap-4">
        <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-action text-xl font-bold text-white">
          {selected.visitor.first_name.charAt(0)}{selected.visitor.last_name.charAt(0)}
        </span>
        <div className="min-w-0">
          <p className="break-words text-lg font-bold">{displayName(selected.visitor)}</p>
          {selected.visitor.identification && <p className="break-words text-sm text-muted-foreground">{selected.visitor.identification}</p>}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        {[
          ["Carnet", details?.badge_number],
          ["Estado automático", selectedDeadline <= now ? "Excedió el tiempo permitido" : statuses[selected.status] ?? selected.status],
          ["Salida confirmada", selected.exit_at && selected.completed_by ? "Sí" : "No"],
          ["Tipo de visitante", details?.visitor_type],
          ["Tiempo estimado", details?.estimated_minutes ? formatEstimatedTime(details.estimated_minutes) : null],
          ["Identificación", selected.visitor.identification],
          ["Persona a quien visita", selected.visited_person],
          ["Gerencia", details?.management],
          ["Departamento", details?.department || selected.destination],
          ["Piso", details?.floor],
          ["Motivo", <>{selected.reason.name}
            {details?.reason_detail && <span className="mt-1 block text-xs text-muted-foreground">{details.reason_detail}</span>}
          </>],
          ["Teléfono", visitorProfile.data?.contact_masked ? null : visitorProfile.data?.phone],
          ["Entrada", formatDate(selected.entry_at)],
          ["Salida", <>
            {formatDate(selected.exit_at)}
            {selected.status === "COMPLETED" && selected.exit_at && selected.completed_by !== undefined && (
              <span className="mt-1 block text-xs text-muted-foreground">
                {selected.completed_by
                  ? `Salida registrada por ${displayName(selected.completed_by).trim() || selected.completed_by.username}`
                  : "Salida registrada automáticamente por el sistema"}
              </span>
            )}
          </>],
          ["Observaciones", selected.notes || "Sin observaciones"],
          ["Equipo", equipment || "Sin equipo registrado"],
          ...(details?.expected_end_date ? [["Fecha fin prevista", details.expected_end_date]] : []),
        ].map(([label, value]) => <div key={String(label)} className="min-w-0 rounded-xl bg-surface-soft p-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 break-words font-semibold">{value ?? "—"}</dd>
        </div>)}
      </dl>
      {selected.status !== "ACTIVE" && selected.badge_return_pending && (
        <section aria-label="Devolución del carnet" className="space-y-2 rounded-xl border border-border bg-surface-soft p-4">
          <p className="text-sm font-semibold">Carnet pendiente de devolución</p>
          {canUpdate && (confirmingBadgeReturn ? <>
            <p className="text-sm">¿Recepción ya recuperó el carnet físico {selected.registration_details?.badge_number}?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={mutation.pending}
                onClick={() => { setConfirmingBadgeReturn(false); mutation.clear(); }}>Volver al detalle</button>
              <button type="button" className={primary} disabled={mutation.pending}
                onClick={() => returnBadge(selected)}>Confirmar devolución</button>
            </div>
          </> : <button type="button" className={button + " w-full"} onClick={() => setConfirmingBadgeReturn(true)}>
            Registrar devolución del carnet
          </button>)}
        </section>
      )}
      {mutation.error && <p role="alert" className="text-sm text-danger-text">{mutation.error}</p>}
      {canUpdate && selected.status === "ACTIVE" && <div className="space-y-3">
        <div className="space-y-2">
          <button type="button" className={primary + " w-full rounded-xl bg-brand-action py-3"} disabled={mutation.pending || cancelling || confirmingExit} aria-expanded={confirmingExit} onClick={() => { mutation.clear(); setBadgeReturnedAtExit(false); setConfirmingExit(true); }}>Registrar salida</button>
          <button type="button" className="w-full rounded-lg px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-secondary disabled:opacity-50" aria-expanded={cancelling} disabled={mutation.pending} onClick={() => { setConfirmingExit(false); mutation.clear(); setCancelling(!cancelling); }}>Cancelar visita</button>
        </div>
        {cancelling && <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
          if (reason) transition("cancel", reason);
        }}>
          <Field label="Motivo de cancelación"><textarea className={control} name="reason" required maxLength={500} /></Field>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={mutation.pending}
              onClick={() => { setCancelling(false); mutation.clear(); }}>Volver al detalle</button>
            <button type="submit" className={primary} disabled={mutation.pending}>Confirmar cancelación</button>
          </div>
        </form>}
      </div>}
    </RecordDialog>}
  </div>;
}
