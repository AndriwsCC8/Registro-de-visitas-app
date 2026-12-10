import { useState } from "react";
import ThemeToggle, { type ThemeControl } from "./ThemeToggle";
import senasaLogo from "../assets/logoSeNaSa.jpg";
import backgroundImage from "../assets/background SeNaSa.jpg";
import { ApiError, apiMessage, signIn, type Session } from "../api";

export default function Login({ onLogin, theme }: { onLogin: (session: Session) => void; theme: ThemeControl }) {
  const [error, setError] = useState("");

  const [pending, setPending] = useState(false);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    const username = String(fields.get("username") ?? "").trim();
    const password = String(fields.get("password") ?? "");
    if (pending || !username || !password) return;
    setError("");
    setPending(true);
    try {
      onLogin(await signIn(username, password));
    } catch (error) {
      setError(error instanceof ApiError && error.status === 401
        ? "Usuario o contraseña incorrectos."
        : apiMessage(error));
      const passwordInput = form.elements.namedItem("password");
      if (passwordInput instanceof HTMLInputElement) passwordInput.value = "";
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      className="relative flex h-full items-start justify-center overflow-y-auto overscroll-y-contain p-4"
      style={{
        backgroundImage: `linear-gradient(rgba(8, 29, 36, 0.55), rgba(8, 29, 36, 0.6)), url(${backgroundImage})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    >
      <div className="absolute inset-0 bg-[#0E2A35]/20" />
      <div className="login-panel relative my-auto bg-card/90 backdrop-blur-sm p-8 rounded-2xl shadow-2xl w-full max-w-md border border-border">
        <div className="absolute right-4 top-4"><ThemeToggle {...theme} /></div>
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center size-[7.5rem] rounded-full bg-white shadow-lg mb-4 border border-[#E8F5EE] p-1.5 overflow-hidden">
            <img
              src={senasaLogo}
              alt="Logo de SeNaSa"
              className="w-full h-full scale-110 object-cover rounded-full"
            />
          </div>
          <h1 className="text-2xl font-bold" style={{ color: "var(--foreground)", fontFamily: "Nunito" }}>SeNaSa</h1>
          <p className="text-sm text-muted-foreground">Registro de Visitas</p>
        </div>
        <form method="post" onSubmit={handleLogin} className="space-y-4">
          {error && (
            <div className="rounded-xl px-4 py-2.5 text-sm font-semibold" style={{ background: "var(--danger-soft)", color: "var(--login-error-text)" }} role="alert">
              {error}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold mb-1 text-muted-foreground" htmlFor="login-username">Usuario</label>
            <input
              type="text"
              id="login-username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              className="w-full px-4 py-3 rounded-xl border text-sm outline-none focus:ring-2"
              style={{ borderColor: "var(--border)", color: "var(--foreground)" }}
              placeholder="Ingrese su usuario"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1 text-muted-foreground" htmlFor="login-password">Contraseña</label>
            <input
              type="password"
              id="login-password"
              name="password"
              autoComplete="current-password"
              required
              className="w-full px-4 py-3 rounded-xl border text-sm outline-none focus:ring-2"
              style={{ borderColor: "var(--border)", color: "var(--foreground)" }}
              placeholder="Ingrese su contraseña"
            />
          </div>
          <button
            type="submit"
            disabled={pending}
            className="w-full py-3 rounded-xl text-sm font-bold text-white mt-6 transition-opacity hover:opacity-90"
            style={{ background: "var(--brand-action)" }}
          >
            Iniciar Sesión
          </button>
        </form>
      </div>
    </div>
  );
}
