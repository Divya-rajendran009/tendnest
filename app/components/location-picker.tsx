"use client";

import { Check, LocateFixed, MapPin, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { errorMessage, type ZoneLookup } from "@/app/lib/api";
import { currentPosition, LocationError } from "@/app/lib/geo";
import { useApp } from "./app-context";

/** Shows where help will be sent and lets the person change it. */
export default function LocationPicker({ compact = false }: { compact?: boolean }) {
  const { config, location, setLocation, call, toast } = useApp();
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState("");
  const zones = config?.zones ?? [];

  async function locateMe() {
    if (locating) return;
    setLocating(true);
    setProblem("");
    try {
      const position = await currentPosition();
      const lookup = await call<ZoneLookup>("/zones/lookup?lat=" + position.lat + "&lng=" + position.lng);
      setLocation({
        lat: position.lat,
        lng: position.lng,
        precise: true,
        zoneSlug: lookup.zone?.slug ?? null,
        zoneName: lookup.zone?.name ?? null,
        savedAt: new Date().toISOString(),
      });
      if (lookup.available && lookup.zone) toast("Location set: " + lookup.zone.name + ".");
      else setProblem("We're not in your area yet." + (zones.length ? " We're live in " + zones.map((zone) => zone.name).join(", ") + "." : ""));
      if (position.accuracyM > 500) setProblem((current) => current || "Your device gave an approximate location (within about " + Math.round(position.accuracyM / 100) / 10 + " km). Add a clear landmark to your address.");
    } catch (caught) {
      setProblem(caught instanceof LocationError ? caught.message : errorMessage(caught));
    } finally {
      setLocating(false);
    }
  }

  function chooseZone(slug: string) {
    const zone = zones.find((item) => item.slug === slug);
    if (!zone) return;
    setProblem("");
    setLocation({ lat: zone.lat, lng: zone.lng, precise: false, zoneSlug: zone.slug, zoneName: zone.name, savedAt: new Date().toISOString() });
  }

  const summary = !location
    ? { title: "No location yet", detail: "Share your location so we can alert helpers near you." }
    : !location.zoneName
      ? { title: "Outside our service areas", detail: "We can't send helpers here yet." }
      : location.precise
        ? { title: location.zoneName, detail: "Your current location" }
        : { title: location.zoneName, detail: "City centre (approximate)" };

  return (
    <div className={compact ? "location-picker compact" : "location-picker"}>
      <div className={"address-preview" + (location && !location.zoneName ? " is-warning" : "")}>
        <span className="address-pin">{location && !location.zoneName ? <TriangleAlert size={16} /> : <MapPin size={16} />}</span>
        <span><strong>{summary.title}</strong><small>{summary.detail}</small></span>
        {location?.zoneName && <Check size={17} />}
      </div>
      <div className="location-actions">
        <button type="button" className="secondary-button" onClick={() => void locateMe()} disabled={locating}>
          <LocateFixed size={15} /> {locating ? "Finding you…" : location?.precise ? "Update my location" : "Use my current location"}
        </button>
        {zones.length > 0 && (
          <label className="zone-select">
            <span className="visually-hidden">Or choose a city</span>
            <select value="" onChange={(event) => chooseZone(event.target.value)}>
              <option value="">Or choose a city…</option>
              {zones.map((zone) => <option key={zone.slug} value={zone.slug}>{zone.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {location && !location.precise && location.zoneName && (
        <p className="location-note">Approximate location: only helpers near the {location.zoneName} city centre are alerted. Use your current location to reach helpers closest to you.</p>
      )}
      {problem && <p className="form-error" role="alert">{problem}</p>}
    </div>
  );
}
