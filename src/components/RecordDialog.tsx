import { useEffect, useId, useRef, type ReactNode } from "react";

export default function RecordDialog({ title, onClose, children, subtitle, appearance = "default" }: {
  title: string;
  subtitle?: string;
  appearance?: "default" | "profile" | "history" | "visit";
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className={"m-auto max-h-[90dvh] w-[calc(100%-2rem)] overflow-hidden rounded-2xl bg-card p-0 text-foreground shadow-xl backdrop:bg-black/40 open:flex open:flex-col " + ((appearance === "profile" || appearance === "visit") ? "max-w-md" : "max-w-[42rem]")}>
      <header className={"flex shrink-0 items-center justify-between gap-4 " + ((appearance === "history" || appearance === "visit") ? "border-b border-border px-5 py-3" : appearance === "profile" ? "bg-brand-action px-5 py-3 text-white" : "bg-brand-action px-6 py-4 text-white")}>
        <div><h2 id={titleId} className={appearance === "default" ? "text-lg font-bold" : "font-bold"}>{title}</h2>
          {subtitle && <p className="text-xs text-muted-foreground" aria-live="polite">{subtitle}</p>}</div>
        <button type="button" aria-label="Cerrar ventana" onClick={onClose}
          className={"grid size-8 shrink-0 place-items-center rounded-lg " + ((appearance === "history" || appearance === "visit") ? "text-muted-foreground hover:bg-secondary" : "hover:bg-card/20")}>
          <span aria-hidden="true" className="material-symbols-outlined">close</span>
        </button>
      </header>
      <div className={"min-h-0 space-y-5 overflow-y-auto " + (appearance === "default" ? "p-6" : "p-5")}>{children}</div>
    </dialog>
  );
}
