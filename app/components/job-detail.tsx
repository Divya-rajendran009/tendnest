"use client";

import {
  ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, CircleX, Clock3, KeyRound, MapPin, Phone, RefreshCw, ShieldCheck, Star, TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { errorMessage, type CustomerJob, type HelperJob } from "@/app/lib/api";
import {
  formatClock, formatDateTime, formatMinutes, formatMoney, helpPlatformFee, HELP_CATEGORY_LABELS, isOpenStatus, paymentLabel,
  rupeesToPaise, statusLabel, statusTone, timeAgo,
} from "@/app/lib/format";
import { distanceKm, formatDistance, mapUrl } from "@/app/lib/geo";
import { useApp } from "./app-context";
import HelperJobCard from "./helper-job-card";
import ReviewForm from "./review-form";

type Props = {
  jobId: string;
  onBack: () => void;
  backLabel: string;
  onAskAgain: () => void;
};

const POLL_MS = 20_000;

function isCustomerJob(job: CustomerJob | HelperJob): job is CustomerJob {
  return "pricing" in job;
}

export default function JobDetail({ jobId, onBack, backLabel, onAskAgain }: Props) {
  const { call, subscribe } = useApp();
  const [job, setJob] = useState<CustomerJob | HelperJob | null>(null);
  const [loadError, setLoadError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const result = await call<CustomerJob | HelperJob>("/jobs/" + jobId);
      setJob(result);
      setLoadError("");
    } catch (caught) {
      setLoadError(errorMessage(caught));
    }
  }, [call, jobId]);

  useEffect(() => {
    setJob(null);
    setLoadError("");
    void load();
  }, [load]);

  // Live updates for this job.
  useEffect(
    () =>
      subscribe((event) => {
        if (event.jobId !== jobId) return;
        if (event.type === "helper_location") {
          const point = event.data as { lat: number; lng: number; at: string };
          setJob((current) =>
            current && isCustomerJob(current) && current.helper
              ? { ...current, helper: { ...current.helper, location: { lat: point.lat, lng: point.lng, updatedAt: point.at } } }
              : current,
          );
          return;
        }
        void load();
      }),
    [subscribe, jobId, load],
  );

  // A slow safety net in case live updates are interrupted.
  const status = job?.status;
  useEffect(() => {
    if (!status || !isOpenStatus(status)) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [status, load]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <section className="interior-view job-view">
      <div className="page-bar"><button className="round-button" onClick={onBack} aria-label={"Back to " + backLabel}><ArrowLeft size={19} /></button></div>
      {!job && !loadError && <div className="loading-card">Loading your request…</div>}
      {!job && loadError && (
        <div className="empty-state">
          <h2>We couldn&apos;t open this request.</h2>
          <p>{loadError}</p>
          <button className="button-primary" onClick={() => void load()}><RefreshCw size={15} /> Try again</button>
        </div>
      )}
      {job && isCustomerJob(job) && <CustomerJobView job={job} now={now} onUpdated={setJob} onAskAgain={onAskAgain} />}
      {job && !isCustomerJob(job) && (
        <>
          <div className="interior-heading">
            <div><p className="kind-label">Your job</p><h1>{job.title}</h1><p className="interior-subtitle">{job.code} · accepted {job.timeline.assignedAt ? timeAgo(job.timeline.assignedAt, now) : ""}</p></div>
          </div>
          <HelperJobCard job={job} onChanged={(updated) => (updated ? setJob(updated) : onBack())} />
          <Timeline job={job} />
        </>
      )}
    </section>
  );
}

