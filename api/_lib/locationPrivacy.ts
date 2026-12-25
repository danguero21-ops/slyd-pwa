import crypto from "crypto";

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface CoarseLocation {
  lat: number;
  lng: number;
  accuracyMeters: number;
  distanceBucket: string;
}

const EARTH_RADIUS_METERS = 6_371_000;
const METERS_PER_MILE = 1609.344;

export function isValidCoordinates(coords: unknown): coords is Coordinates {
  if (!coords || typeof coords !== "object") return false;
  const { lat, lng } = coords as Coordinates;
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function calculateDistanceMeters(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistanceBucket(distanceMeters: number): string {
  const miles = distanceMeters / METERS_PER_MILE;
  if (!Number.isFinite(miles) || miles < 0) return "Distance unavailable";
  if (miles < 0.5) return "< 0.5 mi";
  if (miles < 1) return "< 1 mi";
  if (miles < 2) return "~1–2 mi";
  if (miles < 5) return "~2–5 mi";
  if (miles < 10) return "~5–10 mi";
  if (miles < 25) return "~10–25 mi";
  return `${Math.round(miles / 10) * 10}+ mi`;
}

/**
 * Generates a coarse server-side cell center using HMAC-keyed jitter so exact GPS
 * coordinates are never sent to clients and cannot be easily trilaterated across users.
 */
export function coarsenCoordinatesServerSide(
  exact: Coordinates,
  options: {
    viewerUid: string;
    targetUid: string;
    secretSalt: string;
    cellSizeMeters?: number;
    jitterMinMeters?: number;
    jitterMaxMeters?: number;
  }
): { lat: number; lng: number; accuracyMeters: number } {
  const cellSizeMeters = options.cellSizeMeters ?? 800;
  const jitterMin = options.jitterMinMeters ?? 400;
  const jitterMax = options.jitterMaxMeters ?? 900;

  // First snap exact coordinate to a coarse grid cell (~800m by default)
  const degLat = cellSizeMeters / 111_320;
  const degLng = cellSizeMeters / (111_320 * Math.max(Math.cos((exact.lat * Math.PI) / 180), 0.1));
  const snappedLat = Math.round(exact.lat / degLat) * degLat;
  const snappedLng = Math.round(exact.lng / degLng) * degLng;

  // Apply keyed, per-viewer-target HMAC offset so different observers don't correlate jittered pins
  const digest = crypto
    .createHmac("sha256", options.secretSalt)
    .update(`${options.viewerUid}:${options.targetUid}`)
    .digest();

  const angle = (digest.readUInt16BE(0) / 0xffff) * 2 * Math.PI;
  const radiusFactor = digest.readUInt16BE(2) / 0xffff;
  const radiusMeters = jitterMin + radiusFactor * Math.max(0, jitterMax - jitterMin);

  const deltaLat = (radiusMeters * Math.cos(angle)) / 111_320;
  const deltaLng =
    (radiusMeters * Math.sin(angle)) /
    (111_320 * Math.max(Math.cos((snappedLat * Math.PI) / 180), 0.1));

  return {
    lat: Number((snappedLat + deltaLat).toFixed(3)),
    lng: Number((snappedLng + deltaLng).toFixed(3)),
    accuracyMeters: Math.round(cellSizeMeters + jitterMax)
  };
}

/**
 * Reciprocal distance check: BOTH users' max distance preferences must be satisfied.
 * Never returns exact coordinates.
 */
export function buildCoarseDiscoveryLocation(
  viewerCoords: Coordinates,
  targetCoords: Coordinates,
  viewerMaxDistanceMiles: number,
  targetMaxDistanceMiles: number,
  options: { viewerUid: string; targetUid: string; secretSalt: string }
): { eligible: boolean; distanceBucket: string; coarseLocation?: { lat: number; lng: number; accuracyMeters: number } } {
  const distanceMeters = calculateDistanceMeters(viewerCoords, targetCoords);
  const viewerLimit = viewerMaxDistanceMiles * METERS_PER_MILE;
  const targetLimit = targetMaxDistanceMiles * METERS_PER_MILE;

  const eligible = distanceMeters <= viewerLimit && distanceMeters <= targetLimit;
  if (!eligible) {
    return { eligible: false, distanceBucket: "Out of range" };
  }

  return {
    eligible: true,
    distanceBucket: formatDistanceBucket(distanceMeters),
    coarseLocation: coarsenCoordinatesServerSide(targetCoords, options)
  };
}
