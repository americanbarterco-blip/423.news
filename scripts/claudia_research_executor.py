#!/usr/bin/env python3
"""Bounded public-source research executor for Claudia's private lead queue.

Collects the lead page plus independently hosted, topic-matching pages from configured
public source sites. It records evidence only; it does not write or publish articles.
"""
from __future__ import annotations
import concurrent.futures, html, ipaddress, json, os, re, socket, threading, time, datetime, urllib.parse, urllib.request
from html.parser import HTMLParser
from pathlib import Path
from xml.etree import ElementTree as ET
try:
    from claudia_article_fetch import google_article_id, resolve_google_news_url, fetch_article
except ModuleNotFoundError:
    from scripts.claudia_article_fetch import google_article_id, resolve_google_news_url, fetch_article

CONFIG=Path(__file__).resolve().parent/"claudia_sources.json"
UA="423.news-Claudia-Research/1.0 (+https://423.news/)"
MAX_BYTES=1_200_000
TIMEOUT=6
MAX_CANDIDATES=2
_SOURCE_SEMAPHORE_LOCK=threading.Lock()
_SOURCE_SEMAPHORES={}
def source_semaphore(url):
    host=(urllib.parse.urlparse(url).hostname or "").lower()
    with _SOURCE_SEMAPHORE_LOCK:
        if host not in _SOURCE_SEMAPHORES:
            _SOURCE_SEMAPHORES[host]=threading.BoundedSemaphore(3)
        return _SOURCE_SEMAPHORES[host]
STOP=set("the a an and or to in on for of with from by is are was were be this that local news story article city county school today".split())

def safe_url(url):
    p=urllib.parse.urlparse(url)
    if p.scheme not in ("http","https") or not p.hostname or p.username or p.password:
        raise ValueError("URL scheme/host not allowed")
    host=p.hostname.lower()
    if host=="localhost" or host.endswith(".localhost") or host.endswith(".local"):
        raise ValueError("local host not allowed")
    try:
        ip=ipaddress.ip_address(host)
    except ValueError:
        if host.replace(".","").isdigit(): raise ValueError("invalid IP host")
        ip=None
    if ip is not None and not ip.is_global: raise ValueError("non-public IP blocked")
    if ip is None:
        try:
            for info in socket.getaddrinfo(host,None):
                addr=ipaddress.ip_address(info[4][0])
                if not addr.is_global: raise ValueError("DNS resolved to non-public IP")
        except socket.gaierror as exc: raise ValueError("DNS resolution failed; refusing to fetch host") from exc
    return url

class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        safe_url(newurl)
        return super().redirect_request(req,fp,code,msg,headers,newurl)

RETRYABLE_HTTP={429,502,503,504}
def retryable_http_status(status):
    return status in RETRYABLE_HTTP

def fetch_raw(url,accept="text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml"):
    safe_url(url)
    opener=urllib.request.build_opener(SafeRedirect())
    req=urllib.request.Request(url,headers={"User-Agent":UA,"Accept":accept})
    for attempt in range(2):
        try:
            with opener.open(req,timeout=TIMEOUT) as r:
                data=r.read(MAX_BYTES+1)
                if len(data)>MAX_BYTES: raise ValueError("page exceeds size cap")
                return data.decode("utf-8","replace"),r.headers.get("Content-Type","").lower(),r.geturl()
        except urllib.error.HTTPError as exc:
            if not retryable_http_status(exc.code) or attempt==1:
                raise RuntimeError(f"Fetch failed HTTP {exc.code} for {url}") from exc
            delay=min(8,max(1,int(exc.headers.get("Retry-After","0")))) if exc.headers else 2**attempt
            print(f"Retrying HTTP {exc.code} for {urllib.parse.urlparse(url).netloc} in {delay}s")
            time.sleep(delay)
        except (urllib.error.URLError,TimeoutError) as exc:
            if attempt==1:raise RuntimeError(f"Fetch network failure for {url}: {type(exc).__name__}") from exc
            delay=2**attempt
            print(f"Retrying network error for {urllib.parse.urlparse(url).netloc} in {delay}s")
            time.sleep(delay)
    raise RuntimeError("Fetch retries exhausted")
