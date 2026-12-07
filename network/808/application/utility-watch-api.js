// 808.news utility API is intentionally unavailable until Hawaii-specific providers
// and island-level service-area data are validated. Never serve Tennessee outage data
// from the copied 423.news utility implementation.
function unavailable() {
  return new Response(JSON.stringify({
    source_available: false,
    geojson: { type: "FeatureCollection", features: [] },
    features: [],
    message: "Hawaii utility feeds are not connected yet. No outage or service-area data is being displayed."
  }), {
    status: 503,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}
export async function handleUtilityPower(request) {
  if (request.method !== "GET") return new Response(null, { status: 405 });
  return unavailable();
}
export async function handleUtilityAlerts(request) {
  if (request.method !== "GET") return new Response(null, { status: 405 });
  return unavailable();
}
export async function handleUtilityWaterTerritories(request) {
  if (request.method !== "GET") return new Response(null, { status: 405 });
  return unavailable();
}
