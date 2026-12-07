#!/usr/bin/env python3
"""Read-only safety audit for the 808.news migration tree."""
from pathlib import Path
import re, sys
ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "application"
RULES = [
    ("423 Supabase project", re.compile(r"kdiwehqtezlhecxsoysj\.supabase\.co", re.I)),
    ("423 production domain", re.compile(r"https?://(?:www\.)?423\.news", re.I)),
    ("Tennessee-only geographic references", re.compile(r"\b(?:Chattanooga|Cleveland,? TN|Hamilton County|Bradley County|Ocoee River|Tellico Plains|Cherokee National Forest|Tennessee)\b", re.I)),
    ("423-only runtime identifiers", re.compile(r"\b(?:Push423|Embed423|News423)\b")),
]
SKIP = {".svg", ".png", ".jpg", ".jpeg", ".webp", ".woff", ".woff2", ".ico", ".mp4", ".webm"}
def main():
    findings=[]
    scanned=0
    for p in APP.rglob("*"):
        if not p.is_file() or p.suffix.lower() in SKIP: continue
        scanned += 1
        try: data=p.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError): continue
        for label, pattern in RULES:
            for m in pattern.finditer(data):
                line=data.count("\n",0,m.start())+1
                findings.append((p.relative_to(ROOT).as_posix(),line,label,m.group(0)))
    print(f"Scanned {scanned} text application files.")
    if findings:
        print(f"Found {len(findings)} potential carryovers:")
        for path,line,label,match in findings[:250]:
            print(f"{path}:{line}: {label}: {match}")
        print("Informational audit: review every finding before deployment.")
        return 1
    print("No configured carryover patterns found.")
    return 0
if __name__ == "__main__": sys.exit(main())
