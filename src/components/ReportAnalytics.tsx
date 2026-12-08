import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { panel, RemoteState, useResource, type ScreenProps } from "./liveRecords";
import { monthAt, monthLabel } from "./reportFiles";

interface Metrics { month: string; total: number; unique_visitors: number; average_minutes: number | null }
interface Analytics {
  months: Metrics[];
  departments: { code: string; label: string; total: number }[];
  hours: { hour: number; total: number }[];
}

const number = new Intl.NumberFormat("es-DO", { maximumFractionDigits: 1 });

function duration(value: number | null) {
  if (value === null) return "—";
  const minutes = Math.round(value);
  const hours = Math.floor(minutes / 60);
  return hours ? hours + "h " + minutes % 60 + "m" : minutes + "m";
}

export default function ReportAnalytics({ token, onUnauthorized, month }: Pick<ScreenProps, "token" | "onUnauthorized"> & { month: string }) {
  const resource = useResource<Analytics>("/reports/visits/analytics?month=" + month, token, onUnauthorized);
  const byMonth = new Map(resource.data?.months.map((item) => [item.month, item]));
  const previousMonth = monthAt(month, -1);
  const current = byMonth.get(month);
  const previous = byMonth.get(previousMonth);
  const days = (key: string) => new Date(monthAt(key, 1) + "-01T00:00:00Z").valueOf() / 86400000
    - new Date(key + "-01T00:00:00Z").valueOf() / 86400000;
  const metrics = [
    { label: "Total Visitas (" + monthLabel(month) + ")", now: current?.total ?? 0, before: previous?.total ?? 0 },
    { label: "Promedio Diario", now: (current?.total ?? 0) / days(month), before: (previous?.total ?? 0) / days(previousMonth) },
    { label: "Tiempo Prom. Visita", now: current?.average_minutes ?? null, before: previous?.average_minutes ?? null, duration: true },
    { label: "Visitantes Únicos", now: current?.unique_visitors ?? 0, before: previous?.unique_visitors ?? 0 },
  ];
  const trend = Array.from({ length: 6 }, (_, index) => {
    const key = monthAt(month, index - 5);
    return { label: monthLabel(key), total: byMonth.get(key)?.total ?? 0 };
  });
  const byHour = new Map(resource.data?.hours.map(({ hour, total }) => [hour, total]));
  const first = Math.min(7, ...byHour.keys());
  const last = Math.max(18, ...byHour.keys());
  const hours = Array.from({ length: last - first + 1 }, (_, index) => {
    const hour = first + index;
    return { label: (hour % 12 || 12) + (hour < 12 ? "am" : "pm"), total: byHour.get(hour) ?? 0 };
  });
  const departments = resource.data?.departments ?? [];
  const maximum = departments[0]?.total || 1;

  return <section className="space-y-4" aria-label="Gráficas y análisis">
    <RemoteState {...resource} />
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {metrics.map(({ label, now, before, duration: isDuration }) => {
        const format = (value: number | null) => isDuration ? duration(value) : number.format(value ?? 0);
        return <article key={label} className="rounded-2xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="my-1 text-2xl font-extrabold tabular-nums">{resource.data ? format(now) : "—"}</p>
          {resource.data && before !== null && <p className={"text-xs " + (now !== null && now > before ? "text-brand-text" : "text-muted-foreground")}>
            {now !== null && now !== before && <span aria-hidden="true">{now > before ? "↗ " : "↘ "}</span>}
            vs. {format(before)} en {monthLabel(previousMonth)}
          </p>}
        </article>;
      })}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <article className={panel + " min-w-0 p-5"}>
        <h2 className="text-sm font-semibold">Tendencia Mensual (Entradas)</h2>
        <ReportChart data={trend} filled showData={!!resource.data && trend.some((point) => point.total > 0)} />
      </article>
      <article className={panel + " min-w-0 p-5"}>
        <h2 className="text-sm font-semibold">Visitas por Departamento</h2>
        {departments.length ? <ul className="space-y-4 py-3">
          {departments.map((item) => <li key={item.code} className="grid grid-cols-[minmax(6rem,8rem)_1fr_auto] items-center gap-2 text-sm">
            <span className="break-words text-muted-foreground">{item.label}</span>
            <div className="h-3.5 rounded bg-secondary" aria-hidden="true">
              <div className="h-full rounded bg-brand-action" style={{ width: item.total / maximum * 100 + "%" }} />
            </div>
            <span className="tabular-nums">{number.format(item.total)}</span>
          </li>)}
        </ul> : <div className="grid min-h-52 place-items-center text-sm text-muted-foreground">
          {resource.data && "Sin visitas en el mes seleccionado."}
        </div>}
      </article>
    </div>
    <article className={panel + " min-w-0 p-5"}>
      <h2 className="text-sm font-semibold">Flujo de Visitas por Hora del Día</h2>
      <ReportChart data={hours} showData={!!resource.data && byHour.size > 0} />
    </article>
  </section>;
}

function ReportChart({ data, filled, showData }: {
  data: { label: string; total: number }[];
  filled?: boolean;
  showData: boolean;
}) {
  const Chart = filled ? AreaChart : LineChart;
  return <figure aria-label={data.map(({ label, total }) => label + " " + total).join(", ")}
    className={"min-w-0 " + (filled ? "h-60" : "h-72")}>
    <ResponsiveContainer width="100%" height="100%">
      <Chart data={data} margin={{ top: 12, left: 12, right: 16, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <YAxis hide domain={[0, (maximum: number) => Math.max(4, maximum)]} allowDecimals={false} />
        <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={8}
          tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} minTickGap={9} />
        {showData && <Tooltip contentStyle={{ background: "var(--card)", borderColor: "var(--line)", color: "var(--foreground)" }} />}
        <defs>
          <linearGradient id="report-month-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00A651" stopOpacity={0.22} />
            <stop offset="100%" stopColor="#00A651" stopOpacity={0} />
          </linearGradient>
        </defs>
        {filled
          ? <Area dataKey="total" name="Visitas" hide={!showData} isAnimationActive={false}
              stroke="#00A651" strokeWidth={3} fill="url(#report-month-fill)" dot={{ r: 4, fill: "#00A651", stroke: "var(--card)" }} />
          : <Line dataKey="total" name="Visitas" hide={!showData} isAnimationActive={false}
              stroke="#00A651" strokeWidth={4} dot={{ r: 5, fill: "#00A651", stroke: "var(--card)" }} />}
      </Chart>
    </ResponsiveContainer>
  </figure>;
}
