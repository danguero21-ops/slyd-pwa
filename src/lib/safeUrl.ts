/**
 * Validates image URLs before assigning to img.src to prevent javascript:/vbscript:/XSS payloads.
 * Allows https:, safe relative app paths, and base64 raster data URLs (jpeg/png/webp/gif).
 */
export function sanitizeImageUrl(url: unknown, fallback = "/logo.png"): string {
  if (typeof url !== "string") return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  if (/^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.href;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export interface SafeMarkerInput {
  name?: string;
  imageUrl?: string;
  isSelected?: boolean;
  isOnline?: boolean;
  isVerified?: boolean;
}

/**
 * Builds a MapLibre profile marker element using strictly safe DOM APIs (ZERO innerHTML).
 * Eliminates Stored XSS (`SEC-005`).
 */
export function createSafeProfileMarkerElement(input: SafeMarkerInput): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "cursor-pointer select-none transition-transform duration-200 hover:scale-110 active:scale-95";
  el.style.width = input.isSelected ? "56px" : "44px";
  el.style.height = input.isSelected ? "56px" : "44px";

  const frame = document.createElement("div");
  frame.className = `relative w-full h-full rounded-2xl overflow-hidden border-2 shadow-2xl transition-all ${
    input.isSelected
      ? "border-sky-400 ring-4 ring-sky-500/40 scale-105"
      : "border-slate-800 hover:border-sky-400/80"
  } bg-slate-900`;

  const img = document.createElement("img");
  img.src = sanitizeImageUrl(input.imageUrl, "/logo.png");
  img.alt = typeof input.name === "string" ? input.name.slice(0, 100) : "Member";
  img.className = "w-full h-full object-cover";
  img.referrerPolicy = "no-referrer";
  frame.appendChild(img);

  if (input.isOnline) {
    const dot = document.createElement("span");
    dot.className =
      "absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-slate-950 shadow-[0_0_8px_#34d399] animate-pulse";
    frame.appendChild(dot);
  }

  if (input.isVerified) {
    const badge = document.createElement("span");
    badge.className =
      "absolute top-1 left-1 w-3.5 h-3.5 rounded-md bg-sky-500 text-white flex items-center justify-center text-[8px] font-black shadow-md";
    badge.textContent = "✓";
    frame.appendChild(badge);
  }

  el.appendChild(frame);
  return el;
}
