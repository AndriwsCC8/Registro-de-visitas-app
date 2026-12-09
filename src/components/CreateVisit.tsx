import NewVisitorFields, { newVisitorPayload } from "./NewVisitorFields";
import { useState, type FormEvent } from "react";
import { api } from "../api";
import RecordDialog from "./RecordDialog";
import { headquartersFloors, managementCatalog } from "./visitDestinationCatalog";
import { button, control, displayName, Field, formatDate, pageQuery, primary, RemoteState, useMutation, useResource,
  type CatalogItem, type Page, type ScreenProps, type Visit, type Visitor } from "./liveRecords";

const defaultMinutes: Record<string, number> = {
  CIUDADANO: 60, INVITADO: 120, REUNION_INSTITUCIONAL: 180, PROVEEDOR: 240,
  CONSULTOR: 480, CONTRATISTA: 600, AUTORIDAD: 120, TECNICO: 240,
};
const badgePattern = String.raw`[A-Za-z0-9]+(?:[ _\-][A-Za-z0-9]+)*`;
const floorPattern = String.raw`[\p{L}\p{N}]+(?:[ .\-][\p{L}\p{N}]+)*`;
const badgeHint = "Usa letras y números. Puedes separar los grupos con espacios, guiones o guiones bajos.";

const equipmentOptions = ["Laptop", "Proyector", "Tablet", "Cámara Fotográfica", "Disco Duro Externo", "Herramientas", "Otro"];
const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santo_Domingo" });

