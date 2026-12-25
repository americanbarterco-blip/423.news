#!/usr/bin/env python3
"""Static site coverage and link audit for 423.news; read-only, no deploy/publish."""
from __future__ import annotations
import argparse, json, re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

HTML_LINK=re.compile(r'''(?:href|src)\s*=\s*["']([^"']+)["']''',re.I)
META_DESCRIPTION=re.compile(r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']+)["\']',re.I)
TITLE=re.compile(r'<title>(.*?)</title>',re.I|re.S)
CANONICAL=re.compile(r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']([^"\']+)["\']',re.I)

class InternalLinkParser(HTMLParser):
    """Extract real HTML href/src attributes without parsing JavaScript strings."""
    def __init__(self):
        super().__init__()
        self.links=[]

    def handle_starttag(self, tag, attrs):
        for name,value in attrs:
            if name and name.lower() in {"href","src"} and value:
                self.links.append(value)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag,attrs)


def extract_html_links(source):
    parser=InternalLinkParser()
    parser.feed(source)
    return parser.links



def classify_link(value):
    v=value.strip()
    if not v or v.startswith(('#','javascript:','mailto:','tel:','data:')): return None
    parsed=urlparse(v)
    if parsed.scheme or parsed.netloc:return None
    return parsed.path or None


def read_internal_rewrites(root):
    """Read Cloudflare Pages _redirects so clean URLs are checked against their real files."""
    rules={}
    redirects=root/'_redirects'
    if not redirects.exists():return rules
    for line in redirects.read_text(encoding='utf-8',errors='replace').splitlines():
        line=line.strip()
        if not line or line.startswith('#'):continue
        parts=line.split()
        if len(parts)<3:continue
        source,target,status=parts[:3]
        if source.startswith('/') and target.startswith('/') and status in {'200','301','302','307','308'}:
            rules[source]=target
    return rules


def resolve_target(root,href,rewrites=None,source_file=None):
    path=classify_link(href)
    if path is None:return None
    rewrites=rewrites or {}
    seen=set()
    # Cloudflare clean-URL rules apply to root-relative paths. Relative paths
    # resolve from the page containing the link, as browsers resolve them.
    if path.startswith('/'):
        for _ in range(8):
            if path in seen:return root/'__redirect_cycle__'
            seen.add(path)
            target=rewrites.get(path)
            if not target:break
            path=target
        candidate=root/path.lstrip('/') if path.startswith('/') else root/path
    else:
        base=Path(source_file).parent if source_file else Path('.')
        candidate=root/base/path
    candidate=candidate.resolve()
    if root.resolve() not in (candidate,*candidate.parents):return None
    if candidate.is_dir():candidate=candidate/'index.html'
    return candidate


def audit(root):
    root=Path(root).resolve(); entry=root/'index.html'
    if not entry.exists(): raise FileNotFoundError(f'Missing site entry: {entry}')
    rewrites=read_internal_rewrites(root)
    pages=sorted(path for path in root.rglob('*.html')
                 if not any(part in {'.git','node_modules','dist','build','coverage'} for part in path.relative_to(root).parts))
    checked=[];missing=[]
    for page in pages:
        source=page.read_text(encoding='utf-8',errors='replace')
        for href in sorted(set(extract_html_links(source))):
            target=resolve_target(root,href,rewrites,page.relative_to(root))
            if target is None:continue
            row={'source':str(page.relative_to(root)),'href':href,'target':str(target.relative_to(root))}
            if target.exists():checked.append(row)
            else:missing.append(row)
    source=entry.read_text(encoding='utf-8',errors='replace')
    title=TITLE.search(source); description=META_DESCRIPTION.search(source); canonical=CANONICAL.search(source)
    checks={'entrypoint':True,'title':bool(title and title.group(1).strip()),'meta_description':bool(description and description.group(1).strip()),'canonical':bool(canonical and canonical.group(1).strip())}
    issues=[]
    for key,val in checks.items():
        if not val:issues.append('Missing/empty '+key)
    if missing:issues.append(f'{len(missing)} broken local links found across {len(pages)} HTML pages')
    report={'site_root':str(root),'entrypoint':'index.html','pages_scanned':len(pages),'checked_local_links':len(checked),'missing_local_links':missing,'metadata_checks':checks,'issues':issues,'status':'needs_attention' if issues else 'pass'}
    return report


def main():
    ap=argparse.ArgumentParser();ap.add_argument('--root',default='.');ap.add_argument('--json-out',default='claudia-site-coverage.json');args=ap.parse_args()
    result=audit(args.root);Path(args.json_out).write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8')
    print(f"423.news coverage audit: {result['status']} | local links checked: {result['checked_local_links']} | broken: {len(result['missing_local_links'])}")
    for issue in result['issues']:print('ISSUE:',issue)
    for item in result['missing_local_links']:print('BROKEN:',item['href'],'->',item['target'])
if __name__=='__main__':main()
