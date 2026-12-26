/* 423.news — Citizen423Report homepage section.
   Reads published community posts from the existing Supabase client.
   Keeps the homepage's established layout and links into the approved community interface. */
(function () {
  'use strict';
  var LIMIT = 4;
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]);
    });
  }
  function home() {
    return location.hash === '' || location.hash === '#/home' || location.hash === '#home';
  }
  function ago(value) {
    var d = new Date(value), seconds = Math.max(0, (Date.now() - d.getTime()) / 1000);
    if (seconds < 60) return 'just now';
    if (seconds < 3600) return Math.floor(seconds / 60) + ' min ago';
    if (seconds < 86400) return Math.floor(seconds / 3600) + ' hr ago';
    return d.toLocaleDateString(undefined, {month:'short',day:'numeric'});
  }
  function card(p) {
    var href = '#/story/' + encodeURIComponent(p.slug || p.id);
    var image = p.image_url && /^https:\/\//i.test(p.image_url)
      ? '<img src="' + esc(p.image_url) + '" alt="" loading="lazy" onerror="storyImgFallback(this)">'
      : '';
    var title = p.title || 'Community report';
    var body = String(p.body || '').replace(/\s+/g, ' ').trim();
    if (body.length > 132) body = body.slice(0, 129) + '…';
    return '<a class="hcr-card" href="' + href + '">' + image +
      '<div class="hcr-card-body"><span class="hcr-tag">' + esc(p.topic || 'Community') +
      '</span><h3>' + esc(title) + '</h3><p>' + esc(body) + '</p>' +
      '<small>' + esc(p.author_name || '423 community member') + ' · ' + esc(ago(p.created_at)) +
      '</small></div></a>';
  }
  function mount() {
    var app = document.getElementById('app');
    if (!app || !home() || document.getElementById('homeCitizenReports')) return;
    var sb = window.News423 && window.News423.sb;
    if (!sb) return;
    var section = document.createElement('section');
    section.id = 'homeCitizenReports';
    section.setAttribute('aria-label', 'Latest Citizen423Report community posts');
    section.innerHTML = '<style>' +
      '#homeCitizenReports{margin:22px 0 28px;padding:18px;background:linear-gradient(135deg,#071a2d,#0b2540);border:1px solid #24517a;border-radius:18px;box-shadow:0 12px 30px rgba(0,0,0,.18)}' +
      '#homeCitizenReports .hcr-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}' +
      '#homeCitizenReports h2{margin:0;color:#fff;font-size:clamp(20px,3vw,26px)}' +
      '#homeCitizenReports .hcr-sub{margin:4px 0 0;color:#b9cce0;font-size:13px}' +
      '#homeCitizenReports .hcr-all{display:inline-flex;align-items:center;gap:7px;background:#ffd34e;color:#10243a;border-radius:10px;padding:9px 13px;font-weight:800;font-size:13px}' +
      '#homeCitizenReports .hcr-list{display:flex;gap:12px;overflow-x:auto;overflow-y:hidden;padding:2px 2px 12px;scroll-snap-type:x mandatory;scrollbar-width:thin;scrollbar-color:#4c83b2 #10263b;-webkit-overflow-scrolling:touch}' +
      '#homeCitizenReports .hcr-card{display:flex;flex:0 0 270px;flex-direction:column;min-width:0;overflow:hidden;scroll-snap-align:start;background:#0b1726;border:1px solid #254563;border-radius:13px;color:#fff;text-decoration:none;transition:border-color .15s,transform .15s}' +
      '#homeCitizenReports .hcr-card:hover{border-color:#4ca5ff;transform:translateY(-2px)}' +
      '#homeCitizenReports .hcr-card img{width:100%;height:128px;object-fit:cover;display:block}' +
      '#homeCitizenReports .hcr-card-body{padding:12px;display:flex;flex:1;flex-direction:column}' +
      '#homeCitizenReports .hcr-tag{color:#ffdb62;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.07em}' +
      '#homeCitizenReports .hcr-card h3{font-size:15px;line-height:1.3;margin:6px 0}' +
      '#homeCitizenReports .hcr-card p{font-size:12px;line-height:1.45;color:#bdcbd9;margin:0 0 10px}' +
      '#homeCitizenReports .hcr-card small{margin-top:auto;color:#8faac4;font-size:11px}' +
      '#homeCitizenReports .hcr-empty{padding:18px;border:1px dashed #42617e;border-radius:12px;color:#b9cce0;font-size:13px}' +
      '@media(max-width:900px){#homeCitizenReports .hcr-card{flex-basis:245px}}' +
      '@media(max-width:560px){#homeCitizenReports{padding:14px}#homeCitizenReports .hcr-list{gap:10px}#homeCitizenReports .hcr-card{flex-basis:78vw}#homeCitizenReports .hcr-card img{height:145px}}' +
      '</style><div class="hcr-head"><div><h2>👥 Citizen423Report</h2><p class="hcr-sub">Your neighbors. Your community. Reports from across the 423.</p></div>' +
      '<a class="hcr-all" href="/community.html">Explore community ↗</a></div>' +
      '<div class="hcr-list"><div class="hcr-empty">Loading recent community reports…</div></div>';
    var after = document.getElementById('homeSports') || document.getElementById('homeLive');
    if (after && after.parentNode === app) after.insertAdjacentElement('afterend', section);
    else app.appendChild(section);
    sb.from('news_posts').select('id,slug,topic,title,body,image_url,author_name,created_at')
      .eq('section','community').eq('status','published').order('created_at',{ascending:false}).limit(LIMIT)
      .then(function (r) {
        var list = section.querySelector('.hcr-list');
        if (!list || !section.isConnected) return;
        if (r.error) { list.innerHTML = '<div class="hcr-empty">Community reports are temporarily unavailable. <a href="/community.html">Open Citizen423Report</a>.</div>'; return; }
        var rows = r.data || [];
        list.innerHTML = rows.length ? rows.map(card).join('') :
          '<div class="hcr-empty">No public community reports yet. Be the first to share something happening in your community. <a href="/community.html">Visit Citizen423Report</a>.</div>';
      }).catch(function () {
        var list = section.querySelector('.hcr-list');
        if (list) list.innerHTML = '<div class="hcr-empty">Community reports are temporarily unavailable. <a href="/community.html">Open Citizen423Report</a>.</div>';
      });
  }
  function start() {
    var app = document.getElementById('app');
    if (!app) return;
    new MutationObserver(function () { if (home()) mount(); }).observe(app,{childList:true});
    window.addEventListener('hashchange',function(){setTimeout(mount,80);});
    mount();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',start); else start();
})();