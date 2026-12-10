import { useState } from "react";
import { BarChart, DonutChart, LineChart } from "./Charts";
import DashboardOperations from "./DashboardOperations";
import { displayName, formatDate, RemoteState, statuses, useResource, type Page, type ScreenProps, type Visit } from "./liveRecords";

interface DashboardSummary {
  total_visits: number;
  active_visits: number;
  completed_visits: number;
  cancelled_visits: number;
  unique_visitors: number;
}

const card = "min-w-0 rounded-2xl border border-border bg-card p-5 shadow-sm";
const numbers = new Intl.NumberFormat("es-DO");
const dayKey = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo" });
const entryTime = new Intl.DateTimeFormat("es-DO", {
  hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Santo_Domingo",
});

function recentEntryLabel(value: string, now = Date.now()) {
  const entry = new Date(value);
  const day = dayKey.format(entry);
  if (day === dayKey.format(now)) return "Hoy a las " + entryTime.format(entry);
  if (day === dayKey.format(now - 86_400_000)) return "Ayer a las " + entryTime.format(entry);
  return formatDate(value);
}

const weekday = new Intl.DateTimeFormat("es-DO", { weekday: "short", timeZone: "UTC" });
const monthLabels = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const chartColors = ["#00A651", "#1973BA", "#19C684", "#5A7099", "#E6A029", "#007338", "#5E58A3", "#007C85", "#B75823"];