function CustomerJobView({ job, now, onUpdated, onAskAgain }: { job: CustomerJob; now: number; onUpdated: (job: CustomerJob) => void; onAskAgain: () => void }) {
  const { call, config, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newOffer, setNewOffer] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const kindLabel = job.kind === "help" ? "Help Nearby · " + (HELP_CATEGORY_LABELS[job.category] ?? job.category) : "Home visit";
  const tone = statusTone(job.status);
  const canCancel = ["pending_payment", "searching", "assigned", "arrived"].includes(job.status);
  // Raising only makes sense once the request is live and nobody has taken it yet.
  const canRaise = job.kind === "help" && job.status === "searching";
  const fees = config?.fees;

  async function pay() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await call<{ job: CustomerJob; checkout: Record<string, unknown> | null }>("/jobs/" + job.id + "/pay", { method: "POST" });
      onUpdated(result.job);
      if (result.checkout) toast("Online payment isn't connected yet. Please try again later.", "info");
      else toast(job.kind === "help" ? "Paid. Helpers nearby are being alerted now." : "Paid. We're finding your helper.");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const offerPaise = rupeesToPaise(newOffer);
  // What the person pays now if they raise to this offer: the new total minus what they already paid.
  const raisePayNow =
    offerPaise !== null && fees && offerPaise > job.pricing.subtotal
      ? offerPaise + job.pricing.itemBudget + helpPlatformFee(offerPaise, fees.platformFeePercent, fees.minPlatformFee) - job.payment.amountPaid
      : null;

  async function raiseOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (offerPaise === null || offerPaise <= job.pricing.subtotal) {
      setError("Enter a whole amount above " + formatMoney(job.pricing.subtotal, job.currency) + ".");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const raised = await call<CustomerJob>("/jobs/" + job.id + "/raise-offer", { body: { offer: offerPaise } });
      onUpdated(raised);
      const result = await call<{ job: CustomerJob; checkout: Record<string, unknown> | null }>("/jobs/" + job.id + "/pay", { method: "POST" });
      onUpdated(result.job);
      setNewOffer("");
      if (result.checkout) toast("Offer raised. Online payment isn't connected yet, so pay the difference later.", "info");
      else toast("Offer raised to " + formatMoney(offerPaise, job.currency) + ". Helpers are being alerted again.");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const reason = cancelReason.trim();
      const updated = await call<CustomerJob>("/jobs/" + job.id + "/cancel", { method: "POST", ...(reason ? { body: { reason } } : {}) });
      onUpdated(updated);
      setConfirmCancel(false);
      toast(updated.payment.status === "refund_pending" ? "Cancelled. Your refund is on its way." : "Request cancelled.");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const helper = job.helper;
  const helperDistance = helper?.location ? distanceKm(helper.location, job.location) : null;

  return (
    <>
      <div className="interior-heading">
        <div>
          <p className="kind-label">{kindLabel}</p>
          <h1>{job.title}</h1>
          <p className="interior-subtitle">{job.code} · requested {timeAgo(job.timeline.createdAt, now)}</p>
        </div>
        <span className={"status-pill large " + tone}><span />{statusLabel(job.status, job.kind, job.scheduledFor)}</span>
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          {job.status === "pending_payment" && (
            <article className="status-hero waiting">
              <h2>{job.payment.amountPaid > 0 ? "Pay the difference to alert helpers again" : "Pay to send your request"}</h2>
              <p>
                {job.kind === "help"
                  ? "Verified helpers nearby are alerted the moment your payment goes through."
                  : "We start matching a verified helper as soon as your payment goes through."}
                {job.expiresAt ? " Please pay by " + formatClock(job.expiresAt) + "." : ""}
              </p>
              <div className="action-row">
                <button className="button-primary" onClick={() => void pay()} disabled={busy}>
                  {busy ? "Paying…" : "Pay " + formatMoney(job.payment.amountDue, job.currency)} <ArrowRight size={15} />
                </button>
              </div>
              {config?.testMode && <p className="test-mode-inline">Test mode: this payment is simulated and no money moves.</p>}
            </article>
          )}

          {job.status === "searching" && (
            <article className="status-hero waiting">
              <div className="pulse-dot" aria-hidden="true" />
              <h2>{job.kind === "help" ? "Alerting verified helpers near you" : job.scheduledFor ? "Matching a helper for your visit" : "Finding a helper near you"}</h2>
              <p>
                {job.kind === "help"
                  ? "Helpers within a few kilometres see your task and offer. The first to accept is on the way."
                  : job.scheduledFor
                    ? "Your visit is on " + formatDateTime(job.scheduledFor) + ". We'll tell you as soon as a helper confirms."
                    : "We'll tell you the moment a helper accepts."}
                {job.expiresAt ? " Open until " + formatClock(job.expiresAt) + "; if nobody accepts by then, you get a full refund." : ""}
              </p>
            </article>
          )}

          {helper && ["assigned", "arrived", "in_progress"].includes(job.status) && (
            <article className="status-hero live">
              <div className="helper-card">
                <span className="helper-avatar">{(helper.name || "H").slice(0, 1).toUpperCase()}</span>
                <div className="helper-card-copy">
                  <strong>{helper.name || "Your helper"}</strong>
                  <small>
                    <BadgeCheck size={13} /> Verified helper
                    {helper.rating !== null ? <> · <Star size={12} /> {helper.rating.toFixed(1)} ({helper.ratingCount})</> : " · New on TendNest"}
                  </small>
                </div>
                {helper.phone && <a className="secondary-button small" href={"tel:" + helper.phone}><Phone size={14} /> Call</a>}
              </div>
              {job.status !== "in_progress" && (
                <p className="helper-location-line">
                  {helper.location && helperDistance !== null ? (
                    <>
                      <MapPin size={14} /> {job.status === "arrived" ? "At your location" : formatDistance(helperDistance) + " away"} · updated {timeAgo(helper.location.updatedAt, now)}
                      {" · "}<a href={mapUrl(helper.location)} target="_blank" rel="noreferrer">See on map</a>
                    </>
                  ) : (
                    <><MapPin size={14} /> Their location appears here once they share it.</>
                  )}
                </p>
              )}
              {job.startCode && (
                <div className="start-code">
                  <KeyRound size={18} />
                  <div><small>Start code</small><strong>{job.startCode.split("").join(" ")}</strong></div>
                  <p>Share this only when your helper is with you. They need it to start.</p>
                </div>
              )}
              {job.status === "in_progress" && (
                <p className="info-note">Started {job.timeline.startedAt ? formatClock(job.timeline.startedAt) : ""}. Your helper marks the job complete when it&apos;s done.</p>
              )}
            </article>
          )}

          {job.status === "completed" && (
            <article className="status-hero done">
              <h2>All done</h2>
              <p>
                Completed {job.timeline.completedAt ? formatDateTime(job.timeline.completedAt) : ""}.
                {job.pricing.itemRefund ? " Unused item money (" + formatMoney(job.pricing.itemRefund, job.currency) + ") will be refunded." : ""}
              </p>
              <ReviewForm jobId={job.id} who={helper?.name || "your helper"} existing={job.myReview} />
            </article>
          )}

          {(job.status === "cancelled" || job.status === "expired") && (
            <article className="status-hero stopped">
              <h2>{job.status === "cancelled" ? "Request cancelled" : "No helper was free in time"}</h2>
              <p>
                {job.cancelReason ? "Reason: " + job.cancelReason + ". " : ""}
                {job.payment.amountPaid > 0 ? "Payment: " + paymentLabel(job.payment.status).toLowerCase() + "." : "You were not charged."}
              </p>
              {job.status === "expired" && job.kind === "help" && (
                <button className="button-primary" onClick={onAskAgain}>Ask again <ArrowRight size={15} /></button>
              )}
            </article>
          )}

          {canRaise && job.expiresAt && new Date(job.expiresAt).getTime() > now && (
            <form className="detail-card raise-card" onSubmit={raiseOffer} noValidate>
              <div className="raise-heading"><TrendingUp size={17} /><div><strong>No takers yet?</strong><p>A higher offer often gets a faster yes. Helpers keep the full offer.</p></div></div>
              <div className="inline-form">
                <label className="form-field">
                  <span>New offer (₹)</span>
                  <input type="text" inputMode="numeric" placeholder={String(job.pricing.subtotal / 100 + 50)} value={newOffer} onChange={(event) => setNewOffer(event.target.value.replace(/[^\d]/g, ""))} />
                </label>
                <button className="button-primary" type="submit" disabled={busy}>
                  {raisePayNow !== null
                    ? "Raise and pay " + formatMoney(raisePayNow, job.currency) + (job.payment.amountPaid > 0 ? " more" : "")
                    : "Raise offer"}
                </button>
              </div>
            </form>
          )}

          {error && <p className="form-error" role="alert">{error}</p>}

          <article className="detail-card">
            <h3>Details</h3>
            <ul className="detail-list">
              <li><MapPin size={15} /><span>{job.address}</span></li>
              <li><CalendarDays size={15} /><span>{job.scheduledFor ? formatDateTime(job.scheduledFor) : "As soon as possible"}</span></li>
              <li><Clock3 size={15} /><span>About {formatMinutes(job.durationMin)}</span></li>
            </ul>
            {job.items.length > 0 && (
              <div className="booking-tasks">{job.items.map((item) => <span key={item.serviceId}>{item.name}{item.quantity > 1 ? " × " + item.quantity : ""}</span>)}</div>
            )}
            {job.description && <p className="job-description">{job.description}</p>}
          </article>

          {canCancel && (
            <div className="cancel-zone">
              {!confirmCancel ? (
                <button className="remove-booking" onClick={() => setConfirmCancel(true)}><CircleX size={14} /> Cancel request</button>
              ) : (
                <div className="confirm-box">
                  <strong>Cancel this request?</strong>
                  <p>{job.payment.amountPaid > 0 ? "You'll get a full refund of " + formatMoney(job.payment.amountPaid, job.currency) + "." : "You haven't been charged."}{job.helper ? " Your helper will be told." : ""}</p>
                  <input type="text" maxLength={300} placeholder="Reason (optional)" value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} />
                  <div className="action-row">
                    <button className="danger-button" onClick={() => void cancel()} disabled={busy}>Yes, cancel</button>
                    <button className="text-button" onClick={() => setConfirmCancel(false)} disabled={busy}>Keep it</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <aside className="detail-side">
          <article className="detail-card">
            <h3>Price</h3>
            <div className="cost-breakdown">
              {job.kind === "help" ? (
                <>
                  <div><span>Your offer (helper keeps all of it)</span><span>{formatMoney(job.pricing.subtotal, job.currency)}</span></div>
                  {job.pricing.itemBudget > 0 && <div><span>Item budget</span><span>{formatMoney(job.pricing.itemBudget, job.currency)}</span></div>}
                  <div><span>Service fee</span><span>{formatMoney(job.pricing.platformFee, job.currency)}</span></div>
                </>
              ) : (
                <>
                  <div><span>Tasks</span><span>{formatMoney(job.pricing.subtotal, job.currency)}</span></div>
                  <div><span>Care fee</span><span>{formatMoney(job.pricing.platformFee, job.currency)}</span></div>
                </>
              )}
              <div className="total-row"><strong>Total</strong><strong>{formatMoney(job.pricing.total, job.currency)}</strong></div>
              {job.pricing.itemCost !== null && (
                <small>Items cost {formatMoney(job.pricing.itemCost, job.currency)}{job.pricing.itemRefund ? "; " + formatMoney(job.pricing.itemRefund, job.currency) + " comes back to you" : ""}.</small>
              )}
            </div>
            <p className="payment-line"><ShieldCheck size={14} /> {paymentLabel(job.payment.status)}{job.payment.amountPaid > 0 ? " · " + formatMoney(job.payment.amountPaid, job.currency) : ""}</p>
          </article>
          <Timeline job={job} />
        </aside>
      </div>
    </>
  );
}

function Timeline({ job }: { job: CustomerJob | HelperJob }) {
  const t = job.timeline;
  const steps: [string, string | null][] = [
    ["Requested", t.createdAt],
    ["Paid", t.paidAt],
    ["Helper accepted", t.assignedAt],
    ["Helper arrived", t.arrivedAt],
    ["Started", t.startedAt],
    ["Completed", t.completedAt],
    ["Cancelled", t.cancelledAt],
  ];
  return (
    <article className="detail-card">
      <h3>Timeline</h3>
      <ol className="timeline">
        {steps.filter(([, at]) => at).map(([label, at]) => (
          <li key={label}><span className="timeline-dot" /><span>{label}</span><time dateTime={at ?? undefined}>{at ? formatDateTime(at) : ""}</time></li>
        ))}
      </ol>
    </article>
  );
}
