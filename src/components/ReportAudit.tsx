import { useState } from "react";
import { formatDate, pageQuery, Pager, panel, RemoteState, useResource, type Page, type ScreenProps } from "./liveRecords";

interface AuditEntry {
  id: number;
  action: string;
  entity_type: string;
  entity_id: number | null;
  actor_user_id: number | null;
  actor_username: string | null;
  entity_username: string | null;
  actor_branch_name: string | null;
  created_at: string;
}

export default function ReportAudit({ token, onUnauthorized }: Pick<ScreenProps, "token" | "onUnauthorized">) {
  const [page, setPage] = useState(1);
  const audit = useResource<Page<AuditEntry>>("/audit-logs?" + pageQuery(page, {}), token, onUnauthorized);

  return <section className={panel} aria-label="Registro de auditoría">
    <h2 className="font-bold">Registro de auditoría</h2>
    <RemoteState {...audit} />
    {audit.data && (audit.data.items.length ? <>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface-soft text-muted-foreground"><tr>
            {["Fecha", "Acción", "Registro", "Usuario", "Sucursal"].map((label) => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}
          </tr></thead>
          <tbody>{audit.data.items.map((entry) => <tr key={entry.id} className="border-t border-line">
            <td className="whitespace-nowrap px-4 py-3">{formatDate(entry.created_at)}</td>
            <td className="px-4 py-3 font-semibold">{entry.action}</td>
            <td className="px-4 py-3">{entry.entity_username ?? (entry.entity_type + (entry.entity_id === null ? "" : " #" + entry.entity_id))}</td>
            <td className="px-4 py-3">{entry.actor_username ?? (entry.actor_user_id === null ? "—" : "#" + entry.actor_user_id)}</td>
            <td className="px-4 py-3">{entry.actor_branch_name ?? "—"}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <Pager page={page} total={audit.data.total} onPage={setPage} />
    </> : <p className="text-sm text-muted-foreground">No hay eventos de auditoría.</p>)}
  </section>;
}
