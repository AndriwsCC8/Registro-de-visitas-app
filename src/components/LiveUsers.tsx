import { useLayoutEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { api } from "../api";
import RecordDialog from "./RecordDialog";
import { button, control, displayName, Field, formatDate, pageQuery, Pager, panel, primary,
  RemoteState, useMutation, useResource, type CatalogItem, type Page, type ScreenProps } from "./liveRecords";

interface Assignment {
  id: number;
  branch: CatalogItem;
  valid_from: string;
  valid_until: string | null;
  status: string;
  reason: string | null;
}
interface User {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string | null;
  employee_code: string | null;
  is_active: boolean;
  last_access_at?: string | null;
  roles: CatalogItem[];
  current_assignment: Assignment | null;
}

interface RoleCatalogItem extends CatalogItem {
  permissions: { code: string; name: string; scope: string; granted: boolean }[];
}

type BranchAction = "assign" | "transfer";
type AccountAction = "activate" | "deactivate" | "delete";

const accountActions = {
  activate: {
    title: "Activar usuario", verb: "activar", pending: "Activando…",
    warning: "La cuenta recuperará el acceso según sus permisos.",
    success: "Usuario activado correctamente", icon: "person_check", tone: "bg-success-soft text-brand-text",
  },
  deactivate: {
    title: "Desactivar usuario", verb: "desactivar", pending: "Desactivando…",
    warning: "La cuenta perderá el acceso hasta que se reactive.",
    success: "Usuario desactivado correctamente", icon: "person_off", tone: "bg-amber-soft text-amber-text",
  },
  delete: {
    title: "Eliminar usuario", verb: "eliminar", pending: "Eliminando…",
    warning: "La cuenta perderá el acceso y desaparecerá del listado. El historial asociado se conservará.",
    success: "Usuario eliminado correctamente", icon: "person_remove", tone: "bg-danger-soft text-danger-text",
  },
} as const;
const officeTimeZone = "America/Santo_Domingo";
const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: officeTimeZone });
const localClock = new Intl.DateTimeFormat("es-DO", { timeZone: officeTimeZone, hour: "2-digit", minute: "2-digit", hour12: true });
const shortAccessDate = new Intl.DateTimeFormat("es-DO", { timeZone: officeTimeZone, day: "2-digit", month: "short" });
const completeAccessDate = new Intl.DateTimeFormat("es-DO", { timeZone: officeTimeZone, day: "2-digit", month: "short", year: "numeric" });

interface AccountManager {
  currentUserId: number;
  currentRole: string | null;
  currentBranchId?: number;
}

function isAdministrativeRole(code: string) {
  return code === "ADMIN" || code === "SUPER_ADMIN";
}

function canManageAccount(user: User, actor: AccountManager) {
  return actor.currentRole === "SUPER_ADMIN" ||
    (actor.currentRole === "ADMIN" && user.id !== actor.currentUserId &&
      actor.currentBranchId !== undefined && user.current_assignment?.branch.id === actor.currentBranchId &&
      !user.roles.some((role) => isAdministrativeRole(role.code)));
}

function formatLastAccess(value: string, reference: Date) {
  const access = new Date(value);
  const accessDay = localDay.format(access);
  const today = localDay.format(reference);
  const yesterday = localDay.format(new Date(reference.getTime() - 86_400_000));
  if (accessDay === today) return "Hoy " + localClock.format(access);
  if (accessDay === yesterday) return "Ayer " + localClock.format(access);
  return (accessDay.slice(0, 4) === today.slice(0, 4) ? shortAccessDate : completeAccessDate).format(access);
}

const assignmentStatus: Record<string, string> = { ACTIVE: "Activa", ENDED: "Finalizada", CANCELLED: "Cancelada" };
const text = (fields: FormData, name: string) => String(fields.get(name) ?? "").trim();

