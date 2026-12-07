import { useState, type FormEvent } from "react";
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
const officeTimeZone = "America/Santo_Domingo";
const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: officeTimeZone });
const localClock = new Intl.DateTimeFormat("es-DO", { timeZone: officeTimeZone, hour: "2-digit", minute: "2-digit", hour12: true });
const shortAccessDate = new Intl.DateTimeFormat("es-DO", { timeZone: officeTimeZone, day: "2-digit", month: "short" });
const completeAccessDate = new Intl.DateTimeFormat("es-DO", { timeZone: officeTimeZone, day: "2-digit", month: "short", year: "numeric" });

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

export default function LiveUsers(props: ScreenProps & { currentUserId: number; currentRole: string | null }) {
  const { token, permissions, onUnauthorized } = props;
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
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState<User | null>(null);
  const deletion = useMutation(onUnauthorized);
  const roles = useResource<RoleCatalogItem[]>(manage ? "/roles" : null, token, onUnauthorized);
  const branches = useResource<CatalogItem[]>("/branches", token, onUnauthorized);
  const list = useResource<Page<User>>(manage && tab === "users"
    ? "/users?" + pageQuery(page, { search, is_active: status, branch_id: branch, role_code: role }) : null, token, onUnauthorized);

  function closeDelete() {
    if (!deletion.pending) {
      setDeleting(null);
      deletion.clear();
    }
  }

  function deleteUser() {
    if (!deleting) return;
    void deletion.run(() => api<void>("/users/" + deleting.id, { method: "DELETE" }, token), () => {
      setDeleting(null);
      if (selected === deleting.id) setSelected(null);
      if (page > 1 && list.data?.items.length === 1) setPage(page - 1);
      saved("Usuario eliminado.");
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
        {creating && <UserEditor {...props} roles={roles.data} branches={assign ? branches.data : undefined}
          onClose={() => setCreating(false)} onSaved={(user) => { setCreating(false); setSelected(user.id); saved("Usuario creado."); }} />}
        <section className="overflow-hidden rounded-2xl border border-border bg-card" aria-label="Lista de usuarios">
          {(list.loading || list.error) && <div className="p-4"><RemoteState {...list} /></div>}
          {list.data && <>
            {list.data.items.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm">
              <thead className="bg-surface-raised text-muted-foreground"><tr>{["Usuario", "Correo", "Rol", "Sucursal", "Último Acceso", "Estado", "Acciones"].map((title) => <th className="px-4 py-3 text-xs font-semibold" key={title} scope="col">{title}</th>)}</tr></thead>
              <tbody>{list.data.items.map((user) => <tr key={user.id} className="border-t border-line hover:bg-surface-raised">
                <td className="px-4 py-3"><div className="flex items-center gap-3">
                  <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-action font-bold text-white">
                    {user.first_name.charAt(0)}{user.last_name.charAt(0)}
                  </span>
                  <div><span className="font-bold">{displayName(user)}</span><span className="block text-xs text-muted-foreground">{user.username}</span></div>
                </div></td>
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
                <td className="px-4 py-3"><div className="flex items-center gap-1"><button type="button" className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"
                  aria-label={"Editar a " + displayName(user)} title="Editar usuario" aria-haspopup="dialog" onClick={() => { setCreating(false); setSelected(user.id); setNotice(""); }}>
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">edit</span>
                </button>
                {props.currentRole === "SUPER_ADMIN" && user.id !== props.currentUserId && !user.roles.some((item) => item.code === "SUPER_ADMIN") &&
                  <button type="button" className="grid size-8 place-items-center rounded-lg text-danger-text hover:bg-danger-soft"
                    title="Eliminar usuario" aria-label={"Eliminar a " + displayName(user)} aria-haspopup="dialog"
                    onClick={() => { deletion.clear(); setDeleting(user); }}>
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">delete</span>
                  </button>}
                </div></td>
              </tr>)}</tbody>
            </table></div> : <p className="p-5 text-sm text-muted-foreground">No hay usuarios que coincidan con los filtros.</p>}
            <div className="border-t border-line p-4"><Pager total={list.data.total} page={page} onPage={setPage} /></div>
          </>}
        </section>
        {selected !== null && <UserDetails key={selected} {...props} id={selected} roles={roles.data} branches={branches.data}
          onClose={() => setSelected(null)} onChanged={saved} />}
      </>}
    </> : <>
      <RemoteState {...branches} />
      <BranchForm {...props} branches={branches.data} allowAssign={assign} allowTransfer={transfer} onSaved={saved} />
    </>}
    {deleting && <RecordDialog title="Eliminar usuario" onClose={closeDelete}>
      <p className="text-sm">¿Estás seguro de que quieres eliminar a <strong>{displayName(deleting)}</strong> ({deleting.username})?</p>
      <p className="text-sm text-muted-foreground">La cuenta dejará de tener acceso y desaparecerá del listado. El historial asociado se conservará.</p>
      {deletion.error && <p role="alert" className="text-sm text-danger-text">{deletion.error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className={button} disabled={deletion.pending} onClick={closeDelete}>Cancelar</button>
        <button type="button" className="rounded-lg bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          disabled={deletion.pending} onClick={deleteUser}>{deletion.pending ? "Eliminando…" : "Eliminar usuario"}</button>
      </div>
    </RecordDialog>}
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
  return <article className="space-y-4 rounded-2xl border border-border bg-card p-5">
    <header className="flex items-start justify-between gap-3">
      <div>
        <h2><RoleBadge role={role} /></h2>
        {count !== undefined && <p className="mt-2 text-sm text-muted-foreground">{count} {count === 1 ? "usuario" : "usuarios"}</p>}
        <RemoteState {...users} />
      </div>
      <button type="button" onClick={onView} aria-label={"Ver usuarios de " + role.name}
        className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-secondary" title="Ver usuarios del rol">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">group</span>
      </button>
    </header>
    {role.permissions?.length ? <ul className="space-y-1.5" aria-label={"Permisos del rol " + role.name}>
      {role.permissions.map((permission) => <li key={permission.code} className="flex items-start gap-2 text-sm">
        <span aria-hidden="true" className={"inline-block w-4 shrink-0 text-center font-semibold " + (permission.granted ? "text-brand-text" : "text-danger-muted")}>
          {permission.granted ? "✓" : "×"}
        </span>
        <span className={permission.granted ? "text-foreground" : "text-muted-foreground"}>
          <span className="sr-only">{permission.granted ? "Concedido: " : "Sin conceder: "}</span>
          {permission.name}<span className="sr-only">{permission.scope === "GLOBAL" ? " (global)" : " (sucursal)"}</span>
        </span>
      </li>)}
    </ul> : <p className="text-sm text-muted-foreground">El catálogo no devolvió permisos para este rol.</p>}
  </article>;
}

function UserDetails({ id, roles, branches, onClose, onChanged, currentUserId, currentRole, ...props }: ScreenProps & {
  currentUserId: number; currentRole: string | null;
  id: number; roles?: CatalogItem[]; branches?: CatalogItem[];
  onClose: () => void; onChanged: (notice: string) => void;
}) {
  const { token, permissions, onUnauthorized } = props;
  const url = `/users/${id}`;
  const profile = useResource<User>(url, token, onUnauthorized);
  const actualRoles = useResource<CatalogItem[]>(url + "/roles", token, onUnauthorized);
  const history = useResource<Assignment[]>(url + "/assignments", token, onUnauthorized);
  const [action, setAction] = useState<"edit" | BranchAction | null>("edit");
  const mutation = useMutation(onUnauthorized);
  const user = profile.data;

  function refreshed(message: string) {
    setAction(null);
    profile.reload();
    actualRoles.reload();
    history.reload();
    onChanged(message);
  }

  if (action === "edit") {
    return user
      ? <UserEditor {...props} user={user} roles={roles}
          canChangePassword={currentRole === "SUPER_ADMIN" || !user.roles.some((item) => item.code === "SUPER_ADMIN")}
          onClose={onClose}
          onDetails={() => setAction(null)} onSaved={() => { refreshed("Usuario actualizado."); onClose(); }} />
      : <RecordDialog title="Editar usuario" onClose={onClose}><RemoteState {...profile} /></RecordDialog>;
  }

  return <RecordDialog title={user ? displayName(user) : "Ficha de usuario"} onClose={() => { if (!mutation.pending) onClose(); }}>
    {user && <div className="flex items-center gap-3">
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-action font-bold text-white">
        {user.first_name.charAt(0)}{user.last_name.charAt(0)}
      </span>
      <p className="text-sm font-semibold text-muted-foreground">{user.username}</p>
    </div>}
    <RemoteState {...profile} />
    {user && <>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {[["Estado", user.is_active ? "Activo" : "Inactivo"], ["Código de empleado", user.employee_code],
          ["Correo", user.email], ["Sucursal actual", user.current_assignment?.branch.name ?? "Sin asignación"],
          ["Roles", (actualRoles.data ?? user.roles).map((item) => item.name).join(", ") || "Sin rol"]].map(([label, value]) =>
          <div key={label} className="rounded-xl bg-surface-soft p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words font-semibold">{value || "—"}</dd></div>)}
      </dl>
      <RemoteState {...actualRoles} />
      {!action && <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={mutation.pending} onClick={() => setAction("edit")}>Editar usuario</button>
        {(user.id !== currentUserId || !user.is_active) && <button type="button" className={button} disabled={mutation.pending} onClick={() => {
          const active = !user.is_active;
          void mutation.run(() => api(url + (active ? "/activate" : "/deactivate"), { method: "POST" }, token),
            () => refreshed(active ? "Usuario activado." : "Usuario desactivado."));
        }}>{user.is_active ? "Desactivar usuario" : "Activar usuario"}</button>}
        {user.is_active && permissions.includes("ASSIGN_USER_BRANCH") &&
          <button type="button" className={button} disabled={mutation.pending} onClick={() => setAction("assign")}>Asignar sucursal</button>}
        {user.is_active && permissions.includes("MOVE_USER_BRANCH") &&
          <button type="button" className={button} disabled={mutation.pending} onClick={() => setAction("transfer")}>Trasladar usuario</button>}
      </div>}
      {mutation.error && <p role="alert" className="text-sm text-danger-text">{mutation.error}</p>}
      {(action === "assign" || action === "transfer") && <BranchForm {...props} userId={id} branches={branches}
        allowAssign={action === "assign"} allowTransfer={action === "transfer"} onSaved={refreshed} onClose={() => setAction(null)} />}
    </>}
    <div className="space-y-2 border-t border-border pt-3 text-sm">
      <h3 className="font-semibold">Historial de asignaciones</h3>
      <RemoteState {...history} />
      {history.data && (history.data.length ? <ul className="space-y-2">{history.data.map((item) =>
        <li key={item.id}><span className="font-medium">{item.branch.name}</span> · {assignmentStatus[item.status] ?? item.status}
          <span className="block text-muted-foreground">{formatDate(item.valid_from)} a {item.valid_until ? formatDate(item.valid_until) : "sin fecha de fin"}{item.reason ? ` · ${item.reason}` : ""}</span></li>
      )}</ul> : <p className="text-muted-foreground">Este usuario no tiene asignaciones.</p>)}
    </div>
  </RecordDialog>;
}

function UserEditor({ user, roles, branches, token, onUnauthorized, onSaved, onClose, onDetails, canChangePassword = false }: ScreenProps & {
  user?: User; roles?: CatalogItem[]; branches?: CatalogItem[];
  onSaved: (user: User) => void; onClose: () => void; onDetails?: () => void; canChangePassword?: boolean;
}) {
  const mutation = useMutation(onUnauthorized);
  const [passwordError, setPasswordError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values = { first_name: text(fields, "first_name"), last_name: text(fields, "last_name"),
      email: text(fields, "email"), employee_code: text(fields, "employee_code") };
    const roleCode = text(fields, "role_code");
    if (!values.first_name || !values.last_name) return;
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
          username: text(fields, "username"), password,
          role_code: roleCode || null, branch_id: branchId || null };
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
      {!user && <>
        <Field label="Nombre de usuario"><input className={control} name="username" required maxLength={80} pattern=".*\S.*" autoComplete="off" /></Field>
        <Field label="Contraseña inicial (mínimo 8 caracteres)"><input className={control} type="password" name="password" required minLength={8} maxLength={256} autoComplete="new-password" /></Field>
      </>}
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
      {!user && branches && <Field label="Sucursal inicial"><select className={control} name="branch_id" defaultValue="">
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
