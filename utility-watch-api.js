const TARGET_FIPS = new Set(["47011","47139","47065","47107","47121","47143","47061","47115"]);
function rows(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];
  for (const key of ["outage","outages","features","county","counties","data","results"]) {
    if (Array.isArray(value[key])) return value[key];
  }
  return [];
}
function fips(row) {
  const p = row && row.feature && row.feature.properties || {};
  for (const v of [row && row.communityDescriptor,row && row.fips,row && row.id,p.GEOID,p.GEO_ID,p.FIPS]) {
    const m = String(v == null ? "" : v).match(/\d{5}/);
    if (m) return m[0];
  }
  return "";
}
export async function handleUtilityPower(request) {
  if (request.method !== "GET") return new Response(JSON.stringify({error:"method_not_allowed"}),{status:405,headers:{"Content-Type":"application/json"}});
  try {
    const base = "https://odin.ornl.gov";
    const headers = {Accept:"application/json","User-Agent":"423.news Utility Watch/1.0"};
    const rs = await Promise.all([
      fetch(base + "/odi?format=JSON",{headers,signal:AbortSignal.timeout(10000)}),
      fetch(base + "/odi/map?scale=COUNTY",{headers,signal:AbortSignal.timeout(10000)}),
      fetch(base + "/odi/status",{headers,signal:AbortSignal.timeout(10000)})
    ]);
    for (const r of rs) if (!r.ok) throw new Error("ODIN HTTP " + r.status);
    const [outagePayload,mapPayload,statusPayload] = await Promise.all(rs.map(r=>r.json()));
    const events = rows(outagePayload), counties = rows(mapPayload), utilityStatus = rows(statusPayload);
    if (!events.length && !Array.isArray(outagePayload && outagePayload.outage)) throw new Error("Unrecognized ODIN outage response");
    if (!counties.length) throw new Error("Unrecognized ODIN county map response");
    const byCounty = new Map();
    const now = Date.now();
    for (const e of events) {
      const code = fips(e);
      if (!TARGET_FIPS.has(code)) continue;
      const etrValue = e.estimatedRestorationTime && (e.estimatedRestorationTime.ert || e.estimatedRestorationTime);
      const etr = etrValue ? Date.parse(etrValue) : NaN;
      if (Number.isFinite(etr) && etr < now - 86400000) continue;
      if (!byCounty.has(code)) byCounty.set(code,{fips:code,meters_out:0,event_count:0,utilities:new Set()});
      const x = byCounty.get(code);
      const count = Number(e.metersAffected);
      if (Number.isFinite(count)) x.meters_out += count;
      x.event_count++;
      const n = Array.isArray(e.names) ? e.names.map(v=>v && (v.name || v.value)).find(Boolean) : "";
      x.utilities.add(String(n || e.utilityName || "Participating utility").slice(0,100));
    }
    const features = [];
    for (const c of counties) {
      const code = fips(c), summary = byCounty.get(code);
      const feature = c.type === "Feature" ? c : c.feature;
      if (!summary || !feature || !feature.geometry) continue;
      features.push({type:"Feature",geometry:feature.geometry,properties:{
        fips:code,county:c.countyName || c.name || "423-area county",
        meters_out:summary.meters_out,event_count:summary.event_count,
        utilities:Array.from(summary.utilities)
      }});
    }
    const local = Array.from(byCounty.values()).map(x=>({fips:x.fips,meters_out:x.meters_out,event_count:x.event_count,utilities:Array.from(x.utilities)}));
    const result = {
      source:"ODIN · Oak Ridge National Laboratory",source_url:base,
      fetched_at:new Date().toISOString(),source_available:true,
      coverage:"Public county-level outage data from participating utilities only",
      reporting_utilities:utilityStatus.length,events:local,
      geojson:{type:"FeatureCollection",features},
      status:local.length ? "active_outages_reported" : "no_local_outages_reported",
      message:local.length ? "ODIN reports outage records in one or more covered counties." : "ODIN returned no active outage records for these counties. This does not confirm normal service for every utility or address."
    };
    return new Response(JSON.stringify(result),{status:200,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=120","X-Content-Type-Options":"nosniff"}});
  } catch (err) {
    return new Response(JSON.stringify({
      source:"ODIN · Oak Ridge National Laboratory",source_url:"https://odin.ornl.gov/",
      fetched_at:new Date().toISOString(),source_available:false,status:"feed_unavailable",
      message:"Live outage data is unavailable. Missing data is not evidence that service is normal.",
      detail:String(err && err.message || err),events:[],geojson:{type:"FeatureCollection",features:[]}
    }),{status:502,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  }
}
