import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError, apiMessage } from "../api";
import ReportAnalytics from "./ReportAnalytics";
import RecordDialog from "./RecordDialog";
import { button, control, formatDate, primary, type ScreenProps } from "./liveRecords";
import { currentMonth, downloadReport, makeReport, monthAt, monthLabel, readReports, saveReport, sharePayload,
  type ReportFormat, type SavedReport } from "./reportFiles";

const tabs = [["analytics", "Gráficas y Análisis"], ["generated", "Reportes Generados"]] as const;
const action = primary.replace("bg-brand-strong", "bg-brand-action") + " inline-flex items-center justify-center gap-2";

function Icon({ name }: { name: string }) {
  return <span className="material-symbols-outlined text-[17px]" aria-hidden="true">{name}</span>;
}

export default function Reports({ token, onUnauthorized, reportScope, initialTab = "analytics", initialMonth, startGeneration, onReportSaved }: Pick<ScreenProps, "token" | "onUnauthorized"> & { reportScope: string; initialTab?: (typeof tabs)[number][0]; initialMonth?: string; startGeneration?: boolean; onReportSaved: () => void }) {
  const [tab, setTab] = useState<(typeof tabs)[number][0]>(initialTab);
  const [month, setMonth] = useState(() => initialMonth ?? currentMonth());
  const [reports, setReports] = useState<SavedReport[] | null>(null);
  const [mode, setMode] = useState<"export" | "generate" | null>(startGeneration ? "generate" : null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const request = useRef<AbortController | null>(null);
  const months = Array.from({ length: 24 }, (_, index) => monthAt(currentMonth(), -index));

  useEffect(() => {
    let active = true;
    readReports(reportScope).then((items) => {
      if (active) setReports(items);
    }).catch(() => {
      if (active) {
        setReports([]);
        setHistoryError("No se pudo abrir el historial en este navegador.");
      }
    });
    return () => { active = false; request.current?.abort(); };
  }, [reportScope]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current || !mode || reports === null) return;
    const format = new FormData(event.currentTarget).get("format") === "pdf" ? "pdf" : "xlsx";
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError("");
    try {
      const report = await makeReport(reportScope, month, format, token, controller.signal);
      try {
        await saveReport(report);
      } catch {
        setError("No se pudo guardar el reporte en el historial de este navegador.");
        return;
      }
      if (controller.signal.aborted) return;
      setReports((items) => [report, ...(items ?? [])]);
      setHistoryError("");
      setMonth(report.month);
      setTab("generated");
      onReportSaved();
      if (mode === "export") downloadReport(report);
      setMode(null);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onUnauthorized();
      else setError(failure instanceof ApiError ? apiMessage(failure) : "No se pudo generar el archivo. Intenta de nuevo.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  const open = (nextMode: "export" | "generate") => { setError(""); setMode(nextMode); };
  const close = () => { if (!pending) setMode(null); };
  const visibleReports = reports?.filter((report) => report.month === month) ?? [];

  return <div className="space-y-5 text-foreground">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Vistas de reportería" className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
        {tabs.map(([value, label]) => <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}
          className={tab === value ? action : "rounded-lg px-4 py-2 text-sm font-semibold text-muted-foreground"}>
          {label}
        </button>)}
      </nav>
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Mes del reporte" className="rounded-xl border border-border bg-background px-3 py-2 text-sm"
          value={month} onChange={(event) => setMonth(event.target.value)}>
          {months.map((key) => <option key={key} value={key}>{monthLabel(key, true)}</option>)}
        </select>
        <button type="button" disabled={reports === null} onClick={() => open("export")} className={action}><Icon name="download" />Exportar</button>
      </div>
    </div>
    {tab === "analytics" ? <ReportAnalytics token={token} onUnauthorized={onUnauthorized} month={month} />
      : <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="font-semibold">Reportes Disponibles</h2>
            <p className="text-xs text-muted-foreground">Historial guardado en este navegador.</p>
          </div>
          <button type="button" disabled={reports === null} onClick={() => open("generate")} className={action}>
            <Icon name="add" />Generar Reporte
          </button>
        </div>
        {historyError && <p role="alert" className="px-5 py-3 text-sm text-danger-text">{historyError}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-surface-raised text-xs text-muted-foreground"><tr>
              {["Nombre", "Tipo", "Tamaño", "Fecha", "Estado", "Acción"].map((label) =>
                <th key={label} scope="col" className="px-5 py-3 font-semibold">{label}</th>)}
            </tr></thead>
            <tbody>
              {visibleReports.map((report) => <ReportRow key={report.id} report={report} />)}
              {!visibleReports.length && <tr><td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                {reports === null ? "Cargando reportes…" : "Sin reportes generados para " + monthLabel(month, true) + "."}
              </td></tr>}
            </tbody>
          </table>
        </div>
      </section>}
    {mode && <RecordDialog title={mode === "generate" ? "Generar Reporte" : "Exportar Reporte"} onClose={close}>
      <form className="space-y-4" onSubmit={submit}>
        <p className="text-sm text-muted-foreground">Período de visitas · {monthLabel(month, true)}</p>
        <label className="block space-y-1 text-sm">
          <span>Formato</span>
          <select className={control} name="format" defaultValue={"pdf" satisfies ReportFormat} disabled={pending}>
            <option value="pdf">PDF</option><option value="xlsx">Excel (.xlsx)</option>
          </select>
        </label>
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={button} disabled={pending} onClick={close}>Cancelar</button>
          <button className={action} disabled={pending || reports === null}>{pending ? "Preparando archivo…" : mode === "generate" ? "Generar" : "Descargar"}</button>
        </div>
      </form>
    </RecordDialog>}
  </div>;
}

function ReportRow({ report }: { report: SavedReport }) {
  const [shareError, setShareError] = useState(false);
  const pdf = report.format === "pdf";
  const canShare = navigator.canShare?.(sharePayload(report));
  async function share() {
    setShareError(false);
    try { await navigator.share(sharePayload(report)); }
    catch (failure) { if (!(failure instanceof DOMException && failure.name === "AbortError")) setShareError(true); }
  }
  return <tr className="border-t border-line-soft hover:bg-surface-raised">
    <th scope="row" className="px-5 py-4 font-medium">
      <span className="inline-flex items-center gap-2">
        <span className={pdf ? "text-danger-text" : "text-brand-text"}><Icon name={pdf ? "picture_as_pdf" : "table_chart"} /></span>{report.title}
      </span>
    </th>
    <td className="px-5 py-4"><span className={"rounded px-2 py-0.5 text-xs font-semibold " + (pdf ? "bg-danger-soft text-danger-text" : "bg-success-soft text-brand-text")}>{pdf ? "PDF" : "Excel"}</span></td>
    <td className="whitespace-nowrap px-5 py-4 text-muted-foreground">{new Intl.NumberFormat("es-DO", { maximumFractionDigits: 1 }).format(report.blob.size / 1024)} KB</td>
    <td className="whitespace-nowrap px-5 py-4 text-muted-foreground">{formatDate(report.created)}</td>
    <td className="px-5 py-4"><span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-brand-text">Disponible</span></td>
    <td className="px-5 py-4">
      <div className="flex items-center gap-3">
        <button type="button" className="text-brand-text" aria-label={"Descargar " + report.title} onClick={() => downloadReport(report)}><Icon name="download" /></button>
        {canShare && <button type="button" className="text-muted-foreground" aria-label={"Compartir " + report.title} onClick={share}><Icon name="share" /></button>}
      </div>
      {shareError && <p role="alert" className="text-xs text-danger-text">No se pudo compartir.</p>}
    </td>
  </tr>;
}
