#!/usr/bin/env python3
"""Process administrator-submitted Claudia source URLs and private files into research leads.

Extraction is bounded and fail-closed. This script creates evidence and research tasks;
it never publishes, never grants image rights, and never changes voice services.
"""
from __future__ import annotations
import hashlib, html, http.client, ipaddress, json, mimetypes, os, re, socket, ssl
import tempfile, time, subprocess, zipfile, xml.etree.ElementTree as ET, urllib.parse, urllib.request
from email.message import Message
from pathlib import Path
from io import BytesIO

BASE = os.getenv("SUPABASE_URL", "").rstrip("/")
KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
BUCKET = "claudia-story-intake"
STAGING_BUCKET = "claudia-media-staging"
MAX_BYTES = 25 * 1024 * 1024
MAX_TEXT = 100000
UA = "423.news-Claudia-Intake/1.0 (+https://423.news/)"

def api(path, method="GET", body=None, prefer=None, raw=False):
    headers = {"apikey": KEY, "Authorization": "Bearer " + KEY}
    if body is not None: headers["Content-Type"] = "application/json"
    if prefer: headers["Prefer"] = prefer
    req = urllib.request.Request(BASE + "/rest/v1/" + path, data=body, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=35) as response:
        data = response.read()
    return data if raw else json.loads(data.decode("utf-8", "replace") or "null")

def storage_download(bucket, path):
    url = BASE + "/storage/v1/object/" + bucket + "/" + urllib.parse.quote(path, safe="/")
    req = urllib.request.Request(url, headers={"apikey": KEY, "Authorization": "Bearer " + KEY, "User-Agent": UA})
    with urllib.request.urlopen(req, timeout=45) as response:
        data = response.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES: raise ValueError("Stored file exceeds the 25 MB processing cap.")
        return data, response.headers.get("Content-Type", "").split(";")[0].lower()

def resolve_public(host, port):
    try:
        ip = ipaddress.ip_address(host)
        addresses = [str(ip)]
    except ValueError:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        addresses = list(dict.fromkeys(info[4][0] for info in infos))
    if not addresses: raise ValueError("Host did not resolve.")
    for value in addresses:
        if not ipaddress.ip_address(value).is_global:
            raise ValueError("Source host resolved to a non-public address; fetch refused.")
    return addresses[0]

