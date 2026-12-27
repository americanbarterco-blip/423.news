#!/usr/bin/env python3
"""Claudia Green public-source lead discovery. RSS/Atom + public HTML, dedupe, no auto-publishing."""
from __future__ import annotations
import concurrent.futures, hashlib, json, os, re, sys, time
import urllib.parse, urllib.request, urllib.error, urllib.robotparser, ipaddress, socket
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree as ET

CONFIG = Path(__file__).resolve().parent / "claudia_sources.json"
UA = "423.news-Claudia-Discovery/1.0 (+https://423.news/)"
MAX_BYTES = 2_000_000
TIMEOUT = 12
MAX_HTML_LINKS_PER_SOURCE = 30
MAX_FEED_ITEMS_PER_SOURCE = 60
MAX_TOTAL_LEADS = 250
INGEST_BATCH_SIZE = 100
_ROBOTS_CACHE = {}

def stamp(): return datetime.now(timezone.utc).isoformat(timespec="seconds")
def fingerprint(url):
    return hashlib.sha256(url.strip().encode("utf-8")).hexdigest()

def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/rss+xml,application/atom+xml,application/xml;q=0.9,*/*;q=0.5"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
        ctype = res.headers.get("Content-Type","")
        data = res.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES: raise ValueError("response exceeds 2 MB limit")
        return data.decode("utf-8", "replace"), ctype

def public_https_url(url):
    """Reject credential-bearing, non-HTTPS, loopback, and private-network targets."""
    try:
        parsed=urllib.parse.urlsplit(str(url or ""))
        if parsed.scheme!="https" or not parsed.hostname or parsed.username or parsed.password:return False
        host=parsed.hostname.rstrip(".")
        try:
            addresses=[ipaddress.ip_address(host)]
        except ValueError:
            addresses=[ipaddress.ip_address(item[4][0]) for item in socket.getaddrinfo(host,parsed.port or 443,type=socket.SOCK_STREAM)]
        return bool(addresses) and all(address.is_global for address in addresses)
    except (OSError,ValueError):
        return False

class _SafeHttpsRedirectHandler(urllib.request.HTTPRedirectHandler):
    def __init__(self, check_robots=False):
        super().__init__()
        self.check_robots=check_robots

    def redirect_request(self,request,response,code,message,headers,new_url):
        if not public_https_url(new_url) or (self.check_robots and not robots_allowed(new_url)):
            raise urllib.error.HTTPError(new_url,code,"Unsafe or disallowed source redirect",headers,None)
        return super().redirect_request(request,response,code,message,headers,new_url)

def robots_allowed(url):
    """Honor the source host's robots policy; access failures fail closed."""
    parsed=urllib.parse.urlsplit(url)
    if not public_https_url(url) or not parsed.netloc:return False
    origin=parsed.scheme+"://"+parsed.netloc
    if origin not in _ROBOTS_CACHE:
        robots_url=origin+"/robots.txt"
        request=urllib.request.Request(robots_url,headers={"User-Agent":UA,"Accept":"text/plain"})
        try:
            opener=urllib.request.build_opener(_SafeHttpsRedirectHandler())
            with opener.open(request,timeout=TIMEOUT) as response:
                body=response.read(512_001)
                if len(body)>512_000:raise ValueError("robots.txt exceeds 512 KB limit")
                parser=urllib.robotparser.RobotFileParser(robots_url)
                parser.parse(body.decode("utf-8","replace").splitlines())
                _ROBOTS_CACHE[origin]=parser
        except urllib.error.HTTPError as exc:
            if exc.code in (404,410):
                parser=urllib.robotparser.RobotFileParser(robots_url)
                parser.parse([])
                _ROBOTS_CACHE[origin]=parser
            elif exc.code in (401,403):
                _ROBOTS_CACHE[origin]=False
            else:
                raise
    parser=_ROBOTS_CACHE[origin]
    return bool(parser and parser.can_fetch(UA,url))

class FeatureImageMeta(HTMLParser):
    """Extract publisher image candidates, preferring canonical/high-resolution originals."""
    def __init__(self):
        super().__init__(); self.images=[]; self.jsonld=[]; self._in_jsonld=False
    def handle_starttag(self, tag, attrs):
        values={str(k).lower():str(v) for k,v in attrs if k and v}
        if tag.lower()=="meta":
            key=(values.get("property") or values.get("name") or "").lower()
            if key in ("og:image","og:image:url","og:image:secure_url","twitter:image","twitter:image:src"):
                value=values.get("content","").strip()
                if value: self.images.append((1,value))
        elif tag.lower()=="link":
            rel=values.get("rel","").lower()
            if "image_src" in rel:
                value=values.get("href","").strip()
                if value: self.images.append((2,value))
        elif tag.lower()=="img":
            src=values.get("data-src") or values.get("data-lazy-src") or values.get("src") or ""
            src=src.strip()
            if src: self.images.append((3,src))
            srcset=values.get("data-srcset") or values.get("srcset") or ""
            for part in srcset.split(","):
                candidate=part.strip().split()
                if candidate:
                    # Prefer the largest declared width/density candidate.
                    score=0
                    if len(candidate)>1:
                        descriptor=candidate[1].lower()
                        try: score=int(descriptor[:-1]) if descriptor.endswith("w") else int(float(descriptor[:-1])*1000)
                        except Exception: score=0
                    self.images.append((-1-score/100000 if score >= 1000 else 1.5-score/100000,candidate[0]))
        elif tag.lower()=="script" and values.get("type","").lower().split(";")[0]=="application/ld+json":
            self._in_jsonld=True
    def handle_endtag(self,tag):
        if tag.lower()=="script": self._in_jsonld=False
    def handle_data(self,data):
        if self._in_jsonld and data.strip(): self.jsonld.append(data)

# Site logos, page banners and staff headshots are never a story's picture.
_NOT_STORY_ART = re.compile(r"/tncms/custom/image/|/tncms/avatars/|/images/header/", re.I)

def _jsonld_images(value):
    found=[]
    if isinstance(value,str):
        if value.startswith(("http://","https://","/")): found.append(value)
    elif isinstance(value,list):
        for item in value: found.extend(_jsonld_images(item))
    elif isinstance(value,dict):
        types=value.get("@type",[])
        if isinstance(types,str):types=[types]
        if any(str(item).lower()=="imageobject" for item in types):
            for key in ("url","contentUrl","thumbnailUrl"):
                item=value.get(key)
                if isinstance(item,str):found.append(item)
                elif isinstance(item,dict) and isinstance(item.get("@id"),str):found.append(item["@id"])
        for key,item in value.items():
            if key.lower() in ("author","creator","publisher","logo"): continue
            if key.lower()=="image": found.extend(_jsonld_images(item))
            elif isinstance(item,(dict,list)): found.extend(_jsonld_images(item))
    return found

def parse_feature_image(html, article_url):
    parser=FeatureImageMeta(); parser.feed(html)
    candidates=list(parser.images)
    for block in parser.jsonld:
        try:
            candidates.extend((1.25,value) for value in _jsonld_images(json.loads(block)))
        except Exception:
            continue
    for _,candidate in sorted(candidates,key=lambda item:item[0]):
        resolved=urllib.parse.urljoin(article_url,candidate)
        if _NOT_STORY_ART.search(resolved): continue
        parsed=urllib.parse.urlsplit(resolved)
        if parsed.scheme in ("http","https") and parsed.netloc:
            if (parsed.hostname or "").lower() not in ("news.google.com","google.com") or "/rss/articles/" not in parsed.path:
                return resolved
    return None

def _image_object_details(value, article_url, image_url):
    """Read rights and credit only from structured metadata for the matching image."""
    if isinstance(value,list):
        for item in value:
            found=_image_object_details(item,article_url,image_url)
            if found:return found
    elif isinstance(value,dict):
        types=value.get("@type",[])
        if isinstance(types,str):types=[types]
        if any(str(item).lower()=="imageobject" for item in types):
            urls=[]
            for key in ("url","contentUrl","thumbnailUrl"):
                item=value.get(key)
                if isinstance(item,str):urls.append(item)
                elif isinstance(item,dict) and isinstance(item.get("@id"),str):urls.append(item["@id"])
            resolved={urllib.parse.urljoin(article_url,item) for item in urls}
            if image_url in resolved:
                license_value=value.get("license")
                if isinstance(license_value,dict):
                    license_value=license_value.get("url") or license_value.get("@id") or license_value.get("name")
                creator=value.get("creator") or value.get("author") or value.get("byArtist")
                if isinstance(creator,dict):creator=creator.get("name")
                elif isinstance(creator,list):
                    creator=", ".join(str(item.get("name") if isinstance(item,dict) else item) for item in creator)
                return {
                    "license":str(license_value or "").strip(),
                    "credit":str(value.get("creditText") or value.get("copyrightNotice") or creator or "").strip(),
                    "alt_text":str(value.get("caption") or value.get("description") or value.get("name") or "").strip()
                }
        for item in value.values():
            if isinstance(item,(dict,list)):
                found=_image_object_details(item,article_url,image_url)
                if found:return found
    return None

def parse_feature_image_details(html, article_url):
    """Return a publisher-declared image and image-specific license/credit metadata."""
    parser=FeatureImageMeta(); parser.feed(html)
    candidates=list(parser.images)
    for block in parser.jsonld:
        try:
            candidates.extend((1.25,value) for value in _jsonld_images(json.loads(block)))
        except Exception:
            continue
    image_url=None
    for _,candidate in sorted(candidates,key=lambda item:item[0]):
        resolved=urllib.parse.urljoin(article_url,candidate)
        if _NOT_STORY_ART.search(resolved): continue
        parsed=urllib.parse.urlsplit(resolved)
        if parsed.scheme in ("http","https") and parsed.netloc:
            if (parsed.hostname or "").lower() not in ("news.google.com","google.com") or "/rss/articles/" not in parsed.path:
                image_url=resolved
                break
    if not image_url:return None
    details={}
    for block in parser.jsonld:
        try:
            details=_image_object_details(json.loads(block),article_url,image_url) or {}
        except Exception:
            continue
        if details:break
    return {"image_url":image_url,**details}

def fetch_feature_image(article_url):
    """Extract the publisher's actual declared image URL; writer validates the binary before use."""
    try:
        html,_=fetch(article_url)
        return parse_feature_image(html,article_url)
    except Exception as exc:
        print(f"Feature-image lookup skipped for {article_url}: {type(exc).__name__}: {str(exc)[:120]}",file=sys.stderr)
        return None

def fetch_feature_image_details(article_url):
    """Fetch a public article page and retain image-specific rights and credit metadata."""
    if not robots_allowed(article_url):
        raise PermissionError("robots.txt disallows image metadata retrieval")
    request=urllib.request.Request(article_url,headers={"User-Agent":UA,"Accept":"text/html,application/xhtml+xml"})
    opener=urllib.request.build_opener(_SafeHttpsRedirectHandler(check_robots=True))
    with opener.open(request,timeout=TIMEOUT) as response:
        body=response.read(MAX_BYTES+1)
        if len(body)>MAX_BYTES:raise ValueError("response exceeds 2 MB limit")
        html=body.decode("utf-8","replace")
        final_url=response.geturl()
    return parse_feature_image_details(html,final_url)

def local_name(tag): return tag.rsplit("}",1)[-1].lower()
def parse_feed(xml, source):
    root = ET.fromstring(xml)
    rows=[]
    for node in root.iter():
        if local_name(node.tag) not in {"item","entry"}: continue
        vals={}; image_candidates=[]
        for child in node:
            name=local_name(child.tag)
            attrs=child.attrib or {}
            if name in {"enclosure","content","thumbnail"}:
                candidate=attrs.get("url") or attrs.get("href") or ""
                mime=(attrs.get("type") or "").lower()
                medium=(attrs.get("medium") or "").lower()
                if candidate and (medium=="image" or mime.startswith("image/") or name=="thumbnail"):
                    image_candidates.append(candidate)
            if name=="link":
                rel=(attrs.get("rel") or "").lower()
                mime=(attrs.get("type") or "").lower()
                href=attrs.get("href") or ""
                if href and rel=="enclosure" and mime.startswith("image/"):
                    image_candidates.append(href)
                elif href and rel not in ("enclosure","self"):
                    vals.setdefault("link",href)
                elif href and not rel:
                    vals.setdefault("link",href)
                elif not href and child.text and child.text.strip():
                    vals.setdefault("link",child.text.strip())
            if name in {"title","description","summary","content","pubdate","published","updated","guid","id"} and child.text:
                vals.setdefault(name,child.text.strip())
        # Media RSS publishers sometimes nest media:content inside media:group.
        # Walk the full item subtree so those original image enclosures are not lost.
        for media_node in node.iter():
            if media_node is node:continue
            media_name=local_name(media_node.tag)
            if media_name not in {"enclosure","content","thumbnail"}:continue
            media_attrs=media_node.attrib or {}
            candidate=media_attrs.get("url") or media_attrs.get("href") or ""
            mime=(media_attrs.get("type") or "").lower()
            medium=(media_attrs.get("medium") or "").lower()
            path=urllib.parse.urlsplit(candidate).path.lower() if candidate else ""
            looks_like_image=bool(re.search(r"\.(?:jpe?g|png|webp|gif|avif)(?:$|/)",path))
            if candidate and (medium=="image" or mime.startswith("image/") or media_name=="thumbnail" or looks_like_image):
                image_candidates.append(candidate)
        image_candidates=list(dict.fromkeys(image_candidates))
        title=vals.get("title","").strip()
        link=vals.get("link") or vals.get("guid") or vals.get("id")
        if link and link.startswith("http") and title:
            raw_summary=vals.get("summary") or vals.get("description") or vals.get("content") or ""
            if not image_candidates:
                match=re.search(r"<img[^>]+(?:src|data-src)=[\"']([^\"']+)",raw_summary,re.I)
                if match:image_candidates.append(match.group(1))
            image_url=""
            for candidate in image_candidates:
                resolved=urllib.parse.urljoin(link,candidate.strip())
                parsed=urllib.parse.urlsplit(resolved)
                if parsed.scheme in ("http","https") and parsed.netloc:
                    image_url=resolved;break
            summary=re.sub(r"<[^>]+>"," ",raw_summary)
            lead={"title":title[:300],"url":link,"summary":" ".join(summary.split())[:1600],"published":vals.get("published") or vals.get("updated") or vals.get("pubdate"),"source_name":source["name"],"source_url":source["url"],"source_type":source.get("type","feed")}
            if image_url: lead["notes"]="CLAUDIA_SOURCE_IMAGE_URL:"+image_url+"\nCLAUDIA_SOURCE_IMAGE_KIND:feed-preview"
            rows.append(lead)
    return rows[:MAX_FEED_ITEMS_PER_SOURCE]

class Links(HTMLParser):
    def __init__(self): super().__init__(); self.items=[]; self.href=None; self.text=[]
    def handle_starttag(self,tag,attrs):
        if tag.lower()=="a":
            self.href=dict(attrs).get("href"); self.text=[]
    def handle_data(self,data):
        if self.href is not None: self.text.append(data)
    def handle_endtag(self,tag):
        if tag.lower()=="a" and self.href is not None:
            title=" ".join("".join(self.text).split())
            self.items.append((self.href,title)); self.href=None; self.text=[]


GENERIC_TITLES = {
    "home", "news", "breaking news", "latest news", "local news",
    "our district", "about us", "board information", "board policies",
    "school websites", "department directory", "contact us", "events",
    "calendar", "video archive", "public documents", "local obituaries",
    "submit an obituary", "legal notices", "student scene", "chattanooga podcasts",
    "podcasts", "sports", "weather", "traffic", "classifieds",
}
GENERIC_PATH_SEGMENTS = {
    "about", "contact", "events", "calendar", "schools",
    "department-directory", "board-policies", "video-archive",
    "public-documents", "breaking-news", "obituaries",
    "legal-notices", "student-scene", "podcasts", "category",
    "tag", "author", "search", "page", "feed",
}

def _host_key(host):
    return (host or "").lower().removeprefix("www.")

def is_article_candidate(url, title, base_url):
    parsed=urllib.parse.urlsplit(url);base=urllib.parse.urlsplit(base_url)
    if parsed.scheme!="https" or not parsed.hostname or _host_key(parsed.hostname)!=_host_key(base.hostname):return False
    path=urllib.parse.unquote(parsed.path or "/").lower().rstrip("/")
    segments=[part for part in path.split("/") if part]
    if not segments or any(part in GENERIC_PATH_SEGMENTS for part in segments):return False
    if any(key in urllib.parse.parse_qs(parsed.query) for key in ("page","paged","s","search","tag","category")):return False
    normalized=" ".join(re.findall(r"[a-z0-9]+",(title or "").lower()))
    if len(normalized)<20 or normalized in GENERIC_TITLES:return False
    slug=segments[-1];slug_words=re.findall(r"[a-z0-9]+",slug)
    has_date=bool(re.search(r"/20\d{2}/(?:0?[1-9]|1[0-2])(?:/(?:0?[1-9]|[12]\d|3[01]))?",path))
    article_slug=len(slug)>=18 and len(slug_words)>=3
    nested_story=len(segments)>=2 and len(slug)>=14 and len(slug_words)>=2
    return has_date or article_slug or nested_story

def parse_html(html, source):
    p=Links(); p.feed(html); base=source["url"]; rows=[]
    for href,title in p.items:
        url=urllib.parse.urljoin(base,href)
        if url.split("#")[0].rstrip("/") == base.split("#")[0].rstrip("/"): continue
        if not is_article_candidate(url,title,base): continue
        rows.append({"title":title[:300],"url":url,"summary":"","published":None,"source_name":source["name"],"source_url":base,"source_type":source.get("type","web")})
    return rows[:MAX_HTML_LINKS_PER_SOURCE]

def discover_source(source):
    """Fetch and parse one configured publisher independently."""
    body,ctype=fetch(source["url"])
    if source.get("type")=="feed" or "xml" in ctype or body.lstrip().startswith("<?xml") or "<rss" in body[:1000].lower() or "<feed" in body[:1000].lower():
        found=parse_feed(body,source)
    else:
        found=parse_html(body,source)
    for lead in found:
        lead["edition"] = str(source.get("edition") or "423").lower()
    return found, source.get("type")

def discover(config):
    leads=[]; errors=[]; feature_candidates=[]
    enabled=[source for source in config.get("sources",[]) if source.get("enabled",True)]
    # Forty-seven sequential 12-second publisher requests can exceed the entire
    # workflow window. Fetch sources concurrently, while keeping a modest cap.
    workers=max(1,min(10,int(config.get("discovery_workers",8))))
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futures={pool.submit(discover_source,source):source for source in enabled}
        for future in concurrent.futures.as_completed(futures):
            source=futures[future]
            try:
                found,source_type=future.result()
                leads.extend(found)
                if source_type=="feed":
                    feature_candidates.extend(lead for lead in found
                        if "CLAUDIA_SOURCE_IMAGE_URL:" not in str(lead.get("notes") or ""))
            except Exception as e:
                errors.append({"source":source.get("name","unknown"),"error":type(e).__name__+": "+str(e)[:180]})
    # RSS thumbnails take priority. Inspect only a bounded set of article pages
    # without thumbnails, concurrently, so image enrichment cannot stall discovery.
    feature_candidates=feature_candidates[:12]
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        image_futures={pool.submit(fetch_feature_image,lead["url"]):lead for lead in feature_candidates}
        for future in concurrent.futures.as_completed(image_futures):
            lead=image_futures[future]
            try:
                image=future.result()
                if image:
                    lead["notes"]="CLAUDIA_SOURCE_IMAGE_URL:"+image+"\\nCLAUDIA_SOURCE_IMAGE_KIND:article-feature"
            except Exception as e:
                errors.append({"source":"feature-image:"+str(lead.get("source_name","unknown")),"error":type(e).__name__+": "+str(e)[:180]})
    dedup={}
    for lead in leads:
        lead["fingerprint"]=fingerprint(lead["url"])
        dedup.setdefault(lead["fingerprint"],lead)
    def date_key(lead):
        raw=str(lead.get("published") or "").strip()
        if not raw:return (0,0)
        try:dt=parsedate_to_datetime(raw)
        except Exception:
            try:dt=datetime.fromisoformat(raw.replace("Z","+00:00"))
            except Exception:return (0,0)
        if dt.tzinfo is None:dt=dt.replace(tzinfo=timezone.utc)
        return (1,dt.timestamp())
    ordered=sorted(dedup.values(),key=date_key,reverse=True)[:MAX_TOTAL_LEADS]
    return {"generated_at":stamp(),"sources_checked":sum(bool(s.get("enabled",True)) for s in config.get("sources",[])),"lead_count":len(ordered),"leads":ordered,"errors":errors}

def table_for_edition(edition):
    slug=str(edition or "423").lower()
    if slug=="423": return "claudia_story_leads"
    if not re.fullmatch(r"[a-z0-9_]{2,32}",slug):
        raise ValueError("invalid discovery edition")
    return "claudia_"+slug+"_story_leads"

INGEST_COLUMNS = (
    "fingerprint", "title", "url", "summary", "published",
    "source_name", "source_url", "source_type", "status", "notes",
)

def normalize_lead_record(lead):
    """Send identical column sets for every row in a PostgREST bulk insert."""
    url=str(lead.get("url") or "").strip()
    title=str(lead.get("title") or "").strip()
    return {
        "fingerprint":str(lead.get("fingerprint") or fingerprint(url)),
        "title":title,
        "url":url,
        "summary":str(lead.get("summary") or ""),
        "published":lead.get("published") or None,
        "source_name":str(lead.get("source_name") or "Unknown source"),
        "source_url":str(lead.get("source_url") or url),
        "source_type":str(lead.get("source_type") or "feed"),
        "status":str(lead.get("status") or "new"),
        "notes":str(lead.get("notes") or ""),
    }
def ingest(payload):
    url=os.environ.get("SUPABASE_URL","").rstrip("/")
    key=os.environ.get("SUPABASE_SERVICE_ROLE_KEY","").strip()
    if not url or not key: raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for database ingestion")
    headers={"apikey":key,"Authorization":"Bearer "+key,"Content-Type":"application/json","Prefer":"resolution=ignore-duplicates,return=minimal"}
    grouped={}
    for lead in payload["leads"]:
        table=table_for_edition(lead.get("edition"))
        grouped.setdefault(table,[]).append(normalize_lead_record(lead))
    accepted=0;failed=0
    for table,records in grouped.items():
        endpoint=url+"/rest/v1/"+table+"?on_conflict=fingerprint"
        for offset in range(0,len(records),INGEST_BATCH_SIZE):
            chunk=records[offset:offset+INGEST_BATCH_SIZE]
            req=urllib.request.Request(endpoint,data=json.dumps(chunk).encode(),headers=headers,method="POST")
            try:
                with urllib.request.urlopen(req,timeout=30) as res:
                    if res.status in (200,201,204):accepted+=len(chunk)
            except urllib.error.HTTPError as exc:
                failed+=len(chunk)
                try:detail=exc.read().decode("utf-8","replace")[:500]
                except Exception:detail="(error body unavailable)"
                print(f"Supabase batch ingest failed for {table} rows {offset}-{offset+len(chunk)}: HTTP {exc.code}: {detail}",file=sys.stderr)
            except Exception as exc:
                failed+=len(chunk)
                print(f"Supabase batch ingest failed for {table} rows {offset}-{offset+len(chunk)}: {type(exc).__name__}: {str(exc)[:300]}",file=sys.stderr)
    print(f"Database ingestion: {accepted} accepted/processed, {failed} failed records across {len(grouped)} edition tables.")
    return accepted

def main():
    cfg=json.loads(CONFIG.read_text())
    payload=discover(cfg)
    out=Path(os.environ.get("CLAUDIA_DISCOVERY_OUT","claudia-discovery.json"))
    out.write_text(json.dumps(payload,indent=2,ensure_ascii=False)+"\n")
    print(f"Discovered {payload['lead_count']} unique public leads from {payload['sources_checked']} sources. Errors: {len(payload['errors'])}.")
    if os.environ.get("CLAUDIA_DISCOVERY_INGEST","false").lower()=="true":
        count=ingest(payload); print(f"Database ingest completed: {count} accepted response(s).")
    if payload["errors"]: print(json.dumps(payload["errors"],indent=2))
if __name__=="__main__": main()