def fetch(url):
    body,ctype,final=fetch_raw(url)
    if "html" not in ctype: raise ValueError("not an HTML response")
    return body,final
def feed_items(xml,base):
    root=ET.fromstring(xml); rows=[]
    for node in root.iter():
        if node.tag.rsplit("}",1)[-1].lower() not in {"item","entry"}:continue
        title="";summary="";url="";source_name="";publisher_url=""
        for child in node:
            name=child.tag.rsplit("}",1)[-1].lower()
            if name=="title" and child.text:title=child.text.strip()
            if name in ("summary","description","content") and child.text:summary=child.text.strip()
            if name=="link":url=child.attrib.get("href") or (child.text.strip() if child.text else "")
            if name=="source":
                source_name=child.text.strip() if child.text else ""
                publisher_url=child.attrib.get("url","")
        url=urllib.parse.urljoin(base,url)
        if title and url.startswith(("http://","https://")):rows.append({"title":title,"summary":summary,"url":url,"source_name":source_name,"publisher_url":publisher_url})
    return rows

EXCERPT_LIMIT=12000
BLOCK_TAGS={"p","div","li","ul","ol","tr","td","th","br","h1","h2","h3","h4","h5","h6","section","article","blockquote","dt","dd","figcaption","pre","table"}
SKIP_TAGS={"script","style","noscript","nav","footer","aside","form","svg","iframe","template"}

class PageParser(HTMLParser):
    """Collect readable page text one block per line.

    Short lines (names, charges, ages, dates in list items or table cells) are kept on
    purpose: they are often the facts a story depends on. Navigation, footers, forms and
    scripts are skipped so the excerpt budget goes to article text instead of boilerplate."""
    def __init__(self):
        super().__init__();self.in_title=False;self.title_parts=[];self.meta={};self.lines=[];self.cur=[];self.links=[];self.skip=0;self.skip_stack=[];self.content_depth=0;self.content_seen=False
    def _flush(self):
        line=re.sub(r"\s+"," ",html.unescape(" ".join(self.cur))).strip()
        self.cur=[]
        if line and (not self.lines or self.lines[-1]!=line):self.lines.append(line)
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="title":self.in_title=True
        if tag in ("main","article"):
            if not self.content_seen:
                self.lines=[];self.cur=[]
            self.content_seen=True;self.content_depth+=1
        should_skip=tag in SKIP_TAGS or (tag=="header" and self.content_depth==0)
        if should_skip:
            self.skip_stack.append(tag);self.skip+=1
        if tag in BLOCK_TAGS and not self.skip:self._flush()
        if tag=="meta" and (a.get("property") in ("og:title","og:description") or a.get("name") in ("description","twitter:description")):
            self.meta[a.get("property") or a.get("name")]=a.get("content","")
        if tag=="a" and a.get("href"):self.links.append(a["href"])
    def handle_endtag(self,tag):
        if tag=="title":self.in_title=False
        if tag in SKIP_TAGS or tag=="header":
            if self.skip_stack and self.skip_stack[-1]==tag:
                self.skip_stack.pop();self.skip-=1
        if tag in BLOCK_TAGS and not self.skip:self._flush()
        if tag in ("main","article") and self.content_depth:self.content_depth-=1
    def handle_data(self,data):
        if self.skip:return
        if self.in_title:self.title_parts.append(data);return
        if self.content_seen and self.content_depth==0:return
        if data.strip():self.cur.append(data.strip())
    def result(self):
        self._flush()
        title=" ".join(self.title_parts).strip() if self.title_parts else self.meta.get("og:title","")
        desc=self.meta.get("og:description") or self.meta.get("description") or self.meta.get("twitter:description","")
        body="\n".join(self.lines)
        return {"title":title[:300],"summary":desc[:1500],"excerpt":body[:EXCERPT_LIMIT],"links":self.links}

