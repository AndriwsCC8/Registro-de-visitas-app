import { useState, type FormEvent } from "react";
import ReportAnalytics from "./ReportAnalytics";
import ReportAudit from "./ReportAudit";
import { button, control, displayName, Field, formatDate, pageQuery, Pager, panel, primary,
  RemoteState, statuses, useResource, type CatalogItem, type Page, type ScreenProps, type Visit } from "./liveRecords";

interface ReportVisit extends Visit {
  branch: CatalogItem;
  registered_by: { id: number; first_name: string; last_name: string };
  visitor: Visit["visitor"] & { identification: string | null };
  cancellation_reason: string | null;
}

const groupLabels = {
  status: "Estado",
  reason: "Motivo",
  registered_by: "Usuario que registró",
  branch: "Sucursal",
} as const;

type Group = keyof typeof groupLabels;
interface Summary {
  group_by: Group;
  items: { code: string; label: string; total: number }[];
}

const counts = new Intl.NumberFormat("es-DO");
const identifiers = "[1-9][0-9]{0,18}";

export default function Reports({ token, permissions, onUnauthorized, branchName }: ScreenProps & { branchName?: string }) {
  const global = permissions.includes("VIEW_GLOBAL_REPORTS");
  const canReport = global || permissions.includes("VIEW_REPORTS");
  const canAudit = permissions.includes("VIEW_AUDIT_LOGS");
  const [tab, setTab] = useState<"analytics" | "detail" | "summary" | "audit">(canReport ? "analytics" : "audit");
  const [page, setPage] = useState(1);
  const [group, setGroup] = useState<Group>("status");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [filterError, setFilterError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const showFilters = tab === "detail" || tab === "summary";
  const branches = useResource<CatalogItem[]>(global && showFilters ? "/branches" : null, token, onUnauthorized);
  const reasons = useResource<CatalogItem[]>(showFilters ? "/visit-reasons" : null, token, onUnauthorized);
  const detail = useResource<Page<ReportVisit>>(tab === "detail" ? "/reports/visits?" + pageQuery(page, filters) : null, token, onUnauthorized);
  const summaryQuery = new URLSearchParams({ ...filters, group_by: group });
  const summary = useResource<Summary>(tab === "summary" ? "/reports/visits/summary?" + summaryQuery : null, token, onUnauthorized);

  function changePage(next: number) {
    setSelected(null);
    setPage(next);
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const next: Record<string, string> = {};
    for (const name of ["status", "reason_id", "visitor_id", "registered_by_user_id", "branch_id", "search"]) {
      const value = String(fields.get(name) ?? "").trim();
      if (value && (name !== "branch_id" || global)) next[name] = value;
    }
    const from = String(fields.get("date_from") ?? "");
    const to = String(fields.get("date_to") ?? "");
    const start = from ? new Date(from) : null;
    const end = to ? new Date(to) : null;
    if ((start && !Number.isFinite(start.getTime())) || (end && !Number.isFinite(end.getTime())) || (start && end && start >= end)) {
      setFilterError("El fin del período debe ser posterior al inicio. La fecha final es exclusiva.");
      return;
    }
    if (start) next.date_from = start.toISOString();
    if (end) next.date_to = end.toISOString();
    setFilters(next);
    setFilterError("");
    changePage(1);
  }

  const selectedVisit = detail.data?.items.find((visit) => visit.id === selected);

  return <div className="space-y-4 text-foreground">
    <nav aria-label="Vistas del reporte" className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
      {([["analytics", "Gráficas y Análisis"], ["detail", "Reporte detallado"], ["summary", "Resumen"], ["audit", "Auditoría"]] as const)
        .filter(([view]) => view === "audit" ? canAudit : canReport).map(([view, label]) =>
        <button key={view} type="button" aria-pressed={tab === view} onClick={() => setTab(view)}
          className={tab === view ? primary + " bg-brand-action" : "rounded-lg px-4 py-2 text-sm font-semibold text-muted-foreground"}>
          {label}
        </button>)}
    </nav>
    {tab === "audit" && <ReportAudit token={token} onUnauthorized={onUnauthorized} />}
    {tab === "analytics" && <ReportAnalytics token={token} onUnauthorized={onUnauthorized} />}
    {showFilters && <>
    <section className={panel} aria-label="Filtros de reportería">
      <h2 className="font-bold">Reporte de visitas</h2>
      <p className="text-sm text-muted-foreground">{global ? "Alcance global" : branchName || "Sucursal asignada"}</p>
      <form className="space-y-3" onSubmit={applyFilters} onReset={() => { setFilters({}); setFilterError(""); changePage(1); }}>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Buscar"><input className={control} name="search" maxLength={100} placeholder="Visitante, empresa o destino" /></Field>
          <Field label="Inicio (hora local)"><input className={control} type="datetime-local" name="date_from" /></Field>
          <Field label="Fin exclusivo (hora local)"><input className={control} type="datetime-local" name="date_to" /></Field>
          <Field label="Estado"><select className={control} name="status" defaultValue="">
            <option value="">Todos</option>
            {Object.entries(statuses).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select></Field>
          <Field label="Motivo"><select className={control} name="reason_id" defaultValue="">
            <option value="">Todos</option>
            {reasons.data?.map((reason) => <option key={reason.id} value={reason.id}>{reason.name}</option>)}
          </select></Field>
          {global && <Field label="Sucursal"><select className={control} name="branch_id" defaultValue="">
            <option value="">Todas</option>
            {branches.data?.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select></Field>}
          <Field label="ID de visitante"><input className={control} name="visitor_id" inputMode="numeric" maxLength={19} pattern={identifiers} /></Field>
          <Field label="ID de quien registró"><input className={control} name="registered_by_user_id" inputMode="numeric" maxLength={19} pattern={identifiers} /></Field>
        </div>
        <RemoteState {...reasons} />
        {global && <RemoteState {...branches} />}
        {filterError && <p role="alert" className="text-sm text-danger-text">{filterError}</p>}
        <div className="flex flex-wrap gap-2"><button className={primary}>Aplicar filtros</button>
          <button type="reset" className={button}>Limpiar</button></div>
      </form>
    </section>

    {tab === "detail" ? <section className={panel} aria-label="Detalle del reporte">
      <RemoteState {...detail} />
      {detail.data && <>
        {detail.data.items.length ? <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-raised text-muted-foreground"><tr>
              {["Visitante", "Sucursal", "Motivo", "Entrada", "Salida", "Estado", "Detalle"].map((title) =>
                <th className="px-3 py-2" key={title} scope="col">{title}</th>)}
            </tr></thead>
            <tbody>{detail.data.items.map((visit) => <tr key={visit.id} className="border-t border-line-soft">
              <td className="px-3 py-2">{displayName(visit.visitor)}</td>
              <td className="px-3 py-2">{visit.branch.name}</td>
              <td className="px-3 py-2">{visit.reason.name}</td>
              <td className="px-3 py-2">{formatDate(visit.entry_at)}</td>
              <td className="px-3 py-2">{formatDate(visit.exit_at)}</td>
              <td className="px-3 py-2">{statuses[visit.status] ?? visit.status}</td>
              <td className="px-3 py-2"><button type="button" className={button} aria-expanded={selected === visit.id}
                onClick={() => setSelected(selected === visit.id ? null : visit.id)}>Ver #{visit.id}</button></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="text-sm text-muted-foreground">No hay visitas para los filtros aplicados.</p>}
        <Pager page={page} total={detail.data.total} onPage={changePage} />
      </>}
      {selectedVisit && <section className="space-y-2 border-t border-border pt-3" aria-label="Información de la visita">
        <h3 className="font-bold">Visita #{selectedVisit.id} · {displayName(selectedVisit.visitor)}</h3>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          {[
            ["Identificación", selectedVisit.visitor.identification], ["Registró", displayName(selectedVisit.registered_by)],
            ["Destino", selectedVisit.destination], ["Persona visitada", selectedVisit.visited_person],
            ["Notas", selectedVisit.notes], ["Motivo de cancelación", selectedVisit.cancellation_reason],
          ].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd>{value || "—"}</dd></div>)}
        </dl>
      </section>}
    </section> : <section className={panel} aria-label="Resumen agrupado">
      <div className="max-w-xs"><Field label="Agrupar por">
        <select className={control} value={group} onChange={(event) => setGroup(event.target.value as Group)}>
          {Object.entries(groupLabels).filter(([code]) => global || code !== "branch")
            .map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
      </Field></div>
      <RemoteState {...summary} />
      {summary.data && <GroupCounts summary={summary.data} />}
    </section>}
    </>}
  </div>;
}

function GroupCounts({ summary }: { summary: Summary }) {
  if (!summary.items.length) return <p className="text-sm text-muted-foreground">No hay resultados para esta agrupación.</p>;
  const items = [...summary.items].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "es-DO"));
  const highest = Math.max(items[0].total, 1);
  return <table className="w-full text-left text-sm">
    <thead className="bg-surface-raised text-muted-foreground"><tr>
      <th scope="col" className="px-3 py-2">{groupLabels[summary.group_by]}</th>
      <th scope="col" className="px-3 py-2">Visitas</th>
    </tr></thead>
    <tbody>{items.map((item) => <tr key={item.code} className="border-t border-line-soft">
      <th scope="row" className="px-3 py-2 font-medium">{summary.group_by === "status" ? statuses[item.code] ?? item.label : item.label}</th>
      <td className="px-3 py-2"><div className="flex items-center gap-3">
        <div className="h-2 min-w-12 max-w-xs flex-1 rounded-full bg-secondary" aria-hidden="true">
          <div className="h-full rounded-full bg-brand-strong" style={{ width: `${item.total / highest * 100}%` }} />
        </div>
        <span className="tabular-nums">{counts.format(item.total)}</span>
      </div></td>
    </tr>)}</tbody>
  </table>;
}
