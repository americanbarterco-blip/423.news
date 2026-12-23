#!/usr/bin/env python3
"""Get the REAL article behind a lead, so the writer has facts and the image step has a publisher page.

Two jobs:
  1. resolve_google_news_url(): Google News RSS links (news.google.com/rss/articles/...) point at Google, not the
     publisher. Without the publisher URL the pipeline can neither read the article nor find its original photo.
  2. fetch_article(): download the publisher page politely (public HTTPS only, robots.txt honored, no paywall
     bypass) and extract readable paragraphs, the lead image, title and publish time.

Everything here is stdlib only and fails soft: a problem returns None / an empty result, never an exception that
could stop the writer batch.
"""
from __future__ import annotations
import base64, json, re, urllib.error, urllib.parse, urllib.request
from html.parser import HTMLParser

try:
    from claudia_discovery import public_https_url, robots_allowed, _SafeHttpsRedirectHandler
except ModuleNotFoundError:
    from scripts.claudia_discovery import public_https_url, robots_allowed, _SafeHttpsRedirectHandler

UA = "Mozilla/5.0 (compatible; 423.news-Claudia/1.0; +https://423.news/)"
TIMEOUT = 20
MAX_BYTES = 2_500_000
MIN_ARTICLE_CHARS = 500          # below this we call the text "thin" (paywall, JS shell, video page, stub)
MAX_ARTICLE_CHARS = 9000         # what we hand to the writer
GOOGLE_HOSTS = ("news.google.com",)

_BOILERPLATE = re.compile(
    r"(subscribe|sign up|newsletter|cookie|privacy policy|terms of (use|service)|all rights reserved|"
    r"advertisement|follow us on|download our app|click here to|read more:|related:|copyright ©|"
    r"your browser|enable javascript|create an account|already a (member|subscriber))", re.I)


# ---------------------------------------------------------------- Google News link resolution
def google_article_id(url):
    """Return the opaque article id from a news.google.com article URL, or None."""
    try:
        parsed = urllib.parse.urlsplit(str(url or "").strip())
    except ValueError:
        return None
    if (parsed.hostname or "").lower() not in GOOGLE_HOSTS:
        return None
    match = re.search(r"/(?:rss/)?(?:read/|articles/)([A-Za-z0-9_\-]+)", parsed.path)
    return match.group(1) if match else None


def _legacy_decode(article_id):
    """Older Google News ids are base64 with the publisher URL embedded in plain text."""
    try:
        raw = base64.urlsafe_b64decode(article_id + "=" * (-len(article_id) % 4))
    except Exception:
        return None
    text = raw.decode("latin-1", "ignore")
    match = re.search(r"https?://[\x21-\x7e]+", text)
    if not match:
        return None
    candidate = re.split(r"[\x00-\x20\x7f-\xff]", match.group(0))[0]
    # the id carries a trailing length/marker byte or two; trim anything that is not URL-safe
    candidate = re.sub(r"[^A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+$", "", candidate)
    return candidate if candidate.startswith("https://") and "google." not in urllib.parse.urlsplit(candidate).netloc else None


def _http(url, data=None, headers=None):
    request = urllib.request.Request(url, data=data, headers=dict({"User-Agent": UA}, **(headers or {})))
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return response.read(MAX_BYTES + 1).decode("utf-8", "replace")


def _batchexecute_decode(article_id):
    """Newer ids (AU_yqL...) must be exchanged through Google's own web endpoint, the same call the
    news.google.com page makes when a reader clicks the story. Returns the publisher URL or None."""
    page_url = "https://news.google.com/rss/articles/" + urllib.parse.quote(article_id, safe="")
    html_text = _http(page_url)
    sig = re.search(r'data-n-a-sg="([^"]+)"', html_text)
    ts = re.search(r'data-n-a-ts="([^"]+)"', html_text)
    if not sig or not ts:
        return None
    inner = json.dumps([
        "garturlreq",
        [["X", "X", ["X", "X"], None, None, 1, 1, "US:en", None, 1, None, None, None, None, None, 0, 1],
         "X", "X", 1, [1, 1, 1], 1, 1, None, 0, 0, None, 0],
        article_id, int(ts.group(1)), sig.group(1)], separators=(",", ":"))
    outer = json.dumps([[["Fbv4je", inner, None, "generic"]]], separators=(",", ":"))
    body = urllib.parse.urlencode({"f.req": outer}).encode()
    reply = _http("https://news.google.com/_/DotsSplashUi/data/batchexecute", body,
                  {"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"})
    chunk = reply.split("\n\n", 1)[-1]
    rows = json.loads(chunk)
    payload = json.loads(rows[0][2])
    candidate = str(payload[1])
    return candidate if candidate.startswith("https://") else None


def resolve_google_news_url(url):
    """Publisher URL for a Google News article link, or None when it cannot be resolved."""
    article_id = google_article_id(url)
    if not article_id:
        return None
    for attempt in (_legacy_decode, _batchexecute_decode):
        try:
            candidate = attempt(article_id)
        except Exception:
            candidate = None
        if candidate and public_https_url(candidate):
            return candidate
    return None


