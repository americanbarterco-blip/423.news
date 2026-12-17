// Supabase Edge Function named "admin" (Verify JWT is OFF; it checks its own session token).
// The signing secret and password hash live in the admin_auth table. Optional env overrides: SESSION_SECRET, ADMIN_PASSWORD, ADMIN_TABLES.
// CHANGES in this version: news_ads and news_ad_settings are always allowed tables; "uploadAd" (small images) and "adUploadUrl" (large files, incl. video) actions; deleteFile also works on the news-ads bucket.
const DEFAULT_TABLES = 'news_profiles,news_posts,news_comments,news_streams,news_reports,news_scores,news_headlines,events,hotspots';
const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey', 'Access-Control-Max-Age': '86400', 'Content-Type': 'application/json' };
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
  const override = Deno.env.get('SESSION_SECRET');
  if (override) { _sec = override; return _sec; }
  try {
    const r = await rest('admin_auth?id=eq.1&select=secret');
    if (!r.ok) return '';
    const rows = await r.json();
    _sec = rows?.[0]?.secret || '';
    return _sec;
  } catch (error) {
    console.error('Admin signing-secret lookup failed', String(error));
    return '';
  }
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
  const response = await rest('admin_auth?id=eq.1');
  if (!response.ok) return 'unavailable';
  const rows = await response.json();
  const r = rows?.[0] || {};
  if (!rows?.length) return 'unavailable';
  if (r.locked_until && new Date(r.locked_until) > new Date()) return 'locked';
  const ok = r.hash ? same(await pbk(pw, r.salt), r.hash) : same(pw, Deno.env.get('ADMIN_PASSWORD') || '\u0000');
  let fails = ok ? 0 : (r.fails || 0) + 1, lock: string | null = null;
  if (fails >= 5) { fails = 0; lock = new Date(Date.now() + 15 * 60000).toISOString(); }
  const saved = await rest('admin_auth', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
    body: JSON.stringify({ id: 1, salt: r.salt ?? null, hash: r.hash ?? null, fails, locked_until: lock }) });
  if (!saved.ok) return 'unavailable';
  return ok ? 'ok' : 'bad';
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: H });
  const j = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
  if (req.method !== 'POST') return j({ error: 'method_not_allowed' }, 405);
  try {
    let b: any;
    try { b = await req.json(); } catch { return j({ error: 'invalid_json' }, 400); }
    const a = String(b?.action || '');
    if (a === 'health') return j({ ok: true, service: 'admin', configured: !!(await secret()) });
    if (!await secret()) return j({ error: 'not_configured', message: 'Admin signing secret is unavailable. Check the admin_auth record and SESSION_SECRET setting.' }, 503);
  if (a === 'login') {
    const c = await check(String(b.password || ''));
    if (c === 'locked') return j({ error: 'locked' }, 429);
    if (c === 'unavailable') return j({ error: 'auth_store_unavailable' }, 503);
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
  if (a === 'adminOverview') {
    const countRows = async (path: string) => {
      const r = await fetch(`${URL_}/rest/v1/${path}`, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, Prefer: 'count=exact', Range: '0-0' } });
      if (!r.ok) throw new Error('count query failed: ' + path + ' (' + r.status + ')');
      const total = String(r.headers.get('content-range') || '').split('/').pop() || '0';
      return total === '*' ? 0 : Number(total) || 0;
    };
    const [users, profiles, pendingReports, publishedPosts, activeAds, wireReports] = await Promise.all([
      fetch(`${URL_}/auth/v1/admin/users?page=1&per_page=1000`, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } }),
      countRows('news_profiles?select=id'),
      countRows('news_posts?select=id&section=eq.community&status=eq.pending'),
      countRows('news_posts?select=id&status=eq.published'),
      countRows('news_ads?select=id&active=eq.true'),
      countRows('news_reports?select=id&published=eq.true')
    ]);
    if (!users.ok) return j({ error: 'users_read', message: 'Could not read Auth users.' }, 502);
    const userData = await users.json();
    return j({ auth_users: Number(users.headers.get('x-total-count') || (userData.users || []).length), profiles, pending_community_reports: pendingReports, published_posts: publishedPosts, active_ads: activeAds, published_wire_reports: wireReports });
  }
  if (a === 'listUsers') {
    const page = Math.max(1, Math.min(1000, Number(b.page) || 1));
    const perPage = Math.max(1, Math.min(100, Number(b.per_page) || 50));
    const r = await fetch(`${URL_}/auth/v1/admin/users?page=${page}&per_page=${perPage}`, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
    if (!r.ok) return j({ error: 'users_read', message: 'Auth user listing failed (' + r.status + ').' }, 502);
    const payload = await r.json();
    const sourceUsers = Array.isArray(payload.users) ? payload.users : [];
    const ids = sourceUsers.map((u: any) => String(u.id || '')).filter((id: string) => /^[0-9a-f-]{36}$/i.test(id));
    let profileRows: any[] = [];
    if (ids.length) {
      const p = await rest('news_profiles?select=id,display_name,role&id=in.(' + ids.join(',') + ')');
      if (!p.ok) return j({ error: 'profiles_read', message: 'User profiles could not be loaded (' + p.status + ').' }, 502);
      profileRows = await p.json();
    }
    const profileById = new Map(profileRows.map((p: any) => [String(p.id), p]));
    const users = sourceUsers.map((u: any) => {
      const profile: any = profileById.get(String(u.id)) || {};
      return { id: u.id, email: u.email || '', created_at: u.created_at || null, last_sign_in_at: u.last_sign_in_at || null, email_confirmed_at: u.email_confirmed_at || u.confirmed_at || null, banned_until: u.banned_until || null, display_name: profile.display_name || '', profile_role: profile.role || 'user' };
    });
    return j({ users, page, per_page: perPage, total: Number(r.headers.get('x-total-count') || users.length), has_more: users.length === perPage });
  }
  if (a === 'communityQueue') {
    const r = await rest('news_posts?select=id,title,body,author_id,author_name,status,created_at,updated_at&section=eq.community&status=eq.pending&order=created_at.desc&limit=100');
    if (!r.ok) return j({ error: 'community_queue_read', message: 'Citizen reports could not be loaded (' + r.status + ').' }, 502);
    return j({ reports: await r.json() });
  }
  if (a === 'moderateCommunityReport') {
    const id = String(b.id || ''), decision = String(b.decision || '');
    if (!/^[0-9a-f-]{36}$/i.test(id) || !['approve', 'reject'].includes(decision)) return j({ error: 'moderation_input' }, 400);
    const status = decision === 'approve' ? 'published' : 'rejected';
    const r = await rest('news_posts?id=eq.' + encodeURIComponent(id) + '&section=eq.community&status=eq.pending', { method: 'PATCH', body: JSON.stringify({ status, updated_at: new Date().toISOString() }), prefer: 'return=representation' });
    if (!r.ok) return j({ error: 'moderation_write', message: 'The report status could not be updated (' + r.status + ').' }, 502);
    const changed = await r.json();
    if (!changed.length) return j({ error: 'report_not_pending', message: 'The report is no longer pending or does not exist.' }, 409);
    return j({ ok: true, report: changed[0] });
  }
  if (a === 'change') {
    const nw = String(b.next || '');
    if (nw.length < 10) return j({ error: 'short' }, 400);
    const c = await check(String(b.current || ''));
    if (c === 'locked') return j({ error: 'locked' }, 429);
    if (c === 'unavailable') return j({ error: 'auth_store_unavailable' }, 503);
    if (c !== 'ok') return j({ error: 'bad' }, 401);
    const salt = crypto.randomUUID();
    const saved = await rest('admin_auth', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
      body: JSON.stringify({ id: 1, salt, hash: await pbk(nw, salt), fails: 0, locked_until: null }) });
    if (!saved.ok) return j({ error: 'password_save_failed' }, 502);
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
  const reusableImageLicense = (value: string) => {
    const license = String(value || '').trim().toLowerCase();
    if (license.includes('public domain') || license.includes('creativecommons.org/publicdomain/zero')) return true;
    return /creativecommons\.org\/licenses\/(by|by-sa|by-nd)\/\d(?:\.\d)?(?:\/|$)/.test(license) &&
      !/\/nc|non.?commercial/.test(license);
  };
  const safePublicHttpsUrl = (value: string) => {
    try {
      const url = new URL(value), host = url.hostname.toLowerCase();
      if (url.protocol !== 'https:' || url.username || url.password || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false;
      if (host.startsWith('[')) {
        const address = host.slice(1, -1);
        return address !== '::1' && !/^(?:fc|fd|fe80|::ffff:127|::ffff:10|::ffff:192\.168)/i.test(address);
      }
      if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
        const octets = host.split('.').map(Number);
        const [first, second] = octets;
        if (octets.some(item => item < 0 || item > 255) || first === 0 || first === 10 || first === 127 ||
            first >= 224 || (first === 169 && second === 254) || (first === 172 && second >= 16 && second <= 31) ||
            (first === 192 && second === 168) || (first === 100 && second >= 64 && second <= 127)) return false;
      }
      return true;
    } catch { return false; }
  };
  const robotsAllows = async (target: URL) => {
    try {
      if (!safePublicHttpsUrl(target.toString())) return false;
      const response = await fetch(new URL('/robots.txt', target.origin), {
        headers: { 'User-Agent': '423.news-Claudia/1.0', 'Accept': 'text/plain' }, signal: AbortSignal.timeout(5000), redirect: 'manual'
      });
      if (response.status === 404 || response.status === 410) return true;
      if (response.status >= 300 && response.status < 400) return false;
      if (!response.ok) return false;
      const groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }> }> = [];
      let agents: string[] = [], rules: Array<{ allow: boolean; path: string }> = [];
      const finish = () => { if (agents.length) groups.push({ agents, rules }); };
      for (const raw of (await response.text()).split(/\r?\n/)) {
        const line = raw.split('#')[0].trim();
        const agent = /^user-agent:\s*(.+)$/i.exec(line);
        const rule = /^(allow|disallow):\s*(.*)$/i.exec(line);
        if (agent) {
          if (rules.length) { finish(); agents = []; rules = []; }
          agents.push(agent[1].trim().toLowerCase());
        } else if (rule && agents.length && rule[2]) rules.push({ allow: rule[1].toLowerCase() === 'allow', path: rule[2].trim() });
      }
      finish();
      const selected = groups.filter(group => group.agents.includes('423.news-claudia/1.0'));
      const applicable = selected.length ? selected : groups.filter(group => group.agents.includes('*'));
      const matches = applicable.flatMap(group => group.rules).filter(rule => {
        const anchored = rule.path.endsWith('$');
        const path = anchored ? rule.path.slice(0, -1) : rule.path;
        const escaped = path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
        return new RegExp('^' + escaped + (anchored ? '$' : '')).test(target.pathname + target.search);
      }).sort((a, b) => b.path.length - a.path.length);
      return !matches.length || matches[0].allow;
    } catch { return false; }
  };
  // Original-image discovery: gather candidates from publisher metadata, JSON-LD,
  // image_src, img/src, srcset and common lazy-load attributes. Auto-publication
  // still requires an explicit reusable license attached to the matching ImageObject.
  const pageFeatureImage = async (pageUrl: string) => {
    try {
      const page = new URL(pageUrl);
      if (!safePublicHttpsUrl(pageUrl) || !await robotsAllows(page)) return null;
      let current = page, response: Response | null = null;
      for (let redirects = 0; redirects < 4; redirects++) {
        let attemptResponse: Response | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            attemptResponse = await fetch(current.toString(), {
              headers: {
                'User-Agent': 'Mozilla/5.0 (compatible; 423.news-Claudia/1.0; +https://423.news)',
                'Accept': 'text/html,application/xhtml+xml'
              },
              signal: AbortSignal.timeout(10000), redirect: 'manual'
            });
            if (attemptResponse.ok || (attemptResponse.status >= 300 && attemptResponse.status < 400) ||
                [401, 403, 404, 410].includes(attemptResponse.status)) break;
          } catch (error) {
            if (attempt === 2) throw error;
          }
          if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
        }
        response = attemptResponse;
        if (!response) return null;
        if (response.status < 300 || response.status >= 400) break;
        const location = response.headers.get('Location');
        if (!location) return null;
        current = new URL(location, current);
        if (!safePublicHttpsUrl(current.toString()) || !await robotsAllows(current)) return null;
      }
      if (!response || !response.ok) return null;
      const finalPageUrl = response.url || current.toString();
      const html = (await response.text()).slice(0, 2_000_000);
      const decode = (value: string) => value
        .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
      const attrs = (tag: string) => {
        const result: Record<string, string> = {};
        for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))
          result[match[1].toLowerCase()] = decode(match[2] ?? match[3] ?? match[4] ?? '');
        return result;
      };
      const normalizeImage = (raw: unknown) => {
        if (typeof raw !== 'string' || !raw.trim() || /^(data:|blob:|javascript:)/i.test(raw.trim())) return '';
        try {
          const u = new URL(raw.trim(), finalPageUrl);
          return safePublicHttpsUrl(u.toString()) ? u.toString() : '';
        } catch { return ''; }
      };
      const candidates: string[] = [];
      const addCandidate = (raw: unknown) => {
        const url = normalizeImage(raw);
        if (url && !candidates.includes(url) && candidates.length < 80) candidates.push(url);
      };
      const metaTags = html.match(/<meta\b[^>]*>/gi) || [];
      for (const tag of metaTags) {
        const a = attrs(tag), key = String(a.property || a.name || '').toLowerCase();
        if (['og:image','og:image:url','og:image:secure_url','twitter:image','twitter:image:src'].includes(key)) addCandidate(a.content);
      }
      for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
        const a = attrs(tag), rel = String(a.rel || '').toLowerCase().split(/\s+/);
        if (rel.includes('image_src')) addCandidate(a.href);
      }
      for (const tag of html.match(/<(?:img|source)\b[^>]*>/gi) || []) {
        const a = attrs(tag);
        for (const key of ['src','data-src','data-original','data-lazy-src','data-image','data-fallback-src']) addCandidate(a[key]);
        for (const key of ['srcset','data-srcset']) {
          const set = String(a[key] || '');
          for (const entry of set.split(',')) addCandidate(entry.trim().split(/\s+/)[0]);
        }
      }
      const imageObjects: any[] = [];
      const collect = (value: any, depth = 0) => {
        if (depth > 12 || value == null) return;
        if (Array.isArray(value)) { for (const item of value) collect(item, depth + 1); return; }
        if (typeof value !== 'object') return;
        const types = Array.isArray(value['@type']) ? value['@type'] : [value['@type']];
        if (types.some((item: any) => String(item).toLowerCase() === 'imageobject')) imageObjects.push(value);
        const image = value.image;
        if (typeof image === 'string') addCandidate(image);
        else if (Array.isArray(image)) for (const item of image) {
          if (typeof item === 'string') addCandidate(item);
          else if (item && typeof item === 'object') addCandidate(item.url || item.contentUrl || item['@id']);
        }
        else if (image && typeof image === 'object') addCandidate(image.url || image.contentUrl || image['@id']);
        for (const child of Object.values(value)) collect(child, depth + 1);
      };
      for (const block of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
        try { collect(JSON.parse(block[1])); } catch { /* malformed publisher JSON-LD */ }
      }
      // JSON-LD often supplies the actual article image independently of OG tags.
      for (const image of imageObjects) {
        const raw = image.contentUrl || image.url || image['@id'];
        addCandidate(typeof raw === 'string' ? raw : raw?.['@id']);
      }
      for (const candidate of candidates) {
        const imageUrl = normalizeImage(candidate);
        if (!imageUrl) continue;
        const metadata = imageObjects.find((item: any) => {
          const raw = item.contentUrl || item.url || item['@id'];
          const url = normalizeImage(typeof raw === 'string' ? raw : raw?.['@id']);
          return url === imageUrl;
        });
        const licenseValue = metadata?.license;
        const license = typeof licenseValue === 'string'
          ? licenseValue
          : String(licenseValue?.url || licenseValue?.['@id'] || licenseValue?.name || '');
        const creator = metadata?.creator || metadata?.author || metadata?.byArtist;
        const credit = String(metadata?.creditText || metadata?.copyrightNotice ||
          (typeof creator === 'string' ? creator : creator?.name) || new URL(finalPageUrl).hostname).slice(0, 300);
        const alt = String(metadata?.caption || metadata?.description || metadata?.name || '').slice(0, 500);
        const imageUrlObject = new URL(imageUrl);
        if (!await robotsAllows(imageUrlObject)) continue;
        return { url: imageUrl, source: pageUrl, credit, license, alt, illustrative: false };
      }
    } catch (error) { console.warn('Claudia source-image lookup failed', String(error)); }
    return null;
  };
  const resolveClaudiaStoryImage = async (report: any) => {
    const sources = Array.isArray(report.sources) ? report.sources : [];
    const pages = sources.map((item: any) => String(item?.url || '').trim()).filter((url: string) => safePublicHttpsUrl(url)).slice(0, 5);
    let unlicensedCandidate: any = null;
    for (const page of pages) {
      const image = await pageFeatureImage(page);
      if (!image) continue;
      if (reusableImageLicense(image.license)) return image;
      if (!unlicensedCandidate) unlicensedCandidate = image;
    }
    if (unlicensedCandidate) return unlicensedCandidate;
    console.warn('Claudia image review required: no public original-image candidate found for report', String(report.id || ''));
    return { url: '', source: '', credit: '', license: '', alt: '', illustrative: false };
  };
  const holdClaudiaImageReview = async (report: any, section: string, topic: string | null, reason: string, candidate: any = null) => {
    const slug = 'claudia-image-review-' + claudiaSlug(String(report.headline || 'story'), String(report.id || 'unknown'));
    const sources = Array.isArray(report.sources) ? report.sources : [];
    const domains = new Set(sources.map((item: any) => {
      try { return new URL(String(item?.url || '')).hostname.toLowerCase(); } catch { return ''; }
    }).filter(Boolean));
    const row = {
      lead_id: null, title: String(report.headline || 'Story awaiting image review').slice(0, 300),
      slug, body_markdown: claudiaBody(report), summary: String(report.summary || '').slice(0, 1600),
      status: 'needs_review', verification_status: 'unverified', source_count: domains.size,
      author_agent: 'Claudia Green', editor_notes: ('Private original-image candidate review; not approved for publication. ' + reason +
        (candidate?.url ? ' Candidate URL: ' + String(candidate.url).slice(0, 700) : '') +
        (candidate?.source ? ' Publisher page: ' + String(candidate.source).slice(0, 500) : '') +
        (candidate?.credit ? ' Credit metadata: ' + String(candidate.credit).slice(0, 250) : '') +
        (candidate?.license ? ' License metadata: ' + String(candidate.license).slice(0, 300) : ' License metadata: not supplied by publisher.')).slice(0, 2000),
      section, topic
    };
    try {
      const existingR = await rest('claudia_story_drafts?select=id&slug=eq.' + encodeURIComponent(slug) + '&limit=1');
      if (!existingR.ok) throw new Error('review draft lookup HTTP ' + existingR.status);
      const existing = (await existingR.json())[0];
      const saved = existing
        ? await rest('claudia_story_drafts?id=eq.' + encodeURIComponent(existing.id), { method: 'PATCH', body: JSON.stringify(row), prefer: 'return=minimal' })
        : await rest('claudia_story_drafts', { method: 'POST', body: JSON.stringify(row), prefer: 'return=minimal' });
      if (!saved.ok) throw new Error('review draft save HTTP ' + saved.status);
      console.warn('Claudia original image held for administrator review', String(report.id || ''), reason);
      return true;
    } catch (error) {
      console.error('Could not persist Claudia image review', String(report.id || ''), String(error));
      return false;
    }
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
    const imageByReport = new Map<string, string>();
    const candidates = reports.filter((r: any) => r && r.id && String(r.headline || '').trim().length >= 3)
      .map(async (report: any) => {
        const category = claudiaCategory(report);
        const stamp = report.ts && !Number.isNaN(new Date(report.ts).getTime()) ? new Date(report.ts).toISOString() : new Date().toISOString();
        // Only publish a source image with explicit reuse rights; never use stock art.
        const art = await resolveClaudiaStoryImage(report);
        if (!art.url || !reusableImageLicense(art.license)) {
          await holdClaudiaImageReview(report, category.section, category.topic,
            art.url ? 'Image discovered, but no verified reusable license or permission is recorded.' : 'No public original-image candidate was found.', art);
          return null;
        }
        imageByReport.set(String(report.id), art.url);
        const alt = String(art.alt || ('Photograph accompanying ' + String(report.headline || 'this report'))).replace(/[\r\n]+/g, ' ').replace(/--/g, '-').replace(/>/g, ' ').slice(0, 500);
        const imageNote = '\n\n*Image/source attribution: ' + String(art.credit || 'Photographer not identified by publisher').slice(0, 300) + '*\n\n*Original image source: [' + art.source + '](' + art.source + ')*\n\n*Image license / rights basis: ' + art.license + '*\n\n<!-- CLAUDIA_IMAGE_ALT: ' + alt + ' -->';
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
    const resolvedCandidates = (await Promise.all(candidates)).filter(Boolean);
    if (!resolvedCandidates.length) return j({ ok: true, offset, scanned: reports.length, created: 0, skipped: reports.length, done: reports.length < limit });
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
    // Keep the public Live Wire report and the archived article connected to the
    // same approved original image. report.html and news.html read this field.
    for (const report of reports) {
      const imageUrl = imageByReport.get(String(report.id));
      if (!imageUrl) continue;
      const reportImageR = await rest('news_reports?id=eq.' + encodeURIComponent(String(report.id)), {
        method: 'PATCH', body: JSON.stringify({ image_url: imageUrl }), prefer: 'return=minimal'
      });
      if (!reportImageR.ok) return j({ error: 'claudia_report_image_sync', report_id: report.id }, 400);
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
      // Idempotent republish may repair a missing original image, but never substitutes stock art.
      const priorR = await rest('news_posts?select=id,image_url,body&slug=eq.' + encodeURIComponent(slug) + '&limit=1');
      if (priorR.ok) {
        const prior = (await priorR.json())[0];
        if (prior && !prior.image_url) {
          const repairImage = await resolveClaudiaStoryImage(report);
          if (!repairImage.url || !reusableImageLicense(repairImage.license)) {
            await holdClaudiaImageReview(report, section, topic,
              repairImage.url ? 'Image discovered, but no verified reusable license or permission is recorded.' : 'No public original-image candidate was found.', repairImage);
            return j({ ok: true, alreadyPublished: true, imageRepaired: false, imageReviewRequired: true, slug: existing.slug, story_id: existing.id });
          }
          const alt = String(repairImage.alt || ('Photograph accompanying ' + title)).replace(/[\r\n]+/g, ' ').replace(/--/g, '-').replace(/>/g, ' ').slice(0, 500);
          const repairNote = '\n\n*Image/source attribution: ' + repairImage.credit + '*\n\n*Original image source: [' + repairImage.source + '](' + repairImage.source + ')*\n\n*Image license / rights basis: ' + repairImage.license + '*\n\n<!-- CLAUDIA_IMAGE_ALT: ' + alt + ' -->';
          const repairedBody = String(prior.body || '') + repairNote;
          const patchR = await rest('news_posts?id=eq.' + encodeURIComponent(prior.id), {
            method: 'PATCH', body: JSON.stringify({ image_url: repairImage.url, body: repairedBody, updated_at: new Date().toISOString() }), prefer: 'return=minimal'
          });
          if (!patchR.ok) return j({ error: 'story_image_repair' }, 400);
          const reportImageR = await rest('news_reports?id=eq.' + encodeURIComponent(reportId), {
            method: 'PATCH', body: JSON.stringify({ image_url: repairImage.url }), prefer: 'return=minimal'
          });
          if (!reportImageR.ok) return j({ error: 'report_image_sync' }, 400);
          return j({ ok: true, alreadyPublished: true, imageRepaired: true, slug: existing.slug, story_id: existing.id });
        }
      }
      if (priorR.ok) {
        const prior = (await priorR.json())[0];
        if (prior && prior.image_url) {
          const reportImageR = await rest('news_reports?id=eq.' + encodeURIComponent(reportId), {
            method: 'PATCH', body: JSON.stringify({ image_url: prior.image_url }), prefer: 'return=minimal'
          });
          if (!reportImageR.ok) return j({ error: 'report_image_sync' }, 400);
        }
      }
      return j({ ok: true, alreadyPublished: true, imageRepaired: false, slug: existing.slug, story_id: existing.id });
    }
    const stamp = report.ts && !Number.isNaN(new Date(report.ts).getTime()) ? new Date(report.ts).toISOString() : new Date().toISOString();
    const image = await resolveClaudiaStoryImage(report);
    if (!image.url || !reusableImageLicense(image.license)) {
      await holdClaudiaImageReview(report, section, topic,
        image.url ? 'Image discovered, but no verified reusable license or permission is recorded.' : 'No public original-image candidate was found.', image);
      return j({ error: 'image_review_required', reviewQueued: true }, 409);
    }
    const alt = String(image.alt || ('Photograph accompanying ' + title)).replace(/[\r\n]+/g, ' ').replace(/--/g, '-').replace(/>/g, ' ').slice(0, 500);
    const imageNote = '\n\n*Image/source attribution: ' + image.credit + '*\n\n*Original image source: [' + image.source + '](' + image.source + ')*\n\n*Image license / rights basis: ' + image.license + '*\n\n<!-- CLAUDIA_IMAGE_ALT: ' + alt + ' -->';
    const post = {
      slug, section, topic, title,
      body: body + '\n\n' + claudiaBody(report) + imageNote,
      author_name: 'Claudia Green', author_id: null, status: 'published',
      image_url: image.url, created_at: stamp, updated_at: new Date().toISOString()
    };
    const saveR = await rest('news_posts', { method: 'POST', body: JSON.stringify(post), prefer: 'return=representation' });
    if (!saveR.ok) return j({ error: 'story_create' }, 400);
    const saved = (await saveR.json())[0] || {};
    const reportImageR = await rest('news_reports?id=eq.' + encodeURIComponent(reportId), {
      method: 'PATCH', body: JSON.stringify({ image_url: image.url }), prefer: 'return=minimal'
    });
    if (!reportImageR.ok) return j({ error: 'report_image_sync' }, 400);
    return j({ ok: true, slug: saved.slug || slug, story_id: saved.id || null });
  }

  const t = String(b.table || '');
  if (!tables.includes(t)) return j({ error: 'table' }, 400);
  if (a === 'list') { const r = await rest(`${t}?select=*&limit=200`); if (!r.ok) return j({ error: 'table_read', message: 'Table read failed (' + r.status + ').' }, 502); return j({ rows: await r.json() }); }
  if (a === 'insert') {
    const row = { ...(b.row || {}) }; delete row.id;
    const r = await rest(t, { method: 'POST', body: JSON.stringify(row), prefer: 'return=minimal' });
    return j({ ok: r.ok }, r.ok ? 200 : 400);
  }
  const id = encodeURIComponent(String(b.id ?? ''));
  if (!id) return j({ error: 'id' }, 400);
  if (a === 'update') {
    const patch = { ...(b.patch || {}) }; delete patch.id;
    const r = await rest(`${t}?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(patch), prefer: 'return=representation' });
    if (!r.ok) return j({ error: 'table_update', message: 'Update failed (' + r.status + ').' }, 400);
    const changed = await r.json();
    return changed.length ? j({ ok: true, row: changed[0] }) : j({ error: 'row_not_found' }, 404);
  }
  if (a === 'delete') { const r = await rest(`${t}?id=eq.${id}`, { method: 'DELETE', prefer: 'return=representation' }); if (!r.ok) return j({ error: 'table_delete' }, 400); const deleted = await r.json(); return deleted.length ? j({ ok: true }) : j({ error: 'row_not_found' }, 404); }

  return j({ error: 'action' }, 400);
  } catch (error) {
    console.error('Admin request failed', String(error));
    return j({ error: 'internal', message: 'The admin request failed. Check the Supabase admin function logs.' }, 500);
  }
});
