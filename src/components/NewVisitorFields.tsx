import { useState } from "react";
import { control, Field, type CatalogItem } from "./liveRecords";

const namePattern = String.raw`[\p{L}\p{M}]+(?:[ .'’\-]+[\p{L}\p{M}]+)*`;
const cedulaPattern = String.raw`(?:[0-9]{11}|[0-9]{3}-[0-9]{7}-[0-9])`;
const passportPattern = String.raw`[A-Za-z0-9]+`;
const phonePattern = String.raw`(?=(?:[^0-9]*[0-9]){7,15}[^0-9]*$)\+?(?:[0-9]|\([0-9]+\))(?:[ \-]?(?:[0-9]|\([0-9]+\)))*`;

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
    <Field label="Nombre *"><input className={control} name="first_name" required maxLength={20} pattern={namePattern} title="Máximo 20 caracteres. Puedes usar letras, espacios, puntos, guiones y apóstrofos." /></Field>
    <Field label="Apellido *"><input className={control} name="last_name" required maxLength={20} pattern={namePattern} title="Máximo 20 caracteres. Puedes usar letras, espacios, puntos, guiones y apóstrofos." /></Field>
    <Field label="Tipo de identificación"><select className={control} value={documentType} onChange={(event) => setDocumentType(event.target.value)}>
      <option value="cedula">Cédula</option><option value="pasaporte">Pasaporte</option>
    </select></Field>
    <Field label={documentType === "cedula" ? "Cédula *" : "Pasaporte *"}>
      <input key={documentType} className={control} name="identification" required maxLength={documentType === "cedula" ? 13 : 50}
        inputMode={documentType === "cedula" ? "numeric" : "text"}
        pattern={documentType === "cedula" ? cedulaPattern : passportPattern}
        title={documentType === "cedula" ? "Escribe los 11 dígitos de la cédula, con o sin guiones." : "Usa solo letras y números."}
        onChange={(event) => {
          const input = event.currentTarget;
          if (documentType === "cedula") {
            const digits = input.value.replace(/[^0-9]/g, "").slice(0, 11);
            input.value = [digits.slice(0, 3), digits.slice(3, 10), digits.slice(10)].filter(Boolean).join("-");
          } else {
            input.value = input.value.replace(/[^A-Za-z0-9]/g, "");
          }
        }}
        placeholder={documentType === "cedula" ? "000-0000000-0" : "Ej. A1234567"} />
    </Field>
    <Field label="Teléfono"><input className={control} name="phone" type="tel" maxLength={30} pattern={phonePattern} onChange={(event) => {
      const input = event.currentTarget;
      const value = input.value.replace(/[^0-9+() -]/g, "").trimStart();
      let digits = 0;
      input.value = value.replace(/[0-9+]/g, (character, index) =>
        character === "+" ? (index === 0 ? character : "") : (++digits <= 15 ? character : ""));
    }} title="Usa de 7 a 15 dígitos. Puedes incluir prefijo internacional, espacios, paréntesis y guiones." /></Field>
    <Field label="Correo electrónico"><input className={control} name="email" type="email" maxLength={254} /></Field>
    <Field label="Empresa"><input className={control} name="company" maxLength={200} /></Field>
    <Field label="Tipo de visitante *"><select className={control} name="visitor_type_id" required defaultValue=""
      onChange={(event) => onTypeChange?.(event.target.value)}>
      <option value="">Selecciona un tipo</option>
      {types?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></Field>
  </>;
}
