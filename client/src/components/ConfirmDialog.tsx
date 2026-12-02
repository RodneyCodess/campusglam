import { useEffect, useId, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { errorMessage } from "../api/client";
import "../styles/confirm.css";

interface ConfirmDialogProps {
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  // The button that closes without doing anything.
  cancelLabel?: string;
  // For actions that can't be undone: the person must type this word (e.g.
  // "DELETE") before the confirm button works.
  confirmWord?: string;
  // Confirm button in the error color.
  danger?: boolean;
  // Runs when the person confirms. If it throws, the error is shown in the
  // dialog and it stays open; if it resolves, the dialog closes.
  onConfirm: () => Promise<void>;
  // Called after the dialog closes, either way.
  onClose: () => void;
}

// A small native modal <dialog> for "Are you sure?" questions (cancel a
// booking, delete a service). Mount it to open it.
export default function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = "Go back",
  confirmWord,
  danger = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const typedId = useId();
  const [working, setWorking] = useState(false);
  // Set before the first await, so a fast double-click can't run it twice
  // (the disabled button only takes effect on the next render).
  const runningRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const typedOk = !confirmWord || typed.trim() === confirmWord;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  function close() {
    if (!working) dialogRef.current?.close();
  }

  async function confirm() {
    if (runningRef.current || !typedOk) return;
    runningRef.current = true;
    setWorking(true);
    setError(null);
    try {
      await onConfirm();
      setWorking(false);
      dialogRef.current?.close();
    } catch (err) {
      setError(errorMessage(err));
      setWorking(false);
    } finally {
      runningRef.current = false;
    }
  }

  // A click on the dark backdrop lands on the <dialog> itself.
  function handleClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) close();
  }

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        // Esc does nothing while the request is running.
        if (working) event.preventDefault();
      }}
      onClick={handleClick}
    >
      <div className="confirm-panel">
        <h2 id={titleId} className="confirm-title">
          {title}
        </h2>
        {children && <div className="confirm-body">{children}</div>}
        {confirmWord && (
          <div className="confirm-type">
            <label htmlFor={typedId} className="confirm-type-label">
              Type {confirmWord} to confirm
            </label>
            <input
              id={typedId}
              className="confirm-type-input"
              type="text"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void confirm();
                }
              }}
              disabled={working}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
            />
          </div>
        )}
        <p className="confirm-error" role="alert">
          {error}
        </p>
        <div className="confirm-actions">
          <button
            type="button"
            className="confirm-button confirm-button--outline"
            onClick={close}
            disabled={working}
            autoFocus={!confirmWord}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`confirm-button${danger ? " confirm-button--danger" : ""}`}
            onClick={() => void confirm()}
            disabled={working || !typedOk}
          >
            {working ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
