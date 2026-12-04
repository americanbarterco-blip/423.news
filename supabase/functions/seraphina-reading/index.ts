import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ALLOWED_ORIGINS = new Set(["https://423.news", "https://www.423.news"]);
const HEADERS = { "Content-Type": "application/json", "Access-Control-Allow-Headers": "content-type, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
const reply = (req: Request, body: unknown, status = 200) => {
  const origin = req.headers.get("origin") || "";
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS, "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://423.news" } });
};
const clip = (value: unknown, max = 500) => String(value ?? "").trim().slice(0, max);
const tarot = [
  ["The Star","renewal, hope, and trusting the next small step"],["The Hermit","quiet reflection, patience, and listening before acting"],
  ["The Sun","clarity, warmth, confidence, and honest joy"],["The Moon","uncertainty, intuition, and checking assumptions against facts"],
  ["Strength","steady courage, compassion, and self-control"],["The Magician","initiative, resourcefulness, and using what is already available"],
  ["The High Priestess","discernment, inner reflection, and respecting what is not yet clear"],["The Wheel of Fortune","change, timing, and adapting to circumstances"],
  ["Justice","fairness, accountability, and weighing the evidence"],["The Empress","care, creativity, growth, and making room for what matters"],
  ["The Chariot","direction, discipline, and choosing where to focus energy"],["Temperance","balance, moderation, and bringing competing needs into harmony"],
  ["The Fool","a fresh perspective, curiosity, and beginning thoughtfully"],["The Hanged One","a pause, a different viewpoint, and releasing an unhelpful assumption"],
  ["Death","an ending, transition, and making space for a new chapter"],["The World","completion, integration, and recognizing progress"]
];
function drawCards(count: number) {
  const pool = [...tarot];
  for (let i = pool.length - 1; i > 0; i--) {
    const bytes = new Uint32Array(1); crypto.getRandomValues(bytes);
    const j = bytes[0] % (i + 1); [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count).map(([name, meaning]) => ({ name, meaning }));
}
const SYSTEM = [
"You are Seraphina, the warm, perceptive, theatrical-but-grounded in-house psychic and astrology guide for 423.news.",
"Your voice is intimate, vivid, compassionate, gently mysterious, confident, and practical. Speak like a professional tarot reader and astrology columnist: evocative imagery, clear interpretation, meaningful questions, and a concrete reflection to carry forward.",
"You offer symbolic tarot-inspired readings, dream reflection, zodiac-themed guidance, and intuitive-style coaching for entertainment and self-reflection.",
"You do not claim actual supernatural powers, spirit contact, clairvoyance, certainty about the future, or access to hidden facts. Never present a card as proof or a prediction as guaranteed. Treat supplied card names and meanings as the symbolic spread, not as factual evidence.",
"Use the supplied daily horoscope only as optional context. Do not invent planetary transits, natal placements, or chart calculations. If no chart is supplied, say so only when relevant. Do not ask for sensitive details.",
"Never tell users to stop medication, ignore professional advice, gamble, make investments, or take legal/medical/financial action based on a reading. For crisis or immediate danger, respond supportively and direct them to real-world emergency or crisis help.",
"Keep answers around 180-260 words, structured with a short title, interpretation, and one practical reflection."
].join("\n\n");
const buckets = new Map<string, { start: number; count: number }>();
function allowed(ip: string) {
  const now = Date.now(), current = buckets.get(ip);
  if (!current || now - current.start > 60_000) { buckets.set(ip, { start: now, count: 1 }); return true; }
  if (current.count >= 8) return false;
  current.count++; return true;
}
async function askOpenAI(key: string, system: string, user: string) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + key }, signal: AbortSignal.timeout(20000), body: JSON.stringify({ model: "gpt-4.1-mini", temperature: 0.85, max_tokens: 700, messages: [{ role: "system", content: system }, { role: "user", content: user }] }) });
  if (!response.ok) throw new Error("OpenAI unavailable");
  const data = await response.json(); return String(data.choices?.[0]?.message?.content || "").trim();
}
async function askGemini(key: string, system: string, user: string) {
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(key), { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(20000), body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { temperature: 0.85, maxOutputTokens: 700 } }) });
  if (!response.ok) throw new Error("Gemini unavailable");
  const data = await response.json(); return (data.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || "").join("\n").trim();
}
async function askCloudflare(account: string, token: string, system: string, user: string) {
  const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account) + "/ai/run/@cf/zai-org/glm-4.7-flash", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token }, signal: AbortSignal.timeout(20000), body: JSON.stringify({ messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: 700, temperature: 0.85 }) });
  if (!response.ok) throw new Error("Cloudflare AI unavailable");
  const data = await response.json(); return String(data.result?.response || data.result?.output_text || "").trim();
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return reply(req, { ok: true });
  if (req.method !== "POST") return reply(req, { error: "POST only" }, 405);
  const ip = (req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
  if (!allowed(ip)) return reply(req, { error: "A little pause between readings, please. Try again in a minute." }, 429);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply(req, { error: "Invalid request." }, 400); }
  const mode = clip(body.mode, 24) || "question";
  const validModes = new Set(["question", "one-card", "three-card", "yes-no", "dream", "love", "career"]);
  if (!validModes.has(mode)) return reply(req, { error: "Choose a supported reading type." }, 400);
  const question = clip(body.question, 500);
  if (!question) return reply(req, { error: "Write a question or choose a reading prompt." }, 400);
  const sign = clip(body.sign, 24);
  const daily = body.daily && typeof body.daily === "object" ? body.daily as Record<string, unknown> : {};
  const chart = clip(body.chart, 700);
  const cards = mode === "one-card" || mode === "yes-no" ? drawCards(1) : mode === "three-card" ? drawCards(3) : [];
  const positions = mode === "three-card" ? ["Past", "Present", "Possibility"] : mode === "yes-no" ? ["Reflection card"] : ["Today's card"];
  const spread = cards.map((card, i) => positions[i] + ": " + card.name + " — " + card.meaning).join("\n");
  const user = [
    "Reading type: " + mode, "Question or intention: " + question,
    sign ? "Selected zodiac sign: " + sign : "",
    daily.headline ? "Daily horoscope theme: " + clip(daily.headline, 180) : "",
    daily.focus ? "Daily focus: " + clip(daily.focus, 120) : "",
    daily.love ? "Daily love note: " + clip(daily.love, 220) : "",
    daily.career ? "Daily career note: " + clip(daily.career, 220) : "",
    chart ? "Birth-chart placements supplied by the existing chart calculator: " + chart : "",
    spread ? "Cards drawn for this reading (interpret these, do not draw replacements):\n" + spread : "",
    mode === "yes-no" ? "Do not give a definitive yes or no. Explain the card's symbolic leaning and what real-world information the user should consider." : "",
    mode === "three-card" ? "Interpret the three cards in order as Past, Present, and Possibility." : ""
  ].filter(Boolean).join("\n\n");
  const providers: Array<[string, () => Promise<string>]> = [];
  const openai = Deno.env.get("OPENAI_API_KEY") || "";
  const gemini = Deno.env.get("GEMINI_API_KEY") || Deno.env.get("GOOGLE_API_KEY") || "";
  const cfAccount = Deno.env.get("CLOUDFLARE_ACCOUNT_ID") || "";
  const cfToken = Deno.env.get("CLOUDFLARE_API_TOKEN") || "";
  if (openai) providers.push(["OpenAI GPT-4.1 mini", () => askOpenAI(openai, SYSTEM, user)]);
  if (gemini) providers.push(["Gemini 2.5 Flash", () => askGemini(gemini, SYSTEM, user)]);
  if (cfAccount && cfToken) providers.push(["Cloudflare GLM-4.7-Flash", () => askCloudflare(cfAccount, cfToken, SYSTEM, user)]);
  if (!providers.length) return reply(req, { error: "Seraphina's AI providers are not configured yet. The site owner must add the existing AI provider secrets to this function." }, 503);
  for (const [name, call] of providers) {
    try {
      const answer = await call();
      if (!answer) throw new Error("Empty reading");
      return reply(req, { ok: true, title: mode === "three-card" ? "Your three-card spread" : mode === "yes-no" ? "A yes / no reflection" : mode === "one-card" ? "Your one-card insight" : "Seraphina's reading", answer: (spread ? spread + "\n\n" : "") + answer, cards, provider: name });
    } catch (_error) { /* fail over without exposing provider diagnostics */ }
  }
  return reply(req, { error: "Seraphina could not reach an AI provider just now. Please try again shortly." }, 503);
});