def tokens(text):
    return {w for w in re.findall(r"[a-z0-9]{3,}",text.lower()) if w not in STOP}
def similarity(a,b):
    x,y=tokens(a),tokens(b)
    return len(x&y)/len(x|y) if x and y else 0.0

def _source_page_candidates(source,lead,query):
    if not source.get("enabled"):return []
    results=[]
    try:
        with source_semaphore(source["url"]):
            raw,ctype,final=fetch_raw(source["url"])
        if source.get("type")=="feed" or "xml" in ctype:
            for item in feed_items(raw,final):
                score=similarity(query,item["title"]+" "+item.get("summary",""))
                if score>=0.12 and item["url"]!=lead.get("url"):
                    results.append({"url":item["url"],"source_name":item.get("source_name") or source["name"],"source_url":item.get("publisher_url") or final,"score":round(score,3)})
        else:
            parser=PageParser();parser.feed(raw);data=parser.result()
            for href in parser.links:
                candidate=urllib.parse.urljoin(final,href)
                try:safe_url(candidate)
                except ValueError:continue
                score=similarity(query,candidate+" "+data["title"]+" "+data["excerpt"])
                if candidate.split("#")[0]!=lead.get("url","").split("#")[0] and score>=0.12:
                    results.append({"url":candidate,"source_name":source["name"],"source_url":final,"score":round(score,3)})
    except Exception as e:
        print(f"Source skipped: {source.get('name','?')} ({type(e).__name__})")
    return results

def source_pages(cfg,lead):
    query=lead.get("title","")+" "+lead.get("summary","")
    sources=[source for source in cfg.get("sources",[]) if source.get("enabled")]
    # Search the configured publisher rack concurrently. Sequentially walking 47
    # sources consumed the entire task timeout before a lead could be researched.
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(6,max(1,len(sources)))) as pool:
        futures=[pool.submit(_source_page_candidates,source,lead,query) for source in sources]
        results=[]
        for future in concurrent.futures.as_completed(futures):
            try:results.extend(future.result())
            except Exception as error:print(f"Source worker failed: {type(error).__name__}: {str(error)[:180]}")
    unique={}
    for item in results:unique.setdefault(item["url"],item)
    return sorted(unique.values(),key=lambda x:x["score"],reverse=True)[:MAX_CANDIDATES]

def google_news_candidates(task):
    """Find candidate corroborating articles through several Google News RSS searches."""
    title=(task.get("title") or "").strip()
    summary=((task.get("result") or {}).get("summary") or "").strip()
    if not title:return []
    # Keep queries focused on the event; broad summaries often dilute matching.
    queries=[title, (title+" Tennessee")[:240]]
    summary_tokens=sorted(tokens(summary))
    if summary_tokens:
        # A short keyword query helps when publishers use different headline wording.
        keywords=" ".join(summary_tokens[:8])
        queries.append((keywords+" Tennessee")[:240])
    candidates=[]
    seen_urls=set()
    for q in queries:
        rss="https://news.google.com/rss/search?"+urllib.parse.urlencode({"q":q,"hl":"en-US","gl":"US","ceid":"US:en"})
        try:
            raw,ctype,final=fetch_raw(rss)
            items=feed_items(raw,final)
        except Exception as exc:
            print(f"Google News query skipped ({q[:80]}): {type(exc).__name__}")
            continue
        lead_tokens=tokens(title+" "+summary)
        for item in items:
            url=item.get("url","")
            try:safe_url(url)
            except ValueError:continue
            if url in seen_urls:continue
            candidate_tokens=tokens(item.get("title","")+" "+item.get("summary",""))
            if not lead_tokens or not candidate_tokens:continue
            overlap=len(lead_tokens & candidate_tokens)
            # Coverage-first matching tolerates publisher headline variations.
            score=max(overlap/len(lead_tokens), similarity(title,item.get("title","")))
            if score>=0.18:
                seen_urls.add(url)
                candidates.append({"url":url,"source_name":item.get("source_name") or "Google News result",
                    "source_url":item.get("publisher_url") or final,"score":round(score,3)})
    return sorted(candidates,key=lambda item:item["score"],reverse=True)[:8]


