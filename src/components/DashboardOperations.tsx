import { formatDate, RemoteState, useResource, type ScreenProps } from "./liveRecords";

interface Operations {
  events: { visit_id: number; kind: "OVERDUE" | "ENTRY" | "EXIT" | "CANCELLED"; occurred_at: string; area: string | null }[];
  areas: { name: string; active_visits: number }[];
}

const activityStyles = {
  OVERDUE: { label: "Visita excedió el tiempo previsto", icon: "warning", card: "bg-amber-pale", color: "text-amber-text" },
  ENTRY: { label: "Entrada registrada", icon: "info", card: "bg-info-soft", color: "text-info-text" },
  EXIT: { label: "Salida registrada", icon: "check_circle", card: "bg-success-soft", color: "text-brand-text" },
  CANCELLED: { label: "Visita cancelada", icon: "cancel", card: "bg-danger-soft", color: "text-danger-text" },
} as const;
const relative = new Intl.RelativeTimeFormat("es-DO", { numeric: "always" });
const percent = new Intl.NumberFormat("es-DO", { style: "percent" });

function activityTime(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  if (minutes === 0) return "Ahora";
  if (minutes < 60) return relative.format(-minutes, "minute");
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), "hour");
  return formatDate(value);
}

export default function DashboardOperations({ token, onUnauthorized }: Pick<ScreenProps, "token" | "onUnauthorized">) {
  const operations = useResource<Operations>("/dashboard/operations", token, onUnauthorized);
  const areas = operations.data?.areas ?? [];
  const active = areas.reduce((total, area) => total + area.active_visits, 0);

  return <article className="min-w-0 rounded-2xl border border-border bg-card p-5 shadow-sm">
    <h2 className="mb-4 font-bold">Alertas y Actividad</h2>
    <RemoteState {...operations} />
    {operations.data && (operations.data.events.length ? <ul className="space-y-3">
      {operations.data.events.map((event) => {
        const style = activityStyles[event.kind];
        return <li key={event.visit_id + "-" + event.kind} className={"flex items-start gap-3 rounded-xl p-3 text-sm " + style.card}>
          <span aria-hidden="true" className={"material-symbols-outlined mt-0.5 shrink-0 text-[17px] " + style.color}>{style.icon}</span>
          <div className="min-w-0">
            <p>{style.label} · #{event.visit_id}{event.area && " · " + event.area}</p>
            <time dateTime={event.occurred_at} title={formatDate(event.occurred_at)} className="text-xs text-muted-foreground">
              {activityTime(event.occurred_at)}
            </time>
          </div>
        </li>;
      })}
    </ul> : <p className="rounded-xl bg-surface-soft p-3 text-sm text-muted-foreground">Aún no hay alertas ni actividad registrada.</p>)}
    <section className="mt-4 space-y-3 border-t border-border pt-4" aria-label="Ocupación por área">
      <h3 className="text-sm font-semibold text-muted-foreground">Ocupación por Área</h3>
      {operations.data && (active > 0 ? <>
        <p className="text-xs text-muted-foreground">Distribución de las visitas activas por área</p>
        <ul className="space-y-3">
          {areas.map((area, index) => <li key={area.name}>
            <div className="flex items-start justify-between gap-2 text-xs">
              <span className="break-words text-muted-foreground">{area.name}</span>
              <span className="shrink-0 font-semibold" title={area.active_visits + " visitas activas"}>
                {percent.format(area.active_visits / active)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
              <div className={"h-full rounded-full " + (index % 3 === 2 ? "bg-info-text" : "bg-brand-action")}
                style={{ width: (area.active_visits / active * 100) + "%" }} />
            </div>
          </li>)}
        </ul>
      </> : <p className="text-sm text-muted-foreground">Aún no hay visitas activas.</p>)}
    </section>
  </article>;
}