export default function CreateVisit({ token, permissions, onUnauthorized, onSaved, onClose, branchCode }: ScreenProps & {
  branchCode?: string;
  onSaved: () => void; onClose: () => void;
}) {
  const canSearch = permissions.includes("VIEW_VISITORS");
  const canCreateVisitor = permissions.includes("CREATE_VISITOR");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState<string | null>(null);
  const [visitor, setVisitor] = useState<Visitor | null>(null);
  const [newVisitor, setNewVisitor] = useState(false);
  const [createdVisitor, setCreatedVisitor] = useState<Visitor | null>(null);
  const [typeId, setTypeId] = useState("");
  const [reasonId, setReasonId] = useState("");
  const [managementId, setManagementId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [floor, setFloor] = useState("");
  const headquarters = branchCode === "SEDE_CENTRAL";
  const centralOffice = headquarters || branchCode === "SEDE_ADMINISTRATIVA";
  const management = managementCatalog.find((item) => item.id === managementId);
  const department = management?.units.find((item) => item.id === departmentId);
  const [contractorBadge, setContractorBadge] = useState("");
  const [badgeQuery, setBadgeQuery] = useState("");
  const [hasEquipment, setHasEquipment] = useState(false);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [error, setError] = useState("");
  const reasons = useResource<CatalogItem[]>("/visit-reasons", token, onUnauthorized);
  const types = useResource<CatalogItem[]>(canCreateVisitor && newVisitor ? "/visitor-types" : null, token, onUnauthorized);
  const visitors = useResource<Page<Visitor>>(canSearch && !newVisitor && !!term
    ? "/visitors/lookup?" + pageQuery(1, { search: term }) : null, token, onUnauthorized);
  const contractorVisit = useResource<Page<Visit>>(badgeQuery && permissions.includes("VIEW_VISITS")
    ? "/visits?" + new URLSearchParams({ badge_number: badgeQuery, status: "ACTIVE" }) : null, token, onUnauthorized);
  const contractor = contractorVisit.data?.items.find((visit) => {
    const details = visit.registration_details;
    return details?.visitor_type_code === "CONTRATISTA" || details?.visitor_type_code === "CONTRATISTA_PERMANENTE" ||
      details?.visitor_type === "Contratista" || details?.visitor_type === "Contratista permanente";
  });
  const contractorDetails = contractor?.registration_details;
  const contractorExpired = contractor && contractorDetails && (contractorDetails.expected_end_date
    ? contractorDetails.expected_end_date < localDate.format(new Date())
    : Date.parse(contractor.entry_at) + (contractorDetails.estimated_minutes ?? 0) * 60_000 <= Date.now());
  const mutation = useMutation(onUnauthorized);
  const selected = createdVisitor ?? visitor;
  const type = selected?.visitor_type ?? (newVisitor ? types.data?.find((item) => String(item.id) === typeId) : undefined);
  const permanent = type?.code === "CONTRATISTA_PERMANENTE";
  const minutes = type ? defaultMinutes[type.code] : undefined;
  const showVisitForm = newVisitor || selected !== null || !canSearch;
  const customDuration = !permanent && (newVisitor || !canSearch) && (type?.code === "TECNICO" || minutes === undefined);
  const missingDuration = selected !== null && !!type && !permanent && !customDuration && minutes === undefined;

  function chooseVisitor(next: Visitor | null) {
    setVisitor(next);
    setHasEquipment(false);
    setEquipment([]);
    setReasonId("");
    setManagementId("");
    setDepartmentId("");
    setFloor("");
    setError("");
    mutation.clear();
  }
  const needsReasonDetail = reasons.data?.some((reason) => String(reason.id) === reasonId && reason.code === "OTRO");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "").trim();
    setError("");
    if (hasEquipment && equipment.length === 0) {
      setError("Selecciona al menos un tipo de equipo.");
      return;
    }
    const details = {
      badge_number: read("badge_number"), management: centralOffice ? management?.name ?? null : null,
      department: centralOffice ? department?.name ?? "" : read("department"), floor: read("floor"),
      estimated_minutes: permanent ? null : customDuration ? Number(read("hours")) * 60 : minutes,
      expected_end_date: permanent ? read("expected_end_date") : null,
      reason_detail: needsReasonDetail ? read("reason_detail") : null,
      equipment: equipment.map((item, index) => ({
        type: item, brand: read("brand-" + index) || null, model: read("model-" + index) || null,
        serial: read("serial-" + index) || null, description: read("description-" + index) || null,
      })),
    };
    void mutation.run(async () => {
      let id = selected?.id ?? Number(read("visitor_id"));
      if (!id && newVisitor && canCreateVisitor) {
        const saved = await api<Visitor>("/visitors", { method: "POST", body: JSON.stringify(newVisitorPayload(fields)) }, token);
        setCreatedVisitor(saved);
        id = saved.id;
      }
      return api("/visits", { method: "POST", body: JSON.stringify({
        visitor_id: id, reason_id: Number(reasonId),
        destination: [details.management, details.department, details.floor].filter(Boolean).join(" · ").slice(0, 200),
        visited_person: read("visited_person"), notes: read("notes") || null, registration_details: details,
      }) }, token);
    }, onSaved);
  }

  return <RecordDialog title="Registrar Nueva Visita" onClose={() => { if (!mutation.pending) onClose(); }}>
    {!createdVisitor && (canSearch || canCreateVisitor) && <div className="flex flex-wrap gap-2">
      {canSearch && <button type="button" className={newVisitor ? button : primary} aria-pressed={!newVisitor}
        disabled={mutation.pending} onClick={() => { if (newVisitor) chooseVisitor(null); setNewVisitor(false); }}>Visitante registrado</button>}
      {canCreateVisitor && <button type="button" className={newVisitor ? primary : button} aria-pressed={newVisitor}
        disabled={mutation.pending} onClick={() => { if (!newVisitor) chooseVisitor(null); setNewVisitor(true); }}>Nuevo visitante</button>}
    </div>}
    {permissions.includes("VIEW_VISITS") && <section className="space-y-2 rounded-xl border border-border p-3" aria-label="Consultar carnet de contratista">
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        const next = contractorBadge.trim();
        if (next === badgeQuery) contractorVisit.reload();
        setBadgeQuery(next);
      }}>
        <Field label="Carnet de contratista"><input className={control} value={contractorBadge} maxLength={50}
          required pattern={badgePattern} title={badgeHint} placeholder="Número del carnet" onChange={(event) => { setContractorBadge(event.target.value); setBadgeQuery(""); }} /></Field>
        <button className={button}>Consultar carnet</button>
      </form>
      <RemoteState {...contractorVisit} />
      {contractorVisit.data && (contractor && contractorDetails ? <div className="space-y-1 rounded-xl bg-surface-raised p-3 text-sm">
        <p className="font-bold">{displayName(contractor.visitor)} · {contractorDetails.visitor_type}</p>
        <p>Visita #{contractor.id} · Entrada {formatDate(contractor.entry_at)}</p>
        <p>{contractorDetails.expected_end_date ? "Fecha fin prevista: " + contractorDetails.expected_end_date :
          "Tiempo estimado: " + contractorDetails.estimated_minutes + " min"}</p>
        <p role="status" className={contractorExpired ? "text-danger-text" : "text-brand-text"}>
          {contractorExpired ? "El período asignado venció. Revisa el registro antes de autorizar el acceso."
            : "El carnet corresponde a una visita vigente. Usa este registro."}
        </p>
      </div> : <p role="status" className="text-sm text-muted-foreground">No se encontró una visita activa de contratista con ese carnet en esta recepción.</p>)}
    </section>}
    {canSearch && !newVisitor && <>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setTerm(search.trim()); }}>
        <Field label="Buscar por nombre o identificación">
          <input className={control} value={search} maxLength={100} required onChange={(event) => setSearch(event.target.value)} />
        </Field>
        <button className={button}>Buscar</button>
      </form>
      <p className="text-xs text-muted-foreground">Para encontrar a alguien registrado en otra sucursal, escribe su cédula o pasaporte completo.</p>
      <RemoteState {...visitors} />
      {term !== null && <Field label="Selecciona un visitante *"><select className={control} value={visitor?.id ?? ""} disabled={mutation.pending}
        onChange={(event) => chooseVisitor(visitors.data?.items.find((item) => String(item.id) === event.target.value) ?? null)}>
        <option value="">Selecciona un visitante</option>
        {visitor && !visitors.data?.items.some((item) => item.id === visitor.id) && <option value={visitor.id}>{displayName(visitor)}</option>}
        {visitors.data?.items.map((item) => <option key={item.id} value={item.id}>{displayName(item)}{item.identification ? " · " + item.identification : ""}</option>)}
      </select></Field>}
      {visitors.data?.items.length === 0 && <p role="status" className="text-sm text-muted-foreground">No se encontraron visitantes activos.</p>}
    </>}
    {showVisitForm && <>
    <RemoteState {...reasons} />
    <RemoteState {...types} />
    {selected && !type && <p role="status" className="text-sm text-danger-text">Asigna un tipo activo a este visitante en Gestión de Visitantes.</p>}
    {missingDuration && <p role="status" className="text-sm text-danger-text">Este tipo de visitante todavía no tiene una duración definida.</p>}
    <form key={createdVisitor ? "nuevo" : visitor?.id ?? (newVisitor ? "nuevo" : "id")} className="space-y-5" onSubmit={submit}>
      <fieldset className="space-y-5" disabled={mutation.pending}>
        <div className="grid gap-4 sm:grid-cols-2">
          {selected ? <>
            <Field label="Nombre completo"><input className={control} readOnly value={displayName(selected)} /></Field>
            <Field label="Cédula o pasaporte"><input className={control} readOnly value={selected.identification ?? "—"} /></Field>
            <Field label="Teléfono"><input className={control} readOnly value={selected.phone ?? "—"} /></Field>
            <Field label="Correo electrónico"><input className={control} readOnly value={selected.email ?? "—"} /></Field>
          </> : newVisitor ? <NewVisitorFields types={types.data} onTypeChange={setTypeId} /> : !canSearch && <Field label="ID de visitante *"><input className={control} name="visitor_id" type="number" min={1} required /></Field>}
          <Field label="Número de carnet *"><input className={control} name="badge_number" placeholder="Ej. C-045" required maxLength={50} pattern={badgePattern} title={badgeHint} /></Field>
          {(!newVisitor || createdVisitor) && <Field label="Tipo de visitante"><input className={control} readOnly value={type?.name ?? "—"} /></Field>}
          {permanent ? <>
            <Field label="Tiempo estimado"><input className={control} readOnly value="Sin límite en horas" /></Field>
            <Field label="Fecha fin prevista *"><input className={control} name="expected_end_date" type="date" min={localDate.format(new Date())} required /></Field>
          </> : customDuration ? <Field label="Tiempo estimado (horas) *"><input key={type?.code} className={control}
            name="hours" type="number" min={0.5} max={24} step={0.5} required defaultValue={minutes ? minutes / 60 : undefined} /></Field>
            : <Field label="Tiempo estimado"><input className={control} readOnly value={minutes === undefined ? "Sin duración definida" : minutes / 60 + " h"} /></Field>}
          {centralOffice && <Field label="Gerencia *">
            <select className={control} required value={managementId} onChange={(event) => {
              setManagementId(event.target.value);
              setDepartmentId("");
              setFloor("");
            }}>
              <option value="">Selecciona una gerencia</option>
              {managementCatalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </Field>}
          <Field label="Departamento *">{centralOffice ?
            <select className={control} required disabled={!management} value={departmentId} onChange={(event) => {
              const next = event.target.value;
              setDepartmentId(next);
              if (headquarters) setFloor(next === "div-soporte-tecnico" || next === "calidad-casita" ? "Casita 1" : "");
            }}>
              <option value="">{management ? "Selecciona un departamento o unidad" : "Selecciona primero una gerencia"}</option>
              {management?.units.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select> :
            <input className={control} name="department" required pattern=".*\S.*" maxLength={150} />}
          </Field>
          <Field label="Persona a quien visita *"><input className={control} name="visited_person" required pattern=".*\S.*" maxLength={200} /></Field>
          <Field label="Piso a visitar *">{headquarters ?
            <select className={control} name="floor" required value={floor} onChange={(event) => setFloor(event.target.value)}>
              <option value="">Selecciona un piso o casita</option>
              {headquartersFloors.map((item) => <option key={item}>{item}</option>)}
            </select> :
            <input className={control} name="floor" required maxLength={50} pattern={floorPattern} placeholder="Ej. 2, PB o Sótano 1" title="Usa letras y números para indicar el piso." />}
          </Field>
          <Field label="Motivo de visita *"><select className={control} required value={reasonId} onChange={(event) => setReasonId(event.target.value)}>
            <option value="">Selecciona un motivo</option>
            {reasons.data?.map((reason) => <option key={reason.id} value={reason.id}>{reason.name}</option>)}
          </select></Field>
        </div>
        {needsReasonDetail && <Field label="Especifique el motivo *"><input className={control} name="reason_detail" required pattern=".*\S.*" maxLength={300} /></Field>}
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={hasEquipment} onChange={(event) => { setHasEquipment(event.target.checked); if (!event.target.checked) setEquipment([]); }} />
          ¿El visitante trae algún equipo?
        </label>
        {hasEquipment && <div className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {equipmentOptions.map((item) => <label key={item} className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm">
              <input type="checkbox" checked={equipment.includes(item)} onChange={(event) => {
                setEquipment((current) => event.target.checked ? [...current, item] : current.filter((value) => value !== item));
              }} />{item}
            </label>)}
          </div>
          {equipment.map((item, index) => item === "Herramientas" ? null : <div key={item} className="space-y-2 rounded-xl bg-surface-raised p-3">
            <p className="text-sm font-semibold">{item}</p>
            {item === "Otro" ? <Field label="Especifique el equipo *"><input className={control} name={"description-" + index} required pattern=".*\S.*" maxLength={300} /></Field>
              : <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Marca *"><input className={control} name={"brand-" + index} required pattern=".*\S.*" maxLength={100} /></Field>
                <Field label="Modelo *"><input className={control} name={"model-" + index} required pattern=".*\S.*" maxLength={100} /></Field>
                <Field label="Serial *"><input className={control} name={"serial-" + index} required pattern=".*\S.*" maxLength={100} /></Field>
              </div>}
          </div>)}
        </div>}
        <Field label="Observaciones"><textarea className={control} name="notes" maxLength={1000} rows={2} /></Field>
      </fieldset>
      {(error || mutation.error) && <p role="alert" className="text-sm text-danger-text">{error || mutation.error}</p>}
      <div className="flex gap-3 border-t border-border pt-4">
        <button type="button" className={button + " flex-1"} disabled={mutation.pending} onClick={onClose}>Cancelar</button>
        <button className={primary + " flex-1"} disabled={mutation.pending || !reasons.data?.length ||
          (canSearch && !newVisitor && !selected) || (selected !== null && !type) || missingDuration}>
          {mutation.pending ? "Registrando…" : "Registrar Entrada"}
        </button>
      </div>
    </form>
    </>}
  </RecordDialog>;
}
