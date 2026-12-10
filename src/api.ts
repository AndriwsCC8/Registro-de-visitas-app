const apiBase = (import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? "http://localhost:5045/api" : "/api")).replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly detail?: string) {
    super(`HTTP ${status}`);
  }
}

export async function api<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (options.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(apiBase + path, { ...options, headers });
  if (!response.ok) {
    const error: { detail?: unknown } | null = await response.json().catch(() => null);
    throw new ApiError(response.status, typeof error?.detail === "string" ? error.detail : undefined);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

interface ApiUser {
  id: number;
  first_name: string;
  last_name: string;
  role: string | null;
  branch: { id: number; code: string; name: string } | null;
}

export interface Session {
  token: string;
  identity: ApiUser;
  idleSessionMinutes: number;
  permissions: string[];
}

export async function signIn(username: string, password: string): Promise<Session> {
  const { access_token: token } = await api<{ access_token: string }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  return loadSession(token);
}

export async function loadSession(token: string, signal?: AbortSignal): Promise<Session> {
  const identity = await api<ApiUser>("/auth/me", { signal }, token);
  const checks: Array<[string, number?]> = [
    ["VIEW_GLOBAL_REPORTS"], ["MANAGE_USERS"], ["ASSIGN_USER_BRANCH"], ["MOVE_USER_BRANCH"],
    ["MANAGE_BRANCHES"], ["MANAGE_VISITOR_TYPES"], ["MANAGE_VISIT_REASONS"], ["VIEW_AUDIT_LOGS"],
  ];
  if (identity.branch) {
    const branch = identity.branch.id;
    for (const code of ["VIEW_DASHBOARD", "VIEW_REPORTS", "VIEW_VISITS", "CREATE_VISIT", "UPDATE_VISIT", "VIEW_VISITORS", "CREATE_VISITOR", "UPDATE_VISITOR"]) {
      checks.push([code, branch]);
    }
  }
  const permissions = await Promise.all(checks.map(async ([code, branchId]) => {
    const query = branchId === undefined ? "" : `?branch_id=${branchId}`;
    const result = await api<{ allowed: boolean }>(`/auth/permissions/${code}${query}`, { signal }, token);
    return result.allowed ? code : null;
  }));
  const settings = await api<{ idle_session_minutes: number }>("/configuration/session", { signal }, token);
  return { token, identity, idleSessionMinutes: settings.idle_session_minutes, permissions: permissions.filter((code) => code !== null) };
}

export function apiMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return "No fue posible autenticar la sesión.";
    if (error.status === 403) return "No tienes permiso para realizar esta operación.";
    if (error.status === 404) return "El registro solicitado no está disponible.";
    if (error.status === 409) {
      if (error.detail === "The identification is already registered.")
        return "Ya existe un visitante con esa cédula o pasaporte. Búscalo como visitante registrado.";
      if (error.detail === "The phone number is already registered.")
        return "Ese teléfono ya está registrado. Solo pueden compartirlo contratistas de la misma empresa.";
      if (error.detail === "The phone number is being updated. Retry the operation.")
        return "Ese teléfono se está actualizando. Intenta guardar de nuevo.";
      if (error.detail === "The username is already registered.") return "Ese nombre de usuario ya está en uso.";
      if (error.detail === "The badge is still assigned or the contractor already has an active visit.")
        return "El carnet sigue asignado o el contratista ya tiene una visita activa. Si la visita anterior terminó, confirma la devolución del carnet en su detalle.";
      if (error.detail === "The badge or contractor already has an active visit.")
        return "El carnet o el contratista ya tiene una visita activa. Consulta el registro existente o registra su salida.";
      if (error.detail === "Another active superadministrator at the same office is required.")
        return "Debe quedar otro superadministrador activo en esta misma oficina.";
      if (error.detail === "The superadministrator must have a current active office before deactivation.")
        return "El superadministrador debe tener una oficina activa asignada antes de poder desactivarlo.";
      if (error.detail === "You cannot deactivate your own account.")
        return "No puedes desactivar tu propia cuenta.";
    }
    if (error.status === 409) return "El registro cambió o los datos ya existen. Revisa la información antes de volver a intentar.";
    if (error.status === 422) return "Revisa los datos ingresados.";
  }
  return "No fue posible comunicarse con el servicio. Intenta de nuevo.";
}
