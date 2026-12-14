"use client";

import { Star } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { ApiError, errorMessage, type MyReview } from "@/app/lib/api";
import { useApp } from "./app-context";

/** Rate the other person after a completed job. Each side can rate once. */
export default function ReviewForm({ jobId, who, existing }: { jobId: string; who: string; existing?: MyReview | null }) {
  const { call, toast } = useApp();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (rating < 1) {
      setError("Choose from 1 to 5 stars.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await call("/jobs/" + jobId + "/review", { body: { rating, ...(comment.trim() ? { comment: comment.trim() } : {}) } });
      setDone(true);
      toast("Thanks for your rating.");
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "already_reviewed") setDone(true);
      else setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (existing) {
    return (
      <p className="success-note">
        You rated {who} {existing.rating} {existing.rating === 1 ? "star" : "stars"}.{existing.comment ? " “" + existing.comment + "”" : ""}
      </p>
    );
  }
  if (done) return <p className="success-note">Thanks, your rating is saved.</p>;

  return (
    <form className="review-form" onSubmit={submit} noValidate>
      <span className="review-label">How was {who}?</span>
      <div className="rating-stars" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={rating === value}
            aria-label={value + (value === 1 ? " star" : " stars")}
            className={value <= rating ? "star selected" : "star"}
            onClick={() => setRating(value)}
          >
            <Star size={22} />
          </button>
        ))}
      </div>
      <textarea placeholder="Anything to add? (optional)" maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)} rows={2} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Submit rating"}</button>
    </form>
  );
}
