"use client";

import { ArrowRight, CalendarDays, HandHelping, House, LogIn, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { errorMessage, type JobSummary } from "@/app/lib/api";
import { formatDateTime, formatMoney, isOpenStatus, paymentLabel, statusLabel, statusTone } from "@/app/lib/format";
import { useApp } from "./app-context";

type Props = {
  onOpenJob: (id: string) => void;
  onBook: () => void;
  onAskHelp: () => void;
};

export default function MyRequests({ onOpenJob, onBook, onAskHelp }: Props) {
  const { ready, token, call, subscribe, openLogin } = useApp();
  const [jobs, setJobs] = useState<JobSummary[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await call<{ items: JobSummary[] }>("/jobs?as=customer");
      setJobs(result.items);
      setError("");
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [call]);

  useEffect(() => {
    if (!token) {
      setJobs(null);
      return;
    }
    void load();
  }, [token, load]);

  useEffect(
    () =>
      subscribe((event) => {
        if (event.type !== "helper_location" && event.type !== "job_available") void load();
      }),
    [subscribe, load],
  );

  const open = jobs?.filter((job) => isOpenStatus(job.status)) ?? [];
  const past = jobs?.filter((job) => !isOpenStatus(job.status)) ?? [];

  return (
    <section className="interior-view">
      <div className="interior-heading">
        <div><h1>My requests</h1><p className="interior-subtitle">Home visits and Help Nearby requests, with live status.</p></div>
        <div className="heading-actions">
          <button className="secondary-button" onClick={onAskHelp}><HandHelping size={15} /> Ask for help</button>
          <button className="button-primary" onClick={onBook}>Book a visit <ArrowRight size={16} /></button>
        </div>
      </div>

      {ready && !token && (
        <div className="empty-state">
          <div className="empty-illustration"><LogIn size={27} /></div>
          <h2>Log in to see your requests.</h2>
          <p>Your visits and help requests are saved to your account, so you can follow them on any device.</p>
          <button className="button-primary" onClick={() => openLogin()}>Log in <ArrowRight size={16} /></button>
        </div>
      )}

      {token && jobs === null && !error && <div className="loading-card">Loading your requests…</div>}
      {token && error && (
        <div className="empty-state">
          <h2>We couldn&apos;t load your requests.</h2>
          <p>{error}</p>
          <button className="button-primary" onClick={() => void load()}><RefreshCw size={15} /> Try again</button>
        </div>
      )}

      {jobs && jobs.length === 0 && (
        <div className="empty-state">
          <div className="empty-illustration"><CalendarDays size={29} /></div>
          <h2>Nothing here yet.</h2>
          <p>Book a home visit, or post a task with your price and let a verified helper nearby take it.</p>
          <div className="action-row centered">
            <button className="secondary-button" onClick={onAskHelp}><HandHelping size={15} /> Ask for help nearby</button>
            <button className="button-primary" onClick={onBook}>Explore home help <ArrowRight size={16} /></button>
          </div>
        </div>
      )}

      {open.length > 0 && (
        <>
          <h2 className="list-heading">Open</h2>
          <div className="booking-list">{open.map((job) => <RequestCard key={job.id} job={job} onOpen={() => onOpenJob(job.id)} />)}</div>
        </>
      )}
      {past.length > 0 && (
        <>
          <h2 className="list-heading">Past</h2>
          <div className="booking-list">{past.map((job) => <RequestCard key={job.id} job={job} onOpen={() => onOpenJob(job.id)} />)}</div>
        </>
      )}
    </section>
  );
}

function RequestCard({ job, onOpen }: { job: JobSummary; onOpen: () => void }) {
  const Icon = job.kind === "help" ? HandHelping : House;
  return (
    <button className="booking-card request-card" onClick={onOpen}>
      <div className="booking-card-header">
        <div className={"booking-date-badge " + (job.kind === "help" ? "help-badge" : "")}><Icon size={19} /></div>
        <div className="booking-title">
          <span className={"status-pill " + statusTone(job.status)}><span />{statusLabel(job.status, job.kind, job.scheduledFor)}</span>
          <h2>{job.title}</h2>
          <p>{job.code} · {job.scheduledFor ? "For " + formatDateTime(job.scheduledFor) : "Requested " + formatDateTime(job.createdAt)}</p>
        </div>
        <div className="booking-total">
          <small>{job.paymentStatus ? paymentLabel(job.paymentStatus) : "Total"}</small>
          <strong>{formatMoney(job.amount, job.currency)}</strong>
        </div>
        <ArrowRight size={16} className="request-card-arrow" />
      </div>
    </button>
  );
}
