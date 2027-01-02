import "./story-images.js";
import { handleUtilityPower, handleUtilityAlerts, handleUtilityWaterTerritories } from "./utility-watch-api.js";
import { handleArcadeStripe } from "./arcade-stripe.js";
/* 423.news — dynamic story sitemap.
 * Serves the existing static section sitemap plus every published editorial story.
 * Spanish URLs are included only when a reviewed translation is approved.
 * Static section entries should be canonical clean URLs; redirecting .html entries waste crawl budget.
 */
const SITE_ORIGIN = "https://423.news";
const SUPABASE_URL = "https://kdiwehqtezlhecxsoysj.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtkaXdlaHF0ZXpsaGVjeHNveXNqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA2NDQzOTEsImV4cCI6MjEwNjIyMDM5MX0.upw9MEq05Gs3czsmnknR1d37I2n3a681XzTJU-MGWwE";
const PAGE_SIZE = 1000;
const MAX_STORIES = 24000;
const INDEXABLE_SECTIONS = new Set(["news", "community", "sports", "schools", "outdoors", "government"]);

function xmlEscape(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  })[char]);
}

function storyUrl(path, slug) {
  const url = new URL(path, SITE_ORIGIN);
  url.searchParams.set("slug", slug);
  return url.toString();
}

function sitemapEntry(loc, lastmod, alternates) {
  const links = alternates.map((item) =>
    '    <xhtml:link rel="alternate" hreflang="' + item.lang +
    '" href="' + xmlEscape(item.url) + '"/>'
  ).join("\n");
  return [
    "  <url>",
    "    <loc>" + xmlEscape(loc) + "</loc>",
    lastmod ? "    <lastmod>" + xmlEscape(lastmod) + "</lastmod>" : "",
    links,
    "  </url>"
  ].filter(Boolean).join("\n");
}

async function fetchRows(table, query, offset, env) {
  const url = new URL("/rest/v1/" + table, SUPABASE_URL);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  url.searchParams.set("limit", String(PAGE_SIZE));
  url.searchParams.set("offset", String(offset));
  // Bound upstream wait time so the Worker can fall back to the static sitemap.
  const response = await fetch(url.toString(), {
    signal: AbortSignal.timeout(4000),
    headers: {
      apikey: env.SUPABASE_ANON_KEY || SUPABASE_ANON_KEY,
      Authorization: "Bearer " + (env.SUPABASE_ANON_KEY || SUPABASE_ANON_KEY)
    }
  });
  if (!response.ok) throw new Error("Supabase " + table + " returned " + response.status);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("Supabase " + table + " returned an invalid response");
  return rows;
}

async function getPublishedStories(env) {
  const stories = [];
  for (let offset = 0; offset < MAX_STORIES; offset += PAGE_SIZE) {
    const rows = await fetchRows("news_posts", {
      select: "id,slug,section,title,body,created_at,updated_at",
      status: "eq.published",
      section: "in.(news,community,sports,schools,outdoors,government)",
      order: "created_at.desc"
    }, offset, env);
    stories.push(...rows);
    if (rows.length < PAGE_SIZE || stories.length >= MAX_STORIES) break;
  }
  return stories.filter(story => story && story.slug !== "tester-410563").slice(0, MAX_STORIES);
}

async function getApprovedSpanishSourceIds(env) {
  const ids = new Set();
  try {
    for (let offset = 0; offset < MAX_STORIES; offset += PAGE_SIZE) {
      const rows = await fetchRows("news_translations", {
        select: "source_id",
        source_table: "eq.news_posts",
        locale: "eq.es",
        status: "eq.approved"
      }, offset, env);
      for (const row of rows) if (row && row.source_id) ids.add(String(row.source_id));
      if (rows.length < PAGE_SIZE || ids.size >= MAX_STORIES) break;
    }
  } catch (_) {
    // The translations migration may not yet be installed. English stories remain indexable.
  }
  return ids;
}



function escapeStoryHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function storyMetaDescription(body, title) {
  const source = String(body || "").replace(/<!--[\s\S]*?-->/g, "");
  for (const paragraph of source.split(/\n\s*\n/)) {
    const value = paragraph.split("\n").map(line => line.trim())
      .filter(line => line && !/^>?\s*\*\*(?:Editorial status|Sensitivity flag|Image\/source attribution|Image license)/i.test(line))
      .join(" ").replace(/^>\s*/gm, "").replace(/[*_#]/g, "").replace(/\s+/g, " ").trim();
    if (value.length >= 45 && !/^Source:/i.test(value) && !/^Original image source:/i.test(value)) return value.slice(0, 155);
  }
  return (String(title || "Local reporting") + " | Local reporting from the 423 region.").slice(0, 155);
}
function storyBodyHtml(body, isSpanish) {
  return String(body || "").trim().split(/\n\s*\n/).map((paragraph) => {
    const value = paragraph.trim();
    if (!value) return "";
    const lines = value.split("\n");
    if (/^###\s+(?:Sources|Fuentes)\s*$/i.test((lines[0] || "").trim())) {
      const links = lines.slice(1).map((line) => {
        const match = /^\s*[-*]\s+\[([^\]]+)\]\((https:\/\/[^\s)]+)\)\s*$/.exec(line);
        if (!match) return "";
        try {
          const sourceUrl = new URL(match[2]);
          if (sourceUrl.protocol !== "https:") return "";
          return "<li><a href=\"" + escapeStoryHtml(sourceUrl.href) + "\" target=\"_blank\" rel=\"noopener noreferrer\">" +
            escapeStoryHtml(match[1] || sourceUrl.hostname) + "</a></li>";
        } catch (_) { return ""; }
      }).filter(Boolean);
      return links.length ? '<section class="story-sources"><h2>' + (isSpanish ? "Fuentes" : "Sources") +
        "</h2><ul>" + links.join("") + "</ul></section>" : "";
    }
    const imageSource = /^\*Original image source:\s*\[([^\]]+)\]\((https:\/\/[^\s)]+)\)\*$/i.exec(value);
    if (imageSource) {
      try {
        const imageUrl = new URL(imageSource[2]);
        if (imageUrl.protocol === "https:") return "<p><strong>Original image source:</strong> <a href=\"" +
          escapeStoryHtml(imageUrl.href) + "\" target=\"_blank\" rel=\"noopener noreferrer\">" +
          escapeStoryHtml(imageSource[1] || imageUrl.hostname) + "</a></p>";
      } catch (_) {}
    }
    const source = /^Source:\s*(.*?)\s+\|\s+(https:\/\/\S+)$/i.exec(value);
    if (source) {
      try {
        const sourceUrl = new URL(source[2]);
        if (sourceUrl.protocol === "https:") return '<p><strong>Source:</strong> <a href="' +
          escapeStoryHtml(sourceUrl.href) + '" target="_blank" rel="noopener noreferrer">' +
          escapeStoryHtml(source[1] || sourceUrl.hostname) + "</a></p>";
      } catch (_) {}
    }
    return "<p>" + escapeStoryHtml(value) + "</p>";
  }).filter(Boolean).join("\n");
}
function safeStoryImage(value) {
  const image = String(value || "");
  if (image.indexOf("/claudia-editorial-library/") !== -1 || /^data:/i.test(image)) return "";
  const mediaBase = SUPABASE_URL + "/storage/v1/object/public/news-media/";
  const editorialBase = SUPABASE_URL + "/storage/v1/object/public/claudia-editorial-library/";
  const sourceBase = SUPABASE_URL + "/storage/v1/object/public/claudia-source-images/";
  if (image.indexOf(mediaBase) === 0 || image.indexOf(editorialBase) === 0 || image.indexOf(sourceBase) === 0) return image;
  if (/^https:\/\//i.test(image) && !/^https:\/\/news\.google\.com\/rss\/articles\//i.test(image)) return image;
  if (image.indexOf("data:image/jpeg;base64,") === 0 &&
      /^[A-Za-z0-9+/=]+$/.test(image.slice(23)) && image.length <= 1800000) return image;
  return "";
}
async function renderStoryRequest(request, env, url, isSpanish) {
  const slug = url.searchParams.get("slug") || "";
  if (slug === "tester-410563") return new Response("This test article is not published.", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" } });
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug)) {
    return new Response("Story not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" } });
  }

  // Cache only fully rendered, published stories. This keeps a brief Supabase
  // slowdown from making an already-published article disappear for readers.
  const storyCache = caches.default;
  const cacheUrl = new URL(isSpanish ? "/es/historia.html" : "/story.html", url.origin);
  cacheUrl.searchParams.set("slug", slug);
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  try {
    const cachedStory = await storyCache.match(cacheKey);
    if (cachedStory) return cachedStory;
  } catch (cacheError) {
    console.warn("Story cache read failed", String(cacheError && cacheError.message || cacheError));
  }

  // Supabase can occasionally return transient network/5xx failures. Retry
  // this single-story lookup before surfacing an error to the visitor.
  async function fetchStoryRows(table, query) {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await fetchRows(table, query, 0, env);
      } catch (error) {
        lastError = error;
        console.error("Story data lookup failed", table, "attempt", attempt + 1,
          String(error && error.message || error));
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, attempt === 0 ? 200 : 500));
      }
    }
    throw lastError;
  }

  const posts = await fetchStoryRows("news_posts", {
    select: "id,slug,section,topic,story_type,title,body,image_url,image_alt,author_name,status,created_at,updated_at",
    slug: "eq." + slug, status: "eq.published"
  });
  const post = posts[0];
  if (!post || !post.id || !post.title || !post.body) {
    return new Response("Story not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" } });
  }
  const sectionNames = { news: "News", community: "Community", sports: "Local Sports", schools: "Schools", outdoors: "Outdoors", government: "Government" };
  const section = sectionNames[post.section];
  if (!section) return new Response("Story not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" } });

  let translated = null;
  if (isSpanish) {
    const translations = await fetchStoryRows("news_translations", {
      select: "translated_content", source_table: "eq.news_posts", source_id: "eq." + post.id,
      locale: "eq.es", status: "in.(approved,auto_published)"
    });
    translated = translations[0] && translations[0].translated_content;
    if (!translated || !translated.title || !translated.body) {
      return new Response("Traducción no disponible", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" } });
    }
  }
  const title = String(isSpanish ? translated.title : post.title);
  const body = String(isSpanish ? translated.body : post.body);
  const summary = storyMetaDescription(isSpanish ? (translated.summary || translated.description || body) : body, title);
  const canonical = SITE_ORIGIN + (isSpanish ? "/es/historia.html" : "/story.html") + "?slug=" + encodeURIComponent(post.slug);
  const englishUrl = SITE_ORIGIN + "/story.html?slug=" + encodeURIComponent(post.slug);
  const spanishUrl = SITE_ORIGIN + "/es/historia.html?slug=" + encodeURIComponent(post.slug);
  const ownImage = safeStoryImage(post.image_url);
  const image = ownImage || globalThis.StoryImages.defaultFor(post.story_type, post.section, post.title);
  const illustration = image.indexOf("/assets/story-related/") !== -1 || image.indexOf("/assets/story-scenes/") !== -1 || image.indexOf("data:image/jpeg;base64,") === 0 ||
    image.indexOf(SUPABASE_URL + "/storage/v1/object/public/claudia-editorial-library/") === 0 ||
    /^AI-generated illustrative image/i.test(String(post.image_alt || ""));
  const shareImage = ownImage && !illustration ? ownImage : SITE_ORIGIN + "/icon-512.png";
  const author = String(post.author_name || "423.news Editorial Team");
  const published = post.created_at || post.updated_at || new Date().toISOString();
  const modified = post.updated_at || published;
  const articleSection = post.topic === "weather" ? "Weather" : post.topic === "traffic" ? "Traffic" : section;
  const locale = isSpanish ? "es-US" : "en-US";
  const dateText = new Date(published).toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
  const imageAltMatch = body.match(/<!--\s*CLAUDIA_IMAGE_ALT:\s*([\s\S]*?)\s*-->/i);
  const imageAlt = String(post.image_alt || (imageAltMatch ? imageAltMatch[1] : title)).replace(/\s+/g, " ").trim().slice(0, 500);
  const imageCreditMatch = /^\*Image\/source attribution:\s*(.*?)\*$/im.exec(body);
  const imageLicenseMatch = /^\*Image license \/ rights basis:\s*(.*?)\*$/im.exec(body);
  const displayBody = body.replace(/<!--\s*CLAUDIA_IMAGE_ALT:\s*[\s\S]*?\s*-->/i, "");
  const storyType = String(post.story_type || "general").toLowerCase();
  const storyTypeIcon = ({general:"📰",claudia_report:"⚡",breaking:"🚨",traffic:"🚗",weather:"🌦️",public_safety:"🛡️",community:"👥",education:"🎓",sports:"🏅",outdoors:"🌲",government:"🏛️",business:"🏢"})[storyType] || "▧";
  const figure = image ? '<figure class="story-figure"><img class="story-image" data-article-image="1" data-story-type="' + escapeStoryHtml(storyType) + '" src="' + escapeStoryHtml(image) +
    '" alt="' + escapeStoryHtml(imageAlt || title) + '">' +
    (illustration ? "<figcaption>Illustrative image — representative artwork, not a photograph of this specific event.</figcaption>" : "") + "</figure>" :
    '<figure class="story-figure story-image-placeholder"><div class="ph article-image-placeholder" data-story-type="' + escapeStoryHtml(storyType) + '" role="img" aria-label="No story photograph available"><span aria-hidden="true">' + storyTypeIcon + '</span><small>Photo unavailable</small></div></figure>';
  const actions = isSpanish
    ? '<div class="story-actions"><a href="/es/noticias.html">← Todas las noticias</a><a href="' + englishUrl + '" lang="en">Read in English</a></div>'
    : '<div class="story-actions"><a href="/news.html">← All local news</a>' +
      (translated && translated.title && translated.body ? '<a href="' + spanishUrl + '" lang="es">Leer en español</a>' : "") +
      '<a href="/#/story/' + encodeURIComponent(post.slug) + '">Open discussion</a></div>';
  const articleHtml = '<p class="story-kicker">' + (isSpanish ? "Noticias 423" : "423.news") + " · " + escapeStoryHtml(articleSection) + "</p>" +
    "<h1>" + escapeStoryHtml(title) + "</h1>" +
    '<p class="story-meta"><time datetime="' + escapeStoryHtml(published) + '">' + escapeStoryHtml(dateText) +
    "</time> · " + escapeStoryHtml(isSpanish ? "Por " + author : "By " + author) + "</p>" + figure +
    (isSpanish && translated.summary ? '<p class="story-summary">' + escapeStoryHtml(translated.summary) + "</p>" : "") +
    '<div class="story-body">' + storyBodyHtml(displayBody, isSpanish) + "</div>" + actions;
  const schema = {
    "@context": "https://schema.org", "@type": "NewsArticle",
    mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
    headline: title, description: summary, inLanguage: locale,
    datePublished: published, dateModified: modified, articleSection,
    author: { "@type": "Person", name: author },
    publisher: { "@type": "NewsMediaOrganization", name: "423.news", url: SITE_ORIGIN,
      logo: { "@type": "ImageObject", url: SITE_ORIGIN + "/icon-512.png" } },
    image: [image ? {
      "@type": "ImageObject", url: shareImage, caption: imageAlt,
      creditText: imageCreditMatch ? imageCreditMatch[1] : undefined,
      license: imageLicenseMatch ? imageLicenseMatch[1] : undefined
    } : shareImage]
  };
  const templatePath = isSpanish ? "/es/historia.html" : "/story.html";
  const template = await env.ASSETS.fetch(new Request(new URL(templatePath, url.origin).toString(), { method: "GET", headers: request.headers }));
  if (!template.ok) return template;
  const rewritten = new HTMLRewriter()
    .on("html", { element(e) { e.setAttribute("lang", isSpanish ? "es" : "en"); } })
    .on("title", { element(e) { e.setInnerContent(title + (isSpanish ? " | Noticias 423" : " | 423.news")); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute("content", summary); } })
    .on('meta[name="robots"]', { element(e) { e.setAttribute("content", "index,follow,max-image-preview:large"); } })
    .on('link[rel="canonical"]', { element(e) { e.setAttribute("href", canonical); } })
    .on('meta[property="og:title"]', { element(e) { e.setAttribute("content", title); } })
    .on('meta[property="og:description"]', { element(e) { e.setAttribute("content", summary); } })
    .on('meta[property="og:url"]', { element(e) { e.setAttribute("content", canonical); } })
    .on('meta[property="og:image"]', { element(e) { e.setAttribute("content", shareImage); } })
    .on('meta[name="twitter:title"]', { element(e) { e.setAttribute("content", title); } })
    .on('meta[name="twitter:description"]', { element(e) { e.setAttribute("content", summary); } })
    .on('meta[name="twitter:image"]', { element(e) { e.setAttribute("content", shareImage); } })
    .on("#articleSchema", { element(e) { e.setInnerContent(JSON.stringify(schema)); } })
    .on('script[src="/story-page.js"]', { element(e) { e.remove(); } })
    .on("article#story", { element(e) { e.setInnerContent(articleHtml, { html: true }); } })
    .on("head", { element(e) {
      const links = translated && translated.title && translated.body
        ? '<link rel="alternate" hreflang="en" href="' + englishUrl + '">' +
          '<link rel="alternate" hreflang="es" href="' + spanishUrl + '">' +
          '<link rel="alternate" hreflang="x-default" href="' + englishUrl + '">'
        : '<link rel="alternate" hreflang="' + (isSpanish ? "es" : "en") + '" href="' + canonical + '">' +
          '<link rel="alternate" hreflang="x-default" href="' + englishUrl + '">';
      e.append(links + '<link rel="stylesheet" href="/site-layout.css?v=20261224b">', { html: true });
    }})
    .transform(template);
  const headers = new Headers(rewritten.headers);
  headers.set("Cache-Control", "public, max-age=60, s-maxage=300");
  headers.set("X-Robots-Tag", "index, follow");
  headers.set("X-Content-Type-Options", "nosniff");
  const storyResponse = new Response(rewritten.body, { status: 200, headers });
  try {
    await storyCache.put(cacheKey, storyResponse.clone());
  } catch (cacheError) {
    console.warn("Story cache write failed", String(cacheError && cacheError.message || cacheError));
  }
  return storyResponse;
}