export default function LiveOverview({ token, permissions, onUnauthorized, onViewVisits }: ScreenProps & {
  onViewVisits: () => void;
}) {
  const [period, setPeriod] = useState<"week" | "month">("week");
  const now = new Date();
  const today = dayKey.format(now);
  const localStart = new Date(today + "T00:00:00-04:00");
  const localEnd = new Date(localStart.getTime() + 86_400_000);
  const todayQuery = new URLSearchParams({ date_from: localStart.toISOString(), date_to: localEnd.toISOString() });
  const year = now.getUTCFullYear();
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const weekStart = new Date(Date.UTC(year, now.getUTCMonth(), now.getUTCDate() - daysSinceMonday));
  const utcStart = period === "week" ? weekStart : new Date(Date.UTC(year, 0, 1));
  const utcEnd = period === "week"
    ? new Date(weekStart.getTime() + 7 * 86_400_000)
    : new Date(Date.UTC(year + 1, 0, 1));
  const periodQuery = new URLSearchParams({ date_from: utcStart.toISOString(), date_to: utcEnd.toISOString() });
  const todaySummary = useResource<DashboardSummary>("/dashboard/summary?" + todayQuery, token, onUnauthorized);
  const overview = useResource<DashboardSummary>("/dashboard/summary", token, onUnauthorized);
  const series = useResource<{ items: { date: string; total: number }[] }>("/dashboard/visits-by-day?" + periodQuery, token, onUnauthorized);
  const reasons = useResource<{ items: { code: string; label: string; total: number }[] }>(
    "/dashboard/visits-by-reason?" + periodQuery, token, onUnauthorized);
  const canSeeVisits = permissions.includes("VIEW_VISITS");
  const recent = useResource<Page<Visit>>(canSeeVisits ? "/visits?page=1&page_size=10" : null, token, onUnauthorized);

  const metrics = [
    ["Visitas hoy", todaySummary.data?.total_visits, "badge"],
    ["En instalaciones", overview.data?.active_visits, "how_to_reg"],
    ["Visitas de hoy completadas", todaySummary.data?.completed_visits, "logout"],
    ["Visitantes únicos", overview.data?.unique_visitors, "groups"],
  ] as const;
  const totalsByPeriod = new Map<string, number>();
  for (const item of series.data?.items ?? []) {
    const key = period === "week" ? item.date : item.date.slice(0, 7);
    totalsByPeriod.set(key, (totalsByPeriod.get(key) ?? 0) + item.total);
  }
  const bars = period === "week"
    ? Array.from({ length: 7 }, (_, index) => {
        const date = new Date(weekStart.getTime() + index * 86_400_000);
        return { label: weekday.format(date), value: totalsByPeriod.get(date.toISOString().slice(0, 10)) ?? 0 };
      })
    : monthLabels.map((label, index) => ({
        label, value: totalsByPeriod.get(year + "-" + String(index + 1).padStart(2, "0")) ?? 0,
      }));
  const slices = (reasons.data?.items ?? []).filter((item) => item.total > 0).map((item, index) => ({
    name: item.label, value: item.total, color: chartColors[index % chartColors.length], code: item.code,
  }));
  const totalReasons = slices.reduce((sum, slice) => sum + slice.value, 0);

  return <section className="visit-dashboard space-y-6 text-foreground" aria-label="Dashboard de visitas">
    <RemoteState {...todaySummary} />
    <RemoteState {...overview} />
    <div className="dashboard-metrics grid grid-cols-2 gap-4 xl:grid-cols-4">
      {metrics.map(([label, value, icon]) => <article className={card} key={label}>
        <span aria-hidden="true" className="grid size-11 place-items-center rounded-xl bg-success-soft text-brand-text">
          <span className="material-symbols-outlined text-[20px]">{icon}</span>
        </span>
        <p className="mt-3 text-2xl font-extrabold">{value === undefined ? "—" : numbers.format(value)}</p>
        <p className="text-sm text-muted-foreground">{label}</p>
      </article>)}
    </div>
    <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(17rem,1fr)]">
      <article className={card}>
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold">Visitas por período</h2>
          <div className="flex rounded-xl bg-neutral-soft p-1" aria-label="Período del gráfico">
            {([["week", "Semana"], ["month", "Mes"]] as const).map(([value, label]) => <button key={value} type="button"
              aria-pressed={period === value} onClick={() => setPeriod(value)}
              className={"rounded-lg px-3 py-1 text-xs font-semibold " + (period === value ? "bg-brand-action text-white" : "text-muted-foreground")}>{label}</button>)}
          </div>
        </header>
        <RemoteState {...series} />
        {series.data && <figure aria-label={bars.map((bar) => bar.label + ": " + bar.value).join(", ")}>
          <div className="overflow-x-auto"><div className={period === "month" ? "min-w-96" : "min-w-72"}>
            {period === "week" ? <BarChart data={bars} height={170} />
              : <LineChart data={bars} height={194} />}
          </div></div>
          <figcaption className="text-xs text-muted-foreground">
            {series.data.items.length === 0 ? "Sin visitas en este período. " : ""}
            {period === "month" ? "Entradas por mes de " + year + " (UTC)." : "Entradas agrupadas por día UTC."}
          </figcaption>
        </figure>}
      </article>
      <article className={card}>
        <h2 className="font-bold">Motivo de visita</h2>
        <RemoteState {...reasons} />
        {reasons.data && <>
          <div className="my-4 flex justify-center" aria-hidden="true">
            {slices.length > 1 ? <DonutChart data={slices} /> : <div className="m-2 size-32 rounded-full border-[20px]"
              style={{ borderColor: slices[0]?.color ?? "#E8EFF8" }} />}
          </div>
          {slices.length ? <ul className="space-y-2 text-sm">
            {slices.map((slice) => <li key={slice.code} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: slice.color }} aria-hidden="true" />
              <span className="flex-1 text-muted-foreground">{slice.name}</span>
              <span className="font-semibold">{Math.round(slice.value / totalReasons * 100)}%</span>
            </li>)}
          </ul> : <p className="text-center text-sm text-muted-foreground">Sin motivos registrados en este período.</p>}
        </>}
      </article>
      {canSeeVisits && <article className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <header className="flex items-center justify-between gap-3 border-b border-border p-5">
          <h2 className="font-bold">Visitas recientes</h2>
          <button className="text-sm font-semibold text-brand-text" type="button" onClick={onViewVisits}>Ver todas →</button>
        </header>
        {(recent.loading || recent.error) && <div className="p-5"><RemoteState {...recent} /></div>}
        {recent.data && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="bg-surface-soft text-muted-foreground"><tr>
            {["ID", "Visitante", "Identificación", "Anfitrión", "Fecha y hora de entrada", "Estado"].map((label) => <th key={label} scope="col" className="px-4 py-3 text-xs">{label}</th>)}
          </tr></thead>
          <tbody>
            {recent.data.items.map((visit) => <tr key={visit.id} className="border-t border-line">
              <td className="px-4 py-3 text-muted-foreground">#{visit.id}</td>
              <td className="px-4 py-3"><div className="flex items-center gap-2 font-semibold">
                <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-action text-xs font-bold text-white">
                  {visit.visitor.first_name.charAt(0)}{visit.visitor.last_name.charAt(0)}
                </span>{displayName(visit.visitor)}
              </div></td>
              <td className="px-4 py-3 text-muted-foreground">{visit.visitor.identification ?? "—"}</td>
              <td className="px-4 py-3">{visit.visited_person || "—"}</td>
              <td className="whitespace-nowrap px-4 py-3 text-muted-foreground"><time dateTime={visit.entry_at} title={formatDate(visit.entry_at)}>{recentEntryLabel(visit.entry_at)}</time></td>
              <td className="px-4 py-3"><span className={"rounded-full px-2.5 py-1 text-xs font-semibold " + (visit.status === "ACTIVE" ? "bg-success-soft text-brand-text" : "bg-neutral-soft text-muted-foreground")}>{statuses[visit.status] ?? visit.status}</span></td>
            </tr>)}
            {recent.data.items.length === 0 && <tr><td colSpan={6} className="p-5 text-muted-foreground">Aún no hay visitas registradas.</td></tr>}
          </tbody>
        </table></div>}
      </article>}
      <DashboardOperations token={token} onUnauthorized={onUnauthorized} />
    </div>
  </section>;
}
