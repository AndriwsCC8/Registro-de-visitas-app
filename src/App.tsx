import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import type { Session } from "./api";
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
  const [view, setView] = useState<View>("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [userConfirmationShown, setUserConfirmationShown] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const signOut = useCallback(() => {
    setSession(null);
    setView("dashboard");
  }, []);

  const idleMinutes = session?.idleSessionMinutes;
  useEffect(() => {
    if (idleMinutes === undefined) return;
    const limit = idleMinutes * 60_000;
    let lastActivity = Date.now();
    let timer = window.setTimeout(check, limit);

    function check() {
      window.clearTimeout(timer);
      const remaining = limit - (Date.now() - lastActivity);
      if (remaining <= 0) signOut();
      else timer = window.setTimeout(check, remaining);
    }

    function activity(event: Event) {
      if (!event.isTrusted) return;
      if (Date.now() - lastActivity >= limit) { check(); return; }
      lastActivity = Date.now();
    }

    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((event) => window.addEventListener(event, activity, { passive: true }));
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, activity));
      document.removeEventListener("visibilitychange", check);
    };
  }, [idleMinutes, signOut]);

  if (!session) return <Login onLogin={setSession} theme={theme} />;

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
  if (permissions.includes("VIEW_GLOBAL_REPORTS") && permissions.includes("MANAGE_BRANCHES")) allowedViews.push("recepciones");
  if (identity.branch && (identity.role === "ADMIN" || identity.role === "SUPER_ADMIN")) allowedViews.push("config");
  const currentView = allowedViews.includes(view) ? view : allowedViews[0];

  return (
    <div className="flex h-full bg-background overflow-hidden">
      <Sidebar view={currentView ?? "dashboard"} setView={setView} open={sidebarOpen} allowedViews={allowedViews} user={user} />
      <div inert={currentView === "users" && userConfirmationShown} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <Header view={currentView ?? "dashboard"} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} user={user} onLogout={signOut} theme={theme} />
        <main className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-6">
          {currentView === "dashboard" && <LiveOverview token={token} permissions={permissions} onUnauthorized={signOut} onViewVisits={() => setView("visits")} />}
          {currentView === "visits" && <LiveVisits token={token} permissions={permissions} onUnauthorized={signOut} />}
          {currentView === "visitors" && <LiveVisitors token={token} permissions={permissions} onUnauthorized={signOut} />}
          {currentView === "users" && <LiveUsers token={token} permissions={permissions} onUnauthorized={signOut} currentUserId={identity.id} currentRole={identity.role} currentBranchId={identity.branch?.id} onConfirmationVisibilityChange={setUserConfirmationShown} />}
          {currentView === "reports" && <Reports token={token} onUnauthorized={signOut}
            reportScope={[identity.id, permissions.includes("VIEW_GLOBAL_REPORTS") ? "global" : identity.branch?.id].join(":")} />}
          {currentView === "audit" && <ReportAudit token={token} onUnauthorized={signOut} />}
          {currentView === "recepciones" && <LiveReceptions token={token} permissions={permissions} onUnauthorized={signOut} />}
          {currentView === "config" && <LiveConfiguration token={token} permissions={permissions} onUnauthorized={signOut}
            onIdleMinutesChanged={(minutes) => setSession((current) => current && { ...current, idleSessionMinutes: minutes })} />}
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