function sitemapTextWordCount(value) {
  const text = String(value || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/<!--[^]*?-->/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.split(" ").filter(Boolean).length : 0;
}

function isIndexableSitemapStory(post) {
  if (!post || !post.id || !post.slug ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(post.slug) ||
      !INDEXABLE_SECTIONS.has(post.section) ||
      !String(post.title || "").trim() ||
      !String(post.body || "").trim()) return false;

  const body = String(post.body || "");
  // Automated source digests are useful as live newsroom updates, but short
  // templated excerpts are not substantial standalone search landing pages.
  // Keep them published and accessible; omit only the thin auto-digests from sitemap.
  if (/CLAUDIA_AUTO_PUBLISHED/i.test(body) &&
      sitemapTextWordCount(body) < 121) return false;
  return true;
}

async function buildSitemap(staticXml, env) {
  const stories = await getPublishedStories(env);
  const spanishIds = await getApprovedSpanishSourceIds(env);
  const entries = [];

  const seenEnglish = new Set();
  const seenSpanish = new Set();
  const seenAutoTitles = new Set();
  for (const post of stories) {
    if (!isIndexableSitemapStory(post)) continue;

    // Repeated auto-imports often receive unique UUID slugs despite identical
    // headlines. Keep the newest sitemap entry without deleting or unpublishing
    // any underlying record. Editorially authored stories are not title-deduped.
    const isAutoImport = /^claudia-auto-/i.test(post.slug);
    const titleKey = String(post.title || "").toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (isAutoImport && titleKey && seenAutoTitles.has(titleKey)) continue;
    if (isAutoImport && titleKey) seenAutoTitles.add(titleKey);

    const english = storyUrl("/story.html", post.slug);
    if (seenEnglish.has(english)) continue;
    seenEnglish.add(english);
    const spanish = storyUrl("/es/historia.html", post.slug);
    const hasSpanish = spanishIds.has(String(post.id));
    const englishAlternates = [{ lang: "en", url: english }];
    if (hasSpanish) englishAlternates.push({ lang: "es", url: spanish });
    englishAlternates.push({ lang: "x-default", url: english });
    entries.push(sitemapEntry(english, post.updated_at || post.created_at || "", englishAlternates));

    if (hasSpanish && !seenSpanish.has(spanish)) {
      seenSpanish.add(spanish);
      entries.push(sitemapEntry(spanish, post.updated_at || post.created_at || "", [
        { lang: "en", url: english },
        { lang: "es", url: spanish },
        { lang: "x-default", url: english }
      ]));
    }
  }

  const closingTag = /<\/urlset>\s*$/i;
  if (!closingTag.test(staticXml)) throw new Error("Static sitemap is not a valid urlset");
  return { xml: staticXml.replace(closingTag, entries.length ? entries.join("\n") + "\n</urlset>" : "</urlset>"), storyCount: entries.length };
}

function decodeCadText(value) {
  return String(value || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;|&#34;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\s+/g, " ").trim();
}

function parseHamiltonCad(html) {
  const rows = [...String(html || "").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  let columns = null;
  const incidents = [];
  const headerKey = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const statusMap = {
    R: "Reported", REPORTED: "Reported", QUEUED: "Queued", STACKED: "Stacked",
    E: "Enroute", ENROUTE: "Enroute", "EN ROUTE": "Enroute",
    OS: "On Scene", ONSCENE: "On Scene", "ON SCENE": "On Scene",
    T: "Transporting", TRANSPORTING: "Transporting",
    H: "At Hospital", "AT HOSPITAL": "At Hospital"
  };
  const agencyAliases = new Map([
    ["chattanooga pd", "Chattanooga Police Department"],
    ["chattanooga police department", "Chattanooga Police Department"],
    ["soddy daisy fd", "Soddy-Daisy Fire Department"],
    ["soddy daisy fire department", "Soddy-Daisy Fire Department"],
    ["soddy daisy police department", "Soddy-Daisy Police Department"],
    ["soddy daisy pd", "Soddy-Daisy Police Department"],
    ["east ridge pd", "East Ridge Police Department"],
    ["east ridge fd", "East Ridge Fire Department"],
    ["red bank pd", "Red Bank Police Department"],
    ["red bank fd", "Red Bank Fire Department"]
  ]);
  for (const match of rows) {
    const cells = [...match[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(m => decodeCadText(m[1]));
    if (!cells.length) continue;
    const normalized = cells.map(headerKey);
    if (normalized.includes("type") && normalized.includes("status") && normalized.includes("agency")) {
      columns = {};
      normalized.forEach((name, i) => {
        if (["type", "status", "time created", "agency", "area", "event", "incident", "call type", "description"].includes(name)) columns[name] = i;
      });
      continue;
    }
    if (!columns || cells.length <= Math.max(columns.type ?? 0, columns.status ?? 0, columns.agency ?? 0)) continue;
    const rawType = cells[columns.type] || "";
    const rawStatus = cells[columns.status] || "";
    const rawAgency = cells[columns.agency] || "";
    const rawArea = columns.area == null ? "" : (cells[columns.area] || "");
    const typeKey = headerKey(rawType);
    const type = ({ law: "Law", police: "Law", fire: "Fire", ems: "EMS", "road closure": "Road Closure" })[typeKey];
    const status = statusMap[rawStatus.toUpperCase()] || ["Reported", "Enroute", "On Scene", "Transporting", "At Hospital"].find(x => x.toLowerCase() === rawStatus.toLowerCase());
    const agencyKey = headerKey(rawAgency);
    const agency = agencyAliases.get(agencyKey) || rawAgency.trim().slice(0, 100);
    const eventColumn = ["event", "incident", "call type", "description"].find(key => columns[key] != null);
    const event = eventColumn == null ? "" : (cells[columns[eventColumn]] || "").slice(0, 160);
    const created = columns["time created"] != null ? (cells[columns["time created"]] || "").slice(0, 40) : "";
    if (!type || !status || !agency) continue;
    incidents.push({ type, status, agency, area: rawArea.trim().slice(0, 80), event, created });
    if (incidents.length >= 150) break;
  }
  return { header_found: !!columns, incidents };
}
async function hamiltonCad(request) {
  if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405);
  const sourceUrl = "https://www.hamiltontn911.gov/active-incidents.php";
  try {
    // Read the public CAD page itself. Do not depend on the undocumented hc911server
    // endpoint or a placeholder frontend token: either can return an empty-looking
    // response even while the official public page is populated.
    const upstream = await fetch(sourceUrl, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
      headers: {
        "Accept": "text/html,application/xhtml+xml",
        "User-Agent": "Mozilla/5.0 (compatible; 423NewsClaudia/1.0; +https://423.news)"
      }
    });
    if (!upstream.ok) return jsonResponse({
      source_available: false,
      message: "Hamilton County's official active-incidents page returned HTTP " + upstream.status + ".",
      source_url: sourceUrl, fetched_at: new Date().toISOString(),
      incidents: [], source_scope: "Hamilton County only"
    }, 502);
    const html = await upstream.text();
    const parsed = parseHamiltonCad(html);
    if (!parsed.header_found) return jsonResponse({
      source_available: false,
      message: "Hamilton County's page loaded, but its active-incident table was not present or was blocked by the source. No zero-incident result is being reported.",
      source_url: sourceUrl, fetched_at: new Date().toISOString(),
      incidents: [], source_scope: "Hamilton County only"
    }, 503);
    return jsonResponse({
      source_available: true,
      source_url: sourceUrl,
      fetched_at: new Date().toISOString(),
      source_scope: "Hamilton County public CAD only",
      source_note: "Read-only snapshot parsed from Hamilton County 9-1-1's official active-incidents page. The agency says not all incident types are displayed. This is not a complete dispatch feed and does not cover Bradley, Polk, or the entire 423 region.",
      incident_count: parsed.incidents.length,
      incidents: parsed.incidents
    });
  } catch (error) {
    return jsonResponse({
      source_available: false,
      message: "Could not retrieve Hamilton County's official public CAD page: " + String(error && error.message || error) + ". No zero-incident result is being reported.",
      source_url: sourceUrl, fetched_at: new Date().toISOString(),
      incidents: [], source_scope: "Hamilton County only"
    }, 502);
  }
}



async function claudiaPublicIncidents(request) {
  if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405);
  const counties = ["Bledsoe","Bradley","Campbell","Carter","Claiborne","Cocke","Greene","Grundy","Hamblen","Hamilton","Hancock","Hawkins","Johnson","Marion","McMinn","Meigs","Monroe","Morgan","Polk","Rhea","Scott","Sequatchie","Sullivan","Unicoi","Washington"];
  const retrievedAt = new Date().toISOString(), sources = [], items = [];
  const outcomes = await Promise.allSettled([
    (async () => {
      const response = await hamiltonCad(new Request("https://423.news/api/hamilton-cad", { method: "GET" }));
      const data = await response.json();
      if (!response.ok || !data.source_available) throw new Error(data.message || "Hamilton CAD unavailable");
      sources.push({ name: "Hamilton County 9-1-1 public CAD", status: "available", checked_at: data.fetched_at, coverage: "Hamilton County only", url: data.source_url });
      for (const row of (data.incidents || [])) {
        const type = String(row.type || "Public safety"), agency = String(row.agency || "Hamilton County 9-1-1");
        const event = String(row.event || "").trim(), statusText = String(row.status || "Status not listed");
        const area = String(row.area || "Hamilton County");
        const category = /fire/i.test(type) ? "Fire" : /ems|medical|ambulance/i.test(type) ? "EMS" :
          /police|sheriff|law/i.test(type) ? "Police" : /traffic|road|crash|wreck/i.test(type) ? "Traffic" : "Community";
        const identity = [agency,type,event,area,String(row.created || "")].join("|").toLowerCase();
        items.push({ id:"public-hamilton-"+encodeURIComponent(identity).slice(0,150), sourceKind:"PUBLIC",
          sourceName:"Hamilton County 9-1-1 public CAD", sourceUrl:data.source_url, category,
          status:/closed|cleared|cancelled|canceled|resolved/i.test(statusText)?"resolved":"developing",
          headline:(event||type+" activity listed by Hamilton County 9-1-1").slice(0,180),
          zone:"Hamilton / Chattanooga", location:area,
          details:"Official public CAD listing. Agency: "+agency+". Source status: "+statusText+". This is a public snapshot, not a complete dispatch feed.",
          createdAt:row.created&&!Number.isNaN(Date.parse(row.created))?new Date(row.created).toISOString():data.fetched_at,lat:null,lng:null });
      }
    })(),
    (async () => {
      const response = await fetch("https://api.weather.gov/alerts/active?area=TN", {
        headers:{Accept:"application/geo+json","User-Agent":"423.news Claudia public incident monitor (https://423.news)"},
        signal:AbortSignal.timeout(9000)
      });
      if(!response.ok) throw new Error("NWS HTTP "+response.status);
      const payload=await response.json();
      const alerts=(payload.features||[]).filter(feature=>{
        const area=String(feature.properties&&feature.properties.areaDesc||"").toLowerCase();
        return counties.some(county=>area.includes(county.toLowerCase()));
      });
      sources.push({name:"National Weather Service",status:"available",checked_at:retrievedAt,coverage:counties.join(", "),url:"https://api.weather.gov/alerts/active?area=TN"});
      for(const feature of alerts){
        const p=feature.properties||{},id=String(feature.id||p.id||p.headline||crypto.randomUUID());
        items.push({id:"public-nws-"+id.replace(/[^a-z0-9]/gi,"").slice(-90),sourceKind:"PUBLIC",
          sourceName:"National Weather Service",sourceUrl:String(p.web||feature.id||"https://www.weather.gov/"),
          category:"Weather",status:"verified",headline:String(p.headline||p.event||"NWS active alert").slice(0,180),
          zone:String(p.areaDesc||"423 Region").split(";")[0].slice(0,90),location:String(p.areaDesc||"423 Region").slice(0,180),
          details:String(p.description||p.instruction||p.event||"Official active National Weather Service alert.").slice(0,1800),
          createdAt:p.sent||p.effective||retrievedAt,lat:null,lng:null});
      }
    })()
  ]);
  const failed=outcomes.map((result,index)=>result.status==="rejected"?({
    name:index===0?"Hamilton County 9-1-1 public CAD":"National Weather Service",status:"unavailable",
    message:String(result.reason&&result.reason.message||"Source unavailable").slice(0,220)
  }):null).filter(Boolean);
  sources.push(...failed);
  if(!sources.some(source=>source.status==="available")) return jsonResponse({ok:false,retrieved_at:retrievedAt,items:[],sources,
    message:"All configured public incident sources are unavailable. No all-clear is implied."},503);
  items.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
  return new Response(JSON.stringify({ok:true,retrieved_at:retrievedAt,count:items.length,items,sources,
    coverage_note:"NWS active alerts are filtered across the 24 counties in the 423 area-code footprint plus Grundy County. Public CAD ingestion remains Hamilton County only; scanner links are supplemental and are not ingested or transcribed. This is not a complete regional police, fire, EMS, or dispatch feed. Empty results are not an all-clear."
  }),{status:200,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=45, s-maxage=60","X-Content-Type-Options":"nosniff"}});
}

// Regional public CAD source discovery. These probes verify official page reachability
// only; they deliberately do not turn page availability into incident data.
async function regionalCadSourceChecks() {
  const targets = [
    { county: "Carter", name: "Carter County 911 public active incidents", url: "https://carterco911.org/index.php/?page=live" },
    { county: "Washington", name: "Washington County 911 public Live CAD", url: "https://www.wc911.org/" }
  ];
  return await Promise.all(targets.map(async source => {
    try {
      const response = await fetch(source.url, {
        method: "GET", redirect: "follow", signal: AbortSignal.timeout(10000),
        headers: { "Accept": "text/html,application/xhtml+xml", "User-Agent": "Mozilla/5.0 (compatible; 423NewsClaudia/1.0; +https://423.news)" }
      });
      const html = await response.text();
      const reachable = response.ok && html.length > 0;
      return {
        county: source.county, name: source.name, url: source.url,
        status: reachable ? "reachable_parser_needed" : "unavailable",
        http_status: response.status, checked_at: new Date().toISOString(),
        incident_ingestion: false,
        note: reachable
          ? "Official source page is reachable. Its live incident data format has not yet been verified and parsed; no incidents are inferred from this page check."
          : "Official source page could not be retrieved. No zero-incident result is implied."
      };
    } catch (error) {
      return {
        county: source.county, name: source.name, url: source.url,
        status: "unavailable", checked_at: new Date().toISOString(),
        incident_ingestion: false,
        note: "Source check failed: " + String(error && error.message || error).slice(0, 180) + ". No zero-incident result is implied."
      };
    }
  }));
}



const CLAUDIA_PUBLIC_SCANNER_FEEDS = [
  { id: "44571", name: "Hamilton County Public Safety", county: "Hamilton", scope: "Hamilton County law dispatch" },
  { id: "21572", name: "Hamilton County Fire Departments", county: "Hamilton", scope: "Hamilton County fire dispatch, fireground and tone-outs" },
  { id: "9119", name: "Bradley Sheriff, Cleveland Police, Fire Rescue and MAC", county: "Bradley", scope: "Bradley sheriff, Cleveland police, fire and EMS talkgroups" },
  { id: "45120", name: "Bradley County and Cleveland Fire", county: "Bradley", scope: "Bradley/Cleveland fire dispatch, fireground and EMS dispatch" },
  { id: "37220", name: "Polk County Public Safety", county: "Polk", scope: "East/West Polk Fire Rescue, Polk County Sheriff and CareMed EMS" },
  { id: "44617", name: "Rhea County Public Safety", county: "Rhea", scope: "Rhea sheriff, EMS, fireground, Dayton/Graysville police and fire, mutual aid" },
  { id: "18517", name: "Altamont Fire", county: "Grundy", scope: "Altamont Fire" },
  { id: "33799", name: "Monteagle Fire and Rescue", county: "Grundy", scope: "Monteagle Fire and Rescue" }
];

async function claudiaScannerStatus(request) {
  if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405);
  const cacheKey = new Request("https://423.news/__cache/claudia-scanner-status");
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) return cached;
  const checkedAt = new Date().toISOString();
  const feeds = await Promise.all(CLAUDIA_PUBLIC_SCANNER_FEEDS.map(async feed => {
    const pageUrl = "https://status.broadcastify.com/listen/feed/" + feed.id;
    try {
      const response = await fetch(pageUrl, {
        headers: { "Accept": "text/html", "User-Agent": "Mozilla/5.0 (compatible; 423NewsClaudia/1.0; +https://423.news)" },
        signal: AbortSignal.timeout(7000)
      });
      if (!response.ok) return { ...feed, status: "unavailable", listeners: null, checked_at: checkedAt, provider_url: pageUrl, message: "Provider page returned HTTP " + response.status };
      const html = await response.text();
      const liveBlock = /Live Audio[\s\S]{0,500}?Online/i.test(html);
      const offlineBlock = /Live Audio[\s\S]{0,500}?(?:Offline|Feed Offline)/i.test(html);
      const listenerMatch = /Online\s*[·|]\s*([\d,]+)\s+listening/i.exec(html);
      const listeners = listenerMatch ? Number(listenerMatch[1].replace(/,/g, "")) : null;
      const status = offlineBlock ? "offline" : liveBlock ? "online" : "unknown";
      return { ...feed, status, listeners, checked_at: checkedAt, provider_url: pageUrl,
        message: status === "online" ? "Provider page reports live audio" : status === "offline" ? "Provider page reports offline" : "Provider page did not expose a clear live marker" };
    } catch (error) {
      return { ...feed, status: "unavailable", listeners: null, checked_at: checkedAt, provider_url: pageUrl,
        message: String(error && error.message || "Provider check failed").slice(0, 180) };
    }
  }));
  const body = { ok: true, source: "Broadcastify public feed status pages", checked_at: checkedAt,
    note: "This checks provider listing availability only. It does not capture or transcribe audio and does not establish that an incident occurred.",
    feeds };
  const result = new Response(JSON.stringify(body), { status: 200, headers: {
    "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=45, s-maxage=60",
    "X-Content-Type-Options": "nosniff"
  }});
  await cache.put(cacheKey, result.clone());
  return result;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function encodeJson(value) {
  return base64url(new TextEncoder().encode(JSON.stringify(value)));
}

async function signJwt(payload, secret) {
  const header = encodeJson({ alg: "HS256", typ: "JWT" });
  const body = encodeJson(payload);
  const unsigned = header + "." + body;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(unsigned));
  return unsigned + "." + base64url(new Uint8Array(signature));
}

async function constantTimeEqual(left, right) {
  const encoder = new TextEncoder();
  const a = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(String(left || ""))));
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(String(right || ""))));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function livekitToken(request, env) {
  if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405);
  const url = new URL(request.url);
  const role = url.searchParams.get("role") || "listener";
  const room = url.searchParams.get("room") || "claudia-desk";
  if (!["listener", "voice", "publisher", "probe"].includes(role)) {
    return jsonResponse({ error: "invalid_role" }, 400);
  }
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(room)) {
    return jsonResponse({ error: "invalid_room" }, 400);
  }

  const livekitUrl = env.LIVEKIT_URL || "";
  const apiKey = env.LIVEKIT_API_KEY || "";
  const apiSecret = env.LIVEKIT_API_SECRET || "";
  if (!livekitUrl || !apiKey || !apiSecret) {
    return jsonResponse({ error: "livekit_not_configured" }, 501);
  }

  if (role === "publisher") {
    const supplied = request.headers.get("x-editor-key") || "";
    if (!env.EDITOR_KEY || !(await constantTimeEqual(supplied, env.EDITOR_KEY))) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }
  }

  const now = Math.floor(Date.now() / 1000);
  if (role === "probe") {
    try {
      const host = livekitUrl.replace(/^wss:/i, "https:").replace(/^ws:/i, "http:").replace(/\/$/, "");
      const adminJwt = await signJwt({
        iss: apiKey, sub: "423-news-status", nbf: now - 5, exp: now + 60,
        video: { roomAdmin: true, room: room }
      }, apiSecret);
      const response = await fetch(host + "/twirp/livekit.RoomService/ListParticipants", {
        method: "POST",
        headers: { Authorization: "Bearer " + adminJwt, "Content-Type": "application/json" },
        body: JSON.stringify({ room })
      });
      if (!response.ok) return jsonResponse({ live: false });
      const data = await response.json();
      const live = Array.isArray(data.participants) && data.participants.some(p => p && p.identity !== "423-news-status");
      return jsonResponse({ live });
    } catch (_) {
      return jsonResponse({ live: false });
    }
  }

  const isPublisher = role === "publisher";
  const isVoice = role === "voice";
  const canPublishAudio = isPublisher || isVoice;
  const token = await signJwt({
    iss: apiKey,
    sub: (isPublisher ? "claudia-desk-" : "423-news-listener-") + crypto.randomUUID(),
    nbf: now - 5,
    exp: now + 1800,
    video: {
      roomJoin: true,
      room,
      canPublish: canPublishAudio,
      canSubscribe: true,
      canPublishData: isPublisher
    }
  }, apiSecret);

  return jsonResponse({ token, url: livekitUrl, room, role });
}


