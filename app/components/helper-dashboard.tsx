"use client";

import {
  ArrowRight, BadgeCheck, Clock3, Hourglass, LogIn, MapPin, Power, RefreshCw, ShieldAlert, ShieldCheck, Star, UsersRound, Wallet,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, errorMessage, type HelperJob, type HelperProfile, type JobSummary, type NearbyJob } from "@/app/lib/api";
import {
  ACTIVE_JOB_STATUSES, formatClock, formatDateTime, formatMinutes, formatMoney, HELP_CATEGORY_LABELS, SKILL_LABELS, statusLabel, statusTone,
} from "@/app/lib/format";
import { currentPosition, formatDistance, LocationError } from "@/app/lib/geo";
import { useApp } from "./app-context";
import HelperJobCard from "./helper-job-card";

const SKILL_GROUPS: { title: string; skills: string[] }[] = [
  { title: "Home help", skills: ["cleaning", "cooking", "laundry"] },
  { title: "Trades (qualified only)", skills: ["plumbing", "electrical", "carpentry"] },
  { title: "Help Nearby", skills: ["errands", "roadside", "odd_jobs"] },
];

const HEARTBEAT_MS = 20_000;
const NEARBY_REFRESH_MS = 15_000;

export default function HelperDashboard({ onOpenJob }: { onOpenJob: (id: string) => void }) {
  const { ready, token, user, config, call, refreshUser, subscribe, toast, openLogin } = useApp();
  const [profile, setProfile] = useState<HelperProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [editingSkills, setEditingSkills] = useState(false);

  const helperStatus = user?.helper?.status ?? null;

  const loadProfile = useCallback(async () => {
    try {
      setProfile(await call<HelperProfile>("/helper/profile"));
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 404) setProfile(null);
    } finally {
      setProfileLoaded(true);
    }
  }, [call]);

  useEffect(() => {
    if (!token || !helperStatus) {
      setProfile(null);
      setProfileLoaded(true);
      return;
    }
    void loadProfile();
  }, [token, helperStatus, loadProfile]);

  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === "helper_verified") {
          void refreshUser();
          void loadProfile();
        }
      }),
    [subscribe, refreshUser, loadProfile],
  );

  const share = config?.fees.helperSharePercent ?? 80;

  return (
    <section className="interior-view helper-view">
      <div className="interior-heading">
        <div><h1>{helperStatus === "verified" ? "Helper mode" : "Become a helper"}</h1><p className="interior-subtitle">Go online when you&apos;re free. Take the jobs you like, close to you.</p></div>
      </div>

      {(!helperStatus || editingSkills) && (
        <section className="helper-hero">
          <div className="helper-hero-icon"><UsersRound size={24} /></div>
          <h2>Bring your skills to your neighbourhood.</h2>
          <p>
            You keep the full offer on Help Nearby tasks, and {share}% of the price of home visits. You see what you&apos;ll earn before you accept, and you&apos;re never sent a job outside your skills.
          </p>
        </section>
      )}

      {ready && !token && (
        <div className="empty-state">
          <div className="empty-illustration"><LogIn size={27} /></div>
          <h2>Log in to apply.</h2>
          <p>Use the phone number you want customers to reach you on during a job.</p>
          <button className="button-primary" onClick={() => openLogin()}>Log in <ArrowRight size={16} /></button>
        </div>
      )}

      {token && user && (!helperStatus || editingSkills) && (
        <ApplyForm
          existing={profile}
          onDone={async (updated) => {
            setProfile(updated);
            setEditingSkills(false);
            await refreshUser();
          }}
          onCancel={editingSkills ? () => setEditingSkills(false) : undefined}
        />
      )}

      {token && helperStatus === "pending" && !editingSkills && (
        <article className="detail-card status-hero waiting">
          <Hourglass size={22} />
          <h2>Your application is being reviewed</h2>
          <p>Before you can take jobs, the TendNest team checks your ID, police verification and skills. You&apos;ll get a notification here as soon as you&apos;re approved.</p>
          {profile && <div className="booking-tasks">{profile.skills.map((skill) => <span key={skill}>{SKILL_LABELS[skill] ?? skill}</span>)}</div>}
          <button className="text-button" onClick={() => setEditingSkills(true)}>Change my skills</button>
        </article>
      )}

      {token && helperStatus === "suspended" && (
        <article className="detail-card status-hero stopped">
          <ShieldAlert size={22} />
          <h2>Your helper account is paused</h2>
          <p>You can&apos;t take jobs right now. Please contact TendNest support to find out more.</p>
        </article>
      )}

      {token && helperStatus === "verified" && !editingSkills && profileLoaded && (
        <VerifiedDashboard profile={profile} setProfile={setProfile} reloadProfile={loadProfile} onEditSkills={() => setEditingSkills(true)} onOpenJob={onOpenJob} />
      )}
    </section>
  );
}

