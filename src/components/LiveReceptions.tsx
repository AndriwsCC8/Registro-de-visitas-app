import { useState } from "react";
import RecordDialog from "./RecordDialog";
import { button, control, displayName, formatDate, pageQuery, Pager, RemoteState, statuses, useResource, type CatalogItem, type Page, type ScreenProps, type Visit } from "./liveRecords";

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

  return <section className="space-y-4 text-foreground" aria-label="Recepciones institucionales">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-bold">Recepciones</h2>
        <p className="text-sm text-muted-foreground">Consulta las visitas y los usuarios asignados a cada recepción.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <select className={control + " !w-auto"} aria-label="Región" value={region} onChange={(event) => setRegion(event.target.value)}>
          <option value="">Todas las regiones</option>
          {regions.map((item) => <option key={item}>{item}</option>)}
        </select>
        <input className={control + " !w-auto"} aria-label="Buscar recepción" placeholder="Buscar recepción…" type="search"
          value={search} onChange={(event) => setSearch(event.target.value)} />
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
    {selected && <ReceptionDetails key={selected.id} branch={selected} token={token} permissions={permissions}
      onUnauthorized={onUnauthorized} onClose={() => setSelected(null)} />}
  </section>;
}

function ReceptionCard({ branch, token, permissions, onUnauthorized, total, inside, onOpen }: ScreenProps & {
  branch: Reception; total?: number; inside?: number; onOpen: () => void;
}) {
  const users = useResource<Page<ReceptionUser>>(permissions.includes("MANAGE_USERS")
    ? "/users?page_size=1&branch_id=" + branch.id : null, token, onUnauthorized);
  const metrics = [["Visitas", total], ["Adentro", inside], ["Usuarios", users.data?.total]] as const;
  return <article className={card + " relative hover:border-ring"}>
    <h3>
      <button type="button" onClick={onOpen} aria-haspopup="dialog"
        className="flex w-full items-center gap-3 text-left after:absolute after:inset-0 after:rounded-2xl">
        <span aria-hidden="true" className="material-symbols-outlined grid size-10 shrink-0 place-items-center rounded-xl bg-success-soft text-brand-text">store</span>
        <span><span className="block font-bold">{branch.name}</span>
          {branch.region && <span className="block text-xs text-muted-foreground">{branch.region}</span>}</span>
      </button>
    </h3>
    <dl className="my-4 grid grid-cols-3 gap-2 text-center">
      {metrics.map(([label, value]) => <div key={label} className="rounded-xl bg-surface-soft p-2">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="font-extrabold text-brand-text">{value === undefined ? "—" : number.format(value)}</dd>
      </div>)}
    </dl>
    {branch.address && <p className="flex gap-2 text-xs text-muted-foreground">
      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">location_on</span>{branch.address}
    </p>}
  </article>;
}

function ReceptionDetails({ branch, token, permissions, onUnauthorized, onClose }: ScreenProps & {
  branch: Reception; onClose: () => void;
}) {
  const [tab, setTab] = useState<"visits" | "users">("visits");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const canReadUsers = permissions.includes("MANAGE_USERS");
  const filters = { branch_id: String(branch.id), status };
  const visits = useResource<Page<Visit>>(tab === "visits" ? "/reports/visits?" + pageQuery(page, filters) : null, token, onUnauthorized);
  const users = useResource<Page<ReceptionUser>>(tab === "users" && canReadUsers
    ? "/users?" + pageQuery(page, { branch_id: filters.branch_id }) : null, token, onUnauthorized);
  const current = tab === "visits" ? visits : users;

  return <RecordDialog title={branch.name} onClose={onClose}>
    <div className="space-y-1 text-sm text-muted-foreground">
      {branch.region && <p>{branch.region}</p>}
      {branch.address && <p>{branch.address}</p>}
      {branch.phone && <p>{branch.phone}</p>}
    </div>
    <div className="flex flex-wrap gap-2" aria-label="Datos de la recepción">
      {([["visits", "Visitas"], ["users", "Usuarios asignados"]] as const).filter(([key]) => key !== "users" || canReadUsers)
        .map(([key, label]) => <button key={key} type="button" className={button} aria-pressed={tab === key}
          onClick={() => { setTab(key); setPage(1); }}>{label}</button>)}
      {tab === "visits" && <select className={control + " !w-auto"} aria-label="Estado de visita" value={status}
        onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
        <option value="">Todos los estados</option>
        {Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>}
    </div>
    <RemoteState {...current} />
    {current.data?.total === 0 && <p className="text-sm text-muted-foreground">{tab === "visits" ? "No hay visitas para esta selección." : "No hay usuarios asignados."}</p>}
    {tab === "visits" && !!visits.data?.items.length && <ul className="divide-y divide-[#E8EFF8]">
      {visits.data.items.map((visit) => <li key={visit.id} className="space-y-1 py-3 text-sm">
        <p className="font-bold">#{visit.id} · {displayName(visit.visitor)}</p>
        <p>{visit.reason.name} · {statuses[visit.status] ?? visit.status}</p>
        <p className="text-muted-foreground">Entrada {formatDate(visit.entry_at)} · Salida {formatDate(visit.exit_at)}</p>
        {visit.visited_person && <p className="text-muted-foreground">Anfitrión: {visit.visited_person}</p>}
        {visit.destination && <p className="text-muted-foreground">Destino: {visit.destination}</p>}
      </li>)}
    </ul>}
    {tab === "users" && !!users.data?.items.length && <ul className="divide-y divide-[#E8EFF8]">
      {users.data.items.map((user) => <li key={user.id} className="space-y-1 py-3 text-sm">
        <p className="font-bold">{displayName(user)} · {user.username}</p>
        <p className="text-muted-foreground">{user.roles.map((role) => role.name).join(", ") || "Sin rol"} · {user.is_active ? "Activo" : "Inactivo"}</p>
      </li>)}
    </ul>}
    {!!current.data?.total && <Pager page={page} total={current.data.total} onPage={setPage} />}
  </RecordDialog>;
}
