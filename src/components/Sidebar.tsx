import type { View, AppUser } from "../App";
import senasaLogo from "../assets/logoSeNaSa.jpg";

interface NavItem {
  id: View;
  label: string;
  icon: string;

}

const navItems: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: "grid_view" },
  { id: "visits", label: "Registro de Visitas", icon: "badge" },
  { id: "visitors", label: "Gestión de Visitantes", icon: "groups" },
  { id: "recepciones", label: "Recepciones", icon: "store" },
  { id: "reports", label: "Reportería", icon: "analytics" },
  { id: "audit", label: "Auditoría", icon: "fact_check" },
  { id: "users", label: "Usuarios y Permisos", icon: "manage_accounts" },
  { id: "notifications", label: "Notificaciones", icon: "notifications" },
  { id: "config", label: "Configuración", icon: "settings" },
];

interface Props {
  view: View;
  setView: (v: View) => void;
  open: boolean;
  allowedViews: View[];
  unreadNotifications: number;
  user: AppUser;
}

export default function Sidebar({ view, setView, open, allowedViews, user, unreadNotifications }: Props) {
  const items = navItems.filter((item) => allowedViews.includes(item.id));

  return (
    <aside
      className="app-sidebar relative z-[60] flex flex-col shrink-0 overflow-hidden transition-all duration-300"
      style={{
        width: open ? 256 : 72,
        background: "linear-gradient(180deg, var(--sidebar-top) 0%, var(--sidebar-bottom) 100%)",
      }}
    >
      {/* Logo */}
      <div className="flex items-center gap-3 px-4 py-5 border-b border-white/10">
        <div
          className="shrink-0 flex items-center justify-center rounded-full bg-white/10 overflow-hidden border border-white/20"
          style={{ width: open ? 58 : 42, height: open ? 58 : 42 }}
        >
          <img
            src={senasaLogo}
            alt="SeNaSa logo"
            className="scale-105 object-cover rounded-full"
            style={{ width: open ? 50 : 36, height: open ? 50 : 36 }}
          />
        </div>
        {open && (
          <div className="min-w-0">
            <p className="font-bold text-white text-lg leading-tight font-[Nunito]">SeNaSa</p>
            <p className="text-white/60 text-[11px] truncate">Control de Visitas</p>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain py-3 px-2.5 space-y-2.5">
        {items.map((item) => {
          const active = view === item.id;
          const badge = item.id === "notifications" ? unreadNotifications : 0;
          return (
            <button
              key={item.id}
              onClick={() => setView(item.id)}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150 relative group"
              style={{
                background: active ? "rgba(255,255,255,0.15)" : "transparent",
                color: "#FFFFFF",
              }}
              onMouseEnter={(e) => {
                if (!active) (e.currentTarget as HTMLButtonElement).style.background = "rgba(255,255,255,0.08)";
              }}
              onMouseLeave={(e) => {
                if (!active) (e.currentTarget as HTMLButtonElement).style.background = "transparent";
              }}
            >
              {active && (
                <span
                  className="absolute left-0 top-1/2 -translate-y-1/2 w-1 rounded-r-full"
                  style={{ height: 24, background: "#00A651" }}
                />
              )}
              <span aria-hidden="true" className={"material-symbols-outlined shrink-0 text-[20px]" + (active ? " sidebar-icon-active" : "")}>
                {item.icon}
              </span>
              {open && (
                <span className="text-[15.5px] font-semibold truncate flex-1 text-left">{item.label}</span>
              )}
              {open && badge > 0 && (
                <span
                  className="text-xs font-bold px-1.5 py-0.5 rounded-full"
                  style={{ background: "#00A651", color: "#fff", minWidth: 20, textAlign: "center" }}
                >
                  {badge > 99 ? "99+" : badge}
                </span>
              )}
              {!open && badge > 0 && (
                <span
                  className="absolute top-1 right-1 w-2 h-2 rounded-full"
                  style={{ background: "#00A651" }}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* User */}
      <div className="px-3 py-4 border-t border-white/10 mt-auto">
        <div className="flex items-center gap-3">
          <div
            className="shrink-0 flex items-center justify-center rounded-full text-white font-bold text-sm"
            style={{ width: 36, height: 36, background: "#00A651" }}
          >
            {user.name.substring(0, 2).toUpperCase()}
          </div>
          {open && (
            <div className="min-w-0">
              <p className="text-white text-sm font-semibold truncate">{user.name}</p>
              <p className="text-white/50 text-xs truncate">{user.role}</p>
            </div>
          )}
        </div>
      </div>

      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200"
      />
    </aside>
  );
}
