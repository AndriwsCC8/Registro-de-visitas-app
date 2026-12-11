import { useState } from "react";
import { UserEditor } from "./LiveUsers";
import { button, displayName, primary, pageQuery, Pager, RemoteState, statuses, useResource, type CatalogItem, type Page, type ScreenProps, type Visit } from "./liveRecords";

interface Reception extends CatalogItem {
  region: string | null;
  address: string | null;
  phone: string | null;
}

interface ReceptionUser {
  id: number;
  first_name: string;
  last_name: string;
  username: string;
  email: string | null;
  is_active: boolean;
  roles: CatalogItem[];
}

type BranchTotals = { items: { code: string; total: number }[] };
const number = new Intl.NumberFormat("es-DO");
const card = "rounded-2xl border border-border bg-card p-5";

export default function LiveReceptions({ token, permissions, onUnauthorized }: ScreenProps) {
  const [search, setSearch] = useState("");
  const [region, setRegion] = useState("");
  const [selected, setSelected] = useState<Reception | null>(null);
  const branches = useResource<Reception[]>("/branches", token, onUnauthorized);
  const visits = useResource<BranchTotals>("/reports/visits/summary?group_by=branch", token, onUnauthorized);
  const active = useResource<BranchTotals>("/reports/visits/summary?group_by=branch&status=ACTIVE", token, onUnauthorized);
  const totals = new Map(visits.data?.items.map((item) => [item.code, item.total]));
  const inside = new Map(active.data?.items.map((item) => [item.code, item.total]));
  const regions = [...new Set(branches.data?.flatMap((branch) => branch.region ? [branch.region] : []))].sort();
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const term = normalize(search.trim());
  const visible = branches.data?.filter((branch) => (!region || branch.region === region) &&
    normalize([branch.name, branch.region, branch.address].join(" ")).includes(term));

  if (selected) return <ReceptionDetails key={selected.id} branch={selected} token={token} permissions={permissions}
    onUnauthorized={onUnauthorized} onClose={() => setSelected(null)} />;

  return <section className="space-y-4 text-foreground" aria-label="Recepciones institucionales">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-bold">Recepciones</h2>
        <p className="text-xs text-muted-foreground">Consulta las visitas y los usuarios asignados a cada recepción.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <select className="rounded-xl border border-border bg-background px-3 py-2 text-sm" aria-label="Región" value={region} onChange={(event) => setRegion(event.target.value)}>
          <option value="">Todas las regiones</option>
          {regions.map((item) => <option key={item}>{item}</option>)}
        </select>
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 focus-within:ring-2 focus-within:ring-ring">
          <span className="material-symbols-outlined text-[16px] text-muted-foreground" aria-hidden="true">search</span>
          <input className="w-36 min-w-0 bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
            aria-label="Buscar recepción" placeholder="Buscar recepción…" type="search"
            value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
      </div>
    </div>
    <RemoteState {...branches} />
    <RemoteState {...visits} />
    <RemoteState {...active} />
    {visible?.length === 0 && <p className={card}>No hay recepciones que coincidan con la búsqueda.</p>}
    <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
      {visible?.map((branch) => <ReceptionCard key={branch.id} branch={branch} token={token}
        permissions={permissions} onUnauthorized={onUnauthorized} onOpen={() => setSelected(branch)}
        total={visits.data ? totals.get(branch.code) ?? 0 : undefined}
        inside={active.data ? inside.get(branch.code) ?? 0 : undefined} />)}
    </div>
  </section>;
}

