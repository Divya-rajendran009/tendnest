"use client";

import { ArrowRight, Ban, Car, HandHelping, Hammer, Radar, ShieldCheck, ShoppingBag, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, errorMessage, type CustomerJob, type HelpCategory } from "@/app/lib/api";
import { formatMoney, helpPlatformFee, rupeesToPaise } from "@/app/lib/format";
import { useApp } from "./app-context";
import LocationPicker from "./location-picker";

type Props = {
  initialCategory?: HelpCategory;
  onCreated: (jobId: string) => void;
};

const CATEGORIES: { id: HelpCategory; label: string; hint: string; icon: typeof Car; example: string }[] = [
  { id: "errand", label: "Errand", hint: "Pick up, buy or drop off something", icon: ShoppingBag, example: "Pick up my medicines from the pharmacy on 5th Main" },
  { id: "roadside", label: "Roadside", hint: "Vehicle trouble on the road", icon: Car, example: "Help push my scooter to the nearest petrol pump" },
  { id: "odd_job", label: "Odd job", hint: "A small task that needs a hand", icon: Hammer, example: "Help carry a sofa up two floors" },
];

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];
const OFFER_SUGGESTIONS = [99, 149, 199, 299];

export default function HelpNearby({ initialCategory = "errand", onCreated }: Props) {
  const { config, location, token, call, openLogin, toast } = useApp();
  const [category, setCategory] = useState<HelpCategory>(initialCategory);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [offer, setOffer] = useState("");
  const [needsItems, setNeedsItems] = useState(false);
  const [itemBudget, setItemBudget] = useState("");
  const [minutes, setMinutes] = useState(30);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const zone = useMemo(
    () => (location?.zoneSlug ? config?.zones.find((item) => item.slug === location.zoneSlug) ?? null : null),
    [config, location],
  );
  const minOffer = zone?.minHelpOffer ?? 4900;
  const currency = zone?.currency ?? "INR";
  const offerPaise = rupeesToPaise(offer);
  const budgetPaise = needsItems ? rupeesToPaise(itemBudget) : 0;
  const fee = offerPaise !== null && config ? helpPlatformFee(offerPaise, config.fees.platformFeePercent, config.fees.minPlatformFee) : null;
  const total = offerPaise !== null && budgetPaise !== null && fee !== null ? offerPaise + budgetPaise + fee : null;
  const selected = CATEGORIES.find((item) => item.id === category) ?? CATEGORIES[0];

  function validate(): string | null {
    if (!location) return "Set your location first, so we know which helpers to alert.";
    if (!location.zoneSlug) return "We're not in your area yet, so we can't alert helpers there.";
    if (title.trim().length < 5) return "Describe what you need in a few words.";
    if (offerPaise === null || offerPaise <= 0) return "Enter what you'll pay, in whole rupees.";
    if (offerPaise < minOffer) return "The minimum offer here is " + formatMoney(minOffer, currency) + ", so helpers are paid fairly.";
    if (needsItems && (budgetPaise === null || budgetPaise <= 0)) return "Enter the most the items may cost, or untick the item budget.";
    if (address.trim().length < 8) return "Add the exact spot: building, street and a landmark.";
    return null;
  }

  /** `afterLogin` is set when this runs again right after the person logs in. */
  async function submit(event?: FormEvent<HTMLFormElement>, afterLogin = false) {
    event?.preventDefault();
    if (busy) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    if (!token && !afterLogin) {
      openLogin(() => void submit(undefined, true));
      return;
    }
    if (!location || offerPaise === null) return;
    setBusy(true);
    setError("");
    try {
      const job = await call<CustomerJob>("/help-requests", {
        body: {
          category,
          title: title.trim(),
          ...(description.trim() ? { description: description.trim() } : {}),
          offer: offerPaise,
          itemBudget: needsItems ? budgetPaise ?? 0 : 0,
          estimatedMinutes: minutes,
          address: address.trim(),
          lat: location.lat,
          lng: location.lng,
        },
      });
      toast("Request created. Pay to alert helpers nearby.");
      setTitle("");
      setDescription("");
      setOffer("");
      setItemBudget("");
      setNeedsItems(false);
      onCreated(job.id);
    } catch (caught) {
      setError(errorMessage(caught));
      if (caught instanceof ApiError && caught.code === "outside_service_area") toast(caught.message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="interior-view help-nearby-view">
      <div className="interior-heading">
        <div>
          <h1>Help nearby</h1>
          <p className="interior-subtitle">Name the task and your price. Verified helpers close by get an alert, and the first to accept comes to you.</p>
        </div>
      </div>

      <div className="help-steps">
        <div><span className="quick-icon lavender"><HandHelping size={16} /></span><span><strong>Describe it</strong><small>What, where and your price</small></span></div>
        <div><span className="quick-icon peach"><Radar size={16} /></span><span><strong>We alert helpers</strong><small>Verified, online, close by</small></span></div>
        <div><span className="quick-icon mint"><Wallet size={16} /></span><span><strong>They keep it all</strong><small>Your full offer goes to the helper</small></span></div>
      </div>

      <form className="help-form" onSubmit={submit} noValidate>
        <fieldset className="mode-fieldset">
          <legend>What kind of help?</legend>
          <div className="category-cards">
            {CATEGORIES.map((item) => {
              const Icon = item.icon;
              return (
                <button key={item.id} type="button" className={category === item.id ? "mode-option selected" : "mode-option"} onClick={() => setCategory(item.id)} aria-pressed={category === item.id}>
                  <Icon size={17} /><span><strong>{item.label}</strong><small>{item.hint}</small></span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <label className="form-field">
          <span>What do you need?</span>
          <input type="text" maxLength={80} placeholder={"For example: " + selected.example} value={title} onChange={(event) => setTitle(event.target.value)} />
        </label>
        <label className="form-field">
          <span>Details for the helper (optional)</span>
          <textarea rows={3} maxLength={1000} placeholder="Anything that helps: what to bring, who to ask for, floor number…" value={description} onChange={(event) => setDescription(event.target.value)} />
        </label>

        <div className="form-row">
          <label className="form-field">
            <span>Your offer (₹)</span>
            <input type="text" inputMode="numeric" placeholder={String(Math.max(minOffer / 100, 149))} value={offer} onChange={(event) => setOffer(event.target.value.replace(/[^\d]/g, ""))} />
            <small className="field-hint">Minimum {formatMoney(minOffer, currency)}. The helper keeps all of it.</small>
          </label>
          <label className="form-field">
            <span>How long will it take?</span>
            <select value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
              {DURATIONS.map((value) => <option key={value} value={value}>{value < 60 ? value + " min" : value / 60 + (value === 60 ? " hour" : " hours")}</option>)}
            </select>
          </label>
        </div>
        <div className="offer-chips" aria-label="Suggested offers">
          {OFFER_SUGGESTIONS.filter((value) => value * 100 >= minOffer).map((value) => (
            <button key={value} type="button" className={offer === String(value) ? "category-chip selected" : "category-chip"} onClick={() => setOffer(String(value))}>₹{value}</button>
          ))}
        </div>

        <label className="checkbox-row">
          <input type="checkbox" checked={needsItems} onChange={(event) => setNeedsItems(event.target.checked)} />
          <span><strong>The helper needs to buy something for me</strong><small>Add the most it may cost. You pay this upfront; anything unspent is refunded.</small></span>
        </label>
        {needsItems && (
          <label className="form-field">
            <span>Item budget (₹)</span>
            <input type="text" inputMode="numeric" placeholder="500" value={itemBudget} onChange={(event) => setItemBudget(event.target.value.replace(/[^\d]/g, ""))} />
          </label>
        )}

        <div className="form-field">
          <span>Where should the helper come?</span>
          <LocationPicker compact />
        </div>
        <label className="form-field">
          <span>Exact spot</span>
          <input type="text" maxLength={300} placeholder="Building, street and a landmark, e.g. outside Gate 2, opposite the bus stop" value={address} onChange={(event) => setAddress(event.target.value)} />
        </label>

        <div className="modal-summary help-summary">
          <div><span>Helper gets</span><strong>{offerPaise !== null ? formatMoney(offerPaise, currency) : "—"}</strong></div>
          {needsItems && <div><span>Item budget</span><strong>{budgetPaise !== null ? formatMoney(budgetPaise, currency) : "—"}</strong></div>}
          <div><span>Service fee</span><strong>{fee !== null ? formatMoney(fee, currency) : "—"}</strong></div>
          <div className="summary-total"><span>You pay</span><strong>{total !== null ? formatMoney(total, currency) : "—"}</strong></div>
          <p><ShieldCheck size={14} />Full refund if nobody accepts, or if you cancel before the helper starts.</p>
        </div>

        <div className="policy-note">
          <Ban size={15} />
          <p>
            Helpers can&apos;t buy or carry weapons, drugs or alcohol.
            {config && !config.allowFuelErrands && " For safety and legal reasons they also can't bring petrol or diesel in bottles or cans; ask for a push or tow to the nearest pump instead."}
          </p>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button-primary full-button modal-submit" type="submit" disabled={busy}>
          {busy ? "Sending…" : token ? "Continue to payment" : "Log in and continue"} <ArrowRight size={16} />
        </button>
      </form>
    </section>
  );
}
