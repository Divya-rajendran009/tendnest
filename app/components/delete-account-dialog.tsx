"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { errorMessage } from "@/app/lib/api";
import { useApp } from "./app-context";

/** Asks once more before deleting the account, and says plainly what goes and what stays. */
export function DeleteAccountDialog({ onClose, onDeleted }: { onClose: () => void; onDeleted: () => void }) {
  const { deleteAccount } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  async function confirmDelete() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await deleteAccount();
      onDeleted();
    } catch (caught) {
      // For example a request that's still open, or earnings not yet paid out.
      setError(errorMessage(caught));
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="booking-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-account-title" aria-describedby="delete-account-details">
        <div className="modal-header">
          <div>
            <h2 id="delete-account-title">Delete your account?</h2>
            <p>This can&apos;t be undone.</p>
          </div>
          <button className="round-button" onClick={onClose} aria-label="Close" disabled={busy}><X size={18} /></button>
        </div>

        <div id="delete-account-details" className="delete-account-lists">
          <div>
            <h3>We delete</h3>
            <ul>
              <li>Your phone number and name</li>
              <li>Addresses, exact locations and notes on your requests</li>
              <li>Your helper profile, skills and location, if you have one</li>
              <li>Your notifications, and comments in reviews you wrote or received</li>
              <li>Any request you haven&apos;t paid for yet</li>
            </ul>
          </div>
          <div>
            <h3>We keep, without your details</h3>
            <ul>
              <li>Each past job&apos;s code, date, amount and payment status, for accounts and tax</li>
              <li>Star ratings, so helpers&apos; ratings stay fair</li>
            </ul>
          </div>
        </div>
        <p className="modal-terms">If you log in again with the same number, you&apos;ll start a new, empty account.</p>

        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="secondary-button" autoFocus onClick={onClose} disabled={busy}>Keep my account</button>
          <button className="danger-button" onClick={() => void confirmDelete()} disabled={busy}>{busy ? "Deleting…" : "Delete my account"}</button>
        </div>
      </section>
    </div>
  );
}
