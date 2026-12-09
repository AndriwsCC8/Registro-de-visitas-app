const storageKey = "senasa-tab-session";

export interface SavedSession {
  token: string;
  lastActivity: number;
  idleMinutes: number;
  view: string;
}

export function readTabSession(): SavedSession | null {
  try {
    const data = JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as SavedSession | null;
    return data && typeof data.token === "string" && Number.isFinite(data.lastActivity) &&
      Number.isFinite(data.idleMinutes) && data.idleMinutes > 0 && typeof data.view === "string" ? data : null;
  } catch { return null; }
}

export function writeTabSession(session: SavedSession | null) {
  try {
    if (session) sessionStorage.setItem(storageKey, JSON.stringify(session));
    else sessionStorage.removeItem(storageKey);
  } catch { /* In-memory session still works when storage is unavailable. */ }
}

export function tokenExpiry(token: string) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(payload));
    return Number.isFinite(exp) ? exp * 1000 : 0;
  } catch { return 0; }
}

export function sessionDeadline(token: string, lastActivity: number, idleMinutes: number) {
  return Math.min(tokenExpiry(token), lastActivity + idleMinutes * 60_000);
}