const CLAUDIA_WIDGET_EXCLUDED_PATHS = new Set([
  "/404.html",
  "/admin.html",
  "/translation-admin.html",
  "/offline.html",
  "/claudia-app.html",
  "/claudia-workspace.html",
  "/claudia-free-source-monitor.html",
  "/claudia-scanner.html",
  "/claudia/index.html"
]);


async function handleTennesseeLottery(request) {
  if (request.method !== "GET") return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
  // The official homepage and results archive are both maintained by the Tennessee Education Lottery.
  // Try them concurrently: the old sequential 3 x 6-second loop routinely outlived the browser timeout.
  const sources = [
    // Prefer the official Tennessee Lottery all-games results page.
    "https://tnlottery.com/winning-numbers/",
    // Official Powerball archive is a second Tennessee Lottery-hosted fallback.
    "https://tnlottery.com/winning-numbers/powerball/",
    "https://www.tnlottery.com/winning-numbers/",
    // Jina Reader is only a text-rendering fallback of the official Tennessee Lottery page.
    "https://r.jina.ai/https://tnlottery.com/winning-numbers/",
    "https://r.jina.ai/http://tnlottery.com/winning-numbers/",
    "https://www.powerball.com/previous-results?gc=powerball"
  ];
  const attempts = await Promise.allSettled(sources.map(async (sourceUrl) => {
    const upstream = await fetch(sourceUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(7000),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; 423NewsLottery/1.0; +https://423.news)",
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": "https://tnlottery.com/"
      },
      cf: { cacheTtl: 60, cacheEverything: true }
    });
    if (!upstream.ok) throw new Error("HTTP " + upstream.status);
    const html = await upstream.text();
    const recognizable = html.length > 5000 && /Powerball/i.test(html) &&
      (/Winning Numbers/i.test(html) || /Last Draw/i.test(html) || /Start Date/i.test(html));
    if (!recognizable) throw new Error("unrecognized response");
    return { html, sourceUrl };
  }));
  const success = attempts.find(x => x.status === "fulfilled");
  if (success) {
    const { html, sourceUrl } = success.value;
    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=60, s-maxage=60",
        "X-Content-Type-Options": "nosniff",
        "Access-Control-Allow-Origin": "https://423.news",
        "X-Lottery-Source": sourceUrl.indexOf("r.jina.ai/") !== -1 ? "https://tnlottery.com/winning-numbers/" : sourceUrl
      }
    });
  }
  const failures = attempts.map((x, i) => sources[i] + ":" +
    (x.status === "rejected" ? String(x.reason && x.reason.message || "fetch_error") : "unavailable"));
  return jsonResponse({
    ok: false,
    error: "The official Tennessee Lottery website could not be reached. No unverified results were published.",
    attempts: failures
  }, 502);
}


