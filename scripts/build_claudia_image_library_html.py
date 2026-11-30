#!/usr/bin/env python3
"""Build Claudia's single-file, embedded editorial image library from the checked-in ZIP."""
from __future__ import annotations
import base64, html, json, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "claudia_green_editorial_image_library.zip"
OUTPUT = ROOT / "claudia-green-editorial-image-library.html"

def build():
    if not ARCHIVE.is_file():
        raise SystemExit(f"Image package not found: {ARCHIVE}")
    items = []
    with zipfile.ZipFile(ARCHIVE) as zf:
        for info in sorted(zf.infolist(), key=lambda x: x.filename.lower()):
            name = info.filename
            if not name.lower().endswith((".jpg", ".jpeg")) or "/contact_sheets/" in name:
                continue
            parts = Path(name).parts
            if len(parts) < 3:
                continue
            category, filename = parts[-2], parts[-1]
            raw = zf.read(info)
            items.append({
                "category": category,
                "filename": filename,
                "title": filename.rsplit(".", 1)[0].replace("_", " ").replace("set b ", "").replace("set c ", "").title(),
                "mime": "image/jpeg",
                "data": "data:image/jpeg;base64," + base64.b64encode(raw).decode("ascii"),
            })
    if not items:
        raise SystemExit("No categorized JPG assets found in the image package.")
    payload = json.dumps(items, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    page = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Claudia Green — Editorial Image Library</title>
<style>
:root{color-scheme:dark;font:16px system-ui;background:#10141b;color:#eef2f8}body{margin:0;padding:20px;max-width:1200px;margin:auto}
header{position:sticky;top:0;background:#10141bee;padding:12px 0;z-index:2}h1{margin:0 0 6px}p{color:#b9c4d4}
.controls{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}input,select{padding:12px;border-radius:9px;background:#202938;color:white;border:1px solid #46536a}
#grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px}.item{background:#1a2230;border:1px solid #344258;border-radius:12px;overflow:hidden}
.item img{width:100%;aspect-ratio:16/10;object-fit:cover;display:block}.meta{padding:10px}.meta b{display:block}.meta small{color:#aab7c8}
button{padding:9px 12px;border:0;border-radius:8px;background:#9db7f2;color:#111827;font-weight:700;cursor:pointer}
#status{color:#aab7c8}footer{margin:24px 0;color:#aab7c8;font-size:13px}
</style></head><body><header><h1>Claudia Green Editorial Image Library</h1>
<p>Embedded editorial illustrations. Select by category and story relevance. These are representative illustrations, not documentary photographs of a specific event.</p>
<div class="controls"><input id="q" placeholder="Search images…" aria-label="Search images"><select id="cat"><option value="">All categories</option></select></div>
<div id="status"></div></header><main id="grid"></main><footer>Use the most relevant category; crop responsively. Never imply an illustration depicts the actual incident. Original publisher imagery should take precedence when available.</footer>
<script id="claudia-image-data" type="application/json">__IMAGE_DATA__</script>
<script>
const images=JSON.parse(document.getElementById('claudia-image-data').textContent);
const q=document.getElementById('q'),cat=document.getElementById('cat'),grid=document.getElementById('grid');
[...new Set(images.map(x=>x.category))].sort().forEach(c=>{let o=document.createElement('option');o.value=c;o.textContent=c.replaceAll('_',' ');cat.append(o)});
function render(){let term=q.value.toLowerCase(),rows=images.filter(x=>(!cat.value||x.category===cat.value)&&(x.title+' '+x.filename+' '+x.category).toLowerCase().includes(term));grid.replaceChildren();document.getElementById('status').textContent=rows.length+' of '+images.length+' images';
for(const x of rows){let card=document.createElement('article');card.className='item';let im=document.createElement('img');im.src=x.data;im.alt=x.title;let meta=document.createElement('div');meta.className='meta';let b=document.createElement('b');b.textContent=x.title;let small=document.createElement('small');small.textContent=x.category+' · '+x.filename;let btn=document.createElement('button');btn.textContent='Save image';btn.onclick=()=>{let a=document.createElement('a');a.href=x.data;a.download=x.filename;a.click()};meta.append(b,small,document.createElement('br'),btn);card.append(im,meta);grid.append(card)}}
q.addEventListener('input',render);cat.addEventListener('change',render);render();
</script></body></html>"""
    OUTPUT.write_text(page.replace("__IMAGE_DATA__", payload), encoding="utf-8")
    print(f"Built {OUTPUT.name}: {len(items)} images, {OUTPUT.stat().st_size:,} bytes")

if __name__ == "__main__":
    build()
