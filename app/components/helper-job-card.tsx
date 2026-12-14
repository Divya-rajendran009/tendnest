"use client";

import { CheckCircle2, MapPin, Navigation, Phone, Play, Undo2, UserRound } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { errorMessage, type HelperJob } from "@/app/lib/api";
import { amountToPaise, formatDateTime, formatMinutes, formatMoney, HELP_CATEGORY_LABELS, statusLabel, statusTone } from "@/app/lib/format";
import { directionsUrl } from "@/app/lib/geo";
import { useApp } from "./app-context";
import ReviewForm from "./review-form";

type Props = {
  job: HelperJob;
  onChanged: (job: HelperJob | null) => void;
  onOpen?: () => void;
};

/** What a helper sees and does on a job they accepted. */
export default function HelperJobCard({ job, onChanged, onOpen }: Props) {
  const { call, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [itemCost, setItemCost] = useState("");
  const [confirmRelease, setConfirmRelease] = useState(false);
  const [error, setError] = useState("");

  async function act(path: string, body: unknown, success: string, released = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const updated = await call<HelperJob | { ok: true }>("/jobs/" + job.id + path, { method: "POST", ...(body === undefined ? {} : { body }) });
      toast(success);
      onChanged(released ? null : (updated as HelperJob));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{4}$/.test(code)) {
      setError("Ask the customer for the 4-digit start code in their app.");
      return;
    }
    void act("/start", { code }, "Job started. Take your time and do it well.");
  }

  function complete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let body: { itemCost: number } | undefined;
    if (job.earnings.itemBudget > 0) {
      const paise = amountToPaise(itemCost);
      if (paise === null) {
        setError("Enter what you spent on items, for example 240 or 240.50.");
        return;
      }
      if (paise > job.earnings.itemBudget) {
        setError("You can spend at most " + formatMoney(job.earnings.itemBudget, job.currency) + " on items.");
        return;
      }
      body = { itemCost: paise };
    }
    void act("/complete", body, "Marked complete. Nice work!");
  }

  const tone = statusTone(job.status);

  return (
    <article className="detail-card helper-job-card">
      <div className="helper-job-top">
        <div>
          <span className={"status-pill " + tone}><span />{statusLabel(job.status, job.kind, job.scheduledFor)}</span>
          <h3>{onOpen ? <button type="button" className="link-title" onClick={onOpen}>{job.title}</button> : job.title}</h3>
          <p className="muted-line">{job.code} · {HELP_CATEGORY_LABELS[job.category] ?? job.category} · {formatMinutes(job.durationMin)}{job.scheduledFor ? " · " + formatDateTime(job.scheduledFor) : ""}</p>
        </div>
        <div className="earning-badge"><small>You earn</small><strong>{formatMoney(job.earnings.payout, job.currency)}</strong></div>
      </div>

      {job.description && <p className="job-description">{job.description}</p>}
      {job.items.length > 0 && (
        <div className="booking-tasks">{job.items.map((item) => <span key={item.serviceId}>{item.name}{item.quantity > 1 ? " × " + item.quantity : ""}</span>)}</div>
      )}

      {(job.address || job.customer.phone) && (
        <div className="contact-block">
          <div className="contact-line"><UserRound size={15} /><span>{job.customer.name || "Customer"}</span>
            {job.customer.phone && <a className="secondary-button small" href={"tel:" + job.customer.phone}><Phone size={14} /> Call</a>}
          </div>
          {job.address && (
            <div className="contact-line"><MapPin size={15} /><span>{job.address}</span>
              {job.location && <a className="secondary-button small" href={directionsUrl(job.location)} target="_blank" rel="noreferrer"><Navigation size={14} /> Directions</a>}
            </div>
          )}
        </div>
      )}

      {job.earnings.itemBudget > 0 && job.status !== "completed" && (
        <p className="info-note">Item budget: up to {formatMoney(job.earnings.itemBudget, job.currency)}. Keep the bill; you&apos;re repaid what you spend, on top of your earnings.</p>
      )}

      {job.status === "assigned" && (
        <div className="action-row">
          <button className="button-primary" onClick={() => void act("/arrived", undefined, "The customer knows you've arrived.")} disabled={busy}><MapPin size={15} /> I&apos;ve arrived</button>
          {!confirmRelease ? (
            <button className="secondary-button" onClick={() => setConfirmRelease(true)} disabled={busy}><Undo2 size={15} /> Hand back</button>
          ) : (
            <span className="confirm-inline">
              <span>Hand this job back to other helpers?</span>
              <button className="danger-button" onClick={() => void act("/release", undefined, "Job handed back. Other helpers will be alerted.", true)} disabled={busy}>Yes, hand back</button>
              <button className="text-button" onClick={() => setConfirmRelease(false)} disabled={busy}>Keep it</button>
            </span>
          )}
        </div>
      )}

      {(job.status === "assigned" || job.status === "arrived") && (
        <form className="inline-form" onSubmit={start} noValidate>
          <label className="form-field">
            <span>Customer&apos;s start code</span>
            <input className="code-input short" type="text" inputMode="numeric" maxLength={4} placeholder="0000" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 4))} />
          </label>
          <button className="button-primary" type="submit" disabled={busy}><Play size={15} /> Start job</button>
        </form>
      )}

      {job.status === "in_progress" && (
        <form className="inline-form" onSubmit={complete} noValidate>
          {job.earnings.itemBudget > 0 && (
            <label className="form-field">
              <span>Spent on items (₹)</span>
              <input type="text" inputMode="decimal" placeholder="0" value={itemCost} onChange={(event) => setItemCost(event.target.value)} />
            </label>
          )}
          <button className="button-primary" type="submit" disabled={busy}><CheckCircle2 size={15} /> Mark complete</button>
        </form>
      )}

      {job.status === "completed" && (
        <>
          <p className="success-note">
            Completed. You earned {formatMoney(job.earnings.payout, job.currency)}
            {job.earnings.itemCost ? " plus " + formatMoney(job.earnings.itemCost, job.currency) + " for items" : ""}.
            {" "}{job.earnings.payoutStatus === "paid" ? "Paid out." : "Payout pending."}
          </p>
          <ReviewForm jobId={job.id} who="the customer" existing={job.myReview} />
        </>
      )}
      {job.status === "cancelled" && <p className="info-note">The customer cancelled this job.</p>}

      {error && <p className="form-error" role="alert">{error}</p>}
    </article>
  );
}