function ReceptionCard({ branch, token, permissions, onUnauthorized, total, inside, onOpen }: ScreenProps & {
  branch: Reception; total?: number; inside?: number; onOpen: () => void;
}) {
  const users = useResource<Page<ReceptionUser>>(permissions.includes("MANAGE_USERS")
    ? "/users?page_size=1&branch_id=" + branch.id : null, token, onUnauthorized);
  const metrics = [["Visitas", total], ["Adentro", inside], ["Usuarios", users.data?.total]] as const;
  return <article className="relative flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 hover:shadow-md focus-within:ring-2 focus-within:ring-ring">
    <h3>
      <button type="button" onClick={onOpen}
        className="flex w-full items-center gap-3 text-left after:absolute after:inset-0 after:rounded-2xl">
        <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-success-soft text-brand-text">
          <span className="material-symbols-outlined text-[20px]">store</span>
        </span>
        <span className="min-w-0"><span className="block text-sm font-bold">{branch.name}</span>
          {branch.region && <span className="block text-xs text-muted-foreground">{branch.region}</span>}</span>
      </button>
    </h3>
    <dl className="grid grid-cols-3 gap-2 text-center">
      {metrics.map(([label, value]) => <div key={label} className="flex flex-col-reverse rounded-xl bg-surface-raised px-1 py-2">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-sm font-extrabold tabular-nums text-brand-text">{value === undefined ? "—" : number.format(value)}</dd>
      </div>)}
    </dl>
    <p className="flex items-start gap-2 text-xs text-muted-foreground">
      <span className="material-symbols-outlined shrink-0 text-[14px]" aria-hidden="true">location_on</span>{branch.address || branch.region || "Ubicación sin registrar"}
    </p>
  </article>;
}

const dayInRD = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo", year: "numeric", month: "2-digit", day: "2-digit" });
const timeInRD = new Intl.DateTimeFormat("es-DO", { timeZone: "America/Santo_Domingo", hour: "numeric", minute: "2-digit" });

