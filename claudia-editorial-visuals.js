/* 423.news — site-wide categorized editorial imagery from Claudia's 95-image library.
   Original publisher imagery always wins. Library assets are illustrative only. */
(function () {
  'use strict';
  if (window.__423EditorialVisuals) return;
  window.__423EditorialVisuals = true;

  /* Publisher imagery is preferred. The editorial library is the guaranteed fallback for news cards. */
  var STORY_LIBRARY_IMAGES = true;
  var WIRE_LIBRARY_IMAGES = true;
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
    '.cg-image-unavailable{display:flex;min-height:150px;aspect-ratio:16/9;align-items:center;justify-content:center;gap:8px;flex-direction:column;background:#0b1927;color:#aab9c9;border:1px dashed rgba(148,178,204,.35);border-radius:12px;font:600 13px system-ui,sans-serif}',
    '.cg-image-unavailable button{border:1px solid #49647e;border-radius:8px;background:#13283d;color:#fff;padding:7px 12px;font:600 12px system-ui,sans-serif}',
    '.cg-image-unavailable.cg-image-error{color:#ff7777}',
    '.cg-library-figure{margin:0;overflow:hidden;border-radius:12px;border:1px solid rgba(148,178,204,.18);background:#0b1927}',
    '.cg-library-figure img{display:block;width:100%;height:auto;object-fit:cover}',
    '.cg-library-figure figcaption{padding:5px 9px;color:#aab9c9;background:#07131f;font:10px/1.35 system-ui,sans-serif}',
    '.incident .cg-editorial-figure figcaption{display:none}',
    '.cg-wire-caption{grid-column:2;color:#91a8bd;font:9px/1.3 system-ui,sans-serif;margin-top:-2px}',
    '.incident .cg-editorial-wire-image{width:58px;height:58px}',
    '.cg-editorial-figure.cg-editorial-wire-image{border-radius:11px}',
    '.ph.cg-editorial-ready{padding:0!important;overflow:hidden;display:block!important;background:#0b1927!important}',
    '.ph.cg-editorial-ready img{width:100%;height:100%;object-fit:cover;display:block}',
    '@media(max-width:600px){.cg-editorial-card-image{aspect-ratio:16/10}.cg-editorial-wire-image{width:48px;height:48px}.incident .cg-editorial-wire-image{width:48px;height:48px}}'
  ].join('');
  document.head.appendChild(css);

  function fetchLibrary(url, cacheMode) {
    return fetch(url, { credentials: 'same-origin', cache: cacheMode || 'no-store' })
      .then(function (response) { if (!response.ok) throw new Error('Image library returned HTTP ' + response.status); return response; });
  }
  function loadEmbeddedRecords() {
    return fetchLibrary('/claudia-green-editorial-image-library.html', 'no-store')
      .then(function (response) { return response.text(); })
      .then(function (html) {
        var node = new DOMParser().parseFromString(html, 'text/html').querySelector('#claudia-image-data');
        if (!node) throw new Error('Embedded image catalog missing');
        var records = JSON.parse(node.textContent || '[]');
        var rows = records.filter(function (item) {
          return item && item.category && item.filename && /^data:image\/(jpeg|png|webp);base64,/i.test(item.data || '');
        }).map(function (item) {
          var match = String(item.data).match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/i);
          var binary = atob(match[2]), bytes = new Uint8Array(binary.length);
          for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
          return { category: String(item.category).toLowerCase(), filename: item.filename,
            title: String(item.filename).replace(/[_-]+/g, ' ').replace(/\.[^.]+$/, ''),
            data: URL.createObjectURL(new Blob([bytes], { type: match[1] })) };
        });
        if (!rows.length) throw new Error('Embedded image catalog contains no usable images');
        return rows;
      });
  }
  function loadZipRecords(cacheMode) {
    return fetchLibrary('/claudia_green_editorial_image_library.zip', cacheMode)
      .then(function (response) { return response.arrayBuffer(); })
      .then(async function (buffer) {
        var view = new DataView(buffer), bytes = new Uint8Array(buffer), eocd = -1;
        for (var p = bytes.length - 22, min = Math.max(0, bytes.length - 65557); p >= min; p--) {
          if (view.getUint32(p, true) === 0x06054b50) { eocd = p; break; }
        }
        if (eocd < 0) throw new Error('Editorial image ZIP directory missing');
        var count = view.getUint16(eocd + 10, true), offset = view.getUint32(eocd + 16, true), rows = [];
        for (var n = 0, pos = offset; n < count && pos + 46 <= bytes.length; n++) {
          if (view.getUint32(pos, true) !== 0x02014b50) break;
          var method = view.getUint16(pos + 10, true), packed = view.getUint32(pos + 20, true);
          var nameLen = view.getUint16(pos + 28, true), extraLen = view.getUint16(pos + 30, true), commentLen = view.getUint16(pos + 32, true);
          var local = view.getUint32(pos + 42, true);
          var name = new TextDecoder().decode(bytes.slice(pos + 46, pos + 46 + nameLen));
          pos += 46 + nameLen + extraLen + commentLen;
          if (!/\.(jpe?g|png|webp)$/i.test(name) || /contact_sheets/i.test(name)) continue;
          var slash = name.indexOf('claudia_editorial_image_library/');
          var rel = slash >= 0 ? name.slice(slash + 'claudia_editorial_image_library/'.length) : name.split('/').slice(-2).join('/');
          var parts = rel.split('/'), category = parts.length > 1 ? parts[0].toLowerCase() : 'community', filename = parts[parts.length - 1];
          var localNameLen = view.getUint16(local + 26, true), localExtraLen = view.getUint16(local + 28, true);
          var start = local + 30 + localNameLen + localExtraLen, compressed = bytes.slice(start, start + packed), data;
          if (method === 0) data = compressed;
          else if (method === 8 && typeof DecompressionStream !== 'undefined') {
            data = new Uint8Array(await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
          } else continue;
          var mime = /\.png$/i.test(filename) ? 'image/png' : /\.webp$/i.test(filename) ? 'image/webp' : 'image/jpeg';
          rows.push({ category: category, filename: filename, title: filename.replace(/[_-]+/g, ' ').replace(/\.[^.]+$/, ''), data: URL.createObjectURL(new Blob([data], { type: mime })) });
        }
        if (!rows.length) throw new Error('No editorial image assets were found in the ZIP');
        return rows;
      });
  }
  function loadRecords() {
    if (recordsPromise) return recordsPromise;
    recordsPromise = loadZipRecords('force-cache')
      .catch(function () { return loadZipRecords('reload'); })
      .catch(function () { return loadEmbeddedRecords(); })
      .catch(function (error) { recordsPromise = null; throw error; });
    return recordsPromise;
  }

  function storyIntent(text) {
    var s = String(text || '').toLowerCase();
    if (/\b(skatepark|skate park|skateboarding|skateboard|skating rink)\b/.test(s)) return 'skatepark';
    if (/\b(crash|collision|wreck|accident|multi[- ]vehicle)\b/.test(s)) return 'crash';
    if (/\b(road construction|roadwork|paving|repaving|excavation|excavator)\b/.test(s)) return 'roadwork';
    if (/\b(camping|campsite|tent)\b/.test(s)) return 'camping';
    if (/\b(fishing|angler)\b/.test(s)) return 'fishing';
    if (/\b(hiking|hiker|trail)\b/.test(s)) return 'hiking';
    if (/\b(hunting|hunter|deer|turkey)\b/.test(s)) return 'hunting';
    return '';
  }

  function categoryFor(text) {
    var s = String(text || '').toLowerCase();
    var intent = storyIntent(s);
    if (intent === 'skatepark') return 'recreation'; // No skatepark asset exists; never substitute camping/outdoors.
    if (intent === 'crash' || intent === 'roadwork') return 'transportation';
    if (/\blaw\b|\bpolice\b|\bsheriff\b|\barrest|\bcrime\b|\bcourt\b|\bjudge\b|\blawsuit|\bcharged\b|law enforcement|\bdisorder\b/.test(s)) return 'law';
    if (/\b(?:(?:house|home|structure|apartment|brush|building|garage|vehicle|car|barn|kitchen|fatal|deadly|overnight) fires?|wildfires?|firefighters?|blaze|arson|catch(?:es)? fire|caught fire|(?<!open )(?<!opens )(?<!opened )(?<!under )(?<!cease)fire (?:at|in|on)|fire (?:crews?|department|chief|marshal|destroys?|damages?|engulfs|breaks out|displaces))\b|smoke alarm/.test(s)) return 'fire';
    if (/ambulance|\bems\b|medical response|rescue squad|patient transport/.test(s)) return 'ems';
    if (/tornado|storm|weather|flood|rain|snow|wind warning|lightning|forecast/.test(s)) return 'weather';
    if (/traffic|road closure|highway|bridge closure|detour|checkpoint|roadwork/.test(s)) return 'transportation';
    if (/election|ballot|candidate|campaign|vote|voting/.test(s)) return 'politics';
    if (/restaurant|food|coffee|menu|chef|pizza|burger|dining/.test(s)) return 'food';
    if (/business|store|shop|company|jobs|employer|opening|closing|marketplace|classified|for sale/.test(s)) return /home|house|rent|property|real estate/.test(s) ? 'real_estate' : 'business';
    if (/school|student|teacher|district|college|university|graduation/.test(s)) return 'education';
    if (/hospital|healthcare|clinic|health department|doctor/.test(s)) return 'health';
    if (/concert|festival|parade|event|fair|celebration|live music/.test(s)) return 'events';
    if (/farm|agriculture|crop|livestock|farmers market|garden/.test(s)) return 'agriculture';
    /* "park" alone is not an outdoors signal. It commonly means a playground, skatepark,
       business park, or named public space, none of which implies a tent or campsite. */
    if (/hunting|fishing|hiking|trail|wildlife|outdoors|deer|turkey|camping/.test(s)) return 'outdoors';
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

  var imageUseCount = Object.create(null);
  var STOP_WORDS = /^(the|and|for|with|from|that|this|was|were|are|has|have|will|into|near|over|after|before|area|county|city|local|news|report|reports|update|updates|live|wire|claudia|green|423|newsroom|official|today|tonight|morning|evening|says|said|according|police|sheriff|department|tennessee)$/;
  function words(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter(function (w) { return w.length > 2 && !STOP_WORDS.test(w); });
  }
  var LIBRARY_ART = true; /* use only story-matched owned illustrations when original media is absent */
  function choose(rows, category, seed, emergencyCad) {
    if (!LIBRARY_ART) return null;
    /* A broad category is not proof that a particular asset fits this story. */
    var intent = storyIntent(seed);
    if (intent === 'skatepark' || category === 'recreation' || category === 'community') return null;
    var choices = rows.filter(function (x) { return x.category === category; });
    if (emergencyCad) {
      var vehiclePattern = category === 'law' ? /(police[_-]?cruiser|patrol[_-]?car)/i :
        category === 'fire' ? /(fire[_-]?engine|fire[_-]?truck)/i :
        category === 'ems' ? /(ambulance|ems[_-]?ambulance)/i : null;
      choices = vehiclePattern ? choices.filter(function (x) { return vehiclePattern.test(x.filename); }) : [];
      if (!choices.length) return null;
    } else {
      if (intent === 'crash') {
        choices = choices.filter(function (x) { return /(crash|collision|wreck|accident|damaged[_-]?vehicle|emergency[_-]?scene)/i.test(x.filename); });
      } else if (intent === 'roadwork') {
        choices = choices.filter(function (x) { return /(road[_-]?construction|excavator|roadwork|paving)/i.test(x.filename); });
      } else if (intent === 'camping') {
        choices = choices.filter(function (x) { return /(camping|campsite|tent)/i.test(x.filename); });
      } else if (intent === 'fishing') {
        choices = choices.filter(function (x) { return /(fishing|angler|boat)/i.test(x.filename); });
      } else if (intent === 'hiking') {
        choices = choices.filter(function (x) { return /(hiking|hiker|trail|waterfall|boardwalk)/i.test(x.filename); });
      } else if (intent === 'hunting') {
        choices = choices.filter(function (x) { return /(hunting|hunter|deer|turkey)/i.test(x.filename); });
      } else {
        var terms = words(seed).filter(function (term) { return term.length >= 4 && !/^(park|road|city|county|area|local|event|opening|reopening|project)$/.test(term); });
        choices = choices.filter(function (item) {
          var assetTerms = words(item.title + ' ' + item.filename);
          return terms.some(function (term) { return assetTerms.indexOf(term) >= 0; });
        });
      }
    }
    if (!choices.length) return null;
    choices.sort(function (x, y) {
      return (imageUseCount[x.filename] || 0) - (imageUseCount[y.filename] || 0) ||
        (hash(seed + ':' + x.filename) - hash(seed + ':' + y.filename));
    });
    var picked = choices[0];
    imageUseCount[picked.filename] = (imageUseCount[picked.filename] || 0) + 1;
    return picked;
  }

  window.ClaudiaEditorialImagePolicy = Object.freeze({ storyIntent: storyIntent, categoryFor: categoryFor, choose: choose });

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

  function isExcludedStoryHost(el) {
    var section = el && (el.getAttribute('data-editorial-section') ||
      (el.closest && el.closest('[data-editorial-section]') && el.closest('[data-editorial-section]').getAttribute('data-editorial-section')));
    return section === 'classifieds' || section === 'community';
  }

  function isStoryCard(el) {
    return !!(el && el.matches('.cg-cardl,.ncard,.story-card,.article-card,#app .story,#story .story,article.story,#app .tile,#app .mini,#app .card,#app .hero .lead,.site-mini-feed .mini'));
  }

  function addCardImage(el, rows, type) {
    if (!el || el.dataset.cgEditorialDone === '1' || hasRealImage(el)) return;
    if (type !== 'wire' && isExcludedStoryHost(el)) return;
    var txt = textOf(el), category = categoryFor(txt);
    var emergencyCad = (el.matches('.incident,.cg-item') || /\bCAD\b/i.test(txt)) && /^(law|fire|ems)$/.test(category);
    if (!emergencyCad && !(type === 'wire' && WIRE_LIBRARY_IMAGES) && !STORY_LIBRARY_IMAGES) return;
    var item = choose(rows, category, txt, emergencyCad);
    if (!item) return;
    var isLiveWireRow = type === 'wire' && !!el.querySelector('.cg-row');
    var image = figure(item, type === 'wire' ? ('cg-editorial-wire-image' + (isLiveWireRow ? ' cg-editorial-live-row-image' : '')) : type === 'small' ? 'cg-editorial-small-image' : 'cg-editorial-card-image');
    if (type === 'wire') {
      var row = el.querySelector('.cg-row');
      var badge = row && row.querySelector('.cg-ico');
      var art = el.querySelector('.incident-art');
      if (badge) badge.replaceWith(image);
      else if (row) row.insertBefore(image, row.firstChild);
      else if (art) art.replaceWith(image);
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
    /* Only genuine editorial story cards may receive a library image.
       Scanner/CAD/radar/traffic/weather dashboards and utility panels are data interfaces,
       not story cards: never decorate them with category thumbnails. */
    /* Live Wire and CAD rows are data records, but their category artwork is intentional.
       Insert the matched library image into the row itself so the row's own render cycle
       cannot leave the hidden category icon as the only visual. */
    all('.cg-item').forEach(function (el) { addCardImage(el, rows, 'wire'); });
    all('.incident').forEach(function (el) { addCardImage(el, rows, 'wire'); });

    all('.cg-cardl,.ncard,.story-card,.article-card,#app .story,#story .story,article.story,#app .tile,#app .mini,#app .card,#app .hero .lead,.site-mini-feed .mini').forEach(function (el) {
      if (el.dataset.cgEditorialDone === '1' || hasRealImage(el) || isExcludedStoryHost(el)) return;
      var image;
      if (STORY_LIBRARY_IMAGES) {
        var txt = textOf(el);
        var category = categoryFor(txt);
        var item = choose(rows, category, txt);
        if (!item || item.category !== category) return;
        image = figure(item, 'cg-editorial-card-image');
      } else {
        el.dataset.cgEditorialDone = '1';
        return;
      }
      var placeholder = el.querySelector('[data-editorial-placeholder],.article-image-placeholder');
      if (placeholder) placeholder.replaceWith(image);
      else {
        var content = el.querySelector('.pad,.content,.card-body');
        var heading = el.querySelector('h1,h2,h3,.title,.headline');
        if (content) content.insertBefore(image, content.firstChild);
        else if (heading) heading.parentNode.insertBefore(image, heading);
        else el.insertBefore(image, el.firstChild);
      }
      el.dataset.cgEditorialDone = '1';
    });

    /* Full story pages only; do not add a second thumbnail to existing media. */
    all('#app .story, #story .story, article.story').forEach(function (el) {
      if (el.dataset.cgEditorialDone === '1' || hasRealImage(el)) return;
      var image;
      if (STORY_LIBRARY_IMAGES) {
        var txt = textOf(el) + ' ' + (document.querySelector('h1') ? document.querySelector('h1').textContent : '');
        var category = categoryFor(txt);
        var item = choose(rows, category, txt);
        if (!item || item.category !== category) return;
        image = figure(item, 'cg-editorial-story-image');
      } else {
        /* A missing article photo is better shown as missing than as a broken SVG. */
        el.dataset.cgEditorialDone = '1';
        return;
      }
      var placeholder = el.querySelector('.article-image-placeholder');
      if (placeholder) placeholder.replaceWith(image);
      else {
        var heading = el.querySelector('h2,h3');
        if (heading) heading.parentNode.insertBefore(image, heading);
        else el.insertBefore(image, el.firstChild);
      }
      el.dataset.cgEditorialDone = '1';
    });
  }

  var activeRows = null;
  var pendingImageErrors = [];
  function handleImageError(failed) {
    if (!failed || failed.tagName !== 'IMG' || failed.dataset.articleImage || failed.dataset.cgFallbackApplied === '1') return;
    if (!activeRows) { pendingImageErrors.push(failed); return; }
    var host = failed.closest('.incident,.cg-item,.cg-cardl,.ncard,.story-card,.article-card,article.story,#app .tile,#app .mini,#app .card,#app .hero .lead,.site-mini-feed .mini');
    if (!host) return;
    var content = textOf(host), category = categoryFor(content);
    var emergencyCad = (host.matches('.incident,.cg-item') || /\bCAD\b/i.test(content)) && /^(law|fire|ems)$/.test(category);
    var wireRow = host.matches('.cg-item') && WIRE_LIBRARY_IMAGES;
    var storyCard = isStoryCard(host) && !isExcludedStoryHost(host);
    /* Editorial library selection is not allowed to replace a publisher image on a story card.
       It remains available to explicit Claudia tools and the strict CAD vehicle workflow. */
    var item = (emergencyCad || wireRow) ? choose(activeRows, category, content, emergencyCad) : null;
    if (storyCard) {
      var automaticRetries = Number(failed.dataset.cgRetryCount || 0);
      if (automaticRetries < 3) {
        var retrySource = failed.currentSrc || failed.src;
        failed.dataset.cgRetryCount = String(automaticRetries + 1);
        window.setTimeout(function () {
          if (!failed.isConnected) return;
          failed.removeAttribute('src');
          failed.src = retrySource;
        }, 500 * Math.pow(2, automaticRetries));
        return;
      }
      var errorContext = { storyType: failed.dataset.storyType || 'general', src: (failed.currentSrc || failed.src || '').split('?')[0], retryCount: automaticRetries };
      console.warn('[423.news] Editorial article image failed after retries', errorContext);
      if (window.Sentry && typeof window.Sentry.captureException === 'function') {
        window.Sentry.captureException(new Error('423.news editorial article image failed'), { extra: errorContext });
      }
    }
    failed.dataset.cgFallbackApplied = '1';
    if (item) {
      var replacement = figure(item, 'cg-editorial-card-image');
      replacement.dataset.cgFallback = '1';
      var replacementImage = replacement.querySelector('img');
      if (replacementImage) replacementImage.dataset.cgFallbackApplied = '1';
      (failed.closest('picture') || failed).replaceWith(replacement);
    } else if (storyCard) {
      var originalSrc = failed.dataset.originalSrc || failed.currentSrc || failed.src || '';
      failed.dataset.originalSrc = originalSrc;
      var retryCount = Number(failed.dataset.cgRetryCount || 0);
      var fallback = document.createElement('div');
      fallback.className = 'cg-image-unavailable';
      fallback.setAttribute('role', 'group');
      var message = document.createElement('span');
      message.textContent = retryCount ? 'Image failed to load' : 'Photo unavailable';
      fallback.appendChild(message);
      if (originalSrc) {
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Tap to retry';
        retry.addEventListener('click', function () {
          var replacement = document.createElement('img');
          replacement.src = originalSrc;
          replacement.alt = failed.alt || '';
          replacement.loading = 'lazy';
          replacement.decoding = 'async';
          replacement.dataset.cgRetryCount = '0';
          replacement.dataset.originalSrc = originalSrc;
          (failed.closest('picture') || fallback).replaceWith(replacement);
        });
        fallback.appendChild(retry);
      }
      if (retryCount) fallback.classList.add('cg-image-error');
      (failed.closest('picture') || failed).replaceWith(fallback);
      console.warn('[423.news] Article image failed to load', { src: originalSrc, story: content.slice(0, 180) });
    } else {
      /* Preserve the existing CAD cleanup behavior when no approved vehicle asset exists. */
      var failedFigure = failed.closest('figure.cg-editorial-figure');
      if (failedFigure) failedFigure.remove();
      else failed.remove();
    }
  }

  /* Install before fetching the library so failures during library startup are queued. */
  document.addEventListener('error', function (event) { handleImageError(event.target); }, true);

  function start(rows) {
    activeRows = rows;
    enhance(document, rows);
    pendingImageErrors.splice(0).forEach(handleImageError);
    /* Catch images that failed before this deferred script installed its listener. */
    Array.prototype.forEach.call(document.querySelectorAll('img'), function (img) {
      if (img.complete && img.naturalWidth === 0) handleImageError(img);
    });
    var observer = new MutationObserver(function (mutations) {
      mutations.forEach(function (mutation) {
        mutation.addedNodes.forEach(function (node) {
          if (node.nodeType === 1) {
            enhance(node, rows);
            Array.prototype.forEach.call(node.querySelectorAll ? node.querySelectorAll('img') : [], function (img) {
              if (img.complete && img.naturalWidth === 0) handleImageError(img);
            });
          }
        });
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('hashchange', function () { enhance(document, rows); });
  }

  /* Expose the complete checked-in library to Claudia's page-level tools.
     Returned src values are session-scoped object URLs; use them for display in this page.
     Publishing services should use the corresponding category/filename in Supabase Storage. */
  window.ClaudiaImageLibraryReady = loadRecords().then(function (rows) {
    start(rows);
    var publicRows = rows.map(function (item) {
      return Object.freeze({ category: item.category, filename: item.filename,
        title: item.title, src: item.data, illustrative: true });
    });
    window.ClaudiaImageLibrary = Object.freeze({
      count: publicRows.length,
      categories: Object.freeze(Array.from(new Set(publicRows.map(function (x) { return x.category; }))).sort()),
      getAll: function () { return publicRows.slice(); },
      find: function (query, category) {
        var terms = words(query || '');
        var matches = publicRows.filter(function (item) {
          return !category || item.category === String(category).toLowerCase();
        }).map(function (item) {
          var assetTerms = words(item.title + ' ' + item.filename + ' ' + item.category);
          var score = terms.reduce(function (total, term) {
            return total + (assetTerms.indexOf(term) >= 0 ? (term.length >= 7 ? 4 : 2) :
              (assetTerms.some(function (word) { return word.indexOf(term) === 0; }) ? 1 : 0));
          }, 0);
          return { item: item, score: score };
        }).sort(function (a, b) { return b.score - a.score || a.item.filename.localeCompare(b.item.filename); });
        return matches.filter(function (x) { return !terms.length || x.score > 0; }).map(function (x) { return x.item; });
      }
    });
    window.dispatchEvent(new CustomEvent('423:image-library-ready', {
      detail: { count: publicRows.length, categories: window.ClaudiaImageLibrary.categories }
    }));
    return window.ClaudiaImageLibrary;
  }).catch(function (error) {
    console.warn('[423.news] Image library unavailable after ZIP retry and embedded-catalog fallback; text and source links remain available.', error);
    window.dispatchEvent(new CustomEvent('423:image-library-unavailable'));
    throw error;
  });
})();