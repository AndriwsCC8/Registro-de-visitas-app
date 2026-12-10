import { useEffect, useState } from "react";
import { api, ApiError, apiMessage, type Session } from "../api";
import { currentMonth, monthAt, monthLabel, readReports } from "./reportFiles";

interface ServerEvent { key: string; kind: string; occurred_at: string; visit_id: number | null; subject: string | null; actor_name: string | null; branch_id: number | null; branch_name: string | null; actor_branch_name: string | null }

export const categories = ["Todas", "Visitas", "Alertas", "Sistema", "Reportes"] as const;
export type Category = (typeof categories)[number];
export interface NotificationItem {
  key: string;
  category: Exclude<Category, "Todas">;
  title: string;
  message: string;
  occurredAt: string;
  visitId?: number;
  branchName?: string;
  actorBranchName?: string;
  reportMonth?: string;
  reportPending?: boolean;
}

function toNotification(event: ServerEvent, currentBranch?: number): NotificationItem {
  const subject = event.subject || "El visitante";
  const actor = event.actor_name;
  const contents: Record<string, [NotificationItem["category"], string, string]> = {
    OVERDUE: ["Alertas", "Tiempo de visita vencido", subject + " superó el tiempo previsto y su visita sigue activa."],
    ENTRY: ["Visitas", "Entrada registrada", actor ? actor + " registró la entrada de " + subject + "." : "Se registró la entrada de " + subject + "."],
    EXIT: ["Visitas", "Salida registrada", (actor ? actor + " registró la salida de " : "Se registró la salida de ") + subject + "."],
    CANCELLED: ["Visitas", "Visita cancelada", (actor ? actor + " canceló la visita de " : "Se canceló la visita de ") + subject + "."],
    BLOCKED_VISITOR_ENTRY: ["Alertas", "Intento de acceso bloqueado", actor ? actor + " intentó registrar la entrada de un visitante inactivo." : "Se intentó registrar la entrada de un visitante inactivo."],
    CHANGE_USER_ROLE: ["Sistema", "Rol de usuario actualizado", (actor ? actor + " cambió el rol de " : "Se cambió el rol de ") + (event.subject || "una cuenta") + "."],
    ASSIGN_USER_BRANCH: ["Sistema", "Usuario asignado a una sucursal", (actor ? actor + " asignó a " : "Se asignó a ") + (event.subject || "un usuario") + " a la sucursal indicada."],
    MOVE_USER_BRANCH: ["Sistema", "Usuario trasladado de sucursal", (actor ? actor + " trasladó a " : "Se trasladó a ") + (event.subject || "un usuario") + " a la sucursal indicada."],
    CREATE_USER: ["Sistema", "Nuevo usuario registrado", (actor ? actor + " creó " : "Se creó ") + (event.subject ? "la cuenta " + event.subject + "." : "una cuenta en la sucursal.")],
    UPDATE_BRANCH_CONFIGURATION: ["Sistema", "Configuración actualizada", actor ? actor + " modificó la configuración de esta sucursal." : "Se modificó la configuración de esta sucursal."],
  };
  const [category, title, message] = contents[event.kind] ?? ["Sistema", "Actividad del sistema", ""];
  return {
    key: event.key, category, title, message, occurredAt: event.occurred_at,
    visitId: event.branch_id === currentBranch ? event.visit_id ?? undefined : undefined,
    branchName: event.branch_name ?? undefined,
    actorBranchName: event.actor_branch_name ?? undefined,
  };
}

export function useNotifications(session: Session | null, onUnauthorized: () => void) {
  const role = session?.identity.role;
  const enabled = role === "ADMIN" || role === "SUPER_ADMIN" || role === "RECEPTIONIST";
  const token = enabled ? session?.token : undefined;
  const actor = session ? session.identity.first_name + " " + session.identity.last_name : "";
  const account = session?.identity.id;
  const branch = session?.identity.branch?.id;
  const globalReports = session?.permissions.includes("VIEW_GLOBAL_REPORTS");
  const canReport = globalReports || session?.permissions.includes("VIEW_REPORTS");
  const reportScope = account && canReport ? [account, globalReports ? "global" : branch].join(":") : undefined;
  const storageKey = account ? "senasa-notifications-read:" + account + ":" + (branch ?? "none") : "";
  const [events, setEvents] = useState<{ scope: string; items: NotificationItem[]; error?: string }>();
  const [readState, setReadState] = useState<{ scope: string; keys: string[] }>();
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!storageKey) return;
    let keys: string[] = [];
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(stored)) keys = stored.filter((item): item is string => typeof item === "string");
    } catch { /* The feed still works for this tab. */ }
    setReadState({ scope: storageKey, keys });
  }, [storageKey]);

  useEffect(() => {
    if (!token || !storageKey) return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const [server, reports] = await Promise.allSettled([
          api<ServerEvent[]>("/notifications", { signal: controller.signal }, token),
          reportScope ? readReports(reportScope) : Promise.resolve([]),
        ]);
        if (controller.signal.aborted) return;
        if (server.status === "rejected" && server.reason instanceof ApiError && server.reason.status === 401) {
          onUnauthorized();
          return;
        }
        const items = server.status === "fulfilled" ? server.value.map((event) => toNotification(event, branch)) : [];
        if (reportScope && reports.status === "fulfilled") {
          const thisMonth = currentMonth();
          const closedMonth = monthAt(thisMonth, -1);
          if (!reports.value.some((report) => report.month === closedMonth)) {
            items.push({
              key: "monthly-report-ready:" + reportScope + ":" + closedMonth,
              category: "Reportes", title: "Reporte mensual listo para generar",
              message: "Cerró el período de " + monthLabel(closedMonth, true) + ". Elige PDF o Excel para generar el reporte.",
              occurredAt: thisMonth + "-01T04:00:00Z", reportMonth: closedMonth, reportPending: true,
            });
          }
          items.push(...reports.value.map((report): NotificationItem => ({
            key: "report:" + report.id, category: "Reportes", title: "Reporte generado", occurredAt: report.created,
            reportMonth: report.month, message: actor + " generó " + report.title + " · " + (report.format === "pdf" ? "PDF" : "Excel"),
          })));
        }
        items.sort((left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt));
        setEvents({ scope: storageKey, items, error: server.status === "rejected" ? apiMessage(server.reason) : undefined });
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [token, storageKey, reportScope, actor, branch, onUnauthorized, reload]);

  const current = events?.scope === storageKey ? events : undefined;
  const read = new Set(readState?.scope === storageKey ? readState.keys : []);
  const items = current?.items ?? [];
  function markRead(keys: string[]) {
    const updated = [...new Set([...read, ...keys])].slice(-2000);
    setReadState({ scope: storageKey, keys: updated });
    try { localStorage.setItem(storageKey, JSON.stringify(updated)); } catch { /* Keep the read state in memory. */ }
  }
  return { items, read, enabled, reception: role === "RECEPTIONIST", unread: items.filter((item) => !read.has(item.key)).length, markRead,
    loading: !!token && !current, error: current?.error, refresh: () => setReload((value) => value + 1) };
}
