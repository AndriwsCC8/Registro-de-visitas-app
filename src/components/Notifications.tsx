import { useState } from "react";
import { button, formatDate, RemoteState } from "./liveRecords";
import { categories, type Category, type useNotifications } from "./useNotifications";

const styles = {
  Visitas: ["event_available", "bg-info-soft text-info-text"],
  Alertas: ["warning", "bg-amber-pale text-amber-text"],
  Sistema: ["info", "bg-info-soft text-info-text"],
  Reportes: ["check_circle", "bg-success-soft text-brand-text"],
} as const;

const relativeTime = new Intl.RelativeTimeFormat("es-DO", { numeric: "auto" });

function timeLabel(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60_000));
  if (minutes === 0) return "Ahora";
  if (minutes < 60) return relativeTime.format(-minutes, "minute");
  if (minutes < 1440) return relativeTime.format(-Math.floor(minutes / 60), "hour");
  if (minutes < 2880) return "Ayer";
  return formatDate(value);
}

export default function Notifications({ feed, onVisit, onReports }: {
  feed: ReturnType<typeof useNotifications>;
  onVisit: (visitId: number) => void;
  onReports: (month: string, generate: boolean) => void;
}) {
  const [category, setCategory] = useState<Category>("Todas");
  const visible = feed.items.filter((item) => category === "Todas" || category === item.category);
  return <section aria-label="Notificaciones" className="max-w-3xl space-y-4 text-foreground">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Categoría" className="flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
          {categories.filter((item) => !feed.reception || item !== "Visitas").map((item) => <button key={item} type="button" aria-pressed={category === item}
            onClick={() => setCategory(item)} className={"rounded-lg px-3 py-1.5 text-xs font-semibold " +
              (category === item ? "bg-brand-action text-white" : "text-muted-foreground hover:bg-secondary")}>{item}</button>)}
        </div>
        <span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-brand-text">{feed.unread} sin leer</span>
      </div>
      <button type="button" disabled={!feed.unread} onClick={() => feed.markRead(feed.items.map((item) => item.key))}
        className="text-sm font-semibold text-brand-text disabled:opacity-50">Marcar todas como leídas</button>
    </div>
    <RemoteState loading={feed.loading} error={feed.error} reload={feed.refresh} />
    {!feed.loading && !feed.error && !visible.length && <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
      No hay notificaciones en esta categoría.
    </p>}
    <ul className="space-y-3">
      {visible.map((item) => {
        const unread = !feed.read.has(item.key);
        const reportMonth = item.reportMonth;
        const [icon, tone] = styles[item.category];
        return <li key={item.key} className={"relative flex items-start gap-4 rounded-2xl border bg-card px-4 py-4 " + (unread ? "border-brand-action" : "border-border")}>
          <span aria-hidden="true" className={"grid size-11 shrink-0 place-items-center rounded-xl " + tone}>
            <span className="material-symbols-outlined text-[20px]">{icon}</span>
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="text-sm font-bold">{item.title}</h3>
            <p className="text-sm text-muted-foreground">{item.message}</p>
            {(item.branchName || item.actorBranchName) && <p className="text-xs text-muted-foreground">
              {item.branchName && <>Sucursal · <strong>{item.branchName}</strong></>}
              {item.actorBranchName && item.actorBranchName !== item.branchName && <>
                {item.branchName && "  |  "}Sede del usuario · <strong>{item.actorBranchName}</strong>
              </>}
            </p>}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className={"rounded-full px-2 py-0.5 text-xs font-semibold " + tone}>{item.category}</span>
              {item.visitId !== undefined && <button type="button" className="rounded-full bg-brand-action px-2.5 py-0.5 text-xs font-semibold text-white"
                onClick={() => { feed.markRead([item.key]); onVisit(item.visitId!); }}>Revisar</button>}
              {reportMonth && <button type="button" className={button}
                onClick={() => { feed.markRead([item.key]); onReports(reportMonth, item.reportPending === true); }}>{item.reportPending ? "Generar reporte" : "Ver reportes"}</button>}
              {unread && <button type="button" className="text-xs font-semibold text-brand-text"
                onClick={() => feed.markRead([item.key])}>Marcar como leída</button>}
            </div>
          </div>
          <div className="text-right">
            <time dateTime={item.occurredAt} title={formatDate(item.occurredAt)} className="text-xs text-muted-foreground">{timeLabel(item.occurredAt)}</time>
            {unread && <span className="ml-auto mt-1 block size-2 rounded-full bg-brand-action"><span className="sr-only">Sin leer</span></span>}
          </div>
        </li>;
      })}
    </ul>
  </section>;
}
