/* 423.news — site-wide categorized editorial imagery from Claudia's 95-image library.
   Original publisher imagery always wins. Library assets are illustrative only. */
(function () {
  'use strict';
  if (window.__423EditorialVisuals) return;
  window.__423EditorialVisuals = true;

  var LIBRARY_URL = '/claudia-green-editorial-image-library.html';
  if (location.pathname === LIBRARY_URL) return;
  var CAPTION = 'Illustrative image — representative artwork, not a photograph of this specific event.';
  var recordsPromise = null;
  var css = document.createElement('style');
  css.textContent = [
    '.cg-editorial-figure{display:block;position:relative;margin:0;overflow:hidden;background:#0b1927;border:1px solid rgba(148,178,204,.18);border-radius:12px}',
    '.cg-editorial-figure img{display:block;width:100%;height:100%;object-fit:cover;object-position:center}',
    '.cg-editorial-figure figcaption,.story-figure figcaption{padding:5px 9px;color:#aab9c9;background:#07131f;font:10px/1.35 system-ui,sans-serif}',
    '.story-figure{margin:18px 0}.story-figure img{display:block;width:100%;height:auto;border-radius:14px}',
    '.cg-editorial-card-image{width:100%;aspect-ratio:16/9;margin:0 0 10px}',
    '.cg-editorial-story-image{width:100%;aspect-ratio:16/9;margin:0 0 18px}',
    '.cg-editorial-wire-image{width:58px;height:58px;flex:none;border-radius:11px}',
    '.cg-editorial-small-image{width:64px;height:64px;flex:none;border-radius:10px}',
    '.cg-editorial-live-row-image{width:100%;max-width:440px;aspect-ratio:16/9;margin:8px 0}',
    '.cg-editorial-report-image{width:100%;max-width:620px;aspect-ratio:16/9;margin:10px 0 14px}',
    '.cg-editorial-queue-image{width:64px;height:64px;flex:none;margin-right:10px}',
    '.cg-editorial-figure img{background:#0b1927}',
    '.cg-library-figure{margin:0;overflow:hidden;border-radius:12px;border:1px solid rgba(148,178,204,.18);background:#0b1927}',
    '.cg-library-figure img{display:block;width:100%;height:auto;object-fit:cover}',
    '.cg-library-figure figcaption{padding:5px 9px;color:#aab9c9;background:#07131f;font:10px/1.35 system-ui,sans-serif}',
    '.incident .cg-editorial-figure figcaption{display:none}',
    '.cg-wire-caption{color:#91a8bd;font:9px/1.3 system-ui,sans-serif;margin-top:3px}',
    '.cg-item.cg-editorial-wire-card{display:grid;grid-template-columns:minmax(0,1fr) 132px;align-items:stretch;gap:12px;margin:10px 0;padding:10px;border:1px solid #315e9e;border-radius:18px;background:linear-gradient(115deg,#10223d,#071528);box-shadow:0 5px 18px #02081155}',
    '.cg-item.cg-editorial-wire-card .cg-row{display:grid;grid-template-columns:minmax(150px,27%) minmax(0,1fr);gap:18px;align-items:center;padding:0 4px;border-radius:12px}',
    '.cg-item.cg-editorial-wire-card .cg-editorial-live-row-image{width:100%;max-width:none;aspect-ratio:16/9;height:auto;margin:0;border-radius:12px;border:1px solid #5279ad}',
    '.cg-item.cg-editorial-wire-card .cg-row-top{gap:7px}',
    '.cg-item.cg-editorial-wire-card .cg-row .t{font-size:clamp(16px,2vw,22px);line-height:1.2;color:#f4f7fc;margin:5px 0}',
    '.cg-item.cg-editorial-wire-card .cg-row .loc,.cg-item.cg-editorial-wire-card .cg-row .desc{font-size:clamp(12px,1.45vw,16px);line-height:1.45}',
    '.cg-wire-status{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-width:0}',
    '.cg-wire-status .cg-tag.st{display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;border:1px solid #7395c5;border-radius:999px;padding:9px 15px;color:#f2f6ff;background:#0b1a2d;font-size:clamp(12px,1.5vw,16px);font-weight:500;text-transform:none;letter-spacing:0}',
    '.cg-wire-status .cg-more{min-width:0;min-height:30px;padding:3px 8px;color:#9fc5f7;font-size:11px}',
    '@media(max-width:650px){.cg-item.cg-editorial-wire-card{grid-template-columns:minmax(0,1fr) 92px;gap:5px;padding:7px;border-radius:14px}.cg-item.cg-editorial-wire-card .cg-row{grid-template-columns:minmax(92px,30%) minmax(0,1fr);gap:9px;padding:0}.cg-item.cg-editorial-wire-card .cg-row .t{font-size:14px}.cg-item.cg-editorial-wire-card .cg-row .loc,.cg-item.cg-editorial-wire-card .cg-row .desc{font-size:11px}.cg-wire-status .cg-tag.st{white-space:normal;text-align:center;padding:6px 7px;font-size:10px}.cg-wire-status .cg-more{font-size:10px;padding:0}}',
    '.incident .cg-editorial-wire-image{width:58px;height:58px}',
    '.cg-editorial-figure.cg-editorial-wire-image{border-radius:11px}',
    '.ph.cg-editorial-ready{padding:0!important;overflow:hidden;display:block!important;background:#0b1927!important}',
    '.ph.cg-editorial-ready img{width:100%;height:100%;object-fit:cover;display:block}',
    '@media(max-width:600px){.cg-editorial-card-image{aspect-ratio:16/10}.cg-editorial-wire-image{width:48px;height:48px}.incident .cg-editorial-wire-image{width:48px;height:48px}}'
  ].join('');
  document.head.appendChild(css);

  function loadRecords() {
    if (recordsPromise) return recordsPromise;
    recordsPromise = fetch(LIBRARY_URL, { credentials: 'same-origin', cache: 'force-cache' })
      .then(function (response) { if (!response.ok) throw new Error('Editorial library unavailable'); return response.text(); })
      .then(function (html) {
        var match = /<script id="claudia-image-data" type="application\/json">([\s\S]*?)<\/script>/i.exec(html);
        if (!match) throw new Error('Editorial image data was not found');
        var rows = JSON.parse(match[1]);
        if (!Array.isArray(rows) || !rows.length) throw new Error('Editorial image library is empty');
        return rows.filter(function (x) { return x && x.category && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x.data || ''); });
      });
    return recordsPromise;
  }

  function categoryFor(text) {
    var s = String(text || '').toLowerCase();
    if (/law|police|\\bpd\\b|sheriff|arrest|crime|court|judge|lawsuit|charged|law enforcement|disorder/.test(s)) return 'law';
    if (/fire|\\bfd\\b|chattanooga fd|fire department|firefighter|structure fire|wildfire|smoke alarm/.test(s)) return 'fire';
    if (/ambulance|\bems\b|medical response|rescue squad|patient transport/.test(s)) return 'ems';
    if (/tornado|storm|weather|flood|rain|snow|wind warning|lightning|forecast/.test(s)) return 'weather';
    if (/crash|traffic|road closure|highway|bridge closure|detour|checkpoint|roadwork/.test(s)) return 'transportation';
    if (/election|ballot|candidate|campaign|vote|voting/.test(s)) return 'politics';
    if (/restaurant|food|coffee|menu|chef|pizza|burger|dining/.test(s)) return 'food';
    if (/business|store|shop|company|jobs|employer|opening|closing|marketplace|classified|for sale/.test(s)) return /home|house|rent|property|real estate/.test(s) ? 'real_estate' : 'business';
    if (/school|student|teacher|district|college|university|graduation/.test(s)) return 'education';
    if (/hospital|healthcare|clinic|health department|doctor/.test(s)) return 'health';
    if (/concert|festival|parade|event|fair|celebration|live music/.test(s)) return 'events';
    if (/farm|agriculture|crop|livestock|farmers market|garden/.test(s)) return 'agriculture';
    if (/hunting|fishing|hiking|trail|wildlife|outdoors|park|camping|deer|turkey/.test(s)) return 'outdoors';
    if (/city council|county commission|mayor|government|legislation|ordinance|courthouse/.test(s)) return 'government';
    if (/football|basketball|baseball|soccer|softball|golf|tennis|athletic|sports|mocs|score/.test(s)) return 'sports';
    if (/technology|internet|software|cyber|artificial intelligence/.test(s)) return 'technology';
    return 'community';
  }

  function hash(value) {
    var h = 2166136261, s = String(value || '423-news');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function choose(rows, category, seed) {
    var choices = rows.filter(function (x) { return x.category === category; });
    if (!choices.length) choices = rows.filter(function (x) { return x.category === 'community'; });
    if (!choices.length) choices = rows;
    return choices[hash(seed) % choices.length];
  }

  function figure(item, className) {
    var fig = document.createElement('figure');
    fig.className = 'cg-editorial-figure ' + (className || '');
    var img = document.createElement('img');
    img.src = item.data;
    img.alt = item.title || '423.news editorial illustration';
    img.loading = 'lazy';
    img.decoding = 'async';
    var caption = document.createElement('figcaption');
    caption.textContent = CAPTION;
    fig.appendChild(img);
    fig.appendChild(caption);
    return fig;
  }

  function textOf(el) {
    var title = el.getAttribute('data-editorial-title') || '';
    var section = el.getAttribute('data-editorial-section') || '';
    var topic = el.getAttribute('data-editorial-topic') || '';
    return [title, section, topic, el.innerText || el.textContent || ''].join(' ').slice(0, 1800);
  }

  function hasRealImage(el) {
    return !!el.querySelector('img:not(.cg-editorial-img),video,picture');
  }

  function addCardImage(el, rows, type) {
    if (!el || el.dataset.cgEditorialDone === '1' || hasRealImage(el)) return;
    var txt = textOf(el), category = categoryFor(txt), item = choose(rows, category, txt);
    if (!item) return;
    var image = figure(item, type === 'wire' ? 'cg-editorial-wire-image' : type === 'small' ? 'cg-editorial-small-image' : 'cg-editorial-card-image');
    if (type === 'wire') {
      var art = el.querySelector('.incident-art');
      if (art) art.replaceWith(image);
      else el.insertBefore(image, el.firstChild);
      var detail = el.querySelector('.area,.agency');
      if (detail && !el.querySelector('.cg-wire-caption')) {
        var note = document.createElement('small');
        note.className = 'cg-wire-caption';
        note.textContent = CAPTION;
        (detail.classList.contains('area') ? detail : detail.parentNode).appendChild(note);
      }
    } else {
      var content = el.querySelector('.npad,.pad,.content,.card-body');
      if (content) content.insertBefore(image, content.firstChild);
      else el.insertBefore(image, el.firstChild);
    }
    el.dataset.cgEditorialDone = '1';
  }

  function enhance(root, rows) {
    root = root || document;
    function all(selector) {
      var found = [];
      if (root.matches && root.matches(selector)) found.push(root);
      Array.prototype.forEach.call(root.querySelectorAll(selector), function (el) { found.push(el); });
      return found;
    }
    all('.ph[data-editorial-placeholder]').forEach(function (placeholder) {
      if (placeholder.dataset.cgEditorialDone === '1') return;
      var txt = textOf(placeholder) + ' ' + textOf(placeholder.closest('article,a,.panel') || placeholder.parentElement);
      var item = choose(rows, categoryFor(txt), txt);
      if (!item) return;
      var image = figure(item, 'cg-editorial-card-image');
      image.setAttribute('aria-label', CAPTION);
      placeholder.replaceWith(image);
    });

    all('.ncard,.incident,.tile,.ugc,.event-card,.spot-card,.checkpoint-card,.story-card,.article-card,.forecast-card,.hotspot-card').forEach(function (el) {
      addCardImage(el, rows, el.classList.contains('incident') ? 'wire' : 'card');
    });

    /* Live Wire's current scanner feed uses cg-item/cg-row, not .incident. */
    all('.cg-item').forEach(function (el) {
      if (el.dataset.cgEditorialDone === '1' || hasRealImage(el)) return;
      var row = el.querySelector('.cg-row');
      var main = el.querySelector('.cg-row-main');
      if (!row || !main) return;
      var txt = textOf(el);
      var item = choose(rows, categoryFor(txt), txt);
      if (!item) return;
      var image = figure(item, 'cg-editorial-live-row-image');
      var icon = row.querySelector('.cg-ico');
      if (icon) icon.replaceWith(image);
      else row.insertBefore(image, main);

      var side = document.createElement('div');
      side.className = 'cg-wire-status';
      var status = main.querySelector('.cg-row-top .cg-tag.st');
      var details = el.querySelector('.cg-more');
      if (status) side.appendChild(status);
      if (details) side.appendChild(details);
      el.appendChild(side);
      el.classList.add('cg-editorial-wire-card');
      row.classList.add('cg-editorial-wire-row');
      el.dataset.cgEditorialDone = '1';
    });

    all('.cg-cardl').forEach(function (el) {
      if (el.dataset.cgEditorialDone === '1' || hasRealImage(el)) return;
      var txt = textOf(el);
      var item = choose(rows, categoryFor(txt), txt);
      if (!item) return;
      var image = figure(item, 'cg-editorial-card-image');
      var heading = el.querySelector('.h');
      if (heading) el.insertBefore(image, heading);
      else el.insertBefore(image, el.firstChild);
      el.dataset.cgEditorialDone = '1';
    });

    /* The classic Live Wire editorial stream uses .report cards. */
    all('.report').forEach(function (el) {
      if (el.dataset.cgEditorialDone === '1' || hasRealImage(el)) return;
      var gutter = el.querySelector('.gutter');
      var body = gutter ? gutter.nextElementSibling : el;
      if (!body) return;
      var txt = textOf(el);
      var item = choose(rows, categoryFor(txt), txt);
      if (!item) return;
      var image = figure(item, 'cg-editorial-report-image');
      var heading = body.querySelector('h3,h2');
      if (heading) body.insertBefore(image, heading);
      else body.insertBefore(image, body.firstChild);
      el.dataset.cgEditorialDone = '1';
    });

    all('.qitem').forEach(function (el) {
      if (el.dataset.cgEditorialDone === '1' || hasRealImage(el)) return;
      var txt = textOf(el);
      var item = choose(rows, categoryFor(txt), txt);
      if (!item) return;
      var image = figure(item, 'cg-editorial-queue-image');
      el.insertBefore(image, el.firstChild);
      el.dataset.cgEditorialDone = '1';
    });

    all('#cgQueue li a,.more > a').forEach(function (el) {
      if (el.dataset.cgEditorialDone === '1' || hasRealImage(el)) return;
      addCardImage(el, rows, 'small');
    });

    all('#app .story, #story .story, article.story').forEach(function (el) {
      if (el.dataset.cgEditorialDone === '1' || hasRealImage(el)) return;
      var txt = textOf(el) + ' ' + (document.querySelector('h1') ? document.querySelector('h1').textContent : '');
      var item = choose(rows, categoryFor(txt), txt);
      if (!item) return;
      var image = figure(item, 'cg-editorial-story-image');
      var heading = el.querySelector('h2,h3');
      if (heading) heading.parentNode.insertBefore(image, heading);
      else el.insertBefore(image, el.firstChild);
      el.dataset.cgEditorialDone = '1';
    });
  }

  function start(rows) {
    enhance(document, rows);
    var observer = new MutationObserver(function (mutations) {
      mutations.forEach(function (mutation) {
        mutation.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) enhance(node, rows);
        });
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('hashchange', function () { enhance(document, rows); });
  }

  loadRecords().then(start).catch(function (error) {
    console.warn('[423.news] Editorial image library could not load; original media and text remain unchanged.', error);
  });
})();