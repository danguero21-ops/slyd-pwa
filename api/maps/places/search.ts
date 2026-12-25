import { requireAuth } from "../../_lib/auth.js";
import { requireEnv } from "../../_lib/env.js";
import { HttpError } from "../../_lib/errors.js";
import { createApiHandler } from "../../_lib/http.js";
import { logger } from "../../_lib/logger.js";
import { enforceRateLimit } from "../../_lib/rateLimit.js";
import { parseWithZod, placesSearchQuerySchema } from "../../_lib/schemas.js";

export default createApiHandler(["GET"], async (req, res, { requestId }) => {
  const user = await requireAuth(req);
  await enforceRateLimit(req, res, {
    namespace: "places_search",
    identifier: user.uid,
    limit: 30,
    windowMs: 60_000
  });

  const query = parseWithZod(placesSearchQuerySchema, req.query || {});
  const apiKey = requireEnv("GOOGLE_MAPS_API_KEY");

  try {
    const placesResponse = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.currentOpeningHours"
      },
      body: JSON.stringify({
        textQuery: query.q,
        locationBias: {
          circle: {
            center: { latitude: query.lat, longitude: query.lng },
            radius: 5000
          }
        }
      })
    });

    if (!placesResponse.ok) {
      logger.warn("places.upstream_error", { requestId, status: placesResponse.status });
      throw new HttpError(502, "PLACES_UNAVAILABLE", "Venue search is temporarily unavailable");
    }

    const data: any = await placesResponse.json();
    const results = (Array.isArray(data.places) ? data.places : []).slice(0, 15).map((place: any) => ({
      place_id: place.id,
      name: place.displayName?.text || "Venue",
      formatted_address: place.formattedAddress || "",
      rating: place.rating,
      user_ratings_total: place.userRatingCount,
      geometry: {
        location: {
          lat: place.location?.latitude,
          lng: place.location?.longitude
        }
      },
      opening_hours: {
        open_now: place.currentOpeningHours?.openNow
      }
    }));

    res.status(200).json({ results });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    logger.error("places.search_failed", { requestId, error: err });
    throw new HttpError(502, "PLACES_UNAVAILABLE", "Venue search is temporarily unavailable");
  }
});
