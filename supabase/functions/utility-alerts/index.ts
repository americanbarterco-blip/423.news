import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

// 423.news utility outage watcher. Scheduled every five minutes by pg_cron.
// MassOutage's free public county-by-utility feed is checked for new electric
// outage alerts; ODIN remains the source for durable event tracking and two-check
// clearance notices. Both are partial public feeds. Never infer normal service
// from missing data. Water feeds remain separate until stable provider sources
// can be verified.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const COUNTY: Record<string, string> = {
  "47011": "Bradley", "47139": "Polk", "47065": "Hamilton", "47107": "McMinn",
  "47121": "Meigs", "47143": "Rhea", "47061": "Grundy", "47115": "Marion"
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});
async function cfg(key: string): Promise<string | null> {
  const { data, error } = await admin.from("news_push_config").select("v").eq("k", key).maybeSingle();
  if (error) throw error;
  return data?.v ?? null;
}
function fips(value: unknown): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 6 && digits.startsWith("0")) return digits.slice(1);
  return digits.length >= 5 ? digits.slice(-5) : "";
}
function utilityNames(row: any): string[] {
  const names = Array.isArray(row?.names) ? row.names : [];
  return names.map((n: any) => String(n?.UtilityName ?? n?.utilityName ?? n?.name ?? n?.value ?? n?.Name?.name ?? "").trim())
    .filter(Boolean).filter((s: string) => !/^[0-9]+$/.test(s)).map((s: string) => s.slice(0, 100));
}
async function fetchJson(url: string) {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "423.news Utility Watch (https://423.news)" },
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("ODIN " + response.status + " at " + new URL(url).pathname);
  return await response.json();
}
async function stableId(row: any, county: string): Promise<string> {
  const raw = String(row?.mRID ?? row?.mrid ?? row?.id ?? "").trim();
  if (raw) return "odin:" + raw.slice(0, 180);
  const key = [county, row?.reportedStartTime, row?.metersAffected, utilityNames(row).join(",")].join("|");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return "odin:" + [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}
Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const supplied = req.headers.get("x-push-secret") ?? "";
  const secret = await cfg("shared_secret");
  if (!secret || supplied !== secret) return json({ error: "not_allowed" }, 403);
  const dry = new URL(req.url).searchParams.has("dry");
  try {
    const [payload, statusPayload] = await Promise.all([
      fetchJson("https://odin.ornl.gov/odi?format=JSON"),
      fetchJson("https://odin.ornl.gov/odi/status")
    ]);
    if (!payload || !Array.isArray(payload.outage)) throw new Error("ODIN outage schema changed; no alerts sent");
    const statusRows = Array.isArray(statusPayload) ? statusPayload :
      Array.isArray(statusPayload?.status) ? statusPayload.status :
      Array.isArray(statusPayload?.utilities) ? statusPayload.utilities : null;
    if (!statusRows) throw new Error("ODIN status schema changed; no alerts sent");
    const now = Date.now();
    const events: any[] = [];
    let stale = 0, ignored = 0;
    for (const row of payload.outage) {
      if (!row || typeof row !== "object") { ignored++; continue; }
      const code = fips(row.communityDescriptor);
      const county = COUNTY[code];
      const meters = Number(row.metersAffected);
      if (!county || !Number.isFinite(meters) || meters <= 0) { ignored++; continue; }
      const start = Date.parse(String(row.reportedStartTime ?? ""));
      const ertObj = row.estimatedRestorationTime && typeof row.estimatedRestorationTime === "object"
        ? row.estimatedRestorationTime : {};
      const ertRaw = String(ertObj.ert ?? "");
      const ert = Date.parse(ertRaw);
      if ((Number.isFinite(start) && start < now - 7 * 86400000) ||
          (Number.isFinite(ert) && ert < now - 86400000) ||
          (ertRaw && Number.isFinite(ert) && new Date(ert).getUTCFullYear() < 2000)) {
        stale++; continue;
      }
      events.push({
        id: await stableId(row, county), fips: code, county, meters,
        start: Number.isFinite(start) ? new Date(start).toISOString() : null,
        utilities: utilityNames(row)
      });
    }
    const ids = [...new Set(events.map(e => e.id))];
    let existing = new Set<string>();
    if (ids.length) {
      const { data, error } = await admin.from("news_weather_alerts_sent").select("id").in("id", ids);
      if (error) throw error;
      existing = new Set((data ?? []).map((r: any) => String(r.id)));
    }
    const fresh = events.filter(e => !existing.has(e.id));
    if (dry) return json({
      source: "ODIN /odi and /odi/status", source_available: true,
      reporting_utility_rows: statusRows.length, active_target_events: events.length,
      new_events: fresh.map(e => ({ county: e.county, meters: e.meters, utilities: e.utilities })),
      stale_events_ignored: stale, out_of_area_or_invalid_ignored: ignored,
      sends_nothing: true
    });

    // Track currently reported events separately from the notification dedupe
    // table. A clearance requires two consecutive successful source checks.
    const state = admin;
    const { data: previouslyActive, error: stateReadError } = await state
      .from("news_utility_active_events").select("*").is("resolved_at", null);
    if (stateReadError) throw stateReadError;
    const activeIds = new Set(events.map(e => e.id));
    const nowIso = new Date().toISOString();
    if (events.length) {
      const rows = events.map(e => ({
        id: e.id, county: e.county, meters: e.meters, utilities: e.utilities,
        last_seen_at: nowIso, missing_checks: 0, resolved_at: null
      }));
      const { error } = await state.from("news_utility_active_events").upsert(rows, { onConflict: "id" });
      if (error) throw error;
    }

    const statusByUtility = new Map<string, any>();
    for (const row of statusRows) {
      const name = String(row?.name ?? row?.Name ?? "").trim().toUpperCase();
      if (name) statusByUtility.set(name, row);
    }
    const clearanceResults: any[] = [];
    let clearanceChecksPaused = 0;
    for (const prior of previouslyActive ?? []) {
      if (activeIds.has(String(prior.id))) continue;
      const priorUtilities = Array.isArray(prior.utilities)
        ? prior.utilities.map((name: unknown) => String(name).trim().toUpperCase()).filter(Boolean)
        : [];
      const providerStatus = priorUtilities.map((name: string) => statusByUtility.get(name));
      // Never infer a clearance when ODIN has no healthy status row for the
      // utility that originally reported the outage.
      if (!priorUtilities.length || providerStatus.some((row: any) => !row || row.hasError === true)) {
        clearanceChecksPaused++;
        continue;
      }
      const lastSeen = Date.parse(String(prior.last_seen_at ?? ""));
      // Do not issue a restoration notice for a record that has aged out.
      if (Number.isFinite(lastSeen) && lastSeen < now - 7 * 86400000) {
        const { error } = await state.from("news_utility_active_events")
          .update({ resolved_at: nowIso, missing_checks: Number(prior.missing_checks || 0) + 1 })
          .eq("id", prior.id);
        if (error) throw error;
        continue;
      }
      const missingChecks = Number(prior.missing_checks || 0) + 1;
      if (missingChecks < 2) {
        const { error } = await state.from("news_utility_active_events")
          .update({ missing_checks: missingChecks }).eq("id", prior.id);
        if (error) throw error;
        continue;
      }
      const county = String(prior.county || "the affected county");
      const slug = county.toLowerCase();
      const response = await fetch(SUPABASE_URL + "/functions/v1/push-send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-push-secret": secret },
        body: JSON.stringify({
          title: "⚡ Outage report cleared — " + county + " County",
          body: "ODIN has omitted the previous outage report for two consecutive successful checks. This is a feed clearance, not address-level proof of restoration; confirm service with your utility.",
          url: "utility-watch.html", tag: "utility-clear-" + slug,
          topics: ["utility:all", "utility:" + slug]
        }),
        signal: AbortSignal.timeout(20000)
      });
      const delivery = await response.json().catch(() => ({}));
      if (!response.ok || delivery.error) {
        throw new Error("Clearance notification failed for " + county + ": " + (delivery.error || response.status));
      }
      const { error } = await state.from("news_utility_active_events")
        .update({ missing_checks: missingChecks, resolved_at: nowIso }).eq("id", prior.id);
      if (error) throw error;
      // Allow the same ODIN event identifier to alert again if it reappears.
      const { error: dedupeError } = await admin.from("news_weather_alerts_sent")
        .delete().eq("id", prior.id);
      if (dedupeError) throw dedupeError;
      clearanceResults.push({ county, ...delivery });
    }

    const grouped = new Map<string, any[]>();
    for (const e of fresh) {
      const list = grouped.get(e.county) ?? [];
      list.push(e); grouped.set(e.county, list);
    }
    const sentResults: any[] = [];
    for (const [county, list] of grouped) {
      const meters = list.reduce((sum, e) => sum + e.meters, 0);
      const utilities = [...new Set(list.flatMap(e => e.utilities))];
      const slug = county.toLowerCase();
      const response = await fetch(SUPABASE_URL + "/functions/v1/push-send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-push-secret": secret },
        body: JSON.stringify({
          title: "⚡ Power outage reported — " + county + " County",
          body: "ODIN reports " + meters.toLocaleString("en-US") + " meters affected across " + list.length +
            " outage report(s)." + (utilities.length ? " Utilities: " + utilities.join(", ") + "." : "") +
            " County-level data; check your utility for address-specific status.",
          url: "utility-watch.html", tag: "utility-" + slug,
          topics: ["utility:all", "utility:" + slug]
        }),
        signal: AbortSignal.timeout(20000)
      });
      const delivery = await response.json().catch(() => ({}));
      if (!response.ok || delivery.error) throw new Error("Push delivery failed for " + county + ": " + (delivery.error || response.status));
      sentResults.push({ county, ...delivery });
      // Keep the event pending while nobody has opted into utility alerts, so a
      // subscriber who joins while the outage is still active can receive it.
      if (Number(delivery.subscribers || 0) === 0) continue;
      // Record only after the push service accepts the delivery request.
      const records = list.map(e => ({ id: e.id, event: "power_outage", area: county }));
      const { error } = await admin.from("news_weather_alerts_sent").upsert(records, { onConflict: "id", ignoreDuplicates: true });
      if (error) throw error;
    }
    // Notify on new provider-level reports from the expanded public outage feed.
    // This is deliberately additive to ODIN: the aggregate feed has no guaranteed
    // stable event IDs, so dedupe on county + utility. Do not send from stale data.
    let aggregateAvailable = false;
    let aggregateFresh = 0;
    let aggregateCountyNotifications: any[] = [];
    try {
      const aggregateResponse = await fetch("https://massoutage.com/api/v1/live/county-utilities", {
        headers: { Accept: "application/json", "User-Agent": "423.news Utility Watch (https://423.news)" },
        signal: AbortSignal.timeout(15000)
      });
      if (!aggregateResponse.ok) throw new Error("MassOutage HTTP " + aggregateResponse.status);
      const aggregatePayload: any = await aggregateResponse.json();
      const aggregateRows = aggregatePayload?.data?.rows;
      if (!Array.isArray(aggregateRows)) throw new Error("MassOutage response schema changed");
      const liveMeta = aggregatePayload?.meta?.live ?? {};
      const updatedRaw = aggregatePayload?.data?.updated_at ?? liveMeta.last_poll_ts ?? null;
      const updatedMs = Date.parse(String(updatedRaw ?? ""));
      const ageMs = Number.isFinite(updatedMs) ? Date.now() - updatedMs : Number.POSITIVE_INFINITY;
      const freshFeed = liveMeta.status !== "delayed" && ageMs >= -5 * 60 * 1000 && ageMs <= 30 * 60 * 1000;
      aggregateAvailable = true;
      if (freshFeed) {
        const aggregateEvents: any[] = [];
        for (const row of aggregateRows) {
          const code = fips(row?.fips);
          const county = COUNTY[code];
          const customers = Number(row?.customers_out);
          const utility = String(row?.utility_name ?? "").trim().slice(0, 120);
          if (!county || !utility || !Number.isFinite(customers) || customers <= 0) continue;
          const raw = "massoutage|" + county + "|" + utility.toLowerCase();
          const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
          const id = "massoutage:" + [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
          aggregateEvents.push({ id, county, utility, customers });
        }
        const aggregateIds = [...new Set(aggregateEvents.map(e => e.id))];
        let aggregateExisting = new Set<string>();
        for (let i = 0; i < aggregateIds.length; i += 500) {
          const chunk = aggregateIds.slice(i, i + 500);
          if (!chunk.length) continue;
          const { data, error } = await admin.from("news_weather_alerts_sent").select("id").in("id", chunk);
          if (error) throw error;
          for (const row of data ?? []) aggregateExisting.add(String((row as any).id));
        }
        const aggregateNew = aggregateEvents.filter(e => !aggregateExisting.has(e.id));
        aggregateFresh = aggregateNew.length;
        const byCounty = new Map<string, any[]>();
        for (const event of aggregateNew) {
          const bucket = byCounty.get(event.county) ?? [];
          bucket.push(event);
          byCounty.set(event.county, bucket);
        }
        for (const [county, bucket] of byCounty) {
          const meters = bucket.reduce((sum, event) => sum + event.customers, 0);
          const utilityNames = [...new Set(bucket.map(event => event.utility))];
          const slug = county.toLowerCase();
          const response = await fetch(SUPABASE_URL + "/functions/v1/push-send", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-push-secret": secret },
            body: JSON.stringify({
              title: "⚡ Power outage reported — " + county + " County",
              body: "The live public outage feed reports " + meters.toLocaleString("en-US") +
                " customers out across " + bucket.length + " provider report(s): " + utilityNames.join(", ") +
                ". County-level aggregate; confirm your address with your electric provider.",
              url: "utility-watch.html", tag: "massoutage-" + slug,
              topics: ["utility:all", "utility:" + slug]
            }),
            signal: AbortSignal.timeout(20000)
          });
          const delivery = await response.json().catch(() => ({}));
          if (!response.ok || delivery.error) throw new Error("Aggregate push delivery failed for " + county + ": " + (delivery.error || response.status));
          aggregateCountyNotifications.push({ county, ...delivery });
          if (Number(delivery.subscribers || 0) > 0) {
            const records = bucket.map(event => ({ id: event.id, event: "power_outage_aggregate", area: county }));
            const { error } = await admin.from("news_weather_alerts_sent").upsert(records, { onConflict: "id", ignoreDuplicates: true });
            if (error) throw error;
          }
        }
      }
    } catch (aggregateError) {
      // ODIN notifications remain operational if the independent aggregate is down.
      aggregateAvailable = false;
    }

    return json({
      source: "ODIN", source_available: true, reporting_utility_rows: statusRows.length,
      active_target_events: events.length, new_events: fresh.length, county_notifications: sentResults,
      aggregate_source: "MassOutage", aggregate_source_available: aggregateAvailable,
      aggregate_new_provider_reports: aggregateFresh, aggregate_county_notifications: aggregateCountyNotifications,
      cleared_report_notifications: clearanceResults,
      restoration_checks_paused_due_to_source_errors: clearanceChecksPaused > 0,
      restoration_checks_paused_count: clearanceChecksPaused,
      stale_events_ignored: stale, out_of_area_or_invalid_ignored: ignored,
      note: "A cleared report means ODIN omitted it on two consecutive successful checks; it is not address-level proof of restored service. No ODIN event does not mean every utility has normal service."
    });
  } catch (error) {
    return json({
      source: "ODIN", source_available: false,
      error: error instanceof Error ? error.message : String(error),
      note: "No notifications were sent for this failed check. Missing data is not normal-service confirmation."
    }, 502);
  }
});
