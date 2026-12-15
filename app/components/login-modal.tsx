"use client";

import { ArrowRight, KeyRound, Phone, ShieldCheck, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { errorMessage, request, type User } from "@/app/lib/api";

type Props = {
  testMode: boolean;
  onClose: () => void;
  /** Stores the new session and returns the signed-in user. */
  completeLogin: (token: string) => Promise<User>;
  onFinished: () => void;
};

const RESEND_SECONDS = 30;

export default function LoginModal({ testMode, onClose, completeLogin, onFinished }: Props) {
  const [step, setStep] = useState<"phone" | "code" | "name">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [testCode, setTestCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const tokenRef = useRef<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  async function sendCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    if (phone.replace(/\D/g, "").length < 10) {
      setError("Enter your 10-digit mobile number.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await request<{ expiresInSeconds: number; devCode?: string }>("/auth/otp/request", { body: { phone } });
      setTestCode(result.devCode ?? null);
      setCode("");
      setStep("code");
      setResendIn(RESEND_SECONDS);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await request<{ token: string }>("/auth/otp/verify", { body: { phone, code } });
      tokenRef.current = result.token;
      const user = await completeLogin(result.token);
      if (!user.name) {
        setStep("name");
      } else {
        onFinished();
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter the name helpers and customers will see.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await request("/me", { method: "PATCH", body: { name: trimmed }, token: tokenRef.current });
      await completeLogin(tokenRef.current ?? "");
      onFinished();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop login-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy && step !== "name") onClose(); }}>
      <section className="booking-modal login-modal" role="dialog" aria-modal="true" aria-labelledby="login-title">
        <div className="modal-header">
          <div>
            <h2 id="login-title">{step === "phone" ? "Log in with your phone" : step === "code" ? "Enter your code" : "What's your name?"}</h2>
            <p>
              {step === "phone" && "We'll text you a 6-digit code. No password needed."}
              {step === "code" && "Sent to " + phone + "."}
              {step === "name" && "Helpers and customers see your first name during a job."}
            </p>
          </div>
          {step !== "name" && (
            <button className="round-button" onClick={onClose} aria-label="Close login" disabled={busy}><X size={18} /></button>
          )}
        </div>

        {step === "phone" && (
          <form onSubmit={sendCode} noValidate>
            <label className="form-field">
              <span>Mobile number</span>
              <span className="input-with-icon">
                <Phone size={16} />
                <input type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={phone} onChange={(event) => setPhone(event.target.value)} autoFocus maxLength={20} />
              </span>
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button-primary full-button modal-submit" type="submit" disabled={busy}>{busy ? "Sending…" : "Send code"} <ArrowRight size={16} /></button>
            <p className="modal-terms">By continuing you agree to be contacted about your requests on this number.</p>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={verifyCode} noValidate>
            {testCode && (
              <div className="test-code-note"><KeyRound size={15} /><span>Test mode: text messages aren&apos;t connected yet, so your code is <strong>{testCode}</strong>.</span></div>
            )}
            {testMode && !testCode && (
              <div className="test-code-note"><KeyRound size={15} /><span>Test mode: for safety, this account&apos;s code is shown only in the server log.</span></div>
            )}
            <label className="form-field">
              <span>6-digit code</span>
              <input
                className="code-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                autoFocus
              />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button-primary full-button modal-submit" type="submit" disabled={busy}>{busy ? "Checking…" : "Log in"} <ArrowRight size={16} /></button>
            <div className="login-links">
              <button type="button" className="text-button" onClick={() => { setStep("phone"); setError(""); }} disabled={busy}>Change number</button>
              <button type="button" className="text-button" onClick={() => void sendCode()} disabled={busy || resendIn > 0}>
                {resendIn > 0 ? "Resend in " + resendIn + "s" : "Resend code"}
              </button>
            </div>
          </form>
        )}

        {step === "name" && (
          <form onSubmit={saveName} noValidate>
            <label className="form-field">
              <span>Your name</span>
              <span className="input-with-icon">
                <UserRound size={16} />
                <input type="text" autoComplete="given-name" placeholder="For example, Priya" value={name} onChange={(event) => setName(event.target.value)} autoFocus maxLength={80} />
              </span>
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button-primary full-button modal-submit" type="submit" disabled={busy}>{busy ? "Saving…" : "Continue"} <ArrowRight size={16} /></button>
            <div className="login-links"><button type="button" className="text-button" onClick={onFinished} disabled={busy}>Skip for now</button></div>
            <p className="panel-footnote"><ShieldCheck size={14} /> Your number is shown to the other person only while a job is active.</p>
          </form>
        )}
      </section>
    </div>
  );
}
