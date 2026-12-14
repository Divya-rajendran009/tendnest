import type { LatLng } from "./api";

/** Where the customer wants help. "precise" means it came from the device's location, not a city centre. */
export type SavedLocation = {
  lat: number;
  lng: number;
  precise: boolean;
  /** The service area it falls in, or null when we don't operate there yet. */
  zoneSlug: string | null;
  zoneName: string | null;
  savedAt: string;
};

const STORAGE_KEY = "tendnest-location-v2";

export function loadSavedLocation(): SavedLocation | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<SavedLocation>;
    if (
      typeof value.lat !== "number" || typeof value.lng !== "number" ||
      Math.abs(value.lat) > 90 || Math.abs(value.lng) > 180 ||
      typeof value.precise !== "boolean" || typeof value.savedAt !== "string"
    ) {
      return null;
    }
    const inZone = typeof value.zoneSlug === "string" && typeof value.zoneName === "string";
    return {
      lat: value.lat,
      lng: value.lng,
      precise: value.precise,
      zoneSlug: inZone ? (value.zoneSlug as string) : null,
      zoneName: inZone ? (value.zoneName as string) : null,
      savedAt: value.savedAt,
    };
  } catch {
    return null;
  }
}

export function storeSavedLocation(location: SavedLocation | null): void {
  try {
    if (location) localStorage.setItem(STORAGE_KEY, JSON.stringify(location));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode or full storage: the location still works for this visit.
  }
}

export class LocationError extends Error {}

/** The device's current position. Works only on https or localhost, after the person allows it. */
export function currentPosition(): Promise<LatLng & { accuracyM: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new LocationError("This browser can't share your location. Choose your area from the list instead."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          lat: Math.round(position.coords.latitude * 1e6) / 1e6,
          lng: Math.round(position.coords.longitude * 1e6) / 1e6,
          accuracyM: Math.round(position.coords.accuracy),
        }),
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          reject(new LocationError("Location access is turned off for this site. Allow it in your browser settings, then try again."));
        } else if (error.code === error.TIMEOUT) {
          reject(new LocationError("Finding your location took too long. Move closer to a window or try again."));
        } else {
          reject(new LocationError("We couldn't find your location. Check that location services are on and try again."));
        }
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  });
}

/** Straight-line distance in kilometres. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(km: number): string {
  if (km < 1) return Math.max(10, Math.round((km * 1000) / 10) * 10) + " m";
  return (Math.round(km * 10) / 10).toLocaleString("en-IN") + " km";
}

/** Opens Google Maps directions to a point (only when the person taps the link). */
export function directionsUrl(to: LatLng): string {
  return "https://www.google.com/maps/dir/?api=1&destination=" + to.lat + "," + to.lng;
}

export function mapUrl(point: LatLng): string {
  return "https://www.google.com/maps/search/?api=1&query=" + point.lat + "," + point.lng;
}
