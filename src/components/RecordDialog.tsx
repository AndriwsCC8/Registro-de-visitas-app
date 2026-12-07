import { useEffect, useId, useRef, type ReactNode } from "react";

export default function RecordDialog({ title, onClose, children }: {
  title: string;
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
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-[42rem] overflow-hidden rounded-2xl bg-card p-0 text-foreground shadow-xl backdrop:bg-black/40">
      <header className="flex items-center justify-between gap-4 bg-brand-action px-6 py-4 text-white">
        <h2 id={titleId} className="text-lg font-bold">{title}</h2>
        <button type="button" aria-label="Cerrar ventana" onClick={onClose}
          className="grid size-8 place-items-center rounded-lg hover:bg-card/20">
          <span aria-hidden="true" className="material-symbols-outlined">close</span>
        </button>
      </header>
      <div className="max-h-[calc(90dvh-4rem)] space-y-5 overflow-y-auto p-6">{children}</div>
    </dialog>
  );
}
