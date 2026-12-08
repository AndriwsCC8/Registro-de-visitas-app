import { useState } from "react";
import { control, Field, type CatalogItem } from "./liveRecords";

export function newVisitorPayload(fields: FormData) {
  const read = (name: string) => String(fields.get(name) ?? "").trim();
  return {
    first_name: read("first_name"), last_name: read("last_name"), identification: read("identification"),
    phone: read("phone") || null, email: read("email") || null, company: read("company") || null,
    visitor_type_id: Number(read("visitor_type_id")),
  };
}

export default function NewVisitorFields({ types, onTypeChange }: {
  types?: CatalogItem[];
  onTypeChange?: (value: string) => void;
}) {
  const [documentType, setDocumentType] = useState("cedula");

  return <>
    <Field label="Nombre *"><input className={control} name="first_name" required maxLength={100} pattern=".*\S.*" /></Field>
    <Field label="Apellido *"><input className={control} name="last_name" required maxLength={100} pattern=".*\S.*" /></Field>
    <Field label="Tipo de identificación"><select className={control} value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
      <option value="cedula">Cédula</option><option value="pasaporte">Pasaporte</option>
    </select></Field>
    <Field label={documentType === "cedula" ? "Cédula *" : "Pasaporte *"}>
      <input key={documentType} className={control} name="identification" required maxLength={50} pattern=".*\S.*"
        placeholder={documentType === "cedula" ? "000-0000000-0" : "Ej. A1234567"} />
    </Field>
    <Field label="Teléfono"><input className={control} name="phone" type="tel" maxLength={30} /></Field>
    <Field label="Correo electrónico"><input className={control} name="email" type="email" maxLength={254} /></Field>
    <Field label="Empresa"><input className={control} name="company" maxLength={200} /></Field>
    <Field label="Tipo de visitante *"><select className={control} name="visitor_type_id" required defaultValue=""
      onChange={(event) => onTypeChange?.(event.target.value)}>
      <option value="">Selecciona un tipo</option>
      {types?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></Field>
  </>;
}
