import { useEffect, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  busyLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Small destructive-action confirmation. Focus starts on Cancel (the safe
 * choice), stays inside the native modal, and Escape cancels when idle.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  busyLabel = '正在处理…',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<Element | null>(null);

  useEffect(() => {
    openerRef.current = document.activeElement;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const frame = window.requestAnimationFrame(() => cancelRef.current?.focus());
    const opener = openerRef.current as HTMLElement | null;
    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  const requestCancel = () => {
    if (!busy) onCancel();
  };

  return (
    <dialog
      ref={dialogRef}
      className="tool-dialog confirm-dialog"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-desc"
      onCancel={(event) => {
        event.preventDefault();
        requestCancel();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) requestCancel();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab') return;
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusable = Array.from(
          dialog.querySelectorAll<HTMLElement>('button:not([disabled])'),
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      <div className="tool-dialog__surface confirm-dialog__surface">
        <div className="confirm-dialog__body">
          <span className="confirm-dialog__icon" aria-hidden="true">
            <TriangleAlert size={22} strokeWidth={1.75} />
          </span>
          <div>
            <h2 id="confirm-dialog-title" className="confirm-dialog__title">
              {title}
            </h2>
            <p id="confirm-dialog-desc" className="confirm-dialog__desc">
              {description}
            </p>
          </div>
        </div>
        <footer className="confirm-dialog__footer">
          <button
            ref={cancelRef}
            type="button"
            className="button button--outline"
            disabled={busy}
            onClick={requestCancel}
          >
            取消
          </button>
          <button
            type="button"
            className="button button--danger-solid"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? busyLabel : confirmLabel}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