function ReceptionDetails({ branch, token, permissions, onUnauthorized, onClose }: ScreenProps & {
  branch: Reception; onClose: () => void;
}) {
  const [visitPage, setVisitPage] = useState(1);
  const [userPage, setUserPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");
  const canReadUsers = permissions.includes("MANAGE_USERS");
  const canCreate = canReadUsers && permissions.includes("ASSIGN_USER_BRANCH");
  const branchFilter = { branch_id: String(branch.id) };
  const start = new Date(dayInRD.format(new Date()) + "T00:00:00-04:00");
  const end = new Date(start.getTime() + 86_400_000);
  const visits = useResource<Page<Visit>>("/reports/visits?" + pageQuery(visitPage, {
    ...branchFilter, date_from: start.toISOString(), date_to: end.toISOString(),
  }), token, onUnauthorized);
  const active = useResource<Page<Visit>>("/reports/visits?" + new URLSearchParams({ ...branchFilter, status: "ACTIVE", page_size: "1" }), token, onUnauthorized);
  const users = useResource<Page<ReceptionUser>>(canReadUsers
    ? "/users?" + pageQuery(userPage, branchFilter) : null, token, onUnauthorized);
  const receptionists = useResource<Page<ReceptionUser>>(canReadUsers
    ? "/users?" + new URLSearchParams({ ...branchFilter, role_code: "RECEPTIONIST", page_size: "1" }) : null, token, onUnauthorized);
  const roles = useResource<CatalogItem[]>(canCreate && creating ? "/roles" : null, token, onUnauthorized);
  const metrics = [
    ["Visitas Hoy", visits.data?.total, "badge"],
    ["En Instalaciones", active.data?.total, "how_to_reg"],
    ["Recepcionistas Asignados", receptionists.data?.total, "groups"],
  ] as const;

  return <section className="space-y-5 text-foreground" aria-labelledby="reception-title">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onClose} aria-label="Volver a todas las recepciones" title="Volver a todas las recepciones"
          className="grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-secondary">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
        </button>
        <div>
          <h2 id="reception-title" className="text-lg font-bold">{branch.name}</h2>
          <p className="text-xs text-muted-foreground">{[branch.address || branch.region || "Ubicación sin registrar", branch.phone].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      {canCreate && <button type="button" className={primary + " inline-flex items-center gap-2"} aria-haspopup="dialog"
        onClick={() => { setNotice(""); setCreating(true); }}>
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">person_add</span>
        Nuevo Usuario en esta Recepción
      </button>}
    </header>
    {notice && <p role="status" className="text-sm text-brand-text">{notice}</p>}
    <RemoteState {...active} />
    <RemoteState {...receptionists} />
    <div className="grid gap-4 sm:grid-cols-3">
      {metrics.map(([label, total, icon]) => <article key={label} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-success-soft text-brand-text" aria-hidden="true">
          <span className="material-symbols-outlined text-[20px] leading-none">{icon}</span>
        </span>
        <div><p className="text-xl font-extrabold">{total === undefined ? "—" : number.format(total)}</p>
          <p className="text-xs text-muted-foreground">{label}</p></div>
      </article>)}
    </div>
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,24%)]">
      <section className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm" aria-label="Visitas de esta Recepción">
        <h3 className="border-b border-border px-5 py-4 font-semibold">Visitas de esta Recepción</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-raised text-xs text-muted-foreground"><tr>
              {["ID", "Visitante", "Identificación", "Persona a quien visita", "Hora", "Estado"].map((label) =>
                <th className="whitespace-nowrap px-4 py-3 font-semibold" scope="col" key={label}>{label}</th>)}
            </tr></thead>
            <tbody>
              {visits.data?.items.map((visit) => <tr key={visit.id} className="border-t border-line">
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">V-{String(visit.id).padStart(5, "0")}</td>
                <td className="px-4 py-3 font-semibold">{displayName(visit.visitor)}</td>
                <td className="px-4 py-3 text-muted-foreground">{visit.visitor.identification || "—"}</td>
                <td className="px-4 py-3">{visit.visited_person || "—"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{timeInRD.format(new Date(visit.entry_at))}</td>
                <td className="px-4 py-3"><StatusBadge label={statuses[visit.status] ?? visit.status} active={visit.status === "ACTIVE"} /></td>
              </tr>)}
              {(visits.loading || visits.error) && <tr><td colSpan={6} className="p-5"><RemoteState {...visits} /></td></tr>}
              {visits.data?.total === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                <span className="material-symbols-outlined mb-3 block text-[32px]" aria-hidden="true">event_busy</span>
                Sin visitas registradas en esta recepción hoy
              </td></tr>}
            </tbody>
          </table>
        </div>
        {!!visits.data?.total && <div className="border-t border-line p-4"><Pager page={visitPage} total={visits.data.total} onPage={setVisitPage} /></div>}
      </section>
      <section className={card + " space-y-4 shadow-sm"} aria-label="Usuarios de esta Recepción">
        <h3 className="font-semibold">Usuarios de esta Recepción</h3>
        <RemoteState {...users} />
        {users.data?.total === 0 && <p className="text-sm text-muted-foreground">No hay usuarios asignados.</p>}
        {!!users.data?.items.length && <ul className="space-y-2">{users.data.items.map((user) =>
          <li key={user.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-raised p-3 text-sm">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-action font-bold text-white" aria-hidden="true">
              {user.first_name.charAt(0)}{user.last_name.charAt(0)}
            </span>
            <div className="min-w-0 flex-1 break-words"><p className="font-semibold">{displayName(user)}</p>
              <p className="text-xs text-muted-foreground">{user.email || user.username}</p></div>
            <StatusBadge label={user.is_active ? "Activo" : "Inactivo"} active={user.is_active} />
          </li>)}</ul>}
        {!!users.data?.total && <Pager page={userPage} total={users.data.total} onPage={setUserPage} />}
      </section>
    </div>
    {creating && <UserEditor token={token} permissions={permissions} onUnauthorized={onUnauthorized} initialBranch={branch}
      roles={roles.data} onClose={() => setCreating(false)} onSaved={() => {
        setCreating(false); setUserPage(1); users.reload(); receptionists.reload(); setNotice("Usuario creado en esta recepción.");
      }} />}
  </section>;
}

function StatusBadge({ label, active }: { label: string; active: boolean }) {
  return <span className={"whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold " +
    (active ? "bg-success-soft text-brand-text" : "bg-neutral-soft text-muted-foreground")}>{label}</span>;
}