async function handleTrafficWeatherAlerts(request) {
  if (request.method !== "GET") {
    return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET" } });
  }
  const counties = [
    "Bradley", "Polk", "Hamilton", "McMinn", "Rhea",
    "Meigs", "Bledsoe", "Marion", "Grundy", "Sequatchie"
  ];
  const travelEvents = /tornado|severe thunderstorm|flash flood|flood warning|flood watch|winter storm|winter weather|ice storm|snow squall|freezing rain|dense fog|high wind|wind advisory|hurricane|tropical storm|dust storm|extreme cold|freeze warning/i;
  try {
    const upstream = await fetch("https://api.weather.gov/alerts/active?area=TN", {
      signal: AbortSignal.timeout(9000),
      headers: {
        "Accept": "application/geo+json",
        "User-Agent": "423.news Traffic Center (https://423.news/traffic.html)"
      }
    });
    if (!upstream.ok) {
      return jsonResponse({
        ok: false,
        source: "National Weather Service",
        error: "The official weather alert service returned HTTP " + upstream.status + "."
      }, 502);
    }
    const payload = await upstream.json();
    const features = Array.isArray(payload.features) ? payload.features : [];
    const alerts = features.map((feature) => {
      const p = feature && feature.properties ? feature.properties : {};
      const area = String(p.areaDesc || "");
      if (!counties.some((county) => area.toLowerCase().includes(county.toLowerCase()))) return null;
      if (!travelEvents.test(String(p.event || ""))) return null;
      return {
        id: String(feature.id || p.id || ""),
        event: String(p.event || "Weather alert"),
        headline: String(p.headline || p.event || "Weather alert"),
        description: String(p.description || "").slice(0, 900),
        severity: String(p.severity || "Unknown"),
        urgency: String(p.urgency || "Unknown"),
        area: area,
        effective: p.effective || p.onset || null,
        expires: p.expires || p.ends || null,
        status: String(p.status || "Actual"),
        url: String(p.web || feature.id || "https://www.weather.gov/mrx/")
      };
    }).filter(Boolean);
    alerts.sort((a, b) => {
      const rank = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3, Unknown: 4 };
      return (rank[a.severity] ?? 4) - (rank[b.severity] ?? 4);
    });
    return new Response(JSON.stringify({
      ok: true,
      source: "National Weather Service",
      retrieved_at: new Date().toISOString(),
      coverage_counties: counties,
      count: alerts.length,
      alerts
    }), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=180, s-maxage=300",
        "X-Content-Type-Options": "nosniff",
        "X-Traffic-Weather-Source": "api.weather.gov"
      }
    });
  } catch (error) {
    return jsonResponse({
      ok: false,
      source: "National Weather Service",
      error: "The official weather alert service could not be reached."
    }, 502);
  }
}

