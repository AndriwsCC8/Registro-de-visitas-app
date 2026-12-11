import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, ApiError, apiMessage, loadSession, type Session } from "./api";
import { readTabSession, sessionDeadline, tokenExpiry, writeTabSession } from "./tabSession";
import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import Login from "./components/Login";
import LiveOverview from "./components/LiveOverview";
import LiveVisits from "./components/LiveVisits";
import LiveVisitors from "./components/LiveVisitors";
import LiveUsers from "./components/LiveUsers";
import Reports from "./components/Reports";
import ReportAudit from "./components/ReportAudit";
import LiveReceptions from "./components/LiveReceptions";
import LiveConfiguration from "./components/LiveConfiguration";
import Notifications from "./components/Notifications";
import { useNotifications } from "./components/useNotifications";

export type View = "dashboard" | "visits" | "visitors" | "reports" | "audit" | "users" | "config" | "notifications" | "recepciones";

export interface AppUser {
  name: string;
  role: string;
  branch: string;
  permissions: string[];
}

const roleLabels: Readonly<Partial<Record<string, string>>> = {
  SUPER_ADMIN: "Superadministrador",
  ADMIN: "Administrador",
  RECEPTIONIST: "Recepcionista",
  SECURITY: "Seguridad",
  SUPERVISOR: "Supervisor",
  AUDITOR: "Auditor",
  USER: "Usuario",
};

const themeKey = "senasa-visits-theme";

