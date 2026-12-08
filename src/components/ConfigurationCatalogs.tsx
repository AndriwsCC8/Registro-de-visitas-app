import { RemoteState, useResource, type CatalogItem, type ScreenProps } from "./liveRecords";

const catalogs = [
  { permission: "MANAGE_BRANCHES", path: "/branches?include_inactive=true", title: "Recepciones", icon: "store" },
  { permission: "MANAGE_BRANCHES", path: "/branch-types?include_inactive=true", title: "Tipos de recepción", icon: "business" },
  { permission: "MANAGE_VISITOR_TYPES", path: "/visitor-types?include_inactive=true", title: "Tipos de visitante", icon: "groups" },
  { permission: "MANAGE_VISIT_REASONS", path: "/visit-reasons?include_inactive=true", title: "Motivos de visita", icon: "badge" },
] as const;

export default function ConfigurationCatalogs({ token, onUnauthorized, permissions }: ScreenProps) {
  return <section className="space-y-4 text-foreground" aria-label="Configuración institucional">
    <p className="text-sm text-muted-foreground">Consulta los catálogos institucionales configurados para el sistema.</p>
    <div className="grid gap-4 lg:grid-cols-2">
      {catalogs.filter(({ permission }) => permissions.includes(permission)).map(({ path, title, icon }) =>
        <CatalogSection key={path} path={path} title={title} icon={icon} token={token} onUnauthorized={onUnauthorized} />)}
    </div>
  </section>;
}

function CatalogSection({ path, title, icon, token, onUnauthorized }: Pick<ScreenProps, "token" | "onUnauthorized"> & {
  path: string; title: string; icon: string;
}) {
  const catalog = useResource<Array<CatalogItem & { is_active: boolean }>>(path, token, onUnauthorized);
  return <article className="overflow-hidden rounded-2xl border border-border bg-card">
    <h2 className="flex items-center gap-3 border-b border-border bg-surface-raised px-5 py-4 font-bold">
      <span className="material-symbols-outlined text-brand-text" aria-hidden="true">{icon}</span>{title}
    </h2>
    <div className="p-5">
      <RemoteState {...catalog} />
      {catalog.data && (catalog.data.length ? <ul className="divide-y divide-[#E8EFF8]">
        {catalog.data.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <span>{item.name}</span>
          <span className={item.is_active ? "rounded-full bg-success-soft px-2.5 py-1 text-xs text-brand-text" : "rounded-full bg-neutral-soft px-2.5 py-1 text-xs text-muted-foreground"}>
            {item.is_active ? "Activo" : "Inactivo"}
          </span>
        </li>)}
      </ul> : <p className="text-sm text-muted-foreground">No hay registros en este catálogo.</p>)}
    </div>
  </article>;
}