def tavily_candidates(task):
    """Use Tavily Search as an optional discovery fallback; it never publishes."""
    api_key=os.environ.get("TAVILY_API_KEY","").strip()
    title=(task.get("title") or "").strip()
    summary=((task.get("result") or {}).get("summary") or "").strip()
    if not api_key or not title:
        return []
    query=(title+" "+summary+" Tennessee").strip()[:400]
    payload={"query":query,"search_depth":"basic","max_results":6,"include_raw_content":False}
    req=urllib.request.Request("https://api.tavily.com/search",data=json.dumps(payload).encode(),
        headers={"Authorization":"Bearer "+api_key,"Content-Type":"application/json"},method="POST")
    try:
        with urllib.request.urlopen(req,timeout=8) as response:
            data=json.loads(response.read().decode("utf-8"))
        rows=[]
        lead_tokens=tokens(title+" "+summary)
        for item in data.get("results",[]):
            url=item.get("url","")
            try:safe_url(url)
            except ValueError:continue
            title_text=item.get("title","")
            snippet=item.get("content","")
            overlap=similarity(title+" "+summary,title_text+" "+snippet)
            if url and overlap>=0.08:
                rows.append({"url":url,"source_name":"Tavily Search: "+(title_text[:160] or url_domain(url)),
                    "source_url":"https://tavily.com/","score":round(overlap,3)})
        return sorted(rows,key=lambda row:row["score"],reverse=True)[:8]
    except Exception as exc:
        print("Tavily search unavailable (%s): %s"%(type(exc).__name__,str(exc)[:220]))
        return []

