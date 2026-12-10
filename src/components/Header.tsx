import { useState } from "react";
import type { View, AppUser } from "../App";
import RecordDialog from "./RecordDialog";
import ThemeToggle, { type ThemeControl } from "./ThemeToggle";

const viewTitles: Record<View, string> = {
  dashboard: "Dashboard",
  visits: "Registro de Visitas",
  visitors: "Gestión de Visitantes",
  reports: "Reportería",
  audit: "Auditoría",
  users: "Usuarios y Permisos",
  config: "Configuración",
  notifications: "Notificaciones",
  recepciones: "Recepciones",
};

interface Props {
  view: View;
  sidebarOpen: boolean;
  setSidebarOpen: (v: boolean) => void;
  user: AppUser;
  onLogout: () => void;
  theme: ThemeControl;
  unreadNotifications: number;
  onNotifications?: () => void;
}

export default function Header({ view, sidebarOpen, setSidebarOpen, user, onLogout, theme, unreadNotifications, onNotifications }: Props) {
  const [confirmLogout, setConfirmLogout] = useState(false);
  const now = new Date();
  const dateStr = now.toLocaleDateString("es-DO", { weekday: "long", year: "numeric", month: "long", day: "numeric" });

  const nameParts = user.name.trim().split(/\s+/);
  const initials = (nameParts.length > 1 ? nameParts[0].charAt(0) + nameParts[1].charAt(0) : user.name.slice(0, 2)).toUpperCase();
  const accountContext = user.role + " - " + user.branch;

  return (
    <header className="app-header shrink-0 bg-card border-b flex items-center justify-between px-6 py-3 border-border">
      <div className="flex items-center gap-4">
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-1.5 rounded-lg transition-colors hover:bg-secondary"
        >
          <span className="material-symbols-outlined" style={{ fontSize: 22, color: "var(--muted-foreground)" }}>
            {sidebarOpen ? "menu_open" : "menu"}
          </span>
        </button>
        <div>
          <h1 className="font-bold text-lg leading-tight" style={{ color: "var(--brand-secondary)", fontFamily: "Nunito, sans-serif" }}>
            {viewTitles[view]}
          </h1>
          <p className="text-xs capitalize" style={{ color: "var(--muted-foreground)" }}>{dateStr}</p>
        </div>
      </div>

      <div className="ml-4 flex min-w-0 shrink items-center gap-3">
        <ThemeToggle {...theme} />
        {onNotifications && <button type="button" onClick={onNotifications}
          aria-label={"Notificaciones (" + unreadNotifications + " sin leer)"}
          aria-current={view === "notifications" ? "page" : undefined}
          className="relative grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">notifications</span>
          {unreadNotifications > 0 && <span aria-hidden="true" className="absolute right-1 top-1 size-2.5 rounded-full border-2 border-card bg-brand-action" />}
        </button>}
        <div className="flex min-w-0 items-center gap-2 border-l border-border pl-3">
          <span aria-hidden="true" className="grid size-[34px] shrink-0 place-items-center rounded-full bg-brand-action text-sm font-bold text-white">
            {initials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold leading-tight text-foreground" title={user.name}>{user.name}</p>
            <p className="truncate text-xs leading-tight text-brand-secondary" title={accountContext}>{accountContext}</p>
          </div>
        </div>
        <button type="button" aria-haspopup="dialog" onClick={() => setConfirmLogout(true)} className="shrink-0 text-xs font-semibold text-muted-foreground underline hover:text-brand-text">Salir</button>
      </div>
      {confirmLogout && <RecordDialog title="Cerrar sesión" onClose={() => setConfirmLogout(false)}>
        <p className="text-sm">¿Estás seguro de que quieres cerrar sesión?</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="rounded-lg border border-border px-4 py-2 text-sm font-semibold text-brand-text"
            onClick={() => setConfirmLogout(false)}>Cancelar</button>
          <button type="button" className="rounded-lg bg-brand-strong px-4 py-2 text-sm font-semibold text-white"
            onClick={onLogout}>Cerrar sesión</button>
        </div>
      </RecordDialog>}
    </header>
  );
}
