// 808.news isolated static asset worker. No 423 production services or secrets are referenced.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return new Response(JSON.stringify({
        ok: true,
        edition: "808",
        backendConfigured: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY)
      }), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "no-store"
        }
      });
    }

    // The static asset bundle contains .html files. Resolve clean URLs explicitly
    // so /news, /events and /es/ work with html_handling set to "none".
    const originalPath = url.pathname;
    const candidates = [];
    if (originalPath.endsWith("/")) {
      candidates.push(originalPath + "index.html");
    } else if (!/\.[a-z0-9]+$/i.test(originalPath)) {
      candidates.push(originalPath + ".html");
      candidates.push(originalPath + "/index.html");
    }

    for (const pathname of candidates) {
      const candidate = new URL(url);
      candidate.pathname = pathname;
      const response = await env.ASSETS.fetch(new Request(candidate, request));
      if (response.status !== 404) return response;
    }
    return env.ASSETS.fetch(request);
  }
};