class PinnedHTTPS(http.client.HTTPSConnection):
    def __init__(self, host, port, ip, timeout=15):
        super().__init__(host, port=port, timeout=timeout, context=ssl.create_default_context())
        self._pinned_ip = ip
    def connect(self):
        sock = socket.create_connection((self._pinned_ip, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)

def fetch_public(url):
    """Fetch HTTP(S) with DNS validation, IP pinning, bounded redirects and response size."""
    current = url
    for hop in range(6):
        p = urllib.parse.urlsplit(current)
        if p.scheme != "https" or not p.hostname or p.username or p.password:
            raise ValueError("Only credential-free public HTTPS sources are accepted.")
        host = p.hostname.lower()
        if host == "localhost" or host.endswith((".localhost", ".local")):
            raise ValueError("Local hosts are not accepted.")
        port = p.port or 443
        ip = resolve_public(host, port)
        conn = PinnedHTTPS(host, port, ip, timeout=18)
        target = urllib.parse.urlunsplit(("", "", p.path or "/", p.query, ""))
        host_header=host if port==443 else host+":"+str(port)
        conn.request("GET", target, headers={"Host": host_header, "User-Agent": UA, "Accept": "text/html,application/pdf,text/plain,image/*,audio/*,video/*"})
        response = conn.getresponse()
        if response.status in (301, 302, 303, 307, 308):
            location = response.getheader("Location")
            response.read(1024)
            conn.close()
            if not location: raise ValueError("Redirect omitted its destination.")
            current = urllib.parse.urljoin(current, location)
            continue
        if response.status < 200 or response.status >= 300:
            conn.close()
            raise RuntimeError("Source returned HTTP %s." % response.status)
        declared = response.getheader("Content-Length")
        if declared and int(declared) > MAX_BYTES:
            conn.close(); raise ValueError("Source exceeds the 25 MB processing cap.")
        chunks=[]; total=0
        while True:
            part=response.read(128*1024)
            if not part: break
            total += len(part)
            if total > MAX_BYTES:
                conn.close(); raise ValueError("Source exceeds the 25 MB processing cap.")
            chunks.append(part)
        ctype=response.getheader("Content-Type","").split(";")[0].strip().lower()
        conn.close()
        return b"".join(chunks), ctype, current
    raise ValueError("Too many redirects.")

def html_text(data):
    from html.parser import HTMLParser
    class Parser(HTMLParser):
        def __init__(self):
            super().__init__(); self.title=False; self.title_parts=[]; self.parts=[]; self.skip=0; self.meta={}
        def handle_starttag(self, tag, attrs):
            a=dict(attrs)
            if tag=="title": self.title=True
            if tag in ("script","style","noscript","svg"): self.skip+=1
            if tag=="meta" and (a.get("property") in ("og:title","og:description","og:image") or a.get("name") in ("description","twitter:description","twitter:image")):
                self.meta[a.get("property") or a.get("name")]=a.get("content","")
            if tag=="img" and not self.meta.get("og:image"):
                candidate=a.get("src") or a.get("data-src") or ""
                if candidate:self.meta["og:image"]=candidate
        def handle_endtag(self, tag):
            if tag=="title": self.title=False
            if tag in ("script","style","noscript","svg") and self.skip: self.skip-=1
        def handle_data(self, data):
            if self.skip: return
            if self.title: self.title_parts.append(data)
            if data.strip(): self.parts.append(data.strip())
    p=Parser(); p.feed(data.decode("utf-8","replace"))
    title=" ".join(p.title_parts).strip() or p.meta.get("og:title","")
    summary=p.meta.get("og:description") or p.meta.get("description") or ""
    text=re.sub(r"\s+"," ",html.unescape(" ".join(p.parts))).strip()
    return title[:300], summary[:1600], text[:MAX_TEXT], p.meta.get("og:image","")

def guard_archive(data):
    with zipfile.ZipFile(BytesIO(data)) as archive:
        infos=archive.infolist()
        if len(infos)>5000: raise ValueError("Office archive contains too many entries.")
        total=0
        for info in infos:
            name=info.filename.replace("\\","/")
            if name.startswith("/") or ".." in name.split("/"):
                raise ValueError("Office archive contains an unsafe path.")
            total+=info.file_size
            if info.file_size>100*1024*1024 or info.file_size/max(1,info.compress_size)>1000:
                raise ValueError("Office archive contains an oversized or highly compressed entry.")
            if total>100*1024*1024:
                raise ValueError("Office archive expands beyond the 100 MB extraction cap.")

def extract_bytes(data, mime, filename, source_url=""):
    ext=Path(filename or urllib.parse.urlsplit(source_url).path).suffix.lower()
    title=Path(filename or "Submitted source").stem.replace("_"," ").replace("-"," ").strip()
    summary=""; extracted=""; image_url=""
    if mime in ("text/html","application/xhtml+xml") or ext in (".html",".htm"):
        title,summary,extracted,image_url=html_text(data)
    elif mime=="application/pdf" or ext==".pdf" or data.startswith(b"%PDF"):
        from pypdf import PdfReader
        reader=PdfReader(BytesIO(data))
        extracted="\n".join(page.extract_text() or "" for page in reader.pages)
        if not extracted.strip(): extracted=extract_with_gemini(data, filename or "source.pdf", "application/pdf")
    elif ext==".docx" or mime=="application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        guard_archive(data)
        from docx import Document
        doc=Document(BytesIO(data))
        extracted="\n".join(p.text for p in doc.paragraphs)
        extracted += "\n" + "\n".join(" | ".join(c.text for c in row.cells) for table in doc.tables for row in table.rows)
    elif ext in (".xlsx",".xlsm") or mime=="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
        guard_archive(data)
        from openpyxl import load_workbook
        book=load_workbook(BytesIO(data),read_only=True,data_only=True)
        lines=[]
        for sheet in book.worksheets:
            lines.append("SHEET: "+sheet.title)
            for row in sheet.iter_rows(values_only=True):
                values=[str(v) for v in row if v is not None]
                if values: lines.append(" | ".join(values))
        extracted="\n".join(lines)
    elif ext==".xls" or mime=="application/vnd.ms-excel":
        import xlrd
        book=xlrd.open_workbook(file_contents=data)
        lines=[]
        for sheet in book.sheets():
            lines.append("SHEET: "+sheet.name)
            for row in range(sheet.nrows):
                values=[str(v) for v in sheet.row_values(row) if str(v).strip()]
                if values: lines.append(" | ".join(values))
        extracted="\n".join(lines)
    elif ext==".pptx" or mime=="application/vnd.openxmlformats-officedocument.presentationml.presentation":
        guard_archive(data)
        from pptx import Presentation
        deck=Presentation(BytesIO(data)); lines=[]
        for n,slide in enumerate(deck.slides,1):
            lines.append("SLIDE "+str(n))
            for shape in slide.shapes:
                if getattr(shape,"has_text_frame",False):
                    lines.extend(p.text for p in shape.text_frame.paragraphs if p.text.strip())
                if getattr(shape,"has_table",False):
                    lines.extend(" | ".join(cell.text for cell in row.cells) for row in shape.table.rows)
        extracted="\n".join(lines)
    elif ext==".ppt" or mime=="application/vnd.ms-powerpoint":
        with tempfile.NamedTemporaryFile(suffix=".ppt") as f:
            f.write(data); f.flush()
            result=subprocess.run(["catppt",f.name],capture_output=True,text=True,timeout=45,check=True)
            extracted=result.stdout
    elif ext==".rtf" or mime in ("application/rtf","text/rtf"):
        from striprtf.striprtf import rtf_to_text
        extracted=rtf_to_text(data.decode("utf-8","replace"))
    elif ext in (".odt",".ods",".odp") or mime in ("application/vnd.oasis.opendocument.text","application/vnd.oasis.opendocument.spreadsheet","application/vnd.oasis.opendocument.presentation"):
        guard_archive(data)
        from odf.opendocument import load
        from odf import teletype
        from odf.text import P
        from odf.table import TableCell
        document=load(BytesIO(data))
        nodes=document.getElementsByType(P)+document.getElementsByType(TableCell)
        extracted="\n".join(teletype.extractText(node) for node in nodes if teletype.extractText(node).strip())
    elif ext==".svg" or mime=="image/svg+xml":
        root=ET.fromstring(data)
        extracted=" ".join(t.strip() for t in root.itertext() if t.strip())
    elif ext==".doc" or mime=="application/msword":
        with tempfile.NamedTemporaryFile(suffix=".doc") as f:
            f.write(data); f.flush()
            result=subprocess.run(["antiword",f.name],capture_output=True,text=True,timeout=30,check=True)
            extracted=result.stdout
    elif mime.startswith("text/") or mime in ("application/json","application/xml") or ext in (".txt",".md",".csv",".json",".xml",".log"):
        extracted=data.decode("utf-8-sig","replace")
    elif mime.startswith(("image/","audio/","video/")) or ext in (".jpg",".jpeg",".png",".webp",".gif",".heic",".heif",".tif",".tiff",".mp3",".m4a",".wav",".aac",".ogg",".flac",".mp4",".webm",".mov"):
        if mime.startswith("image/") and not (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_GEMINI_API_KEY")):
            extracted="Image submitted. OCR is pending because the Gemini vision service is not configured."
        else:
            extracted=extract_with_gemini(data, filename or ("source"+ext), mime)
    else:
        raise ValueError("Unsupported source format. Upload PDF, DOCX, text, HTML, image, audio or video.")
    extracted=re.sub(r"\s+"," ",extracted).strip()[:MAX_TEXT]
    if not extracted: raise ValueError("No readable text could be extracted from this source.")
    if not title or title.lower() in ("submitted source","source"):
        title=(extracted[:90].rsplit(" ",1)[0] or "Submitted source")
    if not summary: summary=extracted[:1500]
    return title[:300], summary[:1600], extracted, image_url

def extract_with_gemini(data, filename, mime):
    key=os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_GEMINI_API_KEY")
    if not key: raise RuntimeError("Gemini is not configured for image OCR or audio/video transcription.")
    from google import genai
    client=genai.Client(api_key=key,http_options={"api_version":"v1beta"})
    suffix=Path(filename).suffix or mimetypes.guess_extension(mime) or ".bin"
    with tempfile.NamedTemporaryFile(suffix=suffix) as f:
        f.write(data); f.flush()
        if mime.startswith(("audio/","video/")) or suffix.lower() in (".mp3",".m4a",".wav",".aac",".ogg",".flac",".mp4",".webm",".mov"):
            from claudia_audio_transcribe import transcribe_file
            return transcribe_file(Path(f.name), client=client)
        uploaded=client.files.upload(file=f.name)
        prompt=("Transcribe the document text faithfully, preserving names, dates, figures, headings and paragraph structure. Do not infer missing text." if mime=="application/pdf" else
                "Transcribe all readable text in this image faithfully. Preserve names, dates, numbers, labels and line breaks. Do not infer missing text. If no text is legible, say so.")
        response=client.models.generate_content(
            model=os.getenv("CLAUDIA_OCR_MODEL","gemini-2.5-flash"),
            contents=[prompt, uploaded])
        text=getattr(response,"text","")
        if not text.strip(): raise RuntimeError("Gemini OCR returned no text.")
        return text.strip()


def stage_image(data, mime, filename, lead_id, source_url=""):
    if mime=="image/tiff" and data:
        from PIL import Image
        with Image.open(BytesIO(data)) as original:
            frame=original.convert("RGB")
            buffer=BytesIO(); frame.save(buffer,format="JPEG",quality=90,optimize=True)
            data=buffer.getvalue(); mime="image/jpeg"; filename=Path(filename).stem+".jpg"
    if mime not in ("image/jpeg","image/png","image/webp","image/gif") or not data:
        return False
    digest=hashlib.sha256(data).hexdigest()
    ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif"}[mime]
    prior=api("claudia_story_media?lead_id=eq."+lead_id+"&sha256=eq."+digest+"&select=id&limit=1")
    if prior:return True
    path="intake/"+lead_id+"/"+hashlib.sha256((digest+filename).encode()).hexdigest()[:24]+"."+ext
    url=BASE+"/storage/v1/object/"+STAGING_BUCKET+"/"+urllib.parse.quote(path,safe="/")
    req=urllib.request.Request(url,data=data,headers={"apikey":KEY,"Authorization":"Bearer "+KEY,"Content-Type":mime,"x-upsert":"true"},method="POST")
    with urllib.request.urlopen(req,timeout=45) as response:
        if response.status not in (200,201): raise RuntimeError("Could not stage source image.")
    row={"lead_id":lead_id,"bucket":STAGING_BUCKET,"object_path":path,"media_type":mime,"size_bytes":len(data),
         "sha256":digest,"caption":("Submitted image: "+filename)[:500],"alt_text":None,
         "credit":("Original source: "+(urllib.parse.urlsplit(source_url).hostname or "submitted source"))[:300] if source_url else "Administrator-submitted media",
         "source_url":source_url or None,
         "rights_basis":"FLAGGED — source attribution recorded; readers are directed to the original source; 423.news does not claim ownership.",
         "status":"staged"}
    api("claudia_story_media","POST",json.dumps(row).encode(),"return=minimal")
    return True

def mark_image_pending(lead_id, reason):
    """Record an informational image flag; it must never block story publication."""
    try:
        rows=api("claudia_story_leads?id=eq."+lead_id+"&select=notes&limit=1")
        notes=str(rows[0].get("notes") or "") if rows else ""
        flag="CLAUDIA_IMAGE_FLAG: "+str(reason)
        if flag not in notes:
            api("claudia_story_leads?id=eq."+lead_id,"PATCH",json.dumps({"notes":(notes+"\n"+flag)[-2000:]}).encode(),"return=minimal")
    except Exception as exc:
        print("Could not record informational image flag for lead %s: %s"%(lead_id,str(exc)[:180]))

def youtube_url(url):
    host=(urllib.parse.urlsplit(url).hostname or "").lower()
    return host in ("youtube.com","www.youtube.com","m.youtube.com","youtu.be","youtube-nocookie.com","www.youtube-nocookie.com")

def transcribe_youtube(url):
    if not (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_GEMINI_API_KEY")):
        raise RuntimeError("Gemini API key is required to transcribe a submitted YouTube video.")
    with tempfile.TemporaryDirectory(prefix="claudia-youtube-intake-") as td:
        target=str(Path(td)/"audio.%(ext)s")
        command=["yt-dlp","--no-playlist","--max-filesize","25M","--match-filter","duration <= 1800",
                 "--format","bestaudio/best","--extract-audio","--audio-format","mp3","--audio-quality","5",
                 "--output",target,url]
        subprocess.run(command,check=True,timeout=240,capture_output=True,text=True)
        files=list(Path(td).glob("audio.*"))
        if not files:raise RuntimeError("YouTube audio extraction returned no media file.")
        media=files[0]
        if media.stat().st_size>MAX_BYTES:raise ValueError("YouTube audio exceeds the 25 MB transcription cap.")
        return extract_with_gemini(media.read_bytes(),media.name,"audio/mpeg")

def process_one(item):
    iid=item["id"]
    api("claudia_story_intake?id=eq."+iid,"PATCH",json.dumps({"status":"extracting","updated_at":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime()),"processing_notes":"Extracting source content; no publication action is permitted."}).encode(),"return=minimal")
    try:
        if item["intake_kind"]=="url":
            data,mime,final_url=fetch_public(item["source_url"])
            filename=Path(urllib.parse.urlsplit(final_url).path).name or "web-source"
            if youtube_url(final_url):
                title,summary,page_text,image_url=html_text(data)
                transcript=transcribe_youtube(final_url)
                extracted=("VIDEO PAGE DETAILS: "+page_text+"\\n\\nVIDEO TRANSCRIPT: "+transcript)[:MAX_TEXT]
                if not title:title="YouTube video submitted to Claudia"
                if not summary:summary=page_text[:1500]
                mime="video/mp4"
            else:
                title=summary=extracted=image_url=None
        else:
            data,mime=storage_download(BUCKET,item["object_path"])
            if len(data)!=int(item.get("size_bytes") or -1): raise ValueError("Stored object size does not match the authorized upload.")
            expected=item.get("sha256")
            if expected and hashlib.sha256(data).hexdigest()!=expected: raise ValueError("Stored object SHA-256 does not match the verified upload.")
            final_url=""
            filename=item.get("original_name") or "uploaded-source"
            mime=item.get("media_type") or mime
        if len(data)>MAX_BYTES: raise ValueError("Source exceeds the processing size limit.")
        if item["intake_kind"]!="url" or not youtube_url(final_url):
            title,summary,extracted,image_url=extract_bytes(data,mime,filename,final_url)
        fingerprint=hashlib.sha256(("claudia-intake:"+iid).encode()).hexdigest()
        canonical=final_url or "https://423.news/claudia-intake/"+iid
        existing=api("claudia_story_leads?fingerprint=eq."+fingerprint+"&select=id&limit=1")
        if existing:
            lead_id=existing[0]["id"]
        else:
            lead={
                "fingerprint":fingerprint,"title":title,"url":canonical,"summary":summary[:1600],
                "source_name":(urllib.parse.urlsplit(final_url).hostname if final_url else "Administrator-submitted file: "+filename)[:200],
                "source_url":final_url or canonical,"source_type":"video" if mime.startswith("video/") else "web",
                "status":"researching","notes":"CLAUDIA_INTAKE:"+iid+"; extracted source content; image/source flags are informational only."
            }
            created=api("claudia_story_leads","POST",json.dumps(lead).encode(),"return=representation")
            lead_id=created[0]["id"]
        if mime.startswith("image/") and mime!="image/svg+xml":
            try:
                if not stage_image(data,mime,filename,lead_id,final_url): mark_image_pending(lead_id,"Uploaded image format could not be staged for publication.")
            except Exception as image_error:
                mark_image_pending(lead_id,"Uploaded image could not be staged: "+str(image_error)[:180])
                print("Submitted image staging deferred: %s"%str(image_error)[:180])
        elif mime=="image/svg+xml":
            mark_image_pending(lead_id,"SVG source image needs a supported raster version before publication.")
        elif image_url and final_url:
            try:
                image_data,image_mime,image_final=fetch_public(urllib.parse.urljoin(final_url,image_url))
                if not stage_image(image_data,image_mime,Path(urllib.parse.urlsplit(image_final).path).name or "source-image",lead_id,image_final):
                    mark_image_pending(lead_id,"The source preview image format is not supported for staging.")
            except Exception as image_error:
                mark_image_pending(lead_id,"The source preview image could not be retrieved: "+str(image_error)[:180])
                print("Image candidate not staged for intake %s: %s"%(iid,str(image_error)[:180]))
        evidence={
            "lead_id":lead_id,"evidence_type":"source","url":final_url or None,
            "source_name":urllib.parse.urlsplit(final_url).hostname if final_url else "Administrator-submitted file: "+filename,
            "excerpt":extracted[:MAX_TEXT],
            "reliability_notes":"Administrator-submitted source material. Treat as unverified; corroborate material claims independently."
        }
        api("claudia_story_evidence?on_conflict=lead_id,evidence_type,url","POST",json.dumps(evidence).encode(),"resolution=merge-duplicates,return=minimal")
        task={
            "lead_id":lead_id,"task_type":"research_lead","title":title[:300],"priority":75,"status":"queued",
            "result":{"lead_url":canonical,"summary":summary,"origin":"claudia_story_intake","intake_id":iid,"submitted_source_url":final_url,"extracted_text":extracted[:MAX_TEXT]}
        }
        prior_task=api("claudia_research_tasks?lead_id=eq."+lead_id+"&task_type=eq.research_lead&select=id&limit=1")
        if not prior_task:
            api("claudia_research_tasks","POST",json.dumps(task).encode(),"return=minimal")
        patch={"status":"researching","lead_id":lead_id,"extracted_title":title,"extracted_text":extracted[:MAX_TEXT],"processed_at":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime()),"processing_notes":"Content extracted and added to Claudia's evidence ledger. Independent corroboration is pending."}
        patch["updated_at"]=time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime())
        api("claudia_story_intake?id=eq."+iid,"PATCH",json.dumps(patch).encode(),"return=minimal")
        print("Processed intake %s -> lead %s (%s chars)"%(iid,lead_id,len(extracted)))
        return True
    except Exception as exc:
        message=(type(exc).__name__+": "+str(exc))[:1200]
        api("claudia_story_intake?id=eq."+iid,"PATCH",json.dumps({"status":"failed","updated_at":time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime()),"processing_notes":"Processing failed: "+message}).encode(),"return=minimal")
        print("Intake %s failed: %s"%(iid,message))
        return False

def main():
    if not BASE or not KEY:
        print("Intake processor skipped: Supabase credentials are unavailable."); return 0
    rows=api("claudia_story_intake?status=eq.queued&select=*&order=created_at.asc&limit=4")
    stale_before=urllib.parse.quote(time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime(time.time()-1800)),safe="")
    stale=api("claudia_story_intake?status=eq.extracting&updated_at=lt."+stale_before+"&select=*&order=updated_at.asc&limit=4")
    seen={row["id"] for row in rows}
    rows.extend(row for row in stale if row["id"] not in seen)
    rows=rows[:4]
    print("Queued or stale administrator submissions: %d"%len(rows))
    failed=0
    for row in rows:
        if not process_one(row): failed+=1
    return 1 if failed else 0

if __name__=="__main__":
    raise SystemExit(main())
