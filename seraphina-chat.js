const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

const ALLOWED_SIGNS = new Set([
  "aries", "taurus", "gemini", "cancer", "leo", "virgo",
  "libra", "scorpio", "sagittarius", "capricorn", "aquarius", "pisces"
]);

export async function handleSeraphinaChat(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "https://423.news",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400"
      }
    });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const origin = request.headers.get("Origin");
  if (origin && origin !== "https://423.news") return json({ error: "Origin not allowed." }, 403);

  const apiKey = env.GEMINI_API_KEY || env.GOOGLE_AI_API_KEY;
  if (!apiKey) {
    return json({
      error: "Seraphina's AI service is not configured yet.",
      code: "AI_NOT_CONFIGURED"
    }, 503);
  }

  let body;
  try { body = await request.json(); }
  catch (_) { return json({ error: "Please send a valid question." }, 400); }

  const question = typeof body.question === "string" ? body.question.trim().slice(0, 500) : "";
  if (!question) return json({ error: "Enter a question for Seraphina." }, 400);

  const sign = typeof body.sign === "string" && ALLOWED_SIGNS.has(body.sign.toLowerCase())
    ? body.sign.toLowerCase() : "";
  const reading = body.reading && typeof body.reading === "object" ? body.reading : {};
  const context = [
    sign ? "Visitor's Sun sign: " + sign + "." : "",
    typeof reading.headline === "string" ? "Today's horoscope theme: " + reading.headline.slice(0, 180) : "",
    typeof reading.focus === "string" ? "Today's focus: " + reading.focus.slice(0, 120) : "",
    typeof reading.love === "string" ? "Love reading: " + reading.love.slice(0, 350) : "",
    typeof reading.career === "string" ? "Career reading: " + reading.career.slice(0, 350) : "",
    typeof reading.money === "string" ? "Money reading: " + reading.money.slice(0, 250) : "",
    typeof reading.wellness === "string" ? "Wellness reading: " + reading.wellness.slice(0, 250) : ""
  ].filter(Boolean).join("\n");

  const model = String(env.GEMINI_MODEL || "gemini-3.5-flash-lite").replace(/[^a-zA-Z0-9._-]/g, "");
  const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(apiKey);

  const payload = {
    systemInstruction: {
      parts: [{
        text: "You are Seraphina, the warm, perceptive in-house astrology guide for 423.news. Claudia Green researches the sky; you present original, thoughtful readings in a graceful, confident, gently mystical voice. Respond directly to the visitor's actual question, usually in 2 to 4 concise paragraphs. Use the supplied daily horoscope context when relevant, but do not pretend it proves facts about the visitor. Astrology is for reflection and entertainment: never claim certainty, guarantee outcomes, claim supernatural access, diagnose health conditions, or give legal or financial instructions. For urgent safety or health matters, direct the visitor to appropriate real-world help. For money questions, offer general reflection only and encourage checking practical facts. Do not invent planetary placements or chart data that were not supplied. Be supportive without being manipulative, frightening, or fatalistic."
      }]
    },
    contents: [{ role: "user", parts: [{ text: (context ? "Current horoscope context:\n" + context + "\n\n" : "") + "Visitor's question: " + question }] }],
    generationConfig: { temperature: 0.8, maxOutputTokens: 650, topP: 0.9 }
  };

  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(18000)
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("Seraphina Gemini request failed", upstream.status, data.error?.status || "");
      return json({
        error: upstream.status === 429
          ? "Seraphina is receiving many questions. Please try again shortly."
          : "Seraphina could not reach the astrology service. Please try again shortly.",
        code: upstream.status === 429 ? "RATE_LIMITED" : "UPSTREAM_ERROR"
      }, upstream.status === 429 ? 429 : 502);
    }
    const answer = (data.candidates?.[0]?.content?.parts || [])
      .map(part => typeof part.text === "string" ? part.text : "")
      .join("\n").trim();
    if (!answer) return json({ error: "Seraphina could not form a reply. Please try again." }, 502);
    return json({ answer });
  } catch (error) {
    console.error("Seraphina chat error", String(error && error.message || error));
    return json({ error: "Seraphina is temporarily unavailable. Please try again." }, 502);
  }
}