def serper_candidates(task):
    """Use Serper as an optional Google Search fallback; it never publishes."""
    api_key = os.environ.get("SERPER_API_KEY", "").strip()
    title = (task.get("title") or "").strip()
    summary = ((task.get("result") or {}).get("summary") or "").strip()
    if not api_key or not title:
        return []
    query = (title + " " + summary + " Tennessee").strip()[:400]
    payload = {"q": query, "num": 8}
    req = urllib.request.Request(
        "https://google.serper.dev/search",
        data=json.dumps(payload).encode(),
        headers={"X-API-KEY": api_key, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as response:
            data = json.loads(response.read().decode("utf-8"))
        rows = []
        lead_tokens = tokens(title + " " + summary)
        for item in data.get("organic", []):
            url = item.get("link", "")
            try:
                safe_url(url)
            except ValueError:
                continue
            title_text = item.get("title", "")
            snippet = item.get("snippet", "")
            score = similarity(title + " " + summary, title_text + " " + snippet)
            if url and score >= 0.08:
                rows.append({
                    "url": url,
                    "source_name": "Serper Search: " + (title_text[:160] or url_domain(url)),
                    "source_url": "https://serper.dev/",
                    "score": round(score, 3),
                })
        return sorted(rows, key=lambda row:row["score"], reverse=True)[:8]
    except Exception as exc:
        print("Serper search unavailable (%s): %s" % (type(exc).__name__, str(exc)[:220]))
        return []

def request_supabase(base,key,path,method="GET",body=None,prefer=None):
    headers={"apikey":key,"Authorization":"Bearer "+key}
    if body is not None:headers["Content-Type"]="application/json"
    if prefer:headers["Prefer"]=prefer
    req=urllib.request.Request(base.rstrip("/")+"/"+path,data=body,headers=headers,method=method)
    with urllib.request.urlopen(req,timeout=25) as res:return res.status,res.read().decode("utf-8","replace")
def claim(base,key,worker):
    _,raw=request_supabase(base,key,"rest/v1/rpc/claudia_claim_research_task","POST",json.dumps({"worker_id":worker}).encode())
    rows=json.loads(raw);return rows[0] if rows else None
def url_domain(url):
    return (urllib.parse.urlparse(url).hostname or "").lower().removeprefix("www.")

def evidence_insert_path():
    """PostgREST upsert target for the evidence table unique key."""
    return "rest/v1/claudia_story_evidence?on_conflict=lead_id,evidence_type,url"

def evidence_record(lead_id,kind,url,source_name,excerpt,notes):
    return {"lead_id":lead_id,"evidence_type":kind,"url":url,"source_name":source_name,"excerpt":excerpt[:2000],"reliability_notes":notes[:500]}
def publisher_article_url(url):
    """Return a direct publisher URL; never treat a Google News shell as article text."""
    value=str(url or "").strip()
    if google_article_id(value):
        return resolve_google_news_url(value) or ""
    return value
def process(task,base,key,cfg):
    result=task.get("result") or {};lead_url=result.get("lead_url");lead_id=task.get("lead_id")
    if not lead_url or not lead_id:raise ValueError("task missing lead URL or lead ID")
    evidence=[];primary_available=False;lead_host=""
    primary_url=publisher_article_url(lead_url)
    if primary_url:
        try:
            article=fetch_article(primary_url)
            if article and not article.get("thin") and article.get("text"):
                final=str(article.get("url") or primary_url)
                lead_host=url_domain(final)
                evidence.append(evidence_record(lead_id,"source",final,result.get("source") or lead_host,article["text"],"Readable publisher article retrieved under its public access rules; not independent verification."))
                primary_available=True
            else:
                print(f"Lead publisher article was unavailable or too thin: {lead_url}")
        except Exception as e:
            print(f"Lead page unavailable; attempting alternative sources ({type(e).__name__}): {lead_url}")
    else:
        print(f"Google News lead could not be resolved to a publisher article: {lead_url}")
    candidates=[];candidate_map={}
    for item in source_pages(cfg,task)+google_news_candidates(task)+tavily_candidates(task)+serper_candidates(task):
        candidate_map.setdefault(item["url"],item)
    seen_domains={lead_host} if lead_host else set()
    ranked=sorted(candidate_map.values(),key=lambda x:x.get("score",0),reverse=True)
    # Prefer direct publisher search results. Resolve Google News wrappers before
    # fetching; the generic 98-character Google News shell is not article evidence.
    ranked=sorted(candidate_map.values(),key=lambda x:(1 if google_article_id(x.get("url","")) else 0,-x.get("score",0)))
    for item in ranked[:MAX_CANDIDATES+1]:
        try:
            candidate_url=publisher_article_url(item.get("url",""))
            if not candidate_url:
                    print("Google News candidate skipped because its publisher URL could not be resolved.")
                    continue
            article=fetch_article(candidate_url)
            if not article or article.get("thin") or not article.get("text"):
                print(f"Candidate article unavailable or too thin: {candidate_url}")
                continue
            final_url=str(article.get("url") or candidate_url)
            candidate_host=url_domain(final_url)
            actual_score=similarity(task.get("title","")+" "+(result.get("summary","") or ""),str(article.get("title",""))+" "+str(article.get("text","")))
            if not candidate_host or candidate_host in seen_domains:continue
            if actual_score>=0.12:
                seen_domains.add(candidate_host)
                evidence_type="source" if not primary_available and not any(e.get("evidence_type")=="source" for e in evidence) else "corroboration"
                source_name=item.get("source_name") or candidate_host
                if source_name.lower().startswith(("google news","tavily","serper")):source_name=candidate_host
                evidence.append(evidence_record(lead_id,evidence_type,final_url,source_name,article["text"],f"Fetched readable publisher article {candidate_host}; relevance {actual_score:.3f}; not fact verification."))
                candidates.append({"url":final_url,"source_name":source_name,"topic_overlap":round(actual_score,3),"title":article.get("title","")})
        except Exception as e:
            candidate_url=item.get("url","")
            print(f"Candidate fetch failed {candidate_url}: {type(e).__name__}: {str(e)[:240]}")
        if len(candidates)>=MAX_CANDIDATES:break
    corroborating=[rec for rec in evidence if rec["evidence_type"]=="corroboration"]
    # Persist useful primary-source research even when independent corroboration is
    # unavailable. This is a terminal limited-research state, not a retry loop.
    for rec in evidence:request_supabase(base,key,evidence_insert_path(),"POST",json.dumps(rec).encode(),"resolution=ignore-duplicates,return=minimal")
    editorial_status="corroboration retrieved; automated factual review still required" if corroborating else "research_limited; readable source retained; corroboration unavailable"
    if not evidence:
        editorial_status="research_limited; lead and alternate pages unavailable; task closed to avoid retrying one failing publisher indefinitely"
    update={"status":"completed","locked_at":None,"locked_by":None,"last_error":None,"result":{"lead_url":lead_url,"evidence_count":len(evidence),"corroboration_count":len(corroborating),"candidate_sources":candidates,"editorial_status":editorial_status,"completed_at":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime())}}
    request_supabase(base,key,"rest/v1/claudia_research_tasks?id=eq."+urllib.parse.quote(task["id"],safe=""),"PATCH",json.dumps(update).encode(),"return=minimal")
    print(f"Task {task['id']}: evidence={len(evidence)}, corroborating_pages={len(candidates)}, state=completed")

def retry_patch(task,error):
    attempts=int(task.get("attempt_count",1));maximum=int(task.get("max_attempts",4))
    message=(type(error).__name__+": "+str(error))[:500]
    common={"locked_at":None,"locked_by":None,"last_error":message}
    if attempts<maximum:
        delay=min(3600,300*(2**max(0,attempts-1)))
        common.update({"status":"queued","available_at":(datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(seconds=delay)).isoformat()})
        return common,delay
    common["status"]="blocked"
    return common,None

def process_one_task(base,key,cfg,worker):
    task=claim(base,key,worker)
    if not task:return "Research queue empty."
    try:
        process(task,base,key,cfg)
        return "Research completed for lead "+str(task.get("lead_id","unknown"))+"."
    except Exception as e:
        patch,delay=retry_patch(task,e)
        if delay is None:message=f"Task blocked after {task.get('attempt_count',1)} attempts: {patch['last_error']}"
        else:message=f"Task retry scheduled in {delay}s: {patch['last_error']}"
        request_supabase(base,key,"rest/v1/claudia_research_tasks?id=eq."+urllib.parse.quote(task["id"],safe=""),"PATCH",json.dumps(patch).encode(),"return=minimal")
        return message

def main():
    base=os.environ.get("SUPABASE_URL","").strip();key=os.environ.get("SUPABASE_SERVICE_ROLE_KEY","").strip()
    if not base or not key:print("Research executor skipped: Supabase credentials missing.");return
    cfg=json.loads(CONFIG.read_text());worker=os.environ.get("CLAUDIA_RESEARCH_WORKER","github-actions")
    batch=max(1,min(5,int(os.environ.get("CLAUDIA_RESEARCH_BATCH","5"))))
    # Claim independent leads concurrently. The database claim RPC uses
    # FOR UPDATE SKIP LOCKED, so workers cannot take the same lead task.
    with concurrent.futures.ThreadPoolExecutor(max_workers=batch) as pool:
        futures=[pool.submit(process_one_task,base,key,cfg,f"{worker}-{index+1}") for index in range(batch)]
        for future in concurrent.futures.as_completed(futures):
            try:print(future.result())
            except Exception as error:print(f"Research worker failed: {type(error).__name__}: {str(error)[:300]}")
if __name__=="__main__":main()
