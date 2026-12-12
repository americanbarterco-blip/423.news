// Supabase Edge Function named "admin" (Verify JWT is OFF; it checks its own session token).
// The signing secret and password hash live in the admin_auth table. Optional env overrides: SESSION_SECRET, ADMIN_PASSWORD, ADMIN_TABLES.
// CHANGES in this version: news_ads and news_ad_settings are always allowed tables; "uploadAd" (small images) and "adUploadUrl" (large files, incl. video) actions; deleteFile also works on the news-ads bucket.
const DEFAULT_TABLES = 'news_profiles,news_posts,news_comments,news_streams,news_reports,news_scores,news_headlines,events,hotspots';
const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey', 'Content-Type': 'application/json' };
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
async function pbk(pw: string, salt: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' }, k, 256));
}
let _sec = '';
async function secret() {
  if (_sec) return _sec;
  _sec = Deno.env.get('SESSION_SECRET') || ((await (await rest('admin_auth?id=eq.1&select=secret')).json())[0] || {}).secret || '';
  return _sec;
}
async function hmac(s: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(await secret()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(s)));
}
async function valid(tok: unknown) {
  const [exp, sig] = String(tok || '').split('.');
  return !!sig && Number(exp) > Date.now() && same(sig, await hmac(exp));
}
const rest = (path: string, o: RequestInit & { prefer?: string } = {}) => fetch(`${URL_}/rest/v1/${path}`, {
  method: o.method, body: o.body,
  headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', Prefer: o.prefer || 'return=representation' }
});
async function check(pw: string) { // 'ok' | 'bad' | 'locked' — 5 wrong tries locks for 15 minutes
  const r = (await (await rest('admin_auth?id=eq.1')).json())[0] || {};
  if (r.locked_until && new Date(r.locked_until) > new Date()) return 'locked';
  const ok = r.hash ? same(await pbk(pw, r.salt), r.hash) : same(pw, Deno.env.get('ADMIN_PASSWORD') || '\u0000');
  let fails = ok ? 0 : (r.fails || 0) + 1, lock: string | null = null;
  if (fails >= 5) { fails = 0; lock = new Date(Date.now() + 15 * 60000).toISOString(); }
  await rest('admin_auth', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
    body: JSON.stringify({ id: 1, salt: r.salt ?? null, hash: r.hash ?? null, fails, locked_until: lock }) });
  return ok ? 'ok' : 'bad';
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: H });
  const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
  if (!await secret()) return j({ error: 'not configured' }, 500);
  let b: any = {}; try { b = await req.json(); } catch { /* empty */ }
  const a = b.action;
  if (a === 'login') {
    const c = await check(String(b.password || ''));
    if (c === 'locked') return j({ error: 'locked' }, 429);
    if (c !== 'ok') return j({ error: 'bad' }, 401);
    const exp = Date.now() + 12 * 3600000;
    return j({ token: exp + '.' + await hmac(String(exp)), expiresAt: exp });
  }
  if (!await valid(b.token)) return j({ error: 'auth' }, 401);
  const tables = (Deno.env.get('ADMIN_TABLES') || DEFAULT_TABLES).split(',').map(s => s.trim()).filter(s => /^[a-z0-9_]+$/.test(s));
  for (const t of ['news_ads', 'news_ad_settings']) if (!tables.includes(t)) tables.push(t);
  if (a === 'gamehubStats') {
    const r = await fetch(`${URL_}/rest/v1/rpc/gamehub_admin_stats`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok) return j({ error: 'stats' }, 502);
    return j(await r.json());
  }
  if (a === 'siteAnalyticsStats') {
    const days = Math.max(1, Math.min(365, Number(b.days) || 30));
    const r = await fetch(`${URL_}/rest/v1/rpc/site_analytics_admin_stats`, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_days: days })
    });
    if (!r.ok) return j({ error: 'site_analytics_stats' }, 502);
    return j(await r.json());
  }
  if (a === 'tables') return j({ tables });
  if (a === 'change') {
    const nw = String(b.next || '');
    if (nw.length < 10) return j({ error: 'short' }, 400);
    const c = await check(String(b.current || ''));
    if (c === 'locked') return j({ error: 'locked' }, 429);
    if (c !== 'ok') return j({ error: 'bad' }, 401);
    const salt = crypto.randomUUID();
    await rest('admin_auth', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
      body: JSON.stringify({ id: 1, salt, hash: await pbk(nw, salt), fails: 0, locked_until: null }) });
    return j({ ok: true });
  }
  if (a === 'deleteFile') { // remove a photo/video/ad image from the news-media or news-ads bucket
    const u = String(b.url || '');
    for (const bucket of ['news-media', 'news-ads']) {
      const base = `${URL_}/storage/v1/object/public/${bucket}/`;
      if (!u.startsWith(base)) continue;
      const path = u.slice(base.length).split('?')[0];
      if (!path || path.includes('..')) return j({ error: 'url' }, 400);
      const r = await fetch(`${URL_}/storage/v1/object/${bucket}/${path}`, { method: 'DELETE', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
      return j({ ok: r.ok }, r.ok ? 200 : 400);
    }
    return j({ error: 'url' }, 400);
  }
  if (a === 'uploadAd') { // upload an ad image (base64) to the public news-ads bucket; returns its URL
    const mime = String(b.type || '');
    const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' } as Record<string, string>)[mime];
    if (!ext) return j({ error: 'type' }, 400);
    let bytes: Uint8Array;
    try { bytes = Uint8Array.from(atob(String(b.data || '')), c => c.charCodeAt(0)); } catch { return j({ error: 'data' }, 400); }
    if (!bytes.length || bytes.length > 3 * 1024 * 1024) return j({ error: 'size' }, 400);
    const path = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const r = await fetch(`${URL_}/storage/v1/object/news-ads/${path}`, {
      method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': mime, 'x-upsert': 'false' }, body: new Uint8Array(bytes).buffer });
    return r.ok ? j({ url: `${URL_}/storage/v1/object/public/news-ads/${path}` }) : j({ error: 'upload' }, 400);
  }
  if (a === 'adUploadUrl') { // returns a one-time upload URL so the browser can send a big file (video) straight to storage
    const mime = String(b.type || '');
    const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm' } as Record<string, string>)[mime];
    if (!ext) return j({ error: 'type' }, 400);
    if (!(Number(b.size) > 0) || Number(b.size) > 25 * 1024 * 1024) return j({ error: 'size' }, 400);
    const path = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const r = await fetch(`${URL_}/storage/v1/object/upload/sign/news-ads/${path}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok) return j({ error: 'sign' }, 400);
    const d = await r.json(); const token = d.token || String(d.url || '').split('token=')[1] || '';
    if (!token) return j({ error: 'sign' }, 400);
    return j({ uploadUrl: `${URL_}/storage/v1/object/upload/sign/news-ads/${path}?token=${token}`, url: `${URL_}/storage/v1/object/public/news-ads/${path}` });
  }
  if (a === 'deleteUser') { // remove a login (auth user)
    const uid = String(b.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(uid)) return j({ error: 'id' }, 400);
    const r = await fetch(`${URL_}/auth/v1/admin/users/${uid}`, { method: 'DELETE', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
    return j({ ok: r.ok }, r.ok ? 200 : 400);
  }
  // Claudia Green private draft/media review console. Nothing in this route publishes.
  if (a === 'claudiaQueue') {
    const [draftsR, mediaR] = await Promise.all([
      rest('claudia_story_drafts?select=id,lead_id,title,summary,body_markdown,status,verification_status,source_count,author_agent,editor_notes,created_at&order=created_at.desc&limit=100'),
      rest('claudia_story_media?select=id,lead_id,bucket,object_path,media_type,size_bytes,caption,alt_text,credit,source_url,rights_basis,status,created_at&order=created_at.desc&limit=100')
    ]);
    if (!draftsR.ok || !mediaR.ok) return j({error:'claudia_review_read'},500);
    const drafts=await draftsR.json(), rawMedia=await mediaR.json();
    const media=await Promise.all(rawMedia.map(async (item:any)=>{
      const bucket=String(item.bucket||'claudia-media-staging');
      const objectPath=String(item.object_path||'').split('/').map(encodeURIComponent).join('/');
      const signedR=await fetch(URL_+'/storage/v1/object/sign/'+bucket+'/'+objectPath,{method:'POST',
        headers:{apikey:KEY,Authorization:'Bearer '+KEY,'Content-Type':'application/json'},body:JSON.stringify({expiresIn:600})});
      if(!signedR.ok)return {...item,preview_url:null};
      const signed=await signedR.json(), path=String(signed.signedURL||signed.signedUrl||'');
      const preview=path.startsWith('http')?path:path?URL_+'/storage/v1'+path:null;
      return {...item,preview_url:preview};
    }));
    return j({drafts,media});
  }
  if (a === 'claudiaDraftReview') {
    const id=String(b.id||''), status=String(b.status||'');
    if (!/^[0-9a-f-]{36}$/i.test(id) || !['approved','rejected'].includes(status)) return j({error:'review_input'},400);
    const r=await rest('claudia_story_drafts?id=eq.'+encodeURIComponent(id)+'&status=eq.needs_review',{method:'PATCH',body:JSON.stringify({status,editor_notes:String(b.notes||'').slice(0,2000)}),prefer:'return=representation'});
    if (!r.ok) return j({error:'draft_review'},400);
    const rows=await r.json(); if(!rows.length) return j({error:'draft_not_pending'},409);
    return j({ok:true,draft:rows[0]});
  }
  if (a === 'claudiaMediaReview') {
    const id=String(b.id||''), status=String(b.status||'');
    if (!/^[0-9a-f-]{36}$/i.test(id) || !['approved','rejected'].includes(status)) return j({error:'review_input'},400);
    const patch:any={status};
    if(status==='approved'){
      const rights=String(b.rights_basis||'').trim(), credit=String(b.credit||'').trim(), source=String(b.source_url||'').trim();
      if(rights.length<30 || !/(own|permission|licen[cs]e|public domain|creative commons|authorized|written consent|work for hire)/i.test(rights))
        return j({error:'Approval requires a specific ownership, license, or permission statement (at least 30 characters).'},400);
      if(!credit || credit.length>300) return j({error:'A valid image credit is required.'},400);
      if(source && !/^https:\/\//i.test(source)) return j({error:'Image source must be an HTTPS URL.'},400);
      patch.rights_basis=rights.slice(0,500); patch.credit=credit; if(source)patch.source_url=source;
    }
    const r=await rest('claudia_story_media?id=eq.'+encodeURIComponent(id)+'&status=eq.staged',{method:'PATCH',body:JSON.stringify(patch),prefer:'return=representation'});
    if (!r.ok) return j({error:'media_review'},400);
    const rows=await r.json(); if(!rows.length) return j({error:'media_not_staged'},409);
    return j({ok:true,media:rows[0]});
  }
  // Spanish editorial workflow. Source material is read-only; only approved translations
  // are exposed to public visitors by the migration's RLS policy.
  const translationSources = ['news_posts', 'events', 'news_headlines'];
  const contentFor = (table: string, row: any): Record<string, string> => table === 'news_posts'
    ? { title: row.title || '', body: row.body || '' }
    : table === 'events'
      ? { title: row.title || '', description: row.description || '' }
      : { title: row.title || '' };
  const updatedFor = (table: string, row: any) => row.updated_at || row.created_at || row.published || row.starts_at || null;
  if (a === 'translationQueue') {
    const now = new Date().toISOString();
    const [postsR, eventsR, headlinesR, translationsR] = await Promise.all([
      rest('news_posts?select=id,section,slug,title,body,status,updated_at,created_at&status=eq.published&section=in.(news,community,sports,schools,outdoors,government)&order=updated_at.desc&limit=200'),
      rest('events?select=id,title,description,starts_at,location,city,created_at&starts_at=gte.' + encodeURIComponent(now) + '&order=starts_at.asc&limit=100'),
      rest('news_headlines?select=id,league,title,url,source,published,created_at&published=not.is.null&order=published.desc&limit=100'),
      rest('news_translations?select=*&locale=eq.es&limit=1000')
    ]);
    for (const r of [postsR, eventsR, headlinesR, translationsR]) if (!r.ok) return j({ error: 'translation_read' }, 500);
    const [posts, events, headlines, translations] = await Promise.all([postsR.json(), eventsR.json(), headlinesR.json(), translationsR.json()]);
    const byKey = new Map((translations || []).map((x: any) => [x.source_table + ':' + x.source_id, x]));
    const items = [
      ...(posts || []).map((row: any) => ({ source_table: 'news_posts', source_id: String(row.id), section: row.section, source_title: row.title, source_content: contentFor('news_posts', row), source_updated_at: updatedFor('news_posts', row), row })),
      ...(events || []).map((row: any) => ({ source_table: 'events', source_id: String(row.id), section: 'events', source_title: row.title, source_content: contentFor('events', row), source_updated_at: updatedFor('events', row), row })),
      ...(headlines || []).map((row: any) => ({ source_table: 'news_headlines', source_id: String(row.id), section: 'sports', source_title: row.title, source_content: contentFor('news_headlines', row), source_updated_at: updatedFor('news_headlines', row), row }))
    ].map((item: any) => {
      const translation: any = byKey.get(item.source_table + ':' + item.source_id) || null;
      const contentChanged = !!(translation && Object.keys(item.source_content).some((k: string) => String(item.source_content[k] || '') !== String(translation.original_content?.[k] || '')));
      const stale = !!(translation && (contentChanged || (translation.source_updated_at && item.source_updated_at &&
        new Date(item.source_updated_at).getTime() > new Date(translation.source_updated_at).getTime())));
      return { ...item, translation, stale };
    });
    const counts = { total: items.length, untranslated: 0, pending_review: 0, approved: 0, auto_published: 0, stale: 0 };
    for (const item of items) {
      const status = item.stale ? 'stale' : item.translation?.status || 'untranslated';
      if (status in counts) (counts as any)[status]++;
    }
    return j({ items, counts });
  }
  if (a === 'translationSave') {
    const table = String(b.source_table || ''), sourceId = String(b.source_id || '');
    const translated = b.translated_content && typeof b.translated_content === 'object' ? b.translated_content : {};
    if (!translationSources.includes(table) || !sourceId || sourceId.length > 180) return j({ error: 'source' }, 400);
    const required = table === 'news_posts' ? ['title', 'body'] : table === 'events' ? ['title', 'description'] : ['title'];
    if (required.some((k: string) => !String(translated[k] || '').trim())) return j({ error: 'translation_fields' }, 400);
    const select = table === 'news_posts' ? 'id,section,title,body,updated_at,created_at' :
      table === 'events' ? 'id,title,description,starts_at,created_at' : 'id,title,published,created_at';
    const sourceR = await rest(table + '?select=' + select + '&id=eq.' + encodeURIComponent(sourceId) + '&limit=1');
    if (!sourceR.ok) return j({ error: 'source_read' }, 500);
    const sourceRows = await sourceR.json();
    if (!sourceRows.length) return j({ error: 'source_missing' }, 404);
    const source = sourceRows[0], original = contentFor(table, source);
    const submittedOriginal = b.source_snapshot && typeof b.source_snapshot === 'object' ? b.source_snapshot : {};
    if (required.some((k: string) => String(submittedOriginal[k] || '') !== String(original[k] || ''))) return j({ error: 'source_changed' }, 409);
    const payload = {
      source_table: table, source_id: sourceId, locale: 'es',
      original_content: original, translated_content: translated,
      source_updated_at: updatedFor(table, source), status: 'pending_review',
      review_notes: String(b.review_notes || '').slice(0, 2000) || null, reviewed_at: null, approved_at: null, updated_at: new Date().toISOString()
    };
    const saveR = await rest('news_translations?on_conflict=source_table,source_id,locale', {
      method: 'POST', body: JSON.stringify(payload), prefer: 'resolution=merge-duplicates,return=representation'
    });
    if (!saveR.ok) return j({ error: 'translation_save' }, 400);
    return j({ ok: true, translation: (await saveR.json())[0] || payload });
  }
  if (a === 'translationApprove') {
    const table = String(b.source_table || ''), sourceId = String(b.source_id || '');
    if (!translationSources.includes(table) || !sourceId || sourceId.length > 180) return j({ error: 'source' }, 400);
    const existingR = await rest('news_translations?select=id,translated_content,original_content,source_updated_at,status&source_table=eq.' + table + '&source_id=eq.' + encodeURIComponent(sourceId) + '&locale=eq.es&limit=1');
    if (!existingR.ok) return j({ error: 'translation_read' }, 500);
    const existing = (await existingR.json())[0];
    const required = table === 'news_posts' ? ['title','body'] : table === 'events' ? ['title','description'] : ['title'];
    if (!existing || existing.status !== 'pending_review' || required.some((k: string) => !String(existing.translated_content?.[k] || '').trim())) return j({ error: 'translation_missing' }, 404);
    // No approval is allowed for stale text.
    const checkSelect = table === 'news_posts' ? 'id,title,body,updated_at,created_at' : table === 'events' ? 'id,title,description,created_at,starts_at' : 'id,title,published,created_at';
    const checkR = await rest(table + '?select=' + checkSelect + '&id=eq.' + encodeURIComponent(sourceId) + '&limit=1');
    if (!checkR.ok) return j({ error: 'source_read' }, 500);
    const current = (await checkR.json())[0];
    if (!current) return j({ error: 'source_missing' }, 404);
    const currentUpdated = updatedFor(table, current), currentContent = contentFor(table, current);
    const requiredContent = table === 'news_posts' ? ['title','body'] : table === 'events' ? ['title','description'] : ['title'];
    if (requiredContent.some((k: string) => String(currentContent[k] || '') !== String(existing.original_content?.[k] || ''))) return j({ error: 'source_changed' }, 409);
    if (existing.source_updated_at && currentUpdated && new Date(currentUpdated).getTime() > new Date(existing.source_updated_at).getTime()) return j({ error: 'source_changed' }, 409);
    const stamp = new Date().toISOString();
    const approveR = await rest('news_translations?source_table=eq.' + table + '&source_id=eq.' + encodeURIComponent(sourceId) + '&locale=eq.es', {
      method: 'PATCH', body: JSON.stringify({ status: 'approved', reviewed_at: stamp, approved_at: stamp, updated_at: stamp, review_notes: null })
    });
    return approveR.ok ? j({ ok: true }) : j({ error: 'translation_approve' }, 400);
  }

  // Claudia's reviewed Live Wire archive. The staff session protects both individual
  // publication and idempotent batch conversion of the existing reviewed wire archive.
  const claudiaSlug = (title: string, id: string) => {
    const base = String(title || 'wire-report').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/g, '') || 'wire-report';
    const suffix = String(id || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(-16) || 'report';
    return 'claudia-' + base + '-' + suffix;
  };
  const claudiaCategory = (report: any) => {
    // Every report explicitly labeled FIELD belongs in the main News section.
    // This takes precedence over incidental keywords in its headline or source URLs.
    if (String(report.kind || '').trim().toUpperCase() === 'FIELD') return { section: 'news', topic: null };
    const title = String(report.headline || '').toLowerCase();
    const urls = (Array.isArray(report.sources) ? report.sources : []).map((s: any) => String(s?.url || '')).join(' ').toLowerCase();
    const text = title + ' ' + urls;
    if (/\b(sports?|score|football|basketball|baseball|soccer|volleyball|wrestling|athletics|tennis|golf|mocs|vols|college roundup)\b|\/sports?\//i.test(text)) return { section: 'sports', topic: null };
    if (/\b(weather|forecast|storm|tornado|flood|rain|snow|temperature|cold front|heat advisory|wind advisory|meteorolog)\b|\/weather\//i.test(text)) return { section: 'news', topic: 'weather' };
    if (/\b(traffic|crash|collision|road closure|bridge closure|interstate|highway|lane closure|detour|roadwork|commute|transportation)\b|\/traffic\//i.test(text)) return { section: 'news', topic: 'traffic' };
    if (/\b(school|education|student|teacher|campus|university|school board|classroom|graduation)\b|\/education\//i.test(text)) return { section: 'schools', topic: null };
    if (/\b(outdoors?|wildlife|fishing|hunting|hiking|trail|conservation|camping|state park)\b|\/outdoors?\//i.test(text)) return { section: 'outdoors', topic: null };
    if (/\b(government|city council|county commission|mayor|election|legislature|lawmakers|court|ordinance|public meeting|sheriff|police department)\b/i.test(text)) return { section: 'government', topic: null };
    return { section: 'news', topic: null };
  };
  const claudiaBody = (report: any) => {
    const confidence = String(report.confidence || 'developing').toLowerCase();
    const status = confidence === 'confirmed' ? 'CONFIRMED' : confidence === 'developing' ? 'DEVELOPING' : confidence.toUpperCase();
    const sources = (Array.isArray(report.sources) ? report.sources : []).slice(0, 12).map((source: any) => {
      const label = String(source?.label || source?.name || 'Original report').trim().slice(0, 140);
      const url = String(source?.url || '').trim();
      return /^https:\/\/[^\s]+$/i.test(url) ? 'Source: ' + label + ' | ' + url : 'Source: ' + label;
    });
    const uncertainty = (Array.isArray(report.uncertain) ? report.uncertain : [])
      .map((item: any) => String(item || '').trim()).filter(Boolean).slice(0, 8);
    return [
      'Claudia Green’s Live Wire desk has archived this reviewed report for 423.news readers.',
      String(report.summary || 'See the linked original report for the full details.').slice(0, 1800),
      'Live Wire desk status: ' + status + '. This label is preserved from the original report and does not mean every detail has been independently confirmed by 423.news.',
      report.dateline ? 'Reported area: ' + String(report.dateline).slice(0, 160) : '',
      uncertainty.length ? 'Verification notes: ' + uncertainty.join(' ') : '',
      sources.length ? 'Original reporting and source links:\n\n' + sources.join('\n\n') : 'Original source details were not supplied with this wire record.',
      'Archive record ID: ' + String(report.id || '')
    ].filter(Boolean).join('\n\n').slice(0, 12000);
  };
  const claudiaLibraryImage = (report: any, section: string, topic: string | null) => {
    const text = (String(report.headline || '') + ' ' + String(report.summary || '')).toLowerCase();
    let category = 'community';
    if (/police|sheriff|arrest|crime|court|judge|lawsuit|charged/.test(text)) category = 'law';
    else if (/fire department|firefighter|structure fire|wildfire/.test(text)) category = 'fire';
    else if (/ambulance|\bems\b|medical response|rescue squad/.test(text)) category = 'ems';
    else if (/tornado|storm|weather|flood|rain|snow|wind warning|lightning/.test(text) || topic === 'weather') category = 'weather';
    else if (/crash|traffic|road closure|highway|bridge closure|detour/.test(text) || topic === 'traffic') category = 'transportation';
    else if (/election|ballot|candidate|campaign|vote/.test(text)) category = 'politics';
    else if (/restaurant|food|coffee|menu|chef|pizza|burger/.test(text)) category = 'food';
    else if (/business|store|shop|company|jobs|employer|opening|closing/.test(text)) category = 'business';
    else if (/school|student|teacher|district|college|university|graduation/.test(text) || section === 'schools') category = 'education';
    else if (/hospital|healthcare|clinic|health department/.test(text)) category = 'health';
    else if (/concert|festival|parade|event|fair|celebration/.test(text)) category = 'events';
    else if (/farm|agriculture|crop|livestock|farmers market/.test(text)) category = 'agriculture';
    else if (/hunting|fishing|hiking|trail|wildlife|outdoors|park|camping/.test(text) || section === 'outdoors') category = 'outdoors';
    else if (/city council|county commission|mayor|government|legislation|ordinance/.test(text) || section === 'government') category = 'government';
    else if (section === 'sports') category = 'sports';
    const names: Record<string, string[]> = {
      law: ['set_b_police_cruiser_response.jpg','set_b_handcuffs_law_enforcement_symbol.jpg'],
      fire: ['set_b_fire_engine_response.jpg'], ems: ['set_b_ems_ambulance_response.jpg'],
      weather: ['set_b_tornado_rural_landscape.jpg','set_b_lightning_storm.jpg'],
      transportation: ['set_b_road_construction_excavator.jpg','set_c_interstate_highway_sign.jpg'],
      politics: ['set_b_voting_ballot.jpg'], food: ['set_b_local_burger_restaurant.jpg'],
      business: ['set_b_local_retail_storefront.jpg'], education: ['set_b_school_bus.jpg'],
      health: ['set_b_hospital_building.jpg'], events: ['set_b_community_concert.jpg'],
      agriculture: ['set_b_farmers_market_produce.jpg'], outdoors: ['set_b_tennessee_waterfall.jpg'],
      government: ['set_b_tennessee_state_flag.jpg'], sports: ['set_b_american_football.jpg'],
      community: ['set_b_chattanooga_skyline_sunset.jpg']
    };
    const files = names[category] || names.community;
    const filename = files[0];
    return { url: URL_ + '/storage/v1/object/public/claudia-editorial-library/' + category + '/' + filename, category, illustrative: true };
  };
  const pageFeatureImage = async (pageUrl: string) => {
    try {
      const response = await fetch(pageUrl, { headers: { 'User-Agent': '423.news-Claudia/1.0', 'Accept': 'text/html' }, signal: AbortSignal.timeout(7000) });
      if (!response.ok) return null;
      const html = (await response.text()).slice(0, 2_000_000);
      const tags = html.match(/<meta\b[^>]*>/gi) || [];
      for (const tag of tags) {
        const key = (tag.match(/(?:property|name)=["'](og:image|og:image:url|twitter:image|twitter:image:src)["']/i) || [])[1];
        const content = (tag.match(/content=["']([^"']+)["']/i) || [])[1];
        if (!key || !content) continue;
        const candidate = new URL(content, pageUrl);
        if (candidate.protocol === 'https:' || candidate.protocol === 'http:') return candidate.toString();
      }
    } catch { /* continue to deep search and the local image library */ }
    return null;
  };
  const resolveClaudiaStoryImage = async (report: any, section: string, topic: string | null) => {
    const sources = Array.isArray(report.sources) ? report.sources : [];
    const pages = sources.map((item: any) => String(item?.url || '').trim()).filter((url: string) => /^https?:\/\//i.test(url)).slice(0, 5);
    for (const page of pages) {
      const captureToken = Deno.env.get('CLAUDIA_IMAGE_CAPTURE_TOKEN') || '';
      if (captureToken) {
        try {
          const captureResponse = await fetch(Deno.env.get('CLAUDIA_IMAGE_CAPTURE_URL') || 'https://423.news/api/internal/claudia-image-capture', {
            method: 'POST', headers: { 'Authorization': 'Bearer ' + captureToken, 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: page }), signal: AbortSignal.timeout(18000)
          });
          if (captureResponse.ok) {
            const captured = await captureResponse.json();
            const capturedUrl = String(captured.image_url || '');
            if (capturedUrl.startsWith('https://')) return { url: capturedUrl, source: page, credit: 'Original reporting source', illustrative: false };
          }
        } catch (error) { console.warn('Claudia Browser Run image extraction failed', String(error)); }
      }
      const image = await pageFeatureImage(page);
      if (image) return { url: image, source: page, credit: 'Original reporting source', illustrative: false };
    }
    const serper = Deno.env.get('SERPER_API_KEY') || '';
    if (serper) {
      try {
        const q = '"' + String(report.headline || '').slice(0, 170) + '" ' + String(report.dateline || 'Tennessee').slice(0, 80);
        const response = await fetch('https://google.serper.dev/search', {
          method: 'POST', headers: { 'X-API-KEY': serper, 'Content-Type': 'application/json' },
          body: JSON.stringify({ q, num: 8 }), signal: AbortSignal.timeout(9000)
        });
        if (response.ok) {
          const data = await response.json();
          const wanted = new Set((String(report.headline || '').toLowerCase().match(/[a-z0-9]{4,}/g) || []));
          for (const result of (data.organic || []).slice(0, 8)) {
            const page = String(result.link || '');
            if (!/^https?:\/\//i.test(page) || pages.includes(page)) continue;
            const observed = new Set((String(result.title || '').toLowerCase().match(/[a-z0-9]{4,}/g) || []));
            const overlap = [...wanted].filter(word => observed.has(word)).length / Math.max(1, Math.min(wanted.size, 8));
            if (wanted.size && overlap < 0.35) continue;
            const image = await pageFeatureImage(page);
            if (image) return { url: image, source: page, credit: String(result.source || new URL(page).hostname).slice(0, 200), illustrative: false };
          }
        }
      } catch { /* local library remains the final fallback */ }
    }
    return { ...claudiaLibraryImage(report, section, topic), source: '', credit: '', illustrative: true };
  };
  if (a === 'claudiaStoryQueue') {
    const [reportsR, postsR] = await Promise.all([
      rest('news_reports?select=id,ts,kind,dateline,confidence,headline,summary,sources,uncertain,published&published=eq.true&order=ts.desc&limit=100'),
      rest('news_posts?select=slug,status&slug=like.claudia-*')
    ]);
    if (!reportsR.ok || !postsR.ok) return j({ error: 'claudia_queue_read' }, 500);
    const reports = await reportsR.json(), posts = await postsR.json();
    const existingBySlug = new Map((posts || []).map((p: any) => [String(p.slug || ''), p]));
    return j({ reports: (reports || []).map((report: any) => {
      const slug = claudiaSlug(report.headline, String(report.id));
      const existing: any = existingBySlug.get(slug);
      return { ...report, suggested_section: claudiaCategory(report).section, suggested_topic: claudiaCategory(report).topic, story_slug: existing?.slug || null, story_status: existing?.status || null };
    }) });
  }
  if (a === 'archiveClaudiaBatch') {
    const offset = Math.max(0, Math.min(24000, Number.isFinite(Number(b.offset)) ? Math.floor(Number(b.offset)) : 0));
    const limit = Math.max(1, Math.min(50, Number.isFinite(Number(b.limit)) ? Math.floor(Number(b.limit)) : 40));
    const reportsR = await rest('news_reports?select=id,ts,kind,dateline,confidence,headline,summary,sources,uncertain,published&published=eq.true&order=ts.asc,id.asc&limit=' + limit + '&offset=' + offset);
    if (!reportsR.ok) return j({ error: 'claudia_archive_read' }, 500);
    const reports = await reportsR.json();
    if (!reports.length) return j({ ok: true, offset, scanned: 0, created: 0, skipped: 0, done: true });
    const candidates = reports.filter((r: any) => r && r.id && String(r.headline || '').trim().length >= 3)
      .map(async (report: any) => {
        const category = claudiaCategory(report);
        const stamp = report.ts && !Number.isNaN(new Date(report.ts).getTime()) ? new Date(report.ts).toISOString() : new Date().toISOString();
        // Resolve the original source's Open Graph/Twitter photograph first; use the
        // relevant editorial-library image only when the source provides no image.
        const art = await resolveClaudiaStoryImage(report, category.section, category.topic);
        const imageNote = art.illustrative
          ? '\n\n*Illustrative fallback image from the 423.news image library; it is not a photograph of this specific event.*'
          : '\n\n*Image/source attribution: ' + String(art.credit || 'Original reporting source').slice(0, 200) + '*\n\n*Original image source: [' + art.source + '](' + art.source + ')*\n\n*Third-party media is displayed from its original source; 423.news does not claim ownership.*';
        return {
          slug: claudiaSlug(report.headline, String(report.id)),
          section: category.section,
          topic: category.topic,
          title: String(report.headline).trim().slice(0, 200),
          body: claudiaBody(report) + imageNote,
          author_name: 'Claudia Green',
          author_id: null,
          status: 'published',
          image_url: art.url,
          created_at: stamp,
          updated_at: new Date().toISOString()
        };
      });
    if (!candidates.length) return j({ ok: true, offset, scanned: reports.length, created: 0, skipped: reports.length, done: reports.length < limit });
    const resolvedCandidates = await Promise.all(candidates);
    const slugFilter = resolvedCandidates.map((p: any) => p.slug).join(',');
    const existingR = await rest('news_posts?select=slug,section&slug=in.(' + encodeURIComponent(slugFilter) + ')');
    if (!existingR.ok) return j({ error: 'claudia_archive_duplicate_check' }, 500);
    const existingRows = await existingR.json();
    const existingBySlug = new Map((existingRows || []).map((p: any) => [String(p.slug), p]));
    const existing = new Set(existingBySlug.keys());

    // Repair previously archived FIELD reports in place. Do not create duplicate posts.
    let recategorized = 0;
    for (const report of reports) {
      if (String(report.kind || '').trim().toUpperCase() !== 'FIELD') continue;
      const slug = claudiaSlug(report.headline, String(report.id));
      const prior: any = existingBySlug.get(slug);
      if (!prior || prior.section === 'news') continue;
      const fixR = await rest('news_posts?slug=eq.' + encodeURIComponent(slug), {
        method: 'PATCH', body: JSON.stringify({ section: 'news', topic: null }), prefer: 'return=minimal'
      });
      if (!fixR.ok) return j({ error: 'claudia_field_recategorize', slug }, 400);
      recategorized++;
    }

    const fresh = resolvedCandidates.filter((p: any) => !existing.has(p.slug));
    let created = 0;
    if (fresh.length) {
      const saveR = await rest('news_posts', { method: 'POST', body: JSON.stringify(fresh), prefer: 'return=representation' });
      if (!saveR.ok) {
        const detail = await saveR.text();
        return j({ error: 'claudia_archive_insert', detail: detail.slice(0, 500), offset }, 400);
      }
      created = (await saveR.json()).length;
    }
    return j({ ok: true, offset, scanned: reports.length, created, recategorized, skipped: reports.length - created, done: reports.length < limit, next_offset: offset + reports.length });
  }
  if (a === 'publishClaudiaStory') {
    const reportId = String(b.report_id || '').trim();
    const title = String(b.title || '').trim().slice(0, 200);
    const body = String(b.body || '').trim().slice(0, 12000);
    let section = String(b.section || 'news');
    let topic = String(b.topic || '').trim().slice(0, 40) || null;
    if (!reportId || reportId.length > 180 || !title || title.length < 3 || body.length < 80 ||
        !['news', 'sports', 'schools', 'outdoors', 'government'].includes(section) ||
        (topic && !['weather', 'traffic'].includes(topic))) {
      return j({ error: 'story_fields' }, 400);
    }
    const reportR = await rest('news_reports?select=id,ts,kind,dateline,confidence,headline,summary,sources,uncertain,published&id=eq.' +
      encodeURIComponent(reportId) + '&published=eq.true&limit=1');
    if (!reportR.ok) return j({ error: 'wire_read' }, 500);
    const report = (await reportR.json())[0];
    if (!report) return j({ error: 'wire_not_found' }, 404);
    // Enforce FIELD -> News at the publication boundary, regardless of form selection.
    if (String(report.kind || '').trim().toUpperCase() === 'FIELD') {
      section = 'news';
      topic = null;
    }
    const slug = claudiaSlug(title, reportId);
    const existingR = await rest('news_posts?select=id,slug,status&slug=eq.' + encodeURIComponent(slug) + '&limit=1');
    if (!existingR.ok) return j({ error: 'story_duplicate_check' }, 500);
    const existing = (await existingR.json())[0];
    if (existing) {
      // Idempotent republish also repairs legacy posts that were published without
      // an image: source-original first, then a relevant labeled library fallback.
      const priorR = await rest('news_posts?select=id,image_url,body&slug=eq.' + encodeURIComponent(slug) + '&limit=1');
      if (priorR.ok) {
        const prior = (await priorR.json())[0];
        if (prior && !prior.image_url) {
          const repairImage = await resolveClaudiaStoryImage(report, section, topic);
          const repairNote = repairImage.illustrative
            ? '\\n\\n*Illustrative fallback image from the 423.news image library; it is not a photograph of this specific event.*'
            : '\\n\\n*Image/source attribution: ' + String(repairImage.credit || 'Original reporting source').slice(0, 200) + '*\\n\\n*Original image source: [' + repairImage.source + '](' + repairImage.source + ')*\\n\\n*Third-party media is displayed from its original source; 423.news does not claim ownership.*';
          const repairedBody = String(prior.body || '') + repairNote;
          const patchR = await rest('news_posts?id=eq.' + encodeURIComponent(prior.id), {
            method: 'PATCH', body: JSON.stringify({ image_url: repairImage.url, body: repairedBody, updated_at: new Date().toISOString() }), prefer: 'return=minimal'
          });
          if (!patchR.ok) return j({ error: 'story_image_repair' }, 400);
          return j({ ok: true, alreadyPublished: true, imageRepaired: true, imageIsIllustrative: !!repairImage.illustrative, slug: existing.slug, story_id: existing.id });
        }
      }
      return j({ ok: true, alreadyPublished: true, imageRepaired: false, slug: existing.slug, story_id: existing.id });
    }
    const stamp = report.ts && !Number.isNaN(new Date(report.ts).getTime()) ? new Date(report.ts).toISOString() : new Date().toISOString();
    const image = await resolveClaudiaStoryImage(report, section, topic);
    const imageNote = image.illustrative
      ? '\n\n*Illustrative fallback image from the 423.news image library; it is not a photograph of this specific event.*'
      : '\n\n*Image/source attribution: ' + String(image.credit || 'Original reporting source').slice(0, 200) + '*\n\n*Original image source: [' + image.source + '](' + image.source + ')*\n\n*Third-party media is displayed from its original source; 423.news does not claim ownership.*';
    const post = {
      slug, section, topic, title,
      body: body + '\n\n' + claudiaBody(report) + imageNote,
      author_name: 'Claudia Green', author_id: null, status: 'published',
      image_url: image.url, created_at: stamp, updated_at: new Date().toISOString()
    };
    const saveR = await rest('news_posts', { method: 'POST', body: JSON.stringify(post), prefer: 'return=representation' });
    if (!saveR.ok) return j({ error: 'story_create' }, 400);
    const saved = (await saveR.json())[0] || {};
    return j({ ok: true, slug: saved.slug || slug, story_id: saved.id || null });
  }

  const t = String(b.table || '');
  if (!tables.includes(t)) return j({ error: 'table' }, 400);
  if (a === 'list') { const r = await rest(`${t}?select=*&limit=200`); return j({ rows: await r.json() }, r.status); }
  if (a === 'insert') {
    const row = { ...(b.row || {}) }; delete row.id;
    const r = await rest(t, { method: 'POST', body: JSON.stringify(row), prefer: 'return=minimal' });
    return j({ ok: r.ok }, r.ok ? 200 : 400);
  }
  const id = encodeURIComponent(String(b.id ?? ''));
  if (!id) return j({ error: 'id' }, 400);
  if (a === 'update') {
    const patch = { ...(b.patch || {}) }; delete patch.id;
    const r = await rest(`${t}?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
    return j({ ok: r.ok }, r.ok ? 200 : 400);
  }
  if (a === 'delete') { const r = await rest(`${t}?id=eq.${id}`, { method: 'DELETE', prefer: 'return=minimal' }); return j({ ok: r.ok }, r.ok ? 200 : 400); }

  return j({ error: 'action' }, 400);
});