export default function App() {
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem(themeKey) === "dark"; }
    catch { return false; }
  });

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try { localStorage.setItem(themeKey, dark ? "dark" : "light"); }
    catch { /* The theme still works for this tab. */ }
  }, [dark]);

  const theme = { dark, onToggle: () => setDark((value) => !value) };
  const [savedSession] = useState(readTabSession);
  const [restoring, setRestoring] = useState(savedSession !== null);
  const lastActivity = useRef(savedSession?.lastActivity ?? 0);
  const [view, setView] = useState<View>(() => (savedSession?.view as View | undefined) ?? "dashboard");
  const [reviewVisitId, setReviewVisitId] = useState<number>();
  const [reportTarget, setReportTarget] = useState<{ month: string; generate: boolean }>();

  function navigate(next: View) {
    setReviewVisitId(undefined);
    setReportTarget(undefined);
    setView(next);
  }
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [userConfirmationShown, setUserConfirmationShown] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [restoreError, setRestoreError] = useState("");
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const signOut = useCallback(() => {
    lastActivity.current = 0;
    writeTabSession(null);
    setRestoring(false);
    setRestoreError("");
    setSession(null);
    setReviewVisitId(undefined);
    setReportTarget(undefined);
    setView("dashboard");
  }, []);

  useEffect(() => {
    if (!restoring || !savedSession) return;
    if (Date.now() >= sessionDeadline(savedSession.token, savedSession.lastActivity, savedSession.idleMinutes)) {
      signOut();
      return;
    }
    const controller = new AbortController();
    loadSession(savedSession.token, controller.signal).then((restored) => {
      if (controller.signal.aborted || lastActivity.current === 0) return;
      if (Date.now() >= sessionDeadline(restored.token, savedSession.lastActivity, restored.idleSessionMinutes)) {
        signOut();
        return;
      }
      setSession(restored);
      setRestoring(false);
    }).catch((error: unknown) => {
      if (controller.signal.aborted || lastActivity.current === 0) return;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) signOut();
      else setRestoreError(apiMessage(error));
    });
    return () => controller.abort();
  }, [restoring, savedSession, restoreAttempt, signOut]);

  const idleMinutes = session?.idleSessionMinutes;
  const accessToken = session?.token;
  useEffect(() => {
    if (!accessToken || idleMinutes === undefined) return;
    let timer: number | undefined;
    let renewing = false;
    let retryAt = 0;
    const controller = new AbortController();
    const expiry = tokenExpiry(accessToken);
    const renewalAt = expiry - Math.min(120_000, (expiry - Date.now()) / 2);

    async function renew() {
      renewing = true;
      try {
        const result = await api<{ access_token: string }>("/auth/renew",
          { method: "POST", signal: controller.signal }, accessToken);
        if (controller.signal.aborted || lastActivity.current === 0) return;
        if (Date.now() >= lastActivity.current + idleMinutes! * 60_000) {
          signOut();
          return;
        }
        writeTabSession({ token: result.access_token, lastActivity: lastActivity.current, idleMinutes: idleMinutes!, view });
        setSession((current) => current && current.token === accessToken ? { ...current, token: result.access_token } : current);
      } catch (error) {
        if (controller.signal.aborted || lastActivity.current === 0) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          signOut();
          return;
        }
        renewing = false;
        retryAt = Date.now() + 5_000;
        check();
      }
    }

    function check() {
      window.clearTimeout(timer);
      const now = Date.now();
      const deadline = sessionDeadline(accessToken!, lastActivity.current, idleMinutes!);
      if (now >= deadline) {
        signOut();
        return;
      }
      const nextRenewal = Math.max(renewalAt, retryAt);
      if (!renewing && now >= nextRenewal) void renew();
      timer = window.setTimeout(check, (renewing ? deadline : Math.min(deadline, nextRenewal)) - now);
    }

    function activity(event: Event) {
      if (!event.isTrusted) return;
      if (event instanceof KeyboardEvent &&
        (event.key === "F5" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "r"))) return;
      const now = Date.now();
      if (now >= sessionDeadline(accessToken!, lastActivity.current, idleMinutes!)) { signOut(); return; }
      lastActivity.current = now;
      writeTabSession({ token: accessToken!, lastActivity: now, idleMinutes: idleMinutes!, view });
      check();
    }

    if (Date.now() >= sessionDeadline(accessToken, lastActivity.current, idleMinutes)) {
      signOut();
      return;
    }
    writeTabSession({ token: accessToken, lastActivity: lastActivity.current, idleMinutes, view });
    check();
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((event) => window.addEventListener(event, activity, { passive: true }));
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, activity));
      document.removeEventListener("visibilitychange", check);
    };
  }, [accessToken, idleMinutes, signOut, view]);

  const notifications = useNotifications(session, signOut);
  if (restoring) return <main className="grid min-h-full place-items-center bg-background p-6 text-foreground">
    {restoreError ? <div className="space-y-3 text-center">
      <p role="alert">{restoreError}</p>
      <div className="flex justify-center gap-4 text-sm font-semibold text-brand-text">
        <button type="button" onClick={() => { setRestoreError(""); setRestoreAttempt((value) => value + 1); }}>Reintentar</button>
        <button type="button" onClick={signOut}>Volver al inicio de sesión</button>
      </div>
    </div> : <p role="status">Restaurando sesión…</p>}
  </main>;
  if (!session) return <Login theme={theme} onLogin={(next) => {
    lastActivity.current = Date.now();
    writeTabSession({ token: next.token, lastActivity: lastActivity.current, idleMinutes: next.idleSessionMinutes, view: "dashboard" });
    setSession(next);
  }} />;

  const { identity, permissions, token } = session;
  const user: AppUser = {
    name: [identity.first_name, identity.last_name].filter(Boolean).join(" "),
    role: (identity.role && roleLabels[identity.role]) || "Usuario",
    branch: identity.branch?.name ?? "Sin sucursal",
    permissions,
  };

  const allowedViews: View[] = [];
  const canSeeReports = permissions.includes("VIEW_REPORTS") || permissions.includes("VIEW_GLOBAL_REPORTS");
  if (canSeeReports || permissions.includes("VIEW_DASHBOARD")) allowedViews.push("dashboard");
  if (canSeeReports) allowedViews.push("reports");
  if (identity.role === "SUPER_ADMIN" && permissions.includes("VIEW_AUDIT_LOGS")) allowedViews.push("audit");
  if (permissions.includes("VIEW_VISITS") || permissions.includes("CREATE_VISIT")) allowedViews.push("visits");
  if (permissions.includes("VIEW_VISITORS") || permissions.includes("CREATE_VISITOR")) allowedViews.push("visitors");
  if (["MANAGE_USERS", "ASSIGN_USER_BRANCH", "MOVE_USER_BRANCH"].some((code) => permissions.includes(code))) allowedViews.push("users");
  if (identity.role === "SUPER_ADMIN" && permissions.includes("VIEW_GLOBAL_REPORTS") && permissions.includes("MANAGE_BRANCHES")) allowedViews.push("recepciones");
  if (identity.branch && (identity.role === "ADMIN" || identity.role === "SUPER_ADMIN")) allowedViews.push("config");
  if (notifications.enabled) allowedViews.push("notifications");
  const currentView = allowedViews.includes(view) ? view : allowedViews[0];

  return (
    <div className="flex h-full bg-background overflow-hidden">
      <Sidebar view={currentView ?? "dashboard"} setView={navigate} unreadNotifications={notifications.unread} open={sidebarOpen} allowedViews={allowedViews} user={user} />
      <div inert={currentView === "users" && userConfirmationShown} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <Header view={currentView ?? "dashboard"} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} user={user} onLogout={signOut} theme={theme}
          unreadNotifications={notifications.unread} onNotifications={allowedViews.includes("notifications") ? () => navigate("notifications") : undefined} />
        <main key={currentView} className="module-content min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-6">
          {currentView === "dashboard" && <LiveOverview token={token} permissions={permissions} onUnauthorized={signOut} onViewVisits={() => setView("visits")} />}
          {currentView === "visits" && <LiveVisits token={token} permissions={permissions} onUnauthorized={signOut} branchCode={identity.branch?.code} reviewVisitId={reviewVisitId} onReviewHandled={() => setReviewVisitId(undefined)} />}
          {currentView === "visitors" && <LiveVisitors token={token} permissions={permissions} onUnauthorized={signOut} role={identity.role} />}
          {currentView === "users" && <LiveUsers token={token} permissions={permissions} onUnauthorized={signOut} currentUserId={identity.id} currentRole={identity.role} currentBranchId={identity.branch?.id} onConfirmationVisibilityChange={setUserConfirmationShown} />}
          {currentView === "reports" && <Reports token={token} onUnauthorized={signOut} initialTab={reportTarget ? "generated" : "analytics"} initialMonth={reportTarget?.month}
            startGeneration={reportTarget?.generate} onReportSaved={notifications.refresh}
            reportScope={[identity.id, permissions.includes("VIEW_GLOBAL_REPORTS") ? "global" : identity.branch?.id].join(":")} />}
          {currentView === "notifications" && <Notifications feed={notifications}
            onVisit={(id) => { setReviewVisitId(id); setView("visits"); }}
            onReports={(month, generate) => { setReportTarget({ month, generate }); setView("reports"); }} />}
          {currentView === "audit" && <ReportAudit token={token} onUnauthorized={signOut} />}
          {currentView === "recepciones" && <LiveReceptions token={token} permissions={permissions} onUnauthorized={signOut} />}
          {currentView === "config" && <LiveConfiguration token={token} permissions={permissions} onUnauthorized={signOut}
            onIdleMinutesChanged={(minutes) => {
              if (lastActivity.current === 0) return;
              lastActivity.current = Date.now();
              const saved = readTabSession();
              if (saved) writeTabSession({ ...saved, lastActivity: lastActivity.current, idleMinutes: minutes });
              setSession((current) => current && { ...current, idleSessionMinutes: minutes });
            }} />}
          {!currentView && (
            <p className="rounded-2xl border border-border bg-card p-5 text-muted-foreground">
              Tu cuenta no tiene acceso a los módulos conectados.
            </p>
          )}
        </main>
      </div>
    </div>
  );
}
