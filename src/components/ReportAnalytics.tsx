import { useState } from "react";
import { LineChart } from "./Charts";
import { control, Field, panel, RemoteState, statuses, useResource, type ScreenProps } from "./liveRecords";

interface Totals {
  total_visits: number;
  active_visits: number;
  completed_visits: number;
  unique_visitors: number;
}

interface Distribution {
  items: { code: string; label: string; total: number }[];
}

const monthNames = new Intl.DateTimeFormat("es-DO", { month: "short", timeZone: "UTC" });
const counts = new Intl.NumberFormat("es-DO");
const localMonth = () => new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", timeZone: "America/Santo_Domingo",
}).format(new Date());
const monthKey = (date: Date) => date.toISOString().slice(0, 7);

export default function ReportAnalytics({ token, onUnauthorized }: Pick<ScreenProps, "token" | "onUnauthorized">) {
  const [month, setMonth] = useState(localMonth);
  const [year, monthNumber] = month.split("-").map(Number);
  const monthStart = (offset: number) => new Date(Date.UTC(year, monthNumber - 1 + offset, 1, 4));
  const dateTo = monthStart(1).toISOString();
  const query = (offset: number) => new URLSearchParams({
    date_from: monthStart(offset).toISOString(), date_to: dateTo,
  });
  const summary = useResource<Totals>("/dashboard/summary?" + query(0), token, onUnauthorized);
  const history = useResource<{ items: { date: string; total: number }[] }>(
    "/dashboard/visits-by-day?" + new URLSearchParams({ date_from: monthKey(monthStart(-5)) + "-01T00:00:00Z", date_to: monthKey(monthStart(1)) + "-01T00:00:00Z" }), token, onUnauthorized);
  const reasons = useResource<Distribution>("/dashboard/visits-by-reason?" + query(0), token, onUnauthorized);
  const states = useResource<Distribution>("/dashboard/visits-by-status?" + query(0), token, onUnauthorized);
  const monthlyTotals = new Map<string, number>();
  for (const day of history.data?.items ?? []) {
    const key = day.date.slice(0, 7);
    monthlyTotals.set(key, (monthlyTotals.get(key) ?? 0) + day.total);
  }
  const chart = Array.from({ length: 6 }, (_, index) => {
    const date = monthStart(index - 5);
    return { label: monthNames.format(date), value: monthlyTotals.get(monthKey(date)) ?? 0 };
  });
  const metrics = [
    ["Total de visitas", summary.data?.total_visits],
    ["Visitas activas", summary.data?.active_visits],
    ["Visitas completadas", summary.data?.completed_visits],
    ["Visitantes únicos", summary.data?.unique_visitors],
  ] as const;

  return <section className="space-y-4" aria-label="Gráficas y análisis">
    <div className="flex justify-end">
      <Field label="Mes del reporte"><input type="month" className={control} value={month}
        min="2000-01" max={localMonth()} onChange={(event) => {
          if (/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(event.target.value) && event.target.validity.valid)
            setMonth(event.target.value);
        }} /></Field>
    </div>
    <RemoteState {...summary} />
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {metrics.map(([label, value]) => <article key={label} className={panel}>
        <p className="text-sm font-semibold text-muted-foreground">{label}</p>
        <p className="text-2xl font-extrabold">{value === undefined ? "—" : counts.format(value)}</p>
      </article>)}
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <article className={panel}>
        <h2 className="font-bold">Tendencia mensual de entradas (UTC)</h2>
        <RemoteState {...history} />
        {history.data && <figure aria-label={chart.map((point) => point.label + ": " + point.value).join(", ")}>
          <LineChart data={chart} fill />
          {chart.every((point) => point.value === 0) &&
            <figcaption className="text-sm text-muted-foreground">Sin visitas en los últimos seis meses del período.</figcaption>}
        </figure>}
      </article>
      <DistributionCard title="Visitas por motivo" resource={reasons} />
    </div>
    <DistributionCard title="Visitas por estado" resource={states} useStatusLabels />
  </section>;
}

function DistributionCard({ title, resource, useStatusLabels }: {
  title: string;
  resource: ReturnType<typeof useResource<Distribution>>;
  useStatusLabels?: boolean;
}) {
  const items = [...(resource.data?.items ?? [])].sort((left, right) => right.total - left.total);
  const max = Math.max(1, ...items.map((item) => item.total));
  return <article className={panel}>
    <h2 className="font-bold">{title}</h2>
    <RemoteState {...resource} />
    {resource.data && (items.length ? <ul className="space-y-3">
      {items.map((item) => <li key={item.code} className="grid grid-cols-[minmax(7rem,1fr)_2fr_auto] items-center gap-3 text-sm">
        <span className="text-muted-foreground">{useStatusLabels ? statuses[item.code] ?? item.label : item.label}</span>
        <div className="h-2.5 rounded-full bg-secondary" aria-hidden="true">
          <div className="h-full rounded-full bg-brand-action" style={{ width: (item.total / max * 100) + "%" }} />
        </div>
        <span className="tabular-nums">{counts.format(item.total)}</span>
      </li>)}
    </ul> : <p className="flex min-h-36 items-center justify-center rounded-xl bg-surface-raised px-4 text-sm text-muted-foreground">Sin visitas en el mes seleccionado.</p>)}
  </article>;
}