/* TomTom live flow proxy. TOMTOM_API_KEY is a Worker secret, never exposed to browsers. */
async function handleTomTomFlowSegment(request, env) {
  if (request.method !== "GET") return new Response("Method Not Allowed", {status:405,headers:{Allow:"GET"}});
  const key=String(env.TOMTOM_API_KEY||"").trim();
  if(!key) return jsonResponse({ok:false,configured:false,error:"TomTom flow is not configured. Add the TOMTOM_API_KEY Worker secret."},503);
  const url=new URL(request.url),lat=Number(url.searchParams.get("lat")),lon=Number(url.searchParams.get("lon"));
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<34.4||lat>37.2||lon< -86.2||lon> -81.4) return jsonResponse({ok:false,error:"Coordinates are outside the 423 coverage region."},400);
  const point=lat.toFixed(3)+","+lon.toFixed(3),cacheKey=new Request("https://423.news/__cache/tomtom-flow/"+encodeURIComponent(point)),cache=caches.default;
  const cached=await cache.match(cacheKey);if(cached)return cached;
  const upstreamUrl=new URL("https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json");
  upstreamUrl.searchParams.set("point",point);upstreamUrl.searchParams.set("unit","mph");upstreamUrl.searchParams.set("openLr","false");upstreamUrl.searchParams.set("key",key);
  try{
    const upstream=await fetch(upstreamUrl.toString(),{signal:AbortSignal.timeout(8000)});
    if(!upstream.ok)return jsonResponse({ok:false,upstream_status:upstream.status,error:upstream.status===403?"TomTom rejected the configured key (HTTP 403). Check Traffic API permissions.":"TomTom Flow Segment Data returned HTTP "+upstream.status+"."},upstream.status===403?502:upstream.status);
    const payload=await upstream.json(),flow=payload&&payload.flowSegmentData;
    if(!flow||!Number.isFinite(Number(flow.currentSpeed)))return jsonResponse({ok:false,error:"TomTom returned no usable flow segment for this point."},502);
    const response=new Response(JSON.stringify({ok:true,source:"TomTom Traffic Flow Segment Data",retrieved_at:new Date().toISOString(),point:{lat,lon},current_speed_mph:Number(flow.currentSpeed),free_flow_speed_mph:Number(flow.freeFlowSpeed),current_travel_time_seconds:Number(flow.currentTravelTime),free_flow_travel_time_seconds:Number(flow.freeFlowTravelTime),confidence:Number(flow.confidence),road_closure:!!flow.roadClosure,coordinates:flow.coordinates||null}),{status:200,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=120, s-maxage=180","X-Content-Type-Options":"nosniff"}});
    await cache.put(cacheKey,response.clone());return response;
  }catch(_){return jsonResponse({ok:false,error:"TomTom Flow Segment Data could not be reached."},502);}
}
async function handleTomTomFlowTile(request,env){
  if(request.method!=="GET")return new Response("Method Not Allowed",{status:405,headers:{Allow:"GET"}});
  const key=String(env.TOMTOM_API_KEY||"").trim();if(!key)return new Response("TomTom flow is not configured.",{status:503,headers:{"Cache-Control":"no-store"}});
  const url=new URL(request.url),parts=url.pathname.slice("/api/traffic/tiles/flow/".length).split("/");
  if(parts.length!==3||!/^\d{1,2}$/.test(parts[0])||!/^\d{1,7}$/.test(parts[1])||!/^\d{1,7}\.png$/.test(parts[2]))return new Response("Invalid tile coordinates.",{status:400});
  const z=Number(parts[0]),x=Number(parts[1]),y=Number(parts[2].slice(0,-4)),max=Math.pow(2,z);
  if(z<3||z>18||x>=max||y>=max)return new Response("Tile coordinates out of range.",{status:400});
  const cacheKey=new Request("https://423.news/__cache/tomtom-flow-tile/"+z+"/"+x+"/"+y),cache=caches.default,cached=await cache.match(cacheKey);if(cached)return cached;
  try{
    const upstream=await fetch("https://api.tomtom.com/traffic/map/4/tile/flow/relative0/"+z+"/"+x+"/"+y+".png?key="+encodeURIComponent(key),{signal:AbortSignal.timeout(9000)});
    if(!upstream.ok)return new Response("TomTom flow tile returned HTTP "+upstream.status+".",{status:upstream.status===403?502:upstream.status,headers:{"Cache-Control":"no-store"}});
    const response=new Response(upstream.body,{status:200,headers:{"Content-Type":"image/png","Cache-Control":"public, max-age=300, s-maxage=600","X-Content-Type-Options":"nosniff"}});
    await cache.put(cacheKey,response.clone());return response;
  }catch(_){return new Response("TomTom flow tile unavailable.",{status:502,headers:{"Cache-Control":"no-store"}});}
}

function injectSiteLayout(response, url) {
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  // Apply the shared responsive layout to every HTML page on the main 423.news origin.
  // The Claudia assistant subdomain is intentionally separate and keeps its own app layout.
  if (!response.ok || contentType.indexOf("text/html") === -1 ||
      url.hostname.toLowerCase() !== "423.news") return response;

  return new HTMLRewriter()
    .on("head", {
      element(element) {
        element.append('<link rel="stylesheet" href="/site-layout.css?v=20261224b">', { html: true });
      }
    })
    .transform(response);
}

function injectClaudiaWidgets(response, url) {
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  // Preserve the existing homepage-only widget behavior when all assets pass through the Worker.
  if (!response.ok || contentType.indexOf("text/html") === -1 ||
      (url.pathname !== "/" && url.pathname !== "/index.html") ||
      CLAUDIA_WIDGET_EXCLUDED_PATHS.has(url.pathname) ||
      url.pathname.startsWith("/claudia/")) return response;

  let hasLivekit = false;
  let hasMediaWidget = false;
  let hasEditorialVisuals = false;
  return new HTMLRewriter()
    .on("script[src]", {
      element(element) {
        const src = (element.getAttribute("src") || "").split("?")[0].split("#")[0].toLowerCase();
        if (src.endsWith("claudia-livekit.js")) hasLivekit = true;
        if (src.endsWith("claudia-media-widget.js")) hasMediaWidget = true;
        if (src.endsWith("claudia-editorial-visuals.js")) hasEditorialVisuals = true;
      }
    })
    .on("body", {
      end(element) {
        if (!hasLivekit) element.append('<script src="/claudia-livekit.js" defer></script>', { html: true });
        if (!hasMediaWidget) element.append('<script src="/claudia-media-widget.js" defer></script>', { html: true });
        if (!hasEditorialVisuals) element.append('<script src="/claudia-editorial-visuals.js" defer></script>', { html: true });
      }
    })
    .transform(response);
}


/**
 * Claudia's private image resolver. Browser Run renders the source page and
 * extracts its actual editorial image URL; it does not substitute a screenshot
 * of the whole webpage for a news photograph.
 */
function isSafeEditorialSource(value) {
  try {
    const u = new URL(String(value || ""));
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    const parts = host.split(".");
    const first = Number(parts[0]), second = Number(parts[1]);
    const privateAddress = host === "localhost" || host.endsWith(".localhost") ||
      host.endsWith(".local") || host === "0.0.0.0" || host === "127.0.0.1" ||
      host === "::1" || host.startsWith("[") || (parts.length === 4 && (
        first === 10 || (first === 192 && second === 168) ||
        (first === 172 && second >= 16 && second <= 31) ||
        first === 127 || first === 0 || first >= 224
      ));
    if (privateAddress) return false;
    return true;
  } catch (_) { return false; }
}

async function captureClaudiaSourceImage(request, env) {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }
  const expected = String(env.CLAUDIA_IMAGE_CAPTURE_TOKEN || "");
  const supplied = String(request.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "");
  if (!expected || supplied.length !== expected.length || supplied !== expected) {
    return new Response("Unauthorized", { status: 401 });
  }
  let payload;
  try { payload = await request.json(); } catch (_) {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const sourceUrl = String(payload && payload.url || "").trim();
  if (!isSafeEditorialSource(sourceUrl)) {
    return Response.json({ error: "invalid_source_url" }, { status: 400 });
  }
  if (!env.BROWSER || typeof env.BROWSER.quickAction !== "function") {
    return Response.json({ error: "browser_binding_unavailable" }, { status: 503 });
  }
  try {
    const result = await env.BROWSER.quickAction("scrape", {
      url: sourceUrl,
      gotoOptions: { waitUntil: "networkidle2", timeout: 30000 },
      elements: [
        { selector: 'meta[property="og:image"]' },
        { selector: 'meta[property="og:image:url"]' },
        { selector: 'meta[name="twitter:image"]' },
        { selector: 'meta[name="twitter:image:src"]' },
        { selector: "article img" },
        { selector: "main img" },
        { selector: "figure img" }
      ]
    });
    if (!result.ok) {
      console.warn("Claudia Browser Run scrape failed", result.status);
      return Response.json({ error: "browser_capture_failed" }, { status: 502 });
    }
    const data = await result.json();
    const groups = Array.isArray(data && data.result) ? data.result : [];
    const candidates = [];
    for (const group of groups) {
      const selector = String(group && group.selector || "");
      for (const item of (Array.isArray(group && group.results) ? group.results : [])) {
        const attrs = Object.fromEntries((Array.isArray(item.attributes) ? item.attributes : [])
          .map(a => [String(a.name || "").toLowerCase(), String(a.value || "")]));
        const raw = selector.startsWith("meta")
          ? attrs.content
          : (attrs.src || attrs["data-src"] || attrs["data-original"] || "");
        if (!raw) continue;
        try {
          const imageUrl = new URL(raw, sourceUrl);
          if (imageUrl.protocol !== "https:" ||
              imageUrl.username || imageUrl.password) continue;
          if (/\\.(?:svg)(?:$|[?#])/i.test(imageUrl.pathname)) continue;
          const width = Number(item.width || 0);
          const height = Number(item.height || 0);
          if (!selector.startsWith("meta") && (width < 240 || height < 120)) continue;
          candidates.push({
            url: imageUrl.toString(),
            score: selector.startsWith("meta[property=\"og:image\"") ? 100 :
              selector.startsWith("meta[property=\"og:image:url\"") ? 95 :
              selector.startsWith("meta[name=\"twitter:image\"") ? 90 :
              selector.startsWith("meta[name=\"twitter:image:src\"") ? 85 :
              selector === "article img" ? 70 : selector === "main img" ? 60 : 50,
            width, height
          });
        } catch (_) {}
      }
    }
    candidates.sort((a, b) => b.score - a.score || (b.width * b.height) - (a.width * a.height));
    const chosen = candidates.find(item => item.url !== sourceUrl);
    if (!chosen) return Response.json({ error: "no_editorial_image_found" }, { status: 404 });
    return Response.json({
      image_url: chosen.url,
      source_url: sourceUrl,
      capture_method: "browser-rendered-page",
      image_dimensions: { width: chosen.width, height: chosen.height }
    }, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    console.error("Claudia Browser Run capture error", String(error && error.message || error));
    return Response.json({ error: "browser_capture_error" }, { status: 502 });
  }
}

export default {
  async scheduled(event, env, ctx) {
    const secret = env.SPANISH_AUTO_TRANSLATE_SECRET || "";
    if (!secret) {
      console.warn("Spanish translation scheduled run skipped: missing worker secret.");
      return;
    }
    ctx.waitUntil((async () => {
      try {
        const response = await fetch(SUPABASE_URL + "/functions/v1/spanish-auto-translate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "apikey": env.SUPABASE_ANON_KEY || SUPABASE_ANON_KEY,
            "Authorization": "Bearer " + (env.SUPABASE_ANON_KEY || SUPABASE_ANON_KEY),
            "x-translation-cron-secret": secret
          },
          body: "{}"
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) console.error("Spanish translation worker failed", response.status, data);
        else console.log("Spanish translation worker completed", data);
      } catch (error) {
        console.error("Spanish translation scheduled run error", String(error));
      }
    })());
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    
    // Private, token-protected Browser Run endpoint used only by Claudia publishing.
    if (url.hostname.toLowerCase() === "423.news" && url.pathname === "/api/internal/claudia-image-capture") {
      return captureClaudiaSourceImage(request, env);
    }

    // Normalize every public site request before assets or application routes run.
    // Keep the Claudia subdomain intact, but force HTTPS and the apex host for 423.news.
    if (url.protocol !== "https:" || url.hostname.toLowerCase() === "www.423.news") {
      url.protocol = "https:";
      if (url.hostname.toLowerCase() === "www.423.news") url.hostname = "423.news";
      return new Response(null, {
        status: 301,
        headers: {
          Location: url.toString(),
          "Cache-Control": "public, max-age=3600"
        }
      });
    }

    // Retired county landing URLs now lead to the regional coverage grid.
    // The old happenings shortcut now leads to Claudia's current Live Wire.
    const legacySeoRedirects = {
      "/cleveland-news": "/areas",
      "/bradley-county-news": "/areas",
      "/polk-county-news": "/areas",
      "/whats-happening-now": "/live-wire"
    };
    const legacyTarget = legacySeoRedirects[url.pathname.replace(/\/+$/, "")];
    if (legacyTarget && (request.method === "GET" || request.method === "HEAD")) {
      return new Response(null, {
        status: 301,
        headers: { Location: new URL(legacyTarget, url.origin).toString(), "Cache-Control": "public, max-age=3600" }
      });
    }

    // Serve Arcade .html files at their published URLs. wrangler.jsonc sets
    // assets.html_handling to "none", so the asset binding does not redirect
    // these requests to extensionless clean URLs and re-enter this Worker.
    const arcadeGameFiles = new Set([
      "/arcade/games/game-mr-green.html",
      "/arcade/games/game-trumps-quarters.html",
      "/arcade/games/game-quarter-shoveler.html",
      "/arcade/games/game-atv-deer-dodge.html",
      "/arcade/games/game-apex-society-hunt.html"
    ]);
    if (url.hostname.toLowerCase() === "423.news" &&
        arcadeGameFiles.has(url.pathname) &&
        (request.method === "GET" || request.method === "HEAD")) {
      const assetResponse = await env.ASSETS.fetch(new Request(url.toString(), {
        method: request.method,
        headers: request.headers,
        redirect: "manual"
      }));

      // Prefer the copy packaged with this Worker deployment. If Cloudflare's
      // asset manifest is missing a game (for example, during an asset sync),
      // serve the same original game from the legacy host rather than exposing
      // a broken 404 to Arcade visitors.
      if (assetResponse.status !== 404) return assetResponse;

      const filename = url.pathname.slice(url.pathname.lastIndexOf("/") + 1);
      const legacyUrl = "https://bigdfleamarket.online/" + encodeURIComponent(filename);
      try {
        const legacyResponse = await fetch(new Request(legacyUrl, {
          method: request.method,
          headers: request.headers,
          redirect: "follow",
          signal: AbortSignal.timeout(15000)
        }));
        if (legacyResponse.ok) {
          const headers = new Headers(legacyResponse.headers);
          headers.set("Cache-Control", "public, max-age=300, s-maxage=1800");
          headers.set("X-Arcade-Asset-Source", "legacy-fallback");
          headers.set("X-Content-Type-Options", "nosniff");
          return new Response(legacyResponse.body, {
            status: legacyResponse.status,
            statusText: legacyResponse.statusText,
            headers
          });
        }
        console.error("Arcade asset missing in Worker assets and legacy host", filename, legacyResponse.status);
      } catch (error) {
        console.error("Arcade legacy asset fallback failed", filename, String(error));
      }
      return assetResponse;
    }

    // The Worker uses Static Assets with html_handling="none", so /traffic
    // is not automatically resolved to traffic.html. Fetch the concrete asset
    // path directly and use manual redirect handling to avoid route recursion.
    if (url.hostname.toLowerCase() === "423.news" &&
        (url.pathname === "/traffic" || url.pathname === "/traffic/") &&
        (request.method === "GET" || request.method === "HEAD")) {
      const assetUrl = new URL("/traffic.html", url.origin);
      assetUrl.search = url.search;
      const assetRequest = new Request(assetUrl.toString(), {
        method: request.method,
        headers: request.headers,
        redirect: "manual"
      });
      const response = await env.ASSETS.fetch(assetRequest);
      return injectSiteLayout(response, url);
    }

    // Serve the News landing page explicitly before the remaining route handlers.
    // This bypasses clean-URL ambiguity with Static Assets configured as html_handling="none".
    if (url.hostname.toLowerCase() === "423.news" &&
        (url.pathname === "/news" || url.pathname === "/news/") &&
        (request.method === "GET" || request.method === "HEAD")) {
      const newsUrl = new URL("/news.html", url.origin);
      newsUrl.search = url.search;
      const newsResponse = await env.ASSETS.fetch(new Request(newsUrl.toString(), {
        method: request.method,
        headers: request.headers,
        redirect: "manual"
      }));
      const headers = new Headers(newsResponse.headers);
      headers.set("Cache-Control", "no-store");
      headers.set("X-423-Route", "news-explicit");
      return new Response(newsResponse.body, {
        status: newsResponse.status,
        statusText: newsResponse.statusText,
        headers
      });
    }

    // Claudia's Report: try the concrete HTML asset first, then the Pages
    // clean URL. Use manual redirect handling so canonicalization cannot loop.
    if (url.hostname.toLowerCase() === "423.news" &&
        (url.pathname === "/live-wire" || url.pathname === "/live-wire.html") &&
        request.method === "GET") {
      let response = null;
      for (const candidate of ["/live-wire.html", "/live-wire"]) {
        const assetUrl = new URL(candidate, url.origin);
        assetUrl.search = url.search;
        const assetRequest = new Request(assetUrl.toString(), {
          method: request.method,
          headers: request.headers,
          redirect: "manual"
        });
        response = await env.ASSETS.fetch(assetRequest);
        if (response.status >= 200 && response.status < 300) break;
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get("Location");
          if (location) {
            const target = new URL(location, assetUrl);
            if (target.origin === url.origin &&
                (target.pathname === "/live-wire" || target.pathname === "/live-wire.html")) {
              const targetRequest = new Request(target.toString(), {
                method: request.method,
                headers: request.headers,
                redirect: "manual"
              });
              const targetResponse = await env.ASSETS.fetch(targetRequest);
              if (targetResponse.status >= 200 && targetResponse.status < 300) {
                response = targetResponse;
                break;
              }
            }
          }
        }
      }
      return injectSiteLayout(response || new Response("Claudia's Report is temporarily unavailable.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
      }), url);
    }

    if (url.hostname.toLowerCase() === "423.news" && url.pathname === "/api/traffic/weather") {
      return handleTrafficWeatherAlerts(request);
    }
    if (url.hostname.toLowerCase() === "423.news" && url.pathname === "/api/traffic/flow") {
      return handleTomTomFlowSegment(request, env);
    }
    if (url.hostname.toLowerCase() === "423.news" && url.pathname.indexOf("/api/traffic/tiles/flow/") === 0) {
      return handleTomTomFlowTile(request, env);
    }

    // The root document is the homepage. Redirect the duplicate /index.html
    // entry point to the root while preserving query parameters.
    if (url.hostname.toLowerCase() === "423.news" && url.pathname === "/index.html") {
      url.pathname = "/";
      return new Response(null, {
        status: 301,
        headers: {
          Location: url.toString(),
          "Cache-Control": "public, max-age=3600"
        }
      });
    }

    // /report and /report.html serve the same report template. Consolidate the
    // legacy short route while preserving the report ID query string.
    if (url.hostname.toLowerCase() === "423.news" && url.pathname === "/report") {
      url.pathname = "/report.html";
      return new Response(null, {
        status: 301,
        headers: {
          Location: url.toString(),
          "Cache-Control": "public, max-age=3600"
        }
      });
    }

    /* Claudia is served on its own origin so the 423.news root PWA service
       worker and install scope cannot capture Claudia install flow. The
       custom domain claudia.423.news must point to this Worker in Cloudflare. */
    if (url.hostname === "claudia.423.news") {
      if (url.pathname === "/api/livekit-token") return livekitToken(request, env);

      // Accept legacy/in-app paths and send visitors to Claudia's standalone
      // origin root. Preserve tracking/query parameters during canonicalization.
      if (url.pathname === "/claudia" ||
          url.pathname === "/claudia/" ||
          url.pathname === "/claudia/index.html") {
        return new Response(null, {
          status: 301,
          headers: {
            Location: "https://claudia.423.news/" + url.search,
            "Cache-Control": "no-store"
          }
        });
      }

      const claudiaRootFiles = {
        "/": "/claudia/index.html",
        "/index.html": "/claudia/index.html",
        "/manifest.webmanifest": "/claudia/manifest.webmanifest",
        "/sw.js": "/claudia/sw.js",
        "/claudia-icon.svg": "/claudia/claudia-icon.svg",
        "/claudia-icon-192.png": "/claudia/claudia-icon-192.png",
        "/claudia-icon-512.png": "/claudia/claudia-icon-512.png"
      };
      const assetPath = claudiaRootFiles[url.pathname] || url.pathname;
      const assetUrl = new URL(assetPath + url.search, url.origin);
      const assetRequest = new Request(assetUrl.toString(), request);
      const response = await env.ASSETS.fetch(assetRequest);
      if (url.pathname === "/" || url.pathname === "/index.html") {
        const headers = new Headers(response.headers);
        headers.set("Cache-Control", "no-store");
        headers.set("X-Robots-Tag", "noindex, nofollow");
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }
      if (url.pathname === "/sw.js") {
        const headers = new Headers(response.headers);
        headers.set("Cache-Control", "no-cache");
        headers.set("Service-Worker-Allowed", "/");
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }
      return response;
    }

    if (url.pathname === "/story" || url.pathname === "/es/historia") {
      url.pathname += ".html";
      return new Response(null, {
        status: 301,
        headers: { Location: url.toString(), "Cache-Control": "public, max-age=3600" }
      });
    }
    if (url.hostname.toLowerCase() === "423.news" &&
        (url.pathname === "/story.html" || url.pathname === "/es/historia.html") &&
        request.method === "GET") {
      try {
        return await renderStoryRequest(request, env, url, url.pathname.indexOf("/es/") === 0);
      } catch (error) {
        console.error("Story server-render failed; serving client retry fallback", String(error && error.message || error));
        // Keep the article URL usable during an upstream database/SSR outage.
        // story-page.js retries transient Supabase failures in the browser.
        const fallbackPath = url.pathname.indexOf("/es/") === 0 ? "/es/historia.html" : "/story.html";
        const fallback = await env.ASSETS.fetch(new Request(new URL(fallbackPath, url.origin).toString(), {
          method: "GET",
          headers: request.headers
        }));
        const headers = new Headers(fallback.headers);
        headers.set("Cache-Control", "no-store");
        headers.set("X-Story-Render", "client-fallback");
        headers.set("X-Robots-Tag", "noindex, follow");
        return new Response(fallback.body, { status: fallback.status, statusText: fallback.statusText, headers });
      }
    }

    if (url.pathname.startsWith("/api/arcade/")) {
      return handleArcadeStripe(request, env, url.pathname);
    }
    if (url.pathname === "/api/hamilton-cad") return hamiltonCad(request);
    if (url.pathname === "/api/claudia/regional-cad-sources") {
      if (request.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405);
      const sources = await regionalCadSourceChecks();
      return jsonResponse({ ok: true, checked_at: new Date().toISOString(), sources,
        note: "Reachability checks are not CAD ingestion. Only sources with verified parsers may contribute incident records." });
    }
    if (url.pathname === "/api/claudia/public-incidents") return claudiaPublicIncidents(request);
    // Claudia source rack: public provider-listing health only; scanner audio is not transcribed here.
    if (url.pathname === "/api/claudia/scanner-status") return claudiaScannerStatus(request);
    if (url.pathname === "/api/tennessee-lottery") return handleTennesseeLottery(request);
    // Utility Watch live routes: aggregated electric outages, NWS alerts and Tennessee water boundaries.
    if (url.pathname === "/api/utility-watch/power") return handleUtilityPower(request);
    if (url.pathname === "/api/utility-watch/alerts") return handleUtilityAlerts(request);
    if (url.pathname === "/api/utility-watch/water-territories") return handleUtilityWaterTerritories(request);
    if (url.pathname === "/api/livekit-token") {
      return livekitToken(request, env);
    }

    // Cloudflare Assets with html_handling="none" does not map directory URLs
    // to index.html. Resolve the Arcade directory explicitly, preserving query params.
    if ((url.pathname === "/arcade" || url.pathname === "/arcade/") &&
        (request.method === "GET" || request.method === "HEAD")) {
      const arcadeUrl = new URL("/arcade/index.html", url.origin);
      arcadeUrl.search = url.search;
      const arcadeRequest = new Request(arcadeUrl.toString(), {
        method: request.method,
        headers: request.headers,
        redirect: "manual"
      });
      const response = await env.ASSETS.fetch(arcadeRequest);
      return injectClaudiaWidgets(injectSiteLayout(response, url), url);
    }

    // Canonical SEO routes for feature pages. Keep the existing .html assets available
    // while serving clean, crawlable URLs without redirects or query-string loss.
    const seoPageAssets = {
      "/news": "/news.html",
      "/events": "/events.html",
      "/areas": "/areas.html",
      "/community": "/community.html",
      "/alerts": "/alerts.html",
      "/horoscopes": "/horoscopes.html",
      "/outdoors": "/outdoors.html",
      "/perks": "/perks.html",
      "/es/perks": "/es/perks.html",
      "/utility-watch": "/utility-watch.html",
      "/es/outdoors": "/es/outdoors.html",
      "/tennessee-lottery": "/tennessee-lottery.html",
      "/es/loteria-tennessee": "/es/loteria-tennessee.html",
      "/arcade/games/chess": "/arcade/games/chess.html",
      "/arcade/games/chess-masterclass": "/arcade/games/chess-masterclass.html"
    };
    const seoAssetPath = seoPageAssets[url.pathname];
    if (seoAssetPath && (request.method === "GET" || request.method === "HEAD")) {
      const seoAssetUrl = new URL(seoAssetPath, url.origin);
      seoAssetUrl.search = url.search;
      const seoAssetRequest = new Request(seoAssetUrl.toString(), {
        method: request.method,
        headers: request.headers,
        redirect: "manual"
      });
      const seoResponse = await env.ASSETS.fetch(seoAssetRequest);
      return injectClaudiaWidgets(injectSiteLayout(seoResponse, url), url);
    }

    if (url.pathname === "/claudia-review.html") {
      return new Response("Not Found", { status: 404 });
    }
    // With assets.html_handling set to "none", resolve the site root explicitly.
    // The installed PWA starts at /?source=pwa; forwarding / to /index.html
    // keeps that query string while ensuring the homepage asset is served.
    if (url.hostname.toLowerCase() === "423.news" && url.pathname === "/" &&
        (request.method === "GET" || request.method === "HEAD")) {
      const homepageUrl = new URL("/index.html", url.origin);
      homepageUrl.search = url.search;
      const homepageRequest = new Request(homepageUrl.toString(), {
        method: request.method,
        headers: request.headers,
        redirect: "manual"
      });
      const response = await env.ASSETS.fetch(homepageRequest);
      return injectClaudiaWidgets(injectSiteLayout(response, url), url);
    }

    if (url.pathname !== "/sitemap.xml" || request.method !== "GET") {
      const response = await env.ASSETS.fetch(request);
      return injectClaudiaWidgets(injectSiteLayout(response, url), url);
    }

    const cacheKey = new Request(SITE_ORIGIN + "/sitemap.xml", { method: "GET" });
    const cache = caches.default;
    const cached = await cache.match(cacheKey);
    if (cached) return cached;

    const staticResponse = await env.ASSETS.fetch(new Request(SITE_ORIGIN + "/sitemap.xml"));
    if (!staticResponse.ok) return staticResponse;

    const staticXml = await staticResponse.text();
    try {
      const sitemap = await buildSitemap(staticXml, env);
      const response = new Response(sitemap.xml, {
        status: 200,
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=300, s-maxage=900",
          "X-Sitemap-Story-Count": String(sitemap.storyCount),
          "X-Sitemap-Source": "published-editorial-stories",
          "X-Content-Type-Options": "nosniff"
        }
      });
      await cache.put(cacheKey, response.clone());
      return response;
    } catch (error) {
      // Do not return a partial sitemap as a successful response. Let crawlers retry;
      // a previously cached complete sitemap is served before this generation path.
      console.error("Dynamic sitemap generation failed", String(error && error.message || error));
      return new Response("Sitemap temporarily unavailable. Please retry.", {
        status: 503,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          "Retry-After": "300",
          "X-Sitemap-Story-Feed": "temporarily-unavailable",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }
  }
};