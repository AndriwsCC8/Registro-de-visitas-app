import { api } from "../api";
import { formatDate, statuses, type CatalogItem, type Visit, type Page } from "./liveRecords";

export type ReportFormat = "pdf" | "xlsx";
export interface SavedReport {
  id: string;
  scope: string;
  month: string;
  title: string;
  created: string;
  format: ReportFormat;
  blob: Blob;
}

export const currentMonth = () => new Intl.DateTimeFormat("sv-SE", {
  year: "numeric", month: "2-digit", timeZone: "America/Santo_Domingo",
}).format(new Date());
export function monthAt(key: string, offset: number) {
  const date = new Date(key + "-01T04:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}
const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
export function monthLabel(month: string, withYear = false) {
  const [year, index] = month.split("-");
  return monthNames[Number(index) - 1] + (withYear ? " " + year : "");
}

type ReportVisit = Pick<Visit, "id" | "reason" | "entry_at" | "exit_at" | "status"> & { branch: CatalogItem };

export async function makeReport(scope: string, month: string, format: ReportFormat, token: string, signal: AbortSignal): Promise<SavedReport> {
  const title = "Reporte de visitas - " + monthLabel(month, true);
  const rows = [["ID", "Sucursal", "Motivo", "Entrada (RD)", "Salida (RD)", "Estado"]];
  const query = new URLSearchParams({
    date_from: month + "-01T04:00:00Z", date_to: monthAt(month, 1) + "-01T04:00:00Z", page_size: "100",
  });
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page++) {
    query.set("page", String(page));
    const response = await api<Page<ReportVisit> & { total_pages: number }>("/reports/visits?" + query, { signal }, token);
    totalPages = response.total_pages;
    for (const visit of response.items) {
      rows.push([String(visit.id), visit.branch.name, visit.reason.name, formatDate(visit.entry_at),
        visit.exit_at ? formatDate(visit.exit_at) : "", statuses[visit.status] ?? visit.status]);
    }
  }
  const blob = await (format === "pdf" ? createPdf(title, rows) : createWorkbook(rows));
  signal.throwIfAborted();
  return { id: crypto.randomUUID(), scope, month, title, created: new Date().toISOString(), format, blob };
}

async function createWorkbook(rows: string[][]) {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  return writeExcelFile(rows.map((row, index) => row.map((value) => ({
    type: String, value, ...(index === 0 ? { fontWeight: "bold" as const } : {}),
  })))).toBlob();
}

async function createPdf(title: string, [headers, ...rows]: string[][]) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "landscape" });
  const widths = [24, 59, 55, 47, 47, 37];
  const lineHeight = 4.5;
  let y = 28;
  function header() {
    pdf.setFont("helvetica", "bold").setFontSize(15).text(title, 14, 16);
    pdf.setFontSize(9).setFillColor(233, 247, 240).rect(14, 23, 269, 9, "F");
    let x = 14;
    headers.forEach((label, index) => { pdf.text(label, x + 2, 29); x += widths[index]; });
    pdf.setFont("helvetica", "normal");
    y = 38;
  }
  header();
  if (!rows.length) pdf.text("Sin visitas en el mes seleccionado.", 16, y);
  for (const row of rows) {
    const cells = row.map((value, index) => pdf.splitTextToSize(value, widths[index] - 4) as string[]);
    const height = Math.max(...cells.map((cell) => cell.length)) * lineHeight + 4;
    if (y + height > 198) { pdf.addPage(); header(); }
    let x = 14;
    cells.forEach((cell, index) => { pdf.text(cell, x + 2, y); x += widths[index]; });
    pdf.setDrawColor(225, 233, 240).line(14, y + height - 6, 283, y + height - 6);
    y += height;
  }
  return pdf.output("blob");
}

function openHistory() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("senasa-visit-reports", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("reports", { keyPath: "id" }).createIndex("scope", "scope");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Report history is blocked"));
  });
}

export async function readReports(scope: string) {
  const db = await openHistory();
  try {
    return await new Promise<SavedReport[]>((resolve, reject) => {
      const request = db.transaction("reports").objectStore("reports").index("scope").getAll(scope);
      request.onsuccess = () => resolve((request.result as SavedReport[]).sort((a, b) => b.created.localeCompare(a.created)));
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function saveReport(report: SavedReport) {
  const db = await openHistory();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("reports", "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      transaction.objectStore("reports").add(report);
    });
  } finally {
    db.close();
  }
}

function filename(report: SavedReport) {
  return "Visitas-" + report.month + "." + report.format;
}

export function downloadReport(report: SavedReport) {
  const url = URL.createObjectURL(report.blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename(report);
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function sharePayload(report: SavedReport): ShareData {
  return { title: report.title, files: [new File([report.blob], filename(report), { type: report.blob.type })] };
}