# ---------------------------------------------------------------- article extraction
class _Article(HTMLParser):
    SKIP = {"script", "style", "noscript", "nav", "footer", "aside", "form", "header", "figure", "figcaption",
            "button", "svg", "iframe", "select", "template"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta = {}
        self.title = ""
        self._in_title = False
        self._skip = 0
        self._article_depth = 0
        self._p = None
        self.in_article = []   # paragraphs inside <article>/<main>
        self.anywhere = []     # every paragraph
        self._jsonld = None
        self.jsonld = []

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "meta":
            key = (a.get("property") or a.get("name") or "").lower()
            if key and a.get("content") and key not in self.meta:
                self.meta[key] = a["content"].strip()
        elif tag == "title":
            self._in_title = True
        elif tag == "script" and "ld+json" in a.get("type", "").lower():
            self._jsonld = []
        if tag in ("article", "main"):
            self._article_depth += 1
        if tag in self.SKIP:
            self._skip += 1
        if tag == "p" and not self._skip:
            self._p = []

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        if tag == "script" and self._jsonld is not None:
            self.jsonld.append("".join(self._jsonld))
            self._jsonld = None
        if tag in self.SKIP and self._skip:
            self._skip -= 1
        if tag in ("article", "main") and self._article_depth:
            self._article_depth -= 1
        if tag == "p" and self._p is not None:
            text = " ".join("".join(self._p).split())
            self._p = None
            if text:
                self.anywhere.append(text)
                if self._article_depth:
                    self.in_article.append(text)

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if self._jsonld is not None:
            self._jsonld.append(data)
        if self._p is not None and not self._skip:
            self._p.append(data)


def _clean(paragraphs):
    seen, out = set(), []
    for p in paragraphs:
        if len(p) < 45 or _BOILERPLATE.search(p):
            continue
        key = p.lower()[:80]
        if key in seen:
            continue
        seen.add(key)
        out.append(p)
    return out


def _jsonld_body(blocks):
    """articleBody / headline / datePublished from schema.org NewsArticle markup."""
    def walk(node):
        if isinstance(node, list):
            for item in node:
                yield from walk(item)
        elif isinstance(node, dict):
            yield node
            for value in node.values():
                if isinstance(value, (list, dict)):
                    yield from walk(value)
    found = {}
    for block in blocks:
        try:
            data = json.loads(block)
        except ValueError:
            continue
        for node in walk(data):
            body = node.get("articleBody")
            if isinstance(body, str) and len(body) > len(found.get("body", "")):
                found["body"] = " ".join(body.split())
            for field, name in (("datePublished", "published"), ("headline", "headline")):
                if isinstance(node.get(field), str) and name not in found:
                    found[name] = node[field]
    return found


def parse_article_html(html_text, page_url):
    parser = _Article()
    try:
        parser.feed(html_text)
    except Exception:
        pass
    ld = _jsonld_body(parser.jsonld)
    paragraphs = _clean(parser.in_article)
    if sum(map(len, paragraphs)) < MIN_ARTICLE_CHARS:
        paragraphs = _clean(parser.anywhere)
    text = "\n\n".join(paragraphs)
    if len(ld.get("body", "")) > len(text):
        text = ld["body"]
    image = parser.meta.get("og:image") or parser.meta.get("twitter:image") or ""
    return {
        "url": page_url,
        "title": (parser.meta.get("og:title") or ld.get("headline") or parser.title or "").strip()[:300],
        "text": text[:MAX_ARTICLE_CHARS],
        "image_url": urllib.parse.urljoin(page_url, image) if image else "",
        "published": parser.meta.get("article:published_time") or ld.get("published") or "",
        "thin": len(text) < MIN_ARTICLE_CHARS,
    }


def fetch_article(url, check_robots=True):
    """Download and extract the publisher article. Returns a dict (see parse_article_html) or None.

    None means "could not read it" (blocked, robots, network); a dict with thin=True means "reached the page but
    it holds little text" (paywall, video-only, JS shell)."""
    if not public_https_url(url):
        return None
    if check_robots and not robots_allowed(url):
        return None
    opener = urllib.request.build_opener(_SafeHttpsRedirectHandler(check_robots=check_robots))
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5"})
    try:
        with opener.open(request, timeout=TIMEOUT) as response:
            final_url = response.geturl()
            ctype = response.headers.get("Content-Type", "")
            if "html" not in ctype.lower() and "xml" not in ctype.lower():
                return None
            raw = response.read(MAX_BYTES + 1)
    except (urllib.error.URLError, OSError, ValueError):
        return None
    if len(raw) > MAX_BYTES:
        return None
    return parse_article_html(raw.decode("utf-8", "replace"), final_url)


def resolve_source_page(lead, evidence=()):
    """Best publisher URL for a lead: its own URL, or the resolved Google News target, or a non-Google
    evidence URL. Returns "" when there is none."""
    candidates = [str(lead.get("url") or "").strip()] + [str(item.get("url") or "").strip() for item in evidence]
    for candidate in candidates:
        if not candidate:
            continue
        if google_article_id(candidate):
            resolved = resolve_google_news_url(candidate)
            if resolved:
                return resolved
            continue
        if urllib.parse.urlsplit(candidate).netloc and "news.google.com" not in candidate:
            return candidate
    return ""
