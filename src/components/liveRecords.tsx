import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, apiMessage } from "../api";

export interface Page<T> { items: T[]; total: number }
export interface CatalogItem { id: number; code: string; name: string }
export interface Visitor {
  id: number;
  first_name: string;
  last_name: string;
  identification: string | null;
  phone: string | null;
  email: string | null;
  contact_masked: boolean;
  branch_visit_count?: number | null;
  last_branch_visit_at?: string | null;
  company: string | null;
  visitor_type: CatalogItem | null;
  is_active: boolean;
}

export interface Visit {
  id: number;
  visitor: Pick<Visitor, "id" | "first_name" | "last_name" | "identification">;
  reason: CatalogItem;
  entry_at: string;
  exit_at: string | null;
  badge_return_pending: boolean;
  completed_by: { first_name: string; last_name: string; username: string } | null;
  destination: string | null;
  visited_person: string | null;
  notes: string | null;
  registration_details?: {
    badge_number: string | null;
    management: string | null;
    department: string;
    floor: string;
    estimated_minutes: number | null;
    expected_end_date: string | null;
    reason_detail: string | null;
    visitor_type: string | null;
    visitor_type_code?: string | null;
    equipment: { type: string; brand: string | null; model: string | null; serial: string | null; description: string | null }[];
  } | null;
  status: string;
}

export interface ScreenProps {
  token: string;
  permissions: string[];
  onUnauthorized: () => void;
}

export const pageSize = 20;
export const control = "w-full rounded-lg border border-border bg-card px-3 py-2 text-sm";
export const button = "rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-brand-text disabled:opacity-50";
export const primary = "rounded-lg bg-brand-strong px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
export const panel = "space-y-3 rounded-2xl border border-border bg-card p-4";
export const statuses: Record<string, string> = { ACTIVE: "Activa", COMPLETED: "Completada", CANCELLED: "Cancelada" };
const dates = new Intl.DateTimeFormat("es-DO", { dateStyle: "short", timeStyle: "short", timeZone: "America/Santo_Domingo" });

export function formatDate(value: string | null) {
  return value ? dates.format(new Date(value)) : "—";
}

export function displayName(person: Pick<Visitor, "first_name" | "last_name">) {
  return `${person.first_name} ${person.last_name}`;
}

export function pageQuery(page: number, filters: Record<string, string>) {
  const query = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  Object.entries(filters).forEach(([name, value]) => { if (value) query.set(name, value); });
  return query.toString();
}

export function useResource<T>(path: string | null, token: string, onUnauthorized: () => void) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>();
  const key = `${path}|${version}`;
  useEffect(() => {
    if (!path) return;
    const request = new AbortController();
    api<T>(path, { signal: request.signal }, token).then((data) => {
      if (!request.signal.aborted) setState({ key, data });
    }).catch((error: unknown) => {
      if (request.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) onUnauthorized();
      else setState({ key, error: apiMessage(error) });
    });
    return () => request.abort();
  }, [key, path, token, onUnauthorized]);

  return {
    data: state?.key === key ? state.data : undefined,
    error: state?.key === key ? state.error : undefined,
    loading: !!path && state?.key !== key,
    reload: () => setVersion((value) => value + 1),
  };
}

export function useMutation(onUnauthorized: () => void) {
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function run<T>(action: () => Promise<T>, onSuccess: (result: T) => void) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    try {
      const result = await action();
      onSuccess(result);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onUnauthorized();
      else setError(apiMessage(failure));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  return { pending, error, run, clear: () => setError("") };
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1 text-sm text-foreground"><span>{label}</span>{children}</label>;
}

export function RemoteState({ loading, error, reload }: { loading: boolean; error?: string; reload: () => void }) {
  if (loading) return <p role="status" className="text-sm text-muted-foreground">Cargando datos…</p>;
  if (error) return <div className="space-y-2"><p role="alert" className="text-sm text-danger-text">{error}</p><button type="button" className={button} onClick={reload}>Reintentar</button></div>;
  return null;
}

export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const pageCount = Math.ceil(total / pageSize);
  const nearby = Array.from({ length: 5 }, (_, index) => page - 2 + index)
    .filter((number) => number > 1 && number < pageCount);
  const pages = [1, ...nearby, pageCount];

  return <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
    <span>Total: {new Intl.NumberFormat("es-DO").format(total)}</span>
    {pageCount > 1 && <nav aria-label="Páginas de resultados" className="flex flex-wrap items-center gap-1.5">
      {pages.map((number, index) => <span key={number} className="flex items-center gap-1.5">
        {index > 0 && number - pages[index - 1] > 1 && <span aria-hidden="true">…</span>}
        <button type="button" className={(number === page ? primary : button) + " min-w-9 px-2"}
          aria-current={number === page ? "page" : undefined} aria-label={"Página " + number}
          onClick={() => onPage(number)}>{number}</button>
      </span>)}
    </nav>}
  </div>;
}
