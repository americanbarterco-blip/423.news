const TARGET_COUNTIES = {
  "47011": "Bradley", "47139": "Polk", "47065": "Hamilton", "47107": "McMinn",
  "47121": "Meigs", "47143": "Rhea", "47061": "Grundy", "47115": "Marion"
};
function listFrom(payload, keys) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") throw new Error("Unexpected upstream response");
  for (const key of keys) if (Array.isArray(payload[key])) return payload[key];
  throw new Error("Unexpected upstream response schema");
}
function normalizeFips(value) {
  const digits = String(value == null ? "" : value).replace(/\D/g, "");
  if (digits.length === 6 && digits.startsWith("0")) return digits.slice(1);
  return digits.length >= 5 ? digits.slice(-5) : "";
}
function eventFips(row) {
  return normalizeFips(row && (row.communityDescriptor || row.fips || row.FIPS));
}
function mapFips(row) {
  const p = row && (row.properties || (row.feature && row.feature.properties)) || {};
  return normalizeFips(row && (row.id || row.fips || row.FIPS || (row.feature && row.feature.id)) || p.GEOID || p.GEO_ID || p.FIPS || p.GEOID10);
}
function utilityNames(row) {
  const names = Array.isArray(row && row.names) ? row.names : (Array.isArray(row && row.Names) ? row.Names : []);
  return names.map(n => String(n && (n.UtilityName || n.utilityName || n.name || n.value || (n.Name && n.Name.name)) || "").trim())
    .filter(Boolean).filter(s => !/^[0-9]+$/.test(s)).map(s => s.slice(0, 100));
}
function json(data, status, cache) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cache || "public, max-age=120",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
async function getJson(url, headers) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error("ODIN HTTP " + response.status + " at " + new URL(url).pathname);
  return await response.json();
}
export async function handleUtilityPower(request) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, "no-store");
  const base = "https://odin.ornl.gov";
  try {
    const headers = {
      Accept: "application/json",
      "User-Agent": "423.news Utility Watch (https://423.news)"
    };
    const [outagePayload, mapPayload, statusPayload] = await Promise.all([
      getJson(base + "/odi?format=JSON", headers),
      getJson(base + "/odi/map?scale=COUNTY", headers),
      getJson(base + "/odi/status", headers)
    ]);
    const events = listFrom(outagePayload, ["outage"]);
    const countyRows = listFrom(mapPayload, ["county", "counties", "map", "features", "data", "results"]);
    const utilityRows = listFrom(statusPayload, ["status", "utility", "utilities", "data", "results"]);
    const countyByFips = new Map();
    for (const row of countyRows) {
      const code = mapFips(row);
      const feature = row && (row.type === "Feature" ? row : row.feature);
      if (TARGET_COUNTIES[code] && feature && feature.geometry) {
        countyByFips.set(code, {
          county: row.countyName || row.name || TARGET_COUNTIES[code],
          geometry: feature.geometry
        });
      }
    }
    const grouped = new Map();
    let stale = 0, ignored = 0;
    const now = Date.now();
    for (const event of events) {
      const code = eventFips(event);
      const county = TARGET_COUNTIES[code];
      const meters = Number(event && event.metersAffected);
      if (!county || !Number.isFinite(meters) || meters <= 0) { ignored++; continue; }
      const ertObject = event.estimatedRestorationTime && typeof event.estimatedRestorationTime === "object"
        ? event.estimatedRestorationTime : {};
      const ertRaw = String(ertObject.ert || "");
      const ert = Date.parse(ertRaw);
      const start = Date.parse(String(event.reportedStartTime || ""));
      if ((Number.isFinite(start) && start < now - 7 * 86400000) ||
          (Number.isFinite(ert) && new Date(ert).getUTCFullYear() < 2000) ||
          (Number.isFinite(ert) && ert < now - 86400000)) {
        stale++; continue;
      }
      if (!grouped.has(code)) grouped.set(code, {
        fips: code, county, meters_out: 0, event_count: 0,
        utilities: new Set(), earliest_reported: null, estimated_restoration: null
      });
      const summary = grouped.get(code);
      summary.meters_out += meters;
      summary.event_count++;
      utilityNames(event).forEach(name => summary.utilities.add(name));
      if (Number.isFinite(start) && (!summary.earliest_reported || start < Date.parse(summary.earliest_reported))) {
        summary.earliest_reported = new Date(start).toISOString();
      }
      if (Number.isFinite(ert) && (!summary.estimated_restoration || ert > Date.parse(summary.estimated_restoration))) {
        summary.estimated_restoration = new Date(ert).toISOString();
      }
    }
    const local = [...grouped.values()].map(x => ({
      fips: x.fips, county: x.county, meters_out: x.meters_out,
      event_count: x.event_count,
      utilities: [...x.utilities],
      earliest_reported: x.earliest_reported,
      estimated_restoration: x.estimated_restoration
    }));
    const features = local.flatMap(x => {
      const county = countyByFips.get(x.fips);
      return county ? [{
        type: "Feature", geometry: county.geometry,
        properties: { ...x, granularity: "county", source: "ODIN" }
      }] : [];
    });
    const reportingUtilities = utilityRows.filter(row => row && row.hasError !== true);
    const result = {
      source: "ODIN · Oak Ridge National Laboratory / U.S. Department of Energy",
      source_url: base + "/map",
      api_reference: base + "/v3/api-docs",
      fetched_at: new Date().toISOString(),
      source_available: true,
      coverage: "Public county-level reports from utilities that submit data to ODIN; not every provider participates.",
      reporting_utility_rows: reportingUtilities.length,
      utility_feed_errors: utilityRows.filter(row => row && row.hasError === true).length,
      stale_events_ignored: stale,
      invalid_or_out_of_area_events_ignored: ignored,
      events: local,
      geojson: { type: "FeatureCollection", features },
      status: local.length ? "active_outages_reported" : "no_local_outages_reported",
      message: local.length
        ? "ODIN reports one or more active outage events in the covered counties."
        : "ODIN returned no active outage events for these counties. This does not confirm normal service for utilities that do not report to ODIN."
    };
    return json(result, 200);
  } catch (error) {
    return json({
      source: "ODIN · Oak Ridge National Laboratory",
      source_url: base + "/map",
      fetched_at: new Date().toISOString(),
      source_available: false,
      status: "feed_unavailable",
      message: "Live outage data is unavailable. Missing data is not evidence that service is normal.",
      detail: String(error && error.message || error),
      events: [],
      geojson: { type: "FeatureCollection", features: [] }
    }, 502, "no-store");
  }
}
const TARGET_NWS_FIPS = new Set(["047011","047139","047065","047107","047121","047143","047061","047115"]);
const TARGET_COUNTY_NAMES = Object.values(TARGET_COUNTIES);
function matchesTargetAlert(feature) {
  const p = feature && feature.properties || {};
  const same = Array.isArray(p.geocode && p.geocode.SAME) ? p.geocode.SAME : [];
  if (same.some(code => TARGET_NWS_FIPS.has(String(code).replace(/\D/g, "").slice(-6)))) return true;
  const area = String(p.areaDesc || "").toLowerCase();
  return TARGET_COUNTY_NAMES.some(name => new RegExp("\\b" + name.toLowerCase() + "\\s+county\\b").test(area));
}
export async function handleUtilityAlerts(request) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, "no-store");
  const source = "https://api.weather.gov/alerts/active?area=TN";
  try {
    const response = await fetch(source, {
      headers: { Accept: "application/geo+json", "User-Agent": "423.news Utility Watch (https://423.news)" },
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error("NWS HTTP " + response.status);
    const payload = await response.json();
    if (!payload || !Array.isArray(payload.features)) throw new Error("Unexpected NWS alert response");
    const features = payload.features.filter(matchesTargetAlert).map(feature => {
      const p = feature.properties || {};
      return {
        type: "Feature",
        geometry: feature.geometry || null,
        properties: {
          id: String(p.id || feature.id || "").slice(0, 300),
          event: String(p.event || "Weather alert").slice(0, 100),
          headline: String(p.headline || p.event || "Weather alert").slice(0, 240),
          severity: String(p.severity || "Unknown").slice(0, 40),
          urgency: String(p.urgency || "Unknown").slice(0, 40),
          certainty: String(p.certainty || "Unknown").slice(0, 40),
          areaDesc: String(p.areaDesc || "").slice(0, 1000),
          effective: p.effective || p.onset || null,
          expires: p.expires || null,
          description: String(p.description || "").slice(0, 4000),
          instruction: String(p.instruction || "").slice(0, 2000),
          source_url: String(feature.id || "https://www.weather.gov/").slice(0, 500)
        }
      };
    });
    return json({
      source: "National Weather Service", source_url: source,
      fetched_at: new Date().toISOString(), source_available: true,
      coverage: "Active NWS alerts intersecting Bradley, Polk, Hamilton, McMinn, Meigs, Rhea, Grundy or Marion County",
      count: features.length, features
    }, 200);
  } catch (error) {
    return json({
      source: "National Weather Service", source_url: source,
      fetched_at: new Date().toISOString(), source_available: false,
      message: "Weather alert feed unavailable. No-alert status cannot be inferred.",
      detail: String(error && error.message || error), count: 0, features: []
    }, 502, "no-store");
  }
}


export async function handleUtilityWaterTerritories(request) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, "no-store");
  const base = "https://services5.arcgis.com/bPacKTm9cauMXVfn/ArcGIS/rest/services/TN_Public_Water_System_Service_Area_Boundaries_Emergency_Status/FeatureServer/0/query";
  try {
    const params = new URLSearchParams({
      where: "1=1",
      outFields: "PWSID,MA_NAME,PL_TYPE,PL_POPL,OW_TYPE,DWW_Link",
      returnGeometry: "true",
      outSR: "4326",
      geometry: "-85.9,34.7,-83.8,36.1",
      geometryType: "esriGeometryEnvelope",
      spatialRel: "esriSpatialRelIntersects",
      inSR: "4326",
      f: "geojson",
      resultRecordCount: "2000"
    });
    const response = await fetch(base + "?" + params.toString(), {
      headers: { Accept: "application/geo+json, application/json", "User-Agent": "423.news Utility Watch (https://423.news)" },
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error("Tennessee water boundary service HTTP " + response.status);
    const payload = await response.json();
    if (!payload || !Array.isArray(payload.features)) throw new Error("Unexpected Tennessee water boundary response");
    const features = payload.features.filter(f => f && f.geometry && f.properties).map(f => ({
      type: "Feature",
      geometry: f.geometry,
      properties: {
        pwsid: String(f.properties.PWSID || "").slice(0, 40),
        system_name: String(f.properties.MA_NAME || "Public water system").slice(0, 180),
        system_type: String(f.properties.PL_TYPE || "").slice(0, 100),
        population_served: Number.isFinite(Number(f.properties.PL_POPL)) ? Number(f.properties.PL_POPL) : null,
        ownership: String(f.properties.OW_TYPE || "").slice(0, 100),
        drinking_water_watch: String(f.properties.DWW_Link || "").slice(0, 500)
      }
    }));
    return json({
      source: "Tennessee public water-system service-area boundary layer",
      source_url: "https://services5.arcgis.com/bPacKTm9cauMXVfn/ArcGIS/rest/services/TN_Public_Water_System_Service_Area_Boundaries_Emergency_Status/FeatureServer/0",
      fetched_at: new Date().toISOString(),
      data_vintage: "Source layer data last updated 2024-09-29",
      source_available: true,
      coverage: "Indicative public water-system service-area boundaries intersecting the 423-area map extent.",
      caveat: "Boundary polygons are reference data, not a legal service guarantee. Some areas may overlap or be missing. Confirm the exact address with the provider.",
      count: features.length,
      geojson: { type: "FeatureCollection", features }
    }, 200, "public, max-age=3600");
  } catch (error) {
    return json({
      source: "Tennessee public water-system service-area boundary layer",
      fetched_at: new Date().toISOString(),
      source_available: false,
      message: "Water service-area boundaries could not be loaded. Do not infer a provider from missing data.",
      detail: String(error && error.message || error),
      geojson: { type: "FeatureCollection", features: [] }
    }, 502, "no-store");
  }
}
