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
  const odin = "https://odin.ornl.gov";
  const aggregate = "https://massoutage.com/api/v1/live/county-utilities";
  const headers = {
    Accept: "application/json",
    "User-Agent": "423.news Utility Watch (https://423.news)"
  };
  const settled = await Promise.allSettled([
    getJson(odin + "/odi?format=JSON", headers),
    getJson(odin + "/odi/map?scale=COUNTY", headers),
    getJson(odin + "/odi/status", headers),
    fetch(aggregate, {
      headers,
      signal: AbortSignal.timeout(15000),
      cf: { cacheTtl: 180, cacheEverything: true }
    }).then(async response => {
      if (!response.ok) throw new Error("MassOutage HTTP " + response.status);
      return await response.json();
    })
  ]);
  const odinPayload = settled[0].status === "fulfilled" ? settled[0].value : null;
  const mapPayload = settled[1].status === "fulfilled" ? settled[1].value : null;
  const statusPayload = settled[2].status === "fulfilled" ? settled[2].value : null;
  const massPayload = settled[3].status === "fulfilled" ? settled[3].value : null;
  let odinEvents = [], countyRows = [], utilityRows = [];
  if (odinPayload) {
    try { odinEvents = listFrom(odinPayload, ["outage"]); } catch (_) {}
  }
  if (mapPayload) {
    try { countyRows = listFrom(mapPayload, ["county", "counties", "map", "features", "data", "results"]); } catch (_) {}
  }
  if (statusPayload) {
    try { utilityRows = listFrom(statusPayload, ["status", "utility", "utilities", "data", "results"]); } catch (_) {}
  }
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

  let massRows = null;
  if (massPayload && massPayload.data && Array.isArray(massPayload.data.rows)) {
    massRows = massPayload.data.rows;
  }
  // ODIN's county map endpoint can return an empty geometry collection even
  // while its outage feed is healthy. Fill missing 423-area county polygons from
  // the Tennessee county-boundary GIS layer so active reports can be shaded.
  if (countyByFips.size < Object.keys(TARGET_COUNTIES).length) {
    try {
      const names = Object.values(TARGET_COUNTIES);
      const where = "STATE='TN' AND COUNTY IN (" + names.map(name => "'" + name.replace(/'/g, "''") + "'").join(",") + ")";
      const params = new URLSearchParams({
        where, outFields: "COUNTY,STATE", returnGeometry: "true", outSR: "4326", f: "geojson"
      });
      const boundaryUrl = "https://services7.arcgis.com/JTAZ3WwabnbqJhaC/arcgis/rest/services/tn_counties_USGS/FeatureServer/0/query?" + params.toString();
      const response = await fetch(boundaryUrl, {
        headers: { Accept: "application/geo+json, application/json", "User-Agent": "423.news Utility Watch (https://423.news)" },
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error("Tennessee county boundary HTTP " + response.status);
      const boundaryPayload = await response.json();
      if (!boundaryPayload || !Array.isArray(boundaryPayload.features)) throw new Error("Unexpected county boundary response");
      const fipsByName = new Map(Object.entries(TARGET_COUNTIES).map(([fips, name]) => [name.toLowerCase(), fips]));
      for (const feature of boundaryPayload.features) {
        const name = String(feature && feature.properties && feature.properties.COUNTY || "").trim().toLowerCase();
        const code = fipsByName.get(name);
        if (code && feature.geometry && !countyByFips.has(code)) {
          countyByFips.set(code, { county: TARGET_COUNTIES[code], geometry: feature.geometry });
        }
      }
    } catch (_) {
      // Keep live outage cards available even if the optional polygon source fails.
    }
  }

  const grouped = new Map();
  if (massRows) {
    for (const row of massRows) {
      const code = normalizeFips(row && row.fips);
      const county = TARGET_COUNTIES[code];
      const customers = Number(row && row.customers_out);
      if (!county || !Number.isFinite(customers) || customers <= 0) continue;
      if (!grouped.has(code)) grouped.set(code, {
        fips: code, county, meters_out: 0, event_count: 0,
        utilities: new Set(), utility_details: [], estimated_restoration: null
      });
      const summary = grouped.get(code);
      summary.meters_out += customers;
      summary.event_count++;
      const name = String(row.utility_name || "").trim();
      if (name) {
        summary.utilities.add(name);
        summary.utility_details.push({
          name: name.slice(0, 120),
          customers_out: customers,
          estimated_restoration: row.est_restoration || null
        });
      }
      const ert = Date.parse(String(row.est_restoration || ""));
      if (Number.isFinite(ert) && (!summary.estimated_restoration || ert > Date.parse(summary.estimated_restoration))) {
        summary.estimated_restoration = new Date(ert).toISOString();
      }
    }
  }

  // If the broader aggregator is healthy, use its deduplicated multi-provider
  // county totals. Fall back to the official ODIN public feed if it is down.
  let local = [];
  let selectedSource = "MassOutage";
  const massLive = massPayload && massPayload.meta && massPayload.meta.live || {};
  if (massRows) {
    local = [...grouped.values()].map(x => ({
      fips: x.fips, county: x.county, meters_out: x.meters_out,
      event_count: x.event_count, utilities: [...x.utilities],
      utility_details: x.utility_details,
      earliest_reported: null,
      estimated_restoration: x.estimated_restoration,
      source: "MassOutage"
    }));
  } else if (odinPayload) {
    selectedSource = "ODIN";
    const odinGrouped = new Map();
    const now = Date.now();
    for (const event of odinEvents) {
      const code = eventFips(event);
      const county = TARGET_COUNTIES[code];
      const meters = Number(event && event.metersAffected);
      if (!county || !Number.isFinite(meters) || meters <= 0) continue;
      const ertObject = event.estimatedRestorationTime && typeof event.estimatedRestorationTime === "object"
        ? event.estimatedRestorationTime : {};
      const ert = Date.parse(String(ertObject.ert || ""));
      const start = Date.parse(String(event.reportedStartTime || ""));
      if ((Number.isFinite(start) && start < now - 7 * 86400000) ||
          (Number.isFinite(ert) && ert < now - 86400000)) continue;
      if (!odinGrouped.has(code)) odinGrouped.set(code, {
        fips: code, county, meters_out: 0, event_count: 0,
        utilities: new Set(), earliest_reported: null, estimated_restoration: null
      });
      const summary = odinGrouped.get(code);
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
    local = [...odinGrouped.values()].map(x => ({
      fips: x.fips, county: x.county, meters_out: x.meters_out,
      event_count: x.event_count, utilities: [...x.utilities],
      earliest_reported: x.earliest_reported,
      estimated_restoration: x.estimated_restoration,
      source: "ODIN"
    }));
  } else {
    const detail = settled[3].status === "rejected"
      ? String(settled[3].reason && settled[3].reason.message || settled[3].reason)
      : String(settled[0].reason && settled[0].reason.message || "No live outage source responded");
    return json({
      source: "423.news Utility Watch",
      fetched_at: new Date().toISOString(),
      source_available: false,
      status: "feed_unavailable",
      message: "Live electric outage feeds are unavailable. Missing data is not evidence that service is normal.",
      detail,
      events: [],
      geojson: { type: "FeatureCollection", features: [] }
    }, 502, "no-store");
  }

  const features = local.flatMap(x => {
    const county = countyByFips.get(x.fips);
    return county ? [{
      type: "Feature", geometry: county.geometry,
      properties: { ...x, granularity: "county", source: selectedSource }
    }] : [];
  });
  const feedStatus = massRows
    ? (massLive.status || "unknown")
    : "odin_fallback";
  const updatedAt = massRows
    ? (massPayload.data.updated_at || massLive.last_poll_ts || null)
    : null;
  const delayed = massRows && (feedStatus === "delayed" ||
    (updatedAt && Date.now() - Date.parse(updatedAt) > 30 * 60 * 1000));
  const status = local.length ? "active_outages_reported" : "no_local_outages_reported";
  return json({
    source: massRows
      ? "MassOutage · independent aggregate of public utility outage feeds and DOE/ORNL ODIN"
      : "ODIN · Oak Ridge National Laboratory / U.S. Department of Energy (fallback)",
    source_url: massRows ? "https://massoutage.com/tennessee" : odin + "/map",
    api_reference: massRows ? "https://massoutage.com/developers/reference" : odin + "/v3/api-docs",
    fetched_at: new Date().toISOString(),
    data_as_of: updatedAt,
    source_available: true,
    feed_status: delayed ? "delayed" : feedStatus,
    coverage: "Partial public-feed coverage across participating utilities. A utility with no live feed is unknown, not normal.",
    reporting_utility_rows: massRows ? new Set(massRows.map(r => r.utility_name).filter(Boolean)).size : utilityRows.length,
    utility_feed_errors: utilityRows.filter(row => row && row.hasError === true).length,
    events: local,
    geojson: { type: "FeatureCollection", features },
    status,
    message: delayed
      ? "The outage aggregator reports delayed data. Treat displayed figures as last-known reports, not current confirmation."
      : local.length
        ? "One or more participating electric providers report active outages in the covered counties."
        : "No active outage reports were returned for the covered counties. This does not confirm normal service for utilities without live feeds.",
    attribution: massRows ? "Data: MassOutage (massoutage.com), independent aggregation of public utility and government feeds. Confirm with the utility." : "Data: DOE/ORNL ODIN public county-level feed."
  }, 200, "public, max-age=60");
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
  const base = "https://services5.arcgis.com/bPacKTm9cauMXVfn/ArcGIS/rest/services/TN_Public_Water_System_Service_Area_Boundaries_WFL1/FeatureServer/0/query";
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
      data_vintage: "Tennessee public water-system boundary reference dataset; source vintage may vary.",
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
