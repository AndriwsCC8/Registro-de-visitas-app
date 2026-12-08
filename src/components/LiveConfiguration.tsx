import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "../api";
import ConfigurationCatalogs from "./ConfigurationCatalogs";
import { button, control, Field, primary, RemoteState, useMutation, useResource, type ScreenProps } from "./liveRecords";

interface Settings {
  branch_id: number;
  branch_name: string;
  phone: string | null;
  address: string | null;
  automatic_checkout: boolean;
  checkout_time: string;
  audit_enabled: boolean;
  idle_session_minutes: number;
}

type Props = Pick<ScreenProps, "token" | "onUnauthorized"> & { onIdleMinutesChanged: (minutes: number) => void };

export default function LiveConfiguration({ token, onUnauthorized, onIdleMinutesChanged, permissions }: Props & Pick<ScreenProps, "permissions">) {
  const settings = useResource<Settings>("/configuration", token, onUnauthorized);
  return <section className="max-w-3xl space-y-4 text-foreground" aria-label="Configuración institucional">
    <RemoteState {...settings} />
    {settings.data && <SettingsForm key={settings.data.branch_id} settings={settings.data} token={token}
      onUnauthorized={onUnauthorized} onIdleMinutesChanged={onIdleMinutesChanged} />}
    {settings.data && permissions.some((permission) => ["MANAGE_BRANCHES", "MANAGE_VISITOR_TYPES", "MANAGE_VISIT_REASONS"].includes(permission)) &&
      <details className="rounded-2xl border border-border bg-card p-5">
        <summary className="cursor-pointer text-sm font-bold">Catálogos institucionales</summary>
        <div className="mt-4"><ConfigurationCatalogs token={token} onUnauthorized={onUnauthorized} permissions={permissions} /></div>
      </details>}
  </section>;
}

function SettingsForm({ settings, token, onUnauthorized, onIdleMinutesChanged }: Props & { settings: Settings }) {
  const [saved, setSaved] = useState(settings);
  const [draft, setDraft] = useState(settings);
  const [notice, setNotice] = useState("");
  const mutation = useMutation(onUnauthorized);
  const dirty = draft !== saved;

  function change<K extends keyof Settings>(key: K, value: Settings[K]) {
    setNotice("");
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { phone, address, automatic_checkout, checkout_time, audit_enabled, idle_session_minutes } = draft;
    void mutation.run(() => api<Settings>("/configuration", { method: "PUT", body: JSON.stringify({
      phone, address, automatic_checkout, checkout_time: checkout_time.slice(0, 5) + ":00", audit_enabled, idle_session_minutes,
    }) }, token), (result) => {
      setSaved(result);
      setDraft(result);
      onIdleMinutesChanged(result.idle_session_minutes);
      setNotice("Configuración guardada.");
    });
  }

  return <form onSubmit={submit} className="space-y-4">
    <fieldset disabled={mutation.pending} className="space-y-4">
      <SettingsCard title="Información de la Institución" icon="business">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre de la Organización"><input className={control} value="Seguro Nacional de Salud" readOnly /></Field>
          <Field label="Teléfono"><input className={control} type="tel" maxLength={30} value={draft.phone ?? ""}
            onChange={(event) => change("phone", event.target.value)} /></Field>
          <div className="sm:col-span-2">
            <Field label="Dirección"><input className={control} maxLength={300} value={draft.address ?? ""}
              onChange={(event) => change("address", event.target.value)} /></Field>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{settings.branch_name}</p>
      </SettingsCard>
      <SettingsCard title="Checkout y Horarios" icon="schedule">
        <SettingToggle label="Checkout automático" help="Registra la salida de las visitas abiertas al cierre de la sucursal."
          checked={draft.automatic_checkout} onChange={(value) => change("automatic_checkout", value)} />
        <label className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4 text-sm">
          <span>Hora de checkout automático <span className="text-muted-foreground">(hora de RD)</span></span>
          <input className={control + " !w-auto"} type="time" required value={draft.checkout_time.slice(0, 5)}
            onChange={(event) => change("checkout_time", event.target.value)} />
        </label>
      </SettingsCard>
      <SettingsCard title="Seguridad del Sistema" icon="shield">
        <SettingToggle label="Registro de auditoría" help="Guarda las acciones de la sucursal. Los cambios de configuración siempre se registran."
          checked={draft.audit_enabled} onChange={(value) => change("audit_enabled", value)} />
        <label className="flex items-center justify-between gap-3 border-t border-line-soft pt-4 text-sm">
          <span>Tiempo de sesión (minutos)<span className="block text-xs text-muted-foreground">Cierra la sesión por inactividad.</span></span>
          <select className={control + " !w-auto"} value={draft.idle_session_minutes}
            onChange={(event) => change("idle_session_minutes", Number(event.target.value))}>
            {[5, 10, 15, 30, 60].map((minutes) => <option key={minutes}>{minutes}</option>)}
          </select>
        </label>
      </SettingsCard>
    </fieldset>
    {mutation.error && <p className="text-sm text-danger-text" role="alert">{mutation.error}</p>}
    <div className="flex flex-wrap items-center justify-end gap-3">
      <p role="status" className="mr-auto text-sm font-semibold text-brand-text">{notice}</p>
      <button type="button" className={button} disabled={!dirty || mutation.pending}
        onClick={() => { setDraft(saved); setNotice(""); mutation.clear(); }}>Restablecer</button>
      <button type="submit" className={primary + " bg-brand-action"} disabled={!dirty || mutation.pending}>
        {mutation.pending ? "Guardando…" : "Guardar Cambios"}
      </button>
    </div>
  </form>;
}

function SettingsCard({ title, icon, children }: { title: string; icon: string; children: ReactNode }) {
  return <article className="overflow-hidden rounded-2xl border border-border bg-card">
    <h2 className="flex items-center gap-3 border-b border-border bg-surface-raised px-5 py-4 text-sm font-bold">
      <span className="material-symbols-outlined text-[19px] text-brand-text" aria-hidden="true">{icon}</span>{title}
    </h2>
    <div className="space-y-4 p-5">{children}</div>
  </article>;
}

function SettingToggle({ label, help, checked, onChange }: {
  label: string; help: string; checked: boolean; onChange: (value: boolean) => void;
}) {
  return <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
    <span>{label}<span className="block text-xs text-muted-foreground">{help}</span></span>
    <span className="relative shrink-0">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only" />
      <span aria-hidden="true" className="block h-6 w-11 rounded-full bg-border peer-checked:bg-brand-action peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
      <span aria-hidden="true" className="absolute left-1 top-1 size-4 rounded-full bg-white peer-checked:translate-x-5" />
    </span>
  </label>;
}