export default function LiveUsers(props: ScreenProps & AccountManager & {
  onConfirmationVisibilityChange: (visible: boolean) => void;
}) {
  const { token, permissions, onUnauthorized, onConfirmationVisibilityChange } = props;
  const manage = permissions.includes("MANAGE_USERS");
  const assign = permissions.includes("ASSIGN_USER_BRANCH");
  const transfer = permissions.includes("MOVE_USER_BRANCH");
  const accessReference = new Date();
  const [tab, setTab] = useState<"users" | "roles">("users");
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [role, setRole] = useState("");
  const [branch, setBranch] = useState("");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const [accountAction, setAccountAction] = useState<{ kind: AccountAction; user: User } | null>(null);
  const [confirmation, setConfirmation] = useState<{ kind: AccountAction; name: string } | null>(null);
  const accountMutation = useMutation(onUnauthorized);
  const roles = useResource<RoleCatalogItem[]>(manage ? "/roles" : null, token, onUnauthorized);
  const branches = useResource<CatalogItem[]>("/branches", token, onUnauthorized);
  const list = useResource<Page<User>>(manage && tab === "users"
    ? "/users?" + pageQuery(page, { search, is_active: status, branch_id: branch, role_code: role }) : null, token, onUnauthorized);

  useLayoutEffect(() => {
    if (!confirmation) return;
    onConfirmationVisibilityChange(true);
    const timer = window.setTimeout(() => setConfirmation(null), 3500);
    return () => {
      window.clearTimeout(timer);
      onConfirmationVisibilityChange(false);
    };
  }, [confirmation, onConfirmationVisibilityChange]);

  function openAccountAction(kind: AccountAction, user: User) {
    accountMutation.clear();
    setConfirmation(null);
    setAccountAction({ kind, user });
  }

  function closeAccountAction() {
    if (accountMutation.pending) return;
    setAccountAction(null);
    accountMutation.clear();
  }

  function confirmAccountAction() {
    if (!accountAction) return;
    const { kind, user } = accountAction;
    const url = "/users/" + user.id + (kind === "delete" ? "" : "/" + kind);
    void accountMutation.run(() => api(url, { method: kind === "delete" ? "DELETE" : "POST" }, token), () => {
      setAccountAction(null);
      if (selected === user.id) setSelected(null);
      const leavesFilter = kind === "delete" || (kind === "activate" && status === "false") ||
        (kind === "deactivate" && status === "true");
      if (leavesFilter && page > 1 && list.data?.items.length === 1) setPage(page - 1);
      setNotice("");
      list.reload();
      setConfirmation({ kind, name: displayName(user) });
    });
  }

  function saved(message: string) {
    setNotice(message);
    list.reload();
  }

  return <div className="space-y-4 text-foreground">
    {notice && <p role="status" className="text-sm text-brand-text">{notice}</p>}
    {manage ? <>
      <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Administración de usuarios" className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
        <button type="button" className={tab === "users" ? tabActive : tabInactive} aria-pressed={tab === "users"} onClick={() => setTab("users")}>Usuarios</button>
        <button type="button" className={tab === "roles" ? tabActive : tabInactive} aria-pressed={tab === "roles"} onClick={() => { setTab("roles"); setCreating(false); setSelected(null); }}>Roles y Permisos</button>
      </nav>
      {tab === "users" && <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
        <div role="group" aria-label="Filtros de usuarios" className="flex flex-wrap items-center justify-end gap-2">
          <select aria-label="Estado" className={control + " !w-auto max-w-full"} value={status}
            onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
            <option value="">Todos los estados</option><option value="true">Activos</option><option value="false">Inactivos</option>
          </select>
          {roles.data && <select aria-label="Rol" className={control + " !w-auto max-w-full"} value={role}
            onChange={(event) => { setRole(event.target.value); setPage(1); }}>
            <option value="">Todos los roles</option>{roles.data.map((item) => <option key={item.id} value={item.code}>{item.name}</option>)}
          </select>}
          {branches.data && <select aria-label="Sucursal" className={control + " !w-auto max-w-48"} value={branch}
            onChange={(event) => { setBranch(event.target.value); setPage(1); }}>
            <option value="">Todas las sucursales</option>{branches.data.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>}
        </div>
        <form role="search" className="flex items-center rounded-xl border border-border bg-card focus-within:ring-2 focus-within:ring-ring"
          onSubmit={(event) => { event.preventDefault(); setPage(1); setSearch(draft.trim()); }}>
          <button type="submit" className="grid size-9 place-items-center text-muted-foreground" aria-label="Buscar usuario">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">search</span>
          </button>
          <input type="search" aria-label="Buscar usuario" placeholder="Buscar usuario…" value={draft} maxLength={100}
            className="w-40 rounded-r-xl bg-transparent py-2 pr-3 text-sm outline-none"
            onChange={(event) => {
              setDraft(event.target.value);
              if (!event.target.value.trim()) { setPage(1); setSearch(""); }
            }} />
        </form>
        <button type="button" className={tabActive + " whitespace-nowrap"} aria-haspopup="dialog"
          onClick={() => { setCreating(true); setSelected(null); setNotice(""); }}>
          <span aria-hidden="true" className="mr-2">+</span>Nuevo Usuario
        </button>
      </div>}
      </div>
      {tab === "roles" ? <section className="space-y-4" aria-label="Roles y permisos">
        <RemoteState {...roles} />
        {roles.data?.length === 0 && <p className="text-sm text-muted-foreground">No hay roles activos.</p>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {roles.data?.map((item) => <RoleCard key={item.id} role={item} token={token} onUnauthorized={onUnauthorized}
            onView={() => { setDraft(""); setSearch(""); setStatus(""); setBranch(""); setRole(item.code); setPage(1); setTab("users"); }} />)}
        </div>
      </section> : <>
        {creating && <UserEditor {...props} roles={props.currentRole === "SUPER_ADMIN" ? roles.data : roles.data?.filter((role) => role.code !== "SUPER_ADMIN")} branches={assign ? branches.data : undefined}
          onClose={() => setCreating(false)} onSaved={(user) => { setCreating(false); setEditing(false); setSelected(user.id); saved("Usuario creado."); }} />}
        <div className={selected === null ? "" : "grid gap-4 xl:grid-cols-[minmax(0,1fr)_22.5rem]"}>
        <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card" aria-label="Lista de usuarios">
          {(list.loading || list.error) && <div className="p-4"><RemoteState {...list} /></div>}
          {list.data && <>
            {list.data.items.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
              <thead className="bg-surface-raised text-muted-foreground"><tr>{["Usuario", "Correo", "Rol", "Sucursal", "Último Acceso", "Estado", "Acciones"].map((title) => <th className="px-4 py-3 text-xs font-semibold" key={title} scope="col">{title}</th>)}</tr></thead>
              <tbody>{list.data.items.map((user) => <tr key={user.id}
                className={"cursor-pointer border-t border-line hover:bg-surface-raised " + (selected === user.id ? "bg-info-soft" : "")}
                onClick={() => { setCreating(false); setEditing(false); setSelected(user.id); }}>
                <td className="px-4 py-3"><button type="button" className="flex items-center gap-3 text-left"
                  aria-controls={selected === user.id ? "user-detail" : undefined} aria-expanded={selected === user.id}
                  onClick={(event) => { event.stopPropagation(); setCreating(false); setEditing(false); setSelected(user.id); }}>
                  <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-action font-bold text-white">
                    {user.first_name.charAt(0)}{user.last_name.charAt(0)}
                  </span>
                  <div><span className="font-bold">{displayName(user)}</span><span className="block text-xs text-muted-foreground">{user.username}</span></div>
                </button></td>
                <td className="px-4 py-3 text-muted-foreground">{user.email || "—"}</td>
                <td className="px-4 py-3"><div className="flex flex-wrap gap-1">
                  {user.roles.length ? user.roles.map((item) => <RoleBadge key={item.id} role={item} />) : "Sin rol"}
                </div></td>
                <td className="px-4 py-3 text-muted-foreground">{user.current_assignment?.branch.name ?? "Sin asignación"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">
                  {user.last_access_at ? <time dateTime={user.last_access_at} title={formatDate(user.last_access_at)}>
                    {formatLastAccess(user.last_access_at, accessReference)}
                  </time> : user.last_access_at === null ? "Sin registro" : <span title="Reinicia la API para cargar el campo Último Acceso.">API sin actualizar</span>}
                </td>
                <td className="px-4 py-3"><span className={"rounded-full px-2.5 py-1 text-xs font-semibold " + (user.is_active ? "bg-success-soft text-brand-text" : "bg-neutral-soft text-muted-foreground")}>{user.is_active ? "Activo" : "Inactivo"}</span></td>
                <td className="px-4 py-3">{canManageAccount(user, props) && <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}><button type="button" className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"
                  aria-label={"Editar a " + displayName(user)} title="Editar usuario" aria-haspopup="dialog" onClick={() => { setCreating(false); setSelected(user.id); setEditing(true); setNotice(""); }}>
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">edit</span>
                </button>
                {(user.id !== props.currentUserId || !user.is_active) &&
                  <button type="button" className={"grid size-8 place-items-center rounded-lg " + (user.is_active
                    ? "text-amber-text hover:bg-amber-soft" : "text-brand-text hover:bg-success-soft")}
                    title={user.is_active ? "Desactivar usuario" : "Activar usuario"}
                    aria-label={(user.is_active ? "Desactivar a " : "Activar a ") + displayName(user)}
                    aria-haspopup="dialog" onClick={() => openAccountAction(user.is_active ? "deactivate" : "activate", user)}>
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{user.is_active ? "person_off" : "person_check"}</span>
                  </button>}
                {user.id !== props.currentUserId && !user.roles.some((item) => item.code === "SUPER_ADMIN") &&
                  <button type="button" className="grid size-8 place-items-center rounded-lg text-danger-text hover:bg-danger-soft"
                    title="Eliminar usuario" aria-label={"Eliminar a " + displayName(user)} aria-haspopup="dialog"
                    onClick={() => openAccountAction("delete", user)}>
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">delete</span>
                  </button>}
                </div>}</td>
              </tr>)}</tbody>
            </table></div> : <p className="p-5 text-sm text-muted-foreground">No hay usuarios que coincidan con los filtros.</p>}
            <div className="border-t border-line p-4"><Pager total={list.data.total} page={page} onPage={setPage} /></div>
          </>}
        </section>
        {selected !== null && <UserDetails key={selected} {...props} id={selected} editing={editing} onEditingChange={setEditing} roles={roles.data} branches={branches.data}
          onClose={() => setSelected(null)} onChanged={saved} onAccountAction={openAccountAction} />}
        </div>
      </>}
    </> : <>
      <RemoteState {...branches} />
      <BranchForm {...props} branches={branches.data} allowAssign={assign} allowTransfer={transfer} onSaved={saved} />
    </>}
    {accountAction && <RecordDialog title={accountActions[accountAction.kind].title} onClose={closeAccountAction}>
      <div className={"flex items-start gap-3 rounded-xl p-4 " + (accountAction.kind === "activate" ? "bg-success-soft" : "bg-amber-soft")}>
        <span aria-hidden="true" className={"material-symbols-outlined shrink-0 " + (accountAction.kind === "activate" ? "text-brand-text" : "text-amber-text")}>
          {accountAction.kind === "activate" ? "info" : "warning"}
        </span>
        <div className="space-y-1 text-sm">
          <p>¿Quieres {accountActions[accountAction.kind].verb} a <strong>{displayName(accountAction.user)}</strong> ({accountAction.user.username})?</p>
          <p>{accountActions[accountAction.kind].warning}</p>
        </div>
      </div>
      {accountMutation.error && <p role="alert" className="text-sm text-danger-text">{accountMutation.error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button autoFocus type="button" className={button} disabled={accountMutation.pending} onClick={closeAccountAction}>Cancelar</button>
        <button type="button" className={accountAction.kind === "activate" ? primary : "rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"}
          disabled={accountMutation.pending} onClick={confirmAccountAction}>
          {accountMutation.pending ? accountActions[accountAction.kind].pending : accountActions[accountAction.kind].title}
        </button>
      </div>
    </RecordDialog>}
    {createPortal(<div role="status" className={confirmation
      ? "fixed inset-0 z-50 grid place-items-center bg-black/15 p-4 backdrop-blur-sm overscroll-contain"
      : "sr-only"}>
      {confirmation && <div data-action={confirmation.kind} className="user-account-toast flex w-full max-w-md items-center gap-4 rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6">
        <span aria-hidden="true" className={"grid size-14 shrink-0 place-items-center rounded-full " + accountActions[confirmation.kind].tone}>
          <span className="material-symbols-outlined text-[28px]">{accountActions[confirmation.kind].icon}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-bold leading-tight">{accountActions[confirmation.kind].success}</p>
          <p className="break-words text-sm text-muted-foreground">{confirmation.name}</p>
        </div>
      </div>}
    </div>, document.body)}
    {tab === "users" && manage && <><RemoteState loading={false} error={roles.error} reload={roles.reload} />
      <RemoteState loading={false} error={branches.error} reload={branches.reload} /></>}
  </div>;
}

const tabActive = "rounded-lg bg-brand-action px-4 py-2 text-sm font-bold text-white";
const tabInactive = "rounded-lg px-4 py-2 text-sm font-semibold text-muted-foreground hover:bg-background";
const roleColors: Record<string, string> = {
  SUPER_ADMIN: "bg-violet-soft text-violet-text",
  ADMIN: "bg-success-soft text-brand-text",
  RECEPTIONIST: "bg-amber-soft text-amber-text",
  SECURITY: "bg-danger-soft text-danger-strong",
  SUPERVISOR: "bg-success-soft text-brand-text",
  AUDITOR: "bg-violet-soft text-violet-text",
};

function RoleBadge({ role }: { role: CatalogItem }) {
  return <span className={"inline-flex rounded-full px-2.5 py-1 text-xs font-semibold " + (roleColors[role.code] ?? "bg-neutral-soft text-muted-foreground")}>
    {role.name}
  </span>;
}

function RoleCard({ role, token, onUnauthorized, onView }: Pick<ScreenProps, "token" | "onUnauthorized"> & {
  role: RoleCatalogItem;
  onView: () => void;
}) {
  const users = useResource<Page<User>>("/users?" + new URLSearchParams({ page: "1", page_size: "1", role_code: role.code }), token, onUnauthorized);
  const count = users.data?.total;
  const permissions = [...(role.permissions ?? [])].sort((left, right) => Number(right.granted) - Number(left.granted));
  return <article className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
    <header className="flex items-start justify-between gap-3">
      <div>
        <h2><RoleBadge role={role} /></h2>
        {count !== undefined && <p className="mt-1.5 text-sm text-muted-foreground">{count} {count === 1 ? "usuario" : "usuarios"}</p>}
        <RemoteState {...users} />
      </div>
      <button type="button" onClick={onView} aria-label={"Ver usuarios de " + role.name}
        className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-secondary" title="Ver usuarios del rol">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">group</span>
      </button>
    </header>
    {permissions.length ? <ul className="space-y-1" aria-label={"Permisos del rol " + role.name}>
      {permissions.map((permission) => <li key={permission.code} className="flex items-start gap-2 text-xs leading-relaxed">
        <span aria-hidden="true" className={"inline-block w-3 shrink-0 text-center font-semibold " + (permission.granted ? "text-brand-text" : "text-danger-muted/65")}>
          {permission.granted ? "✓" : "×"}
        </span>
        <span className={permission.granted ? "text-muted-foreground" : "text-muted-foreground/65"}>
          <span className="sr-only">{permission.granted ? "Concedido: " : "Sin conceder: "}</span>
          {permission.name}<span className="sr-only">{permission.scope === "GLOBAL" ? " (global)" : " (sucursal)"}</span>
        </span>
      </li>)}
    </ul> : <p className="text-sm text-muted-foreground">El catálogo no devolvió permisos para este rol.</p>}
  </article>;
}

function UserDetails({ id, editing, onEditingChange, roles, branches, onClose, onChanged, onAccountAction, ...props }: ScreenProps & AccountManager & {
  id: number; editing: boolean; onEditingChange: (value: boolean) => void; roles?: RoleCatalogItem[]; branches?: CatalogItem[];
  onClose: () => void; onChanged: (notice: string) => void;
  onAccountAction: (kind: AccountAction, user: User) => void;
}) {
  const { token, permissions, onUnauthorized } = props;
  const url = `/users/${id}`;
  const profile = useResource<User>(url, token, onUnauthorized);
  const actualRoles = useResource<CatalogItem[]>(url + "/roles", token, onUnauthorized);
  const history = useResource<Assignment[]>(url + "/assignments", token, onUnauthorized);
  const [action, setAction] = useState<BranchAction | null>(null);
  const user = profile.data;
  const canManage = !!user && canManageAccount(user, props);

  function refreshed(message: string) {
    setAction(null);
    profile.reload();
    actualRoles.reload();
    history.reload();
    onChanged(message);
  }

  if (editing) {
    if (user && !canManage) return <RecordDialog title="Editar usuario" onClose={() => onEditingChange(false)}>
      <p className="text-sm text-muted-foreground">No tienes permiso para editar esta cuenta.</p>
    </RecordDialog>;
    return user
      ? <UserEditor {...props} user={user} roles={props.currentRole === "SUPER_ADMIN" ? roles : roles?.filter((role) => !isAdministrativeRole(role.code))}
          canChangePassword={canManage}
          onClose={() => onEditingChange(false)}
          onDetails={() => onEditingChange(false)} onSaved={() => { refreshed("Usuario actualizado."); onEditingChange(false); }} />
      : <RecordDialog title="Editar usuario" onClose={() => onEditingChange(false)}><RemoteState {...profile} /></RecordDialog>;
  }

  const assignedRoles = actualRoles.data ?? user?.roles ?? [];
  const grantedPermissions = new Map<string, string>();
  for (const assignedRole of assignedRoles) {
    for (const permission of roles?.find((role) => role.code === assignedRole.code)?.permissions ?? []) {
      if (permission.granted) grantedPermissions.set(permission.code, permission.name);
    }
  }

  return <aside id="user-detail" aria-labelledby="user-detail-title"
    className="min-w-0 self-start space-y-4 rounded-2xl border border-border bg-card p-5">
    <header className="flex items-center justify-between gap-3">
      <h2 id="user-detail-title" className="font-bold">Detalle de Usuario</h2>
      <button type="button" className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"
        aria-label="Cerrar detalle de usuario" onClick={onClose}>
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
      </button>
    </header>
    <RemoteState {...profile} />
    {user && <>
      <div className="flex flex-col items-center pt-2 text-center">
        <span aria-hidden="true" className="mb-2 grid size-16 place-items-center rounded-full bg-brand-action text-2xl font-bold text-white">
          {user.first_name.charAt(0)}{user.last_name.charAt(0)}
        </span>
        <p className="break-all font-bold">{displayName(user)}</p>
        <p className="break-all text-sm text-muted-foreground">{user.email || user.username}</p>
        <div className="mt-2 flex flex-wrap justify-center gap-1">
          {assignedRoles.map((role) => <RoleBadge key={role.id} role={role} />)}
        </div>
      </div>
      <section className="space-y-2 border-t border-line pt-4" aria-labelledby="user-permissions-title">
        <h3 id="user-permissions-title" className="text-xs font-semibold uppercase text-muted-foreground">Permisos asignados</h3>
        <RemoteState {...actualRoles} />
        {grantedPermissions.size > 0 ? <ul className="space-y-2">
          {[...grantedPermissions].map(([code, name]) => <li key={code}
            className="flex items-center gap-2 rounded-xl bg-secondary px-3 py-2 text-xs">
            <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-brand-text">check_circle</span>{name}
          </li>)}
        </ul> : roles && actualRoles.data && <p className="text-sm text-muted-foreground">Sin permisos asignados.</p>}
      </section>
      {canManage && <button type="button" className={primary + " w-full"} aria-haspopup="dialog"
        onClick={() => onEditingChange(true)}>Editar Usuario</button>}
      {!action && <div className="flex flex-wrap gap-2">
        {canManage && (user.id !== props.currentUserId || !user.is_active) && <button type="button" className={button} aria-haspopup="dialog" onClick={() => onAccountAction(user.is_active ? "deactivate" : "activate", user)}>{user.is_active ? "Desactivar usuario" : "Activar usuario"}</button>}
        {user.is_active && permissions.includes("ASSIGN_USER_BRANCH") &&
          <button type="button" className={button} onClick={() => setAction("assign")}>Asignar sucursal</button>}
        {user.is_active && permissions.includes("MOVE_USER_BRANCH") &&
          <button type="button" className={button} onClick={() => setAction("transfer")}>Trasladar usuario</button>}
      </div>}
      {(action === "assign" || action === "transfer") && <BranchForm {...props} userId={id} branches={branches}
        allowAssign={action === "assign"} allowTransfer={action === "transfer"} onSaved={refreshed} onClose={() => setAction(null)} />}
    </>}

    <details className="space-y-2 border-t border-border pt-3 text-sm">
      <summary className="cursor-pointer font-semibold">Ficha e historial de asignaciones</summary>
      {user && <dl className="space-y-1 text-muted-foreground">
        <div><dt className="inline font-semibold">Usuario </dt><dd className="inline">{user.username}</dd></div>
        <div><dt className="inline font-semibold">Estado </dt><dd className="inline">{user.is_active ? "Activo" : "Inactivo"}</dd></div>
        <div><dt className="inline font-semibold">Código de empleado </dt><dd className="inline">{user.employee_code || "—"}</dd></div>
        <div><dt className="inline font-semibold">Sucursal </dt><dd className="inline">{user.current_assignment?.branch.name || "Sin asignación"}</dd></div>
      </dl>}
      <RemoteState {...history} />
      {history.data && (history.data.length ? <ul className="space-y-2">{history.data.map((item) =>
        <li key={item.id}><span className="font-medium">{item.branch.name}</span> · {assignmentStatus[item.status] ?? item.status}
          <span className="block text-muted-foreground">{formatDate(item.valid_from)} a {item.valid_until ? formatDate(item.valid_until) : "sin fecha de fin"}{item.reason ? ` · ${item.reason}` : ""}</span></li>
      )}</ul> : <p className="text-muted-foreground">Este usuario no tiene asignaciones.</p>)}
    </details>
  </aside>;
}

export function UserEditor({ user, roles, branches, initialBranch, token, onUnauthorized, onSaved, onClose, onDetails, canChangePassword = false }: ScreenProps & {
  user?: User; roles?: CatalogItem[]; branches?: CatalogItem[]; initialBranch?: CatalogItem;
  onSaved: (user: User) => void; onClose: () => void; onDetails?: () => void; canChangePassword?: boolean;
}) {
  const mutation = useMutation(onUnauthorized);
  const [passwordError, setPasswordError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values = { username: text(fields, "username"), first_name: text(fields, "first_name"), last_name: text(fields, "last_name"),
      email: text(fields, "email"), employee_code: text(fields, "employee_code") };
    const roleCode = text(fields, "role_code");
    if (!values.username || !values.first_name || !values.last_name) return;
    const branchId = Number(fields.get("branch_id"));
    const password = String(fields.get("password") ?? "");
    setPasswordError("");
    if (user && canChangePassword && password !== String(fields.get("confirm_password") ?? "")) {
      setPasswordError("Las contraseñas no coinciden.");
      return;
    }
    const data = user
      ? { ...Object.fromEntries(Object.entries(values).filter(([key, value]) => !!value && value !== user[key as keyof typeof values])),
          role_code: roleCode || undefined, password: canChangePassword && password ? password : undefined }
      : { ...values, email: values.email || null, employee_code: values.employee_code || null,
          password,
          role_code: roleCode || null, branch_id: initialBranch?.id ?? (branchId || null) };
    if (user && Object.values(data).every((value) => value === undefined)) { onClose(); return; }
    void mutation.run(() => api<User>(user ? `/users/${user.id}` : "/users", {
      method: user ? "PATCH" : "POST", body: JSON.stringify(data),
    }, token), onSaved);
  }

  return <RecordDialog title={user ? "Editar usuario" : "Nuevo Usuario"} onClose={() => { if (!mutation.pending) onClose(); }}>
  <form className="space-y-4" onSubmit={submit}>
    {user && <div className="flex flex-wrap items-center gap-3 border-b border-line pb-4">
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-action font-bold text-white">
        {user.first_name.charAt(0)}{user.last_name.charAt(0)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words font-bold">{displayName(user)}</p>
        <p className="break-words text-sm text-muted-foreground">{user.username}</p>
      </div>
      {onDetails && <button type="button" className={button} disabled={mutation.pending} onClick={onDetails}>Ficha y asignaciones</button>}
    </div>}
    <div className="grid gap-3 sm:grid-cols-2">
      <div className={user ? "sm:col-span-2" : undefined}>
        <Field label="Nombre de usuario"><input className={control} name="username" defaultValue={user?.username ?? ""}
          required maxLength={80} pattern=".*\S.*" autoComplete="off" /></Field>
      </div>
      {!user && <Field label="Contraseña inicial (mínimo 8 caracteres)"><input className={control}
        type="password" name="password" required minLength={8} maxLength={256} autoComplete="new-password" /></Field>}
      <Field label="Nombre"><input className={control} name="first_name" defaultValue={user?.first_name} required maxLength={100} pattern=".*\S.*" /></Field>
      <Field label="Apellido"><input className={control} name="last_name" defaultValue={user?.last_name} required maxLength={100} pattern=".*\S.*" /></Field>
      <Field label="Correo"><input className={control} type="email" name="email" defaultValue={user?.email ?? ""} maxLength={254} required={!!user?.email} /></Field>
      <Field label="Código de empleado"><input className={control} name="employee_code" defaultValue={user?.employee_code ?? ""} maxLength={50} required={!!user?.employee_code} pattern=".*\S.*" /></Field>
      {roles && <Field label={user ? "Cambiar rol" : "Rol inicial"}><select className={control} name="role_code" defaultValue="">
        <option value="">{user ? "Conservar roles actuales" : "Sin rol inicial"}</option>
        {roles.map((role) => <option key={role.id} value={role.code}>{role.name}</option>)}
      </select></Field>}
      {user && canChangePassword && <fieldset className="grid gap-3 border-t border-line pt-4 sm:col-span-2 sm:grid-cols-2">
        <legend className="pr-2 text-sm font-bold">Cambiar contraseña</legend>
        <p className="text-xs text-muted-foreground sm:col-span-2">Déjala en blanco para mantener la contraseña actual.</p>
        <Field label="Nueva contraseña"><input className={control} type="password" name="password" minLength={8} maxLength={256} autoComplete="new-password" /></Field>
        <Field label="Confirmar contraseña"><input className={control} type="password" name="confirm_password" minLength={8} maxLength={256} autoComplete="new-password" /></Field>
        {passwordError && <p role="alert" className="text-sm text-danger-text sm:col-span-2">{passwordError}</p>}
      </fieldset>}
      {!user && initialBranch && <Field label="Sucursal inicial"><input className={control} value={initialBranch.name} readOnly /></Field>}
      {!user && !initialBranch && branches && <Field label="Sucursal inicial"><select className={control} name="branch_id" defaultValue="">
        <option value="">Sin sucursal inicial</option>{branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>}
    </div>
    {mutation.error && <p role="alert" className="text-sm text-danger-text">{mutation.error}</p>}
    <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
      <button type="button" className={button} disabled={mutation.pending} onClick={onClose}>Cancelar</button>
      <button className={tabActive + " disabled:opacity-50"} disabled={mutation.pending}>{mutation.pending ? "Guardando…" : "Guardar usuario"}</button>
    </div>
  </form>
  </RecordDialog>;
}

function BranchForm({ userId, branches, allowAssign, allowTransfer, token, onUnauthorized, onSaved, onClose }: ScreenProps & {
  userId?: number; branches?: CatalogItem[]; allowAssign: boolean; allowTransfer: boolean;
  onSaved: (notice: string) => void; onClose?: () => void;
}) {
  const [action, setAction] = useState<BranchAction>(allowAssign ? "assign" : "transfer");
  const [dateError, setDateError] = useState("");
  const mutation = useMutation(onUnauthorized);
  const [passwordError, setPasswordError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDateError("");
    const fields = new FormData(event.currentTarget);
    const id = userId ?? Number(fields.get("user_id"));
    const branchId = Number(fields.get("branch_id"));
    if (!Number.isSafeInteger(id) || id <= 0 || !branchId) return;
    const start = text(fields, "start");
    const end = action === "assign" ? text(fields, "end") : "";
    const startDate = start ? new Date(start) : null;
    const endDate = end ? new Date(end) : null;
    if (endDate && endDate <= (startDate ?? new Date())) {
      setDateError("La fecha de fin debe ser posterior al inicio de la asignación.");
      return;
    }
    const reason = text(fields, "reason") || null;
    const data = action === "assign"
      ? { branch_id: branchId, valid_from: startDate?.toISOString(), valid_until: endDate?.toISOString(), reason }
      : { new_branch_id: branchId, effective_at: startDate?.toISOString(), reason };
    void mutation.run(() => api<Assignment>(`/users/${id}/${action === "assign" ? "assignments" : "transfer"}`, {
      method: "POST", body: JSON.stringify(data),
    }, token), () => {
      onSaved(action === "assign" ? "Sucursal asignada." : "Traslado registrado.");
    });
  }

  return <form className={panel} onSubmit={submit}>
    <h2 className="font-bold">{action === "assign" ? "Asignación de sucursal" : "Traslado de sucursal"}</h2>
    {!branches && <p className="text-sm text-muted-foreground">Cargando catálogo de sucursales…</p>}
    {branches?.length === 0 && <p className="text-sm text-muted-foreground">No hay sucursales activas.</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      {userId === undefined && <Field label="ID del usuario"><input className={control} name="user_id" type="number" min={1} step={1} max={Number.MAX_SAFE_INTEGER} required /></Field>}
      {allowAssign && allowTransfer && <Field label="Operación"><select className={control} value={action} onChange={(event) => setAction(event.target.value as BranchAction)}>
        <option value="assign">Asignar</option><option value="transfer">Trasladar</option>
      </select></Field>}
      <Field label="Sucursal de destino"><select className={control} name="branch_id" defaultValue="" required>
        <option value="">Selecciona una sucursal</option>
        {branches?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
      <Field label={action === "assign" ? "Inicio (hora local, opcional)" : "Fecha efectiva (hora local, opcional)"}>
        <input className={control} name="start" type="datetime-local" />
      </Field>
      {action === "assign" && <Field label="Fin (hora local, opcional)"><input className={control} name="end" type="datetime-local" /></Field>}
    </div>
    <Field label="Motivo"><textarea className={control} name="reason" maxLength={500} /></Field>
    {(dateError || mutation.error) && <p className="text-sm text-danger-text" role="alert">{dateError || mutation.error}</p>}
    <div className="flex gap-2">
      <button className={primary} disabled={mutation.pending || !branches?.length}>{mutation.pending ? "Guardando…" : action === "assign" ? "Confirmar asignación" : "Confirmar traslado"}</button>
      {onClose && <button type="button" className={button} disabled={mutation.pending} onClick={onClose}>Cancelar</button>}
    </div>
  </form>;
}
