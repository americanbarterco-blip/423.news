import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// 423.news web push. Sends notifications to people who turned them on.
//   GET  ?key=1            -> { publicKey }   (public; creates the VAPID keys the first time)
//   POST {title,body,url,tag,topics}  with header x-push-secret (database trigger) or an editor's login token
const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, x-push-secret, apikey",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function cfg(k: string): Promise<string | null> {
  const { data } = await admin.from("news_push_config").select("v").eq("k", k).maybeSingle();
  return data?.v ?? null;
}
async function keys() {
  let pub = await cfg("vapid_public"), priv = await cfg("vapid_private");
  if (!pub || !priv) {
    const k = webpush.generateVAPIDKeys();
    await admin.from("news_push_config").upsert([
      { k: "vapid_public", v: k.publicKey }, { k: "vapid_private", v: k.privateKey },
    ]);
    pub = k.publicKey; priv = k.privateKey;
  }
  return { pub, priv };
}
function clean(s: unknown, n: number) { return String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n); }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const u = new URL(req.url);

  if (req.method === "GET") {
    if (!u.searchParams.has("key")) return json({ ok: true });
    const { pub } = await keys();
    return json({ publicKey: pub });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);

  // who is calling: the database trigger (shared secret) or a signed-in editor/admin
  let allowed = false;
  const secret = req.headers.get("x-push-secret");
  if (secret && secret === (await cfg("shared_secret"))) allowed = true;
  if (!allowed) {
    const auth = req.headers.get("authorization") ?? "";
    if (auth.startsWith("Bearer ")) {
      const user = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
      const { data: who } = await user.auth.getUser();
      if (who?.user) {
        const { data: staff } = await user.rpc("news_is_staff");
        allowed = staff === true;
      }
    }
  }
  if (!allowed) return json({ error: "not allowed" }, 403);

  let b: any = {};
  try { b = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const title = clean(b.title, 80) || "423.news";
  const body = clean(b.body, 200);
  if (!body) return json({ error: "message is empty" }, 400);
  let url = clean(b.url, 300) || "index.html";
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//")) url = "index.html"; // same-site links only
  const topics: string[] = (Array.isArray(b.topics) ? b.topics : ["breaking", "claudia"]).filter((t: unknown): t is string =>
    typeof t === "string" &&
    (t === "breaking" || t === "claudia" || t === "weather" || t === "traffic" || /^wx:(all|Chattanooga|Cleveland|Athens|Knoxville|Morristown|Johnson City|Kingsport|Bristol)$/.test(t) || /^utility:(all|bradley|polk|hamilton|mcminn|meigs|rhea|grundy|marion)$/.test(t))
  );

  const { pub, priv } = await keys();
  webpush.setVapidDetails("https://423.news", pub, priv);
  const { data: subs, error } = await admin.from("news_push_subs").select("endpoint,p256dh,auth").overlaps("topics", topics);
  if (error) return json({ error: error.message }, 500);

  const urgent = b.urgent === true;
  const payload = JSON.stringify({ title, body, url, tag: clean(b.tag, 80) || undefined, urgent });
  let sent = 0, removed = 0, failed = 0;
  const list = subs ?? [];
  for (let i = 0; i < list.length; i += 25) {
    await Promise.all(list.slice(i, i + 25).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: "high" });
        sent++;
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) { removed++; await admin.from("news_push_subs").delete().eq("endpoint", s.endpoint); }
        else failed++;
      }
    }));
  }
  return json({ sent, removed, failed, subscribers: list.length });
});