function ApplyForm({ existing, onDone, onCancel }: { existing: HelperProfile | null; onDone: (profile: HelperProfile) => Promise<void>; onCancel?: () => void }) {
  const { user, call, toast } = useApp();
  const [skills, setSkills] = useState<string[]>(existing?.skills ?? []);
  const [bio, setBio] = useState(existing?.bio ?? "");
  const [name, setName] = useState(user?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const wasVerified = existing?.status === "verified";

  function toggle(skill: string) {
    setSkills((current) => (current.includes(skill) ? current.filter((item) => item !== skill) : [...current, skill]));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (skills.length === 0) {
      setError("Choose at least one kind of work.");
      return;
    }
    if (!user?.name && !name.trim()) {
      setError("Add your name so customers know who is coming.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!user?.name) await call("/me", { method: "PATCH", body: { name: name.trim() } });
      const profile = await call<HelperProfile>("/helper/apply", { body: { skills, ...(bio.trim() ? { bio: bio.trim() } : {}) } });
      toast(existing ? (profile.status === "pending" && wasVerified ? "Saved. New skills need a quick review first." : "Your skills are updated.") : "Application sent. We'll let you know once you're verified.");
      await onDone(profile);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="availability-card" onSubmit={submit} noValidate>
      <div className="availability-heading">
        <div className="availability-icon"><BadgeCheck size={20} /></div>
        <div><h2>{existing ? "Update the work you do" : "What work can you do?"}</h2><p>Pick only what you can do well. Trades like electrical work need proof of qualification.</p></div>
      </div>
      {!user?.name && (
        <label className="form-field spaced">
          <span>Your name</span>
          <input type="text" maxLength={80} placeholder="As on your ID" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
      )}
      {SKILL_GROUPS.map((group) => (
        <fieldset className="day-picker" key={group.title}>
          <legend>{group.title}</legend>
          <div className="day-chip-row">
            {group.skills.map((skill) => (
              <button key={skill} type="button" aria-pressed={skills.includes(skill)} className={skills.includes(skill) ? "day-chip selected" : "day-chip"} onClick={() => toggle(skill)}>
                {SKILL_LABELS[skill] ?? skill}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      <label className="form-field">
        <span>About you (optional)</span>
        <textarea rows={3} maxLength={500} placeholder="Experience, languages you speak, areas you know well…" value={bio} onChange={(event) => setBio(event.target.value)} />
      </label>
      {wasVerified && <p className="info-note">Adding a new kind of work sends your profile back for a short review. You can&apos;t go online until it&apos;s approved.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="action-row">
        <button className="button-primary" type="submit" disabled={busy}>{busy ? "Saving…" : existing ? "Save skills" : "Send application"} <ArrowRight size={15} /></button>
        {onCancel && <button type="button" className="text-button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

type DashboardProps = {
  profile: HelperProfile | null;
  setProfile: (profile: HelperProfile) => void;
  reloadProfile: () => Promise<void>;
  onEditSkills: () => void;
  onOpenJob: (id: string) => void;
};

function VerifiedDashboard({ profile, setProfile, reloadProfile, onEditSkills, onOpenJob }: DashboardProps) {
  const { call, subscribe, toast } = useApp();
  const [switching, setSwitching] = useState(false);
  const [locationWarning, setLocationWarning] = useState("");
  const [nearby, setNearby] = useState<NearbyJob[] | null>(null);
  const [nearbyError, setNearbyError] = useState("");
  const [activeJobs, setActiveJobs] = useState<HelperJob[]>([]);
  const [history, setHistory] = useState<JobSummary[]>([]);
  const [accepting, setAccepting] = useState<string | null>(null);
  const online = profile?.isOnline ?? false;
  const onlineRef = useRef(online);
  onlineRef.current = online;

  const loadJobs = useCallback(async () => {
    try {
      const result = await call<{ items: JobSummary[] }>("/jobs?as=helper");
      const active = result.items.filter((job) => ACTIVE_JOB_STATUSES.includes(job.status));
      setHistory(result.items.filter((job) => !ACTIVE_JOB_STATUSES.includes(job.status)).slice(0, 20));
      setActiveJobs(await Promise.all(active.map((job) => call<HelperJob>("/jobs/" + job.id))));
    } catch {
      // Shown as an empty list; the next refresh tries again.
    }
  }, [call]);

  const loadNearby = useCallback(async () => {
    if (!onlineRef.current) return;
    try {
      const result = await call<{ items: NearbyJob[] }>("/helper/jobs/nearby");
      setNearby(result.items);
      setNearbyError("");
    } catch (caught) {
      setNearbyError(errorMessage(caught));
      if (caught instanceof ApiError && caught.code === "not_online") await reloadProfile();
    }
  }, [call, reloadProfile]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  // While online: share location every 20 s and refresh nearby jobs.
  useEffect(() => {
    if (!online) {
      setNearby(null);
      return;
    }
    let stopped = false;
    async function beat() {
      try {
        const position = await currentPosition();
        if (stopped) return;
        await call("/helper/location", { body: { lat: position.lat, lng: position.lng } });
        setLocationWarning("");
      } catch (caught) {
        if (stopped) return;
        if (caught instanceof ApiError && caught.code === "not_online") {
          await reloadProfile();
        } else if (caught instanceof LocationError) {
          setLocationWarning(caught.message + " Customers can't see you until your location updates.");
        }
      }
    }
    // Share the current position first, so nearby jobs are measured from where the helper is now.
    void beat().then(() => {
      if (!stopped) void loadNearby();
    });
    const heartbeat = setInterval(() => void beat(), HEARTBEAT_MS);
    const refresh = setInterval(() => void loadNearby(), NEARBY_REFRESH_MS);
    return () => {
      stopped = true;
      clearInterval(heartbeat);
      clearInterval(refresh);
    };
  }, [online, call, loadNearby, reloadProfile]);

  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === "job_available") void loadNearby();
        if (event.type === "job_cancelled") void loadJobs();
      }),
    [subscribe, loadNearby, loadJobs],
  );

  async function setOnline(next: boolean) {
    if (switching) return;
    setSwitching(true);
    setLocationWarning("");
    try {
      if (next) {
        const position = await currentPosition();
        setProfile(await call<HelperProfile>("/helper/presence", { body: { online: true, lat: position.lat, lng: position.lng } }));
        toast("You're online. New jobs near you will pop up here.");
      } else {
        setProfile(await call<HelperProfile>("/helper/presence", { body: { online: false } }));
        toast("You're offline. You won't get new jobs.");
      }
    } catch (caught) {
      const message = caught instanceof LocationError ? caught.message : errorMessage(caught);
      toast(message, "error");
      if (caught instanceof LocationError) setLocationWarning(message);
    } finally {
      setSwitching(false);
    }
  }

  async function accept(job: NearbyJob) {
    if (accepting) return;
    setAccepting(job.id);
    try {
      const accepted = await call<HelperJob>("/jobs/" + job.id + "/accept", { method: "POST" });
      setActiveJobs((current) => [accepted, ...current.filter((item) => item.id !== accepted.id)]);
      setNearby((current) => current?.filter((item) => item.id !== job.id) ?? null);
      toast("Accepted! The customer has been told you're on the way.");
    } catch (caught) {
      toast(errorMessage(caught), "error");
      void loadNearby();
    } finally {
      setAccepting(null);
    }
  }

  function jobChanged(updated: HelperJob | null, previousId: string) {
    if (!updated || !ACTIVE_JOB_STATUSES.includes(updated.status)) {
      setActiveJobs((current) => current.filter((item) => item.id !== previousId));
      void loadJobs();
      if (updated?.status === "completed") void reloadProfile();
      return;
    }
    setActiveJobs((current) => current.map((item) => (item.id === updated.id ? updated : item)));
  }

  return (
    <>
      <article className={"online-card " + (online ? "is-online" : "")}>
        <div className="online-copy">
          <span className="online-dot" />
          <div>
            <strong>{online ? "You're online" : "You're offline"}</strong>
            <small>{online ? "Nearby customers can send you jobs. Keep this page open." : "Go online to see and accept jobs near you."}</small>
          </div>
        </div>
        <button className={online ? "secondary-button" : "button-primary"} onClick={() => void setOnline(!online)} disabled={switching}>
          <Power size={15} /> {switching ? "One moment…" : online ? "Go offline" : "Go online"}
        </button>
      </article>
      {locationWarning && <p className="form-error" role="alert">{locationWarning}</p>}

      <div className="helper-stats">
        <div><Star size={16} /><span><strong>{profile?.rating !== null && profile?.rating !== undefined ? profile.rating.toFixed(1) : "New"}</strong><small>{profile?.ratingCount ? profile.ratingCount + " ratings" : "No ratings yet"}</small></span></div>
        <div><BadgeCheck size={16} /><span><strong>{profile?.completedJobs ?? 0}</strong><small>Jobs completed</small></span></div>
        <div><ShieldCheck size={16} /><span><strong>Verified</strong><small>{profile?.skills.map((skill) => SKILL_LABELS[skill] ?? skill).join(", ")}</small></span></div>
      </div>
      <button className="text-button" onClick={onEditSkills}>Change my skills</button>

      {activeJobs.length > 0 && (
        <>
          <h2 className="list-heading">Your current job</h2>
          {activeJobs.map((job) => <HelperJobCard key={job.id} job={job} onChanged={(updated) => jobChanged(updated, job.id)} onOpen={() => onOpenJob(job.id)} />)}
        </>
      )}

      <div className="list-heading-row">
        <h2 className="list-heading">Jobs near you</h2>
        {online && <button className="text-button" onClick={() => void loadNearby()}><RefreshCw size={14} /> Refresh</button>}
      </div>
      {!online && <div className="empty-search"><MapPin size={22} /><strong>Go online to see jobs</strong><p>We only show jobs close to where you are now.</p></div>}
      {online && nearbyError && <p className="form-error">{nearbyError}</p>}
      {online && nearby === null && !nearbyError && <div className="loading-card">Looking for jobs near you…</div>}
      {online && nearby?.length === 0 && (
        <div className="empty-search"><Clock3 size={22} /><strong>No open jobs nearby right now</strong><p>Stay online. You&apos;ll get an alert the moment one comes in.</p></div>
      )}
      {online && nearby && nearby.length > 0 && (
        <div className="nearby-list">
          {nearby.map((job) => (
            <article className="nearby-card" key={job.id}>
              <div className="nearby-top">
                <span className="kind-tag">{job.kind === "help" ? "Help Nearby · " + (HELP_CATEGORY_LABELS[job.category] ?? job.category) : "Home visit"}</span>
                <span className="nearby-distance"><MapPin size={13} /> {formatDistance(job.distanceKm)}</span>
              </div>
              <h3>{job.title}</h3>
              {job.description && <p className="job-description">{job.description}</p>}
              {job.items.length > 0 && <div className="booking-tasks">{job.items.map((item) => <span key={item.name}>{item.name}{item.quantity > 1 ? " × " + item.quantity : ""}</span>)}</div>}
              <div className="nearby-meta">
                <span><Clock3 size={13} /> {formatMinutes(job.durationMin)}</span>
                <span>{job.scheduledFor ? formatDateTime(job.scheduledFor) : "Now"}</span>
                {job.itemBudget > 0 && <span><Wallet size={13} /> Items up to {formatMoney(job.itemBudget, job.currency)}</span>}
                {job.expiresAt && !job.scheduledFor && <span>Open till {formatClock(job.expiresAt)}</span>}
              </div>
              <div className="nearby-footer">
                <div><small>You earn</small><strong>{formatMoney(job.earnings, job.currency)}</strong></div>
                <button className="button-primary" onClick={() => void accept(job)} disabled={accepting !== null}>{accepting === job.id ? "Accepting…" : "Accept job"} <ArrowRight size={15} /></button>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="preview-disclaimer">You&apos;ll see the exact address and the customer&apos;s phone number after you accept.</p>

      {history.length > 0 && (
        <>
          <h2 className="list-heading">Past jobs</h2>
          <div className="booking-list">
            {history.map((job) => (
              <button className="booking-card request-card" key={job.id} onClick={() => onOpenJob(job.id)}>
                <div className="booking-card-header">
                  <div className="booking-title">
                    <span className={"status-pill " + statusTone(job.status)}><span />{statusLabel(job.status, job.kind, job.scheduledFor)}</span>
                    <h2>{job.title}</h2>
                    <p>{job.code} · {formatDateTime(job.createdAt)}</p>
                  </div>
                  <div className="booking-total"><small>{job.status === "completed" ? "Earned" : "Was offered"}</small><strong>{formatMoney(job.amount, job.currency)}</strong></div>
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}
