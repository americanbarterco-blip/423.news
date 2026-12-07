#!/usr/bin/env python3
"""Install the packaged Claudia image library into its public Supabase Storage bucket."""
from __future__ import annotations
import json, mimetypes, os, sys, urllib.error, urllib.parse, urllib.request, zipfile
from pathlib import Path

ZIP_PATH=Path(sys.argv[1] if len(sys.argv)>1 else "claudia_green_editorial_image_library.zip")
BASE=os.getenv("SUPABASE_URL","").rstrip("/")
KEY=os.getenv("SUPABASE_SERVICE_ROLE_KEY","").strip()
BUCKET="claudia-editorial-library"
EXPECTED=95

def request(path, method="GET", data=None, headers=None):
    h={"apikey":KEY,"Authorization":"Bearer "+KEY}
    h.update(headers or {})
    req=urllib.request.Request(BASE+"/"+path.lstrip("/"),data=data,headers=h,method=method)
    with urllib.request.urlopen(req,timeout=60) as response:
        return response.status,response.read()

def main():
    if not BASE or not KEY: raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.")
    if not ZIP_PATH.is_file(): raise FileNotFoundError("Image-library ZIP not found: "+str(ZIP_PATH))
    with zipfile.ZipFile(ZIP_PATH) as z:
        files=[n for n in z.namelist() if n.lower().endswith((".jpg",".jpeg",".png",".webp")) and "/contact_sheets/" not in n]
        if len(files)!=EXPECTED:
            raise RuntimeError(f"Expected {EXPECTED} individual image files; found {len(files)}. Nothing uploaded.")
        manifest_name=next((n for n in z.namelist() if n.endswith("/manifest.json")),None)
        if not manifest_name: raise RuntimeError("Image manifest missing; nothing uploaded.")
        manifest=json.loads(z.read(manifest_name))
        if int(manifest.get("asset_count",0))!=EXPECTED: raise RuntimeError("Manifest count mismatch; nothing uploaded.")
        # Create a public read bucket if it does not already exist.
        try:
            request("storage/v1/bucket/"+BUCKET)
        except urllib.error.HTTPError as e:
            if e.code not in (404,400): raise
            payload=json.dumps({"id":BUCKET,"name":BUCKET,"public":True,"file_size_limit":10485760,"allowed_mime_types":["image/jpeg","image/png","image/webp"]}).encode()
            try: request("storage/v1/bucket","POST",payload,{"Content-Type":"application/json"})
            except urllib.error.HTTPError as create_error:
                if create_error.code not in (409,): raise
        uploaded=0
        for name in files:
            prefix="claudia_editorial_image_library/"
            relative=name.split(prefix,1)[1] if prefix in name else name.split("/")[-1]
            if "/" not in relative: raise RuntimeError("Image missing category folder: "+name)
            payload=z.read(name)
            if not payload: raise RuntimeError("Empty image file: "+name)
            encoded="/".join(urllib.parse.quote(part,safe="") for part in relative.split("/"))
            mime=mimetypes.guess_type(relative)[0] or "image/jpeg"
            request("storage/v1/object/"+BUCKET+"/"+encoded,"POST",payload,{"Content-Type":mime,"x-upsert":"true"})
            uploaded+=1
        print(json.dumps({"bucket":BUCKET,"uploaded":uploaded,"public":True,"manifest_assets":EXPECTED},indent=2))
if __name__=="__main__": main()
