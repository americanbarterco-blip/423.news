/* 423.news — crawlable story pages for English and published Spanish translations. */
(function () {
  'use strict';
  var ROOT = 'https://423.news';
  var SB_URL = 'https://kdiwehqtezlhecxsoysj.supabase.co';
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtkaXdlaHF0ZXpsaGVjeHNveXNqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA2NDQzOTEsImV4cCI6MjEwNjIyMDM5MX0.upw9MEq05Gs3czsmnknR1d37I2n3a681XzTJU-MGWwE';
  var MEDIA_BASE = SB_URL + '/storage/v1/object/public/news-media/';
  var isSpanish = location.pathname.indexOf('/es/') === 0;
  var locale = isSpanish ? 'es-US' : 'en-US';
  var slug = new URLSearchParams(location.search).get('slug') || '';
  var root = document.getElementById('story');
  var sectionNames = { news: 'News', community: 'Community', sports: 'Local Sports', schools: 'Schools', outdoors: 'Outdoors', government: 'Government' };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c];
    });
  }
  function set(selector, attr, value) {
    var el = document.querySelector(selector);
    if (!el && selector === 'link[rel="canonical"]') {
      el = document.createElement('link');
      el.rel = 'canonical';
      document.head.appendChild(el);
    }
    if (el && value) el.setAttribute(attr, value);
  }
  function addAlternate(lang, href) {
    var link = document.createElement('link');
    link.rel = 'alternate'; link.hreflang = lang; link.href = href;
    document.head.appendChild(link);
  }
  function safeImage(url) {
    if (!url) return '';
    url = String(url);
    if (url.indexOf(MEDIA_BASE) === 0 ||
        url.indexOf(SB_URL + '/storage/v1/object/public/claudia-editorial-library/') === 0 ||
        url.indexOf(SB_URL + '/storage/v1/object/public/claudia-source-images/') === 0) return url;
    if (/^https:\/\//i.test(url) && !/^https:\/\/news\.google\.com\/rss\/articles\//i.test(url)) return url;
    return url.indexOf('data:image/jpeg;base64,') === 0 && /^[A-Za-z0-9+/=]+$/.test(url.slice(23)) && url.length <= 1800000 ? url : '';
  }
  function date(value) {
    var d = new Date(value);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString(locale, { year:'numeric', month:'long', day:'numeric' });
  }
  function paragraphs(body) {
    return String(body || '').trim().split(/\n\s*\n/).map(function (p) { return p.trim(); }).filter(Boolean);
  }
  function renderBody(body) {
    return paragraphs(body).map(function (paragraph) {
      var lines = paragraph.split('\n');
      if (/^###\s+(?:Sources|Fuentes)\s*$/i.test((lines[0] || '').trim())) {
        var links = lines.slice(1).map(function (line) {
          var match = /^\s*[-*]\s+\[([^\]]+)\]\((https:\/\/[^\s)]+)\)\s*$/.exec(line);
          if (!match) return '';
          try {
            var sourceUrl = new URL(match[2]);
            if (sourceUrl.protocol !== 'https:') return '';
            return '<li><a href="' + esc(sourceUrl.href) + '" target="_blank" rel="noopener noreferrer">' + esc(match[1] || sourceUrl.hostname) + '</a></li>';
          } catch (error) { return ''; }
        }).filter(Boolean);
        return links.length ? '<section class="story-sources"><h2>' + (isSpanish ? 'Fuentes' : 'Sources') + '</h2><ul>' + links.join('') + '</ul></section>' : '';
      }
      var imageSource = /^\*Original image source:\s*\[([^\]]+)\]\((https:\/\/[^\s)]+)\)\*$/i.exec(paragraph);
      if (imageSource) {
        try {
          var imageUrl = new URL(imageSource[2]);
          if (imageUrl.protocol === 'https:') return '<p><strong>Original image source:</strong> <a href="' + esc(imageUrl.href) + '" target="_blank" rel="noopener noreferrer">' + esc(imageSource[1] || imageUrl.hostname) + '</a></p>';
        } catch (error) {}
      }
      var match = /^Source:\s*(.*?)\s+\|\s+(https:\/\/\S+)$/i.exec(paragraph);
      if (match) {
        try {
          var sourceUrl = new URL(match[2]);
          if (sourceUrl.protocol === 'https:') return '<p><strong>Source:</strong> <a href="' + esc(sourceUrl.href) + '" target="_blank" rel="noopener noreferrer">' + esc(match[1] || sourceUrl.hostname) + '</a></p>';
        } catch (error) {}
      }
      /* Keep internal publishing labels out of the public article and render
         the basic Markdown Claudia uses for headings and emphasis. */
      var publicLines = lines.filter(function (line) {
        return !/^\s*>?\s*\*\*(?:Editorial status|Sensitivity flag|Image\/source attribution|Image license \/ rights basis)\s*:/i.test(line.trim());
      });
      var publicText = publicLines.join(' ').replace(/^\s*>\s*/,'').trim();
      if (!publicText) return '';
      if (/^#{1,3}\s+/.test(publicText)) {
        var level = Math.min(3, (publicText.match(/^#+/) || ['#'])[0].length);
        var heading = publicText.replace(/^#{1,3}\s+/, '');
        return '<h' + level + '>' + esc(heading).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>') + '</h' + level + '>';
      }
      var formatted = esc(publicText)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>');
      return '<p>' + formatted + '</p>';
    }).filter(Boolean).join('');
  }
  function showError(title, message) {
    document.title = title + ' | 423.news';
    set('meta[name="robots"]', 'content', 'noindex,follow');
    root.innerHTML = '<div class="story-state"><h1>' + esc(title) + '</h1><p>' + esc(message) + '</p><button type="button" class="btn" data-story-retry>' + (isSpanish ? 'Intentar de nuevo' : 'Try again') + '</button> <a href="' + (isSpanish ? '/es/noticias.html' : '/news.html') + '">' + (isSpanish ? 'Volver a Noticias 423' : 'Back to local news') + '</a></div>';
    var retryButton = root.querySelector('[data-story-retry]');
    if (retryButton) retryButton.addEventListener('click', function () { location.reload(); });
  }
  function storyMetaDescription(body, title) {
    var source = String(body || '').replace(/<!--[\s\S]*?-->/g, '');
    var paragraphs = source.split(/\n\s*\n/);
    for (var i = 0; i < paragraphs.length; i++) {
      var value = paragraphs[i].split('\n').map(function(line){return line.trim();})
        .filter(function(line){return line && !/^>?\s*\*\*(?:Editorial status|Sensitivity flag|Image\/source attribution|Image license)/i.test(line);})
        .join(' ').replace(/^>\s*/gm,'').replace(/[*_#]/g,'').replace(/\s+/g,' ').trim();
      if (value.length >= 45 && !/^Source:/i.test(value) && !/^Original image source:/i.test(value)) return value.slice(0,155);
    }
    return (String(title || 'Local reporting') + ' | Local reporting from the 423 region.').slice(0,155);
  }
  /* Reader versions: Claudia's quick read / explainer / open questions travel inside the story body as one encoded comment. */
  function readVersions(body) {
    var m = /<!--\s*CLAUDIA_VERSIONS:([A-Za-z0-9_\-=]+)\s*-->/.exec(String(body || ''));
    if (!m) return null;
    try {
      var bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var data = JSON.parse(new TextDecoder().decode(bytes));
      var v = { quick: String(data.quick || ''), explain: String(data.explain || ''),
                unknown: Array.isArray(data.unknown) ? data.unknown.map(String).slice(0, 3) : [] };
      return (v.quick || v.explain) ? v : null;
    } catch (error) { return null; }
  }
  function versionsMarkup(v) {
    var tabs = [['full', 'Full story']];
    if (v.quick) tabs.push(['quick', 'Quick read']);
    if (v.explain) tabs.push(['explain', 'Explain it']);
    if (tabs.length < 2) return { bar: '', panels: '' };
    var bar = '<div class="story-modes" role="tablist" aria-label="Choose how to read this story">' + tabs.map(function (t, i) {
      return '<button type="button" role="tab" class="story-mode' + (i === 0 ? ' is-active' : '') + '" data-mode="' + t[0] + '" aria-selected="' + (i === 0 ? 'true' : 'false') + '">' + t[1] + '</button>';
    }).join('') + '</div>';
    var panels = '';
    if (v.quick) panels += '<div class="story-mode-panel" data-mode-panel="quick" hidden><h2>In short</h2><p>' + esc(v.quick) + '</p></div>';
    if (v.explain) {
      panels += '<div class="story-mode-panel" data-mode-panel="explain" hidden><h2>What this means</h2><p>' + esc(v.explain) + '</p>' +
        (v.unknown.length ? '<h3>Still not known</h3><ul>' + v.unknown.map(function (u) { return '<li>' + esc(u) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
    }
    panels += '<p class="story-mode-note" data-mode-note hidden>Claudia’s summaries are based on the original reporting linked below and have not been independently confirmed by 423.news.</p>';
    return { bar: bar, panels: panels };
  }
  function bindModes() {
    var buttons = root.querySelectorAll('.story-mode');
    if (!buttons.length) return;
    var style = document.createElement('style');
    style.textContent = '.story-modes{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}' +
      '.story-mode{border:1px solid rgba(148,178,204,.35);background:transparent;color:inherit;border-radius:999px;padding:8px 14px;font:600 14px/1 system-ui,sans-serif;cursor:pointer}' +
      '.story-mode.is-active{background:#ff6a13;border-color:#ff6a13;color:#fff}' +
      '.story-mode-panel{margin:6px 0 18px;padding:14px 16px;border-radius:12px;border:1px solid rgba(148,178,204,.25)}' +
      '.story-mode-panel h2,.story-mode-panel h3{margin:0 0 8px;font-size:1.05em}.story-mode-note{font-size:.85em;opacity:.75}';
    document.head.appendChild(style);
    Array.prototype.forEach.call(buttons, function (button) {
      button.addEventListener('click', function () {
        var mode = button.getAttribute('data-mode');
        Array.prototype.forEach.call(buttons, function (b) {
          var on = b === button; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        var full = root.querySelector('.story-body'); if (full) full.hidden = mode !== 'full';
        Array.prototype.forEach.call(root.querySelectorAll('[data-mode-panel]'), function (panel) {
          if (panel.classList.contains('story-body')) return;
          panel.hidden = panel.getAttribute('data-mode-panel') !== mode;
        });
        var note = root.querySelector('[data-mode-note]'); if (note) note.hidden = mode === 'full';
      });
    });
  }
  if (!window.__423StoryPageImageErrors) {
    window.__423StoryPageImageErrors = true;
    document.addEventListener('error', function (event) {
      var img = event.target;
      if (!img || img.tagName !== 'IMG' || img.getAttribute('data-article-image') !== '1') return;
      var figure = img.closest('figure');
      if (!figure) return;
      var source = img.currentSrc || img.src;
      var retryCount = Number(img.dataset.retryCount || 0);
      var context = { storyType: img.dataset.storyType || 'general', src: source.split('?')[0], retryCount: retryCount };
      event.stopImmediatePropagation();
      console.warn('[423.news] Story image load failed', context);
      if (window.Sentry && typeof window.Sentry.captureException === 'function') {
        window.Sentry.captureException(new Error('423.news story image failed to load'), { extra: context });
      }
      if (retryCount < 3) {
        img.dataset.retryCount = String(retryCount + 1);
        window.setTimeout(function () {
          if (!img.isConnected) return;
          img.removeAttribute('src');
          img.src = source;
        }, 500 * Math.pow(2, retryCount));
        return;
      }
      var fallback = document.createElement('div');
      fallback.className = 'ph article-image-placeholder';
      fallback.innerHTML = '<small style="color:#ff7777">Image failed to load</small><button type="button">Tap to retry</button>';
      fallback.querySelector('button').addEventListener('click', function () {
        var retry = document.createElement('img');
        retry.className = img.className;
        retry.alt = img.alt;
        retry.src = source;
        retry.setAttribute('data-article-image', '1');
        retry.dataset.storyType = img.dataset.storyType || 'general';
        retry.dataset.retryCount = '0';
        figure.replaceChild(retry, fallback);
      });
      figure.replaceChild(fallback, img);
    }, true);
  }
  function render(post, translation) {
    var section = sectionNames[post.section];
    if (!section) { showError(isSpanish ? 'Artículo no disponible' : 'Story unavailable', isSpanish ? 'Este contenido no está disponible como reportaje.' : 'This content is not published as a news article.'); return; }
    var articleSection = post.topic === 'weather' ? 'Weather' : post.topic === 'traffic' ? 'Traffic' : section;
    var translated = translation && translation.translated_content || null;
    if (isSpanish && !(translated && translated.title && translated.body)) {
      showError('Traducción no disponible', 'Este reportaje todavía no tiene una versión disponible en español. Consulta Noticias 423 para ver las publicaciones disponibles en español.');
      return;
    }
    var title = isSpanish ? translated.title : post.title;
    var body = isSpanish ? translated.body : post.body;
    var summary = isSpanish ? (translated.summary || translated.description || translated.body) : post.body;
    var canonical = ROOT + (isSpanish ? '/es/historia.html' : '/story.html') + '?slug=' + encodeURIComponent(post.slug);
    var englishUrl = ROOT + '/story.html?slug=' + encodeURIComponent(post.slug);
    var spanishUrl = ROOT + '/es/historia.html?slug=' + encodeURIComponent(post.slug);
    var description = storyMetaDescription(summary || body, title);
    var image = safeImage(post.image_url);
    var storyType = String(post.story_type || 'general').toLowerCase();
    var storyTypeIcon = ({general:'📰',claudia_report:'⚡',breaking:'🚨',traffic:'🚗',weather:'🌦️',public_safety:'🛡️',community:'👥',education:'🎓',sports:'🏅',outdoors:'🌲',government:'🏛️',business:'🏢'})[storyType] || '▧';
    var libraryIllustration = image.indexOf('data:image/jpeg;base64,') === 0 || image.indexOf('/storage/v1/object/public/claudia-editorial-library/') !== -1;
    var imageAltMatch = String(body || '').match(/<!--\s*CLAUDIA_IMAGE_ALT:\s*([\s\S]*?)\s*-->/i);
    var imageAlt = post.image_alt || (imageAltMatch ? imageAltMatch[1].replace(/\s+/g, ' ').trim().slice(0, 500) : title);
    var imageCreditMatch = String(body || '').match(/^\*Image\/source attribution:\s*(.*?)\*$/im);
    var imageLicenseMatch = String(body || '').match(/^\*Image license \/ rights basis:\s*(.*?)\*$/im);
    var versions = isSpanish ? null : readVersions(body);
    var displayBody = String(body || '').replace(/<!--[\s\S]*?-->/g, '');
    var shareImage = libraryIllustration ? '' : image;
    var author = post.author_name || '423.news Editorial Team';
    document.documentElement.lang = isSpanish ? 'es' : 'en';
    document.title = title + (isSpanish ? ' | Noticias 423' : ' | 423.news');
    set('meta[name="description"]', 'content', description);
    set('link[rel="canonical"]', 'href', canonical);
    set('meta[name="robots"]', 'content', 'index,follow,max-image-preview:large');
    set('meta[property="og:title"]', 'content', title);
    set('meta[property="og:description"]', 'content', description);
    set('meta[property="og:url"]', 'content', canonical);
    set('meta[property="og:image"]', 'content', shareImage || ROOT + '/icon-512.png');
    set('meta[name="twitter:title"]', 'content', title);
    set('meta[name="twitter:description"]', 'content', description);
    set('meta[name="twitter:image"]', 'content', shareImage || ROOT + '/icon-512.png');
    if (translated && translated.title && translated.body) {
      addAlternate('en', englishUrl);
      addAlternate('es', spanishUrl);
      addAlternate('x-default', englishUrl);
    } else {
      addAlternate(isSpanish ? 'es' : 'en', canonical);
      addAlternate('x-default', englishUrl);
    }
    var published = post.created_at;
    var modified = post.updated_at || published;
    var schema = {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
      headline: title,
      description: description,
      inLanguage: locale,
      datePublished: published,
      dateModified: modified,
      articleSection: articleSection,
      author: { '@type': 'Person', name: author },
      publisher: {
        '@type': 'NewsMediaOrganization',
        name: '423.news',
        url: ROOT,
        logo: { '@type': 'ImageObject', url: ROOT + '/icon-512.png' }
      }
    };
    if (shareImage) schema.image = [{
      '@type': 'ImageObject', url: shareImage, caption: imageAlt,
      creditText: imageCreditMatch ? imageCreditMatch[1] : undefined,
      license: imageLicenseMatch ? imageLicenseMatch[1] : undefined
    }];
    document.getElementById('articleSchema').textContent = JSON.stringify(schema);
    var bodyHtml = renderBody(displayBody);
    var modes = versions ? versionsMarkup(versions) : { bar: '', panels: '' };
    root.innerHTML =
      '<p class="story-kicker">' + esc(isSpanish ? 'Noticias 423' : '423.news') + ' · ' + esc(articleSection) + '</p>' +
      '<h1>' + esc(title) + '</h1>' +
      '<p class="story-meta"><time datetime="' + esc(published) + '">' + esc(date(published)) + '</time> · ' + esc(isSpanish ? 'Por ' + author : 'By ' + author) + '</p>' +
      (image ? '<figure class="story-figure"><img class="story-image" data-article-image="1" data-story-type="' + esc(storyType) + '" src="' + esc(image) + '" alt="' + esc(post.image_alt || imageAlt || title) + '">' + (libraryIllustration ? '<figcaption>Illustrative image — representative artwork, not a photograph of this specific event.</figcaption>' : '') + '</figure>' : '<figure class="story-figure story-image-placeholder" role="img" aria-label="No story photograph available"><div class="ph article-image-placeholder" data-story-type="' + esc(storyType) + '"><span aria-hidden="true">' + storyTypeIcon + '</span><small>Photo unavailable</small></div></figure>') +
      (isSpanish && translated.summary ? '<p class="story-summary">' + esc(translated.summary) + '</p>' : '') +
      modes.bar + '<div class="story-body">' + bodyHtml + '</div>' + modes.panels +
      '<div class="story-actions"><a href="' + (isSpanish ? '/es/noticias.html' : '/news.html') + '">' + (isSpanish ? '← Todas las noticias' : '← All local news') + '</a>' +
      (isSpanish ? '<a href="' + englishUrl + '" lang="en">Read in English</a>' : (translated && translated.title && translated.body ? '<a href="' + spanishUrl + '" lang="es">Leer en español</a>' : '')) +
      '<a href="/#/story/' + encodeURIComponent(post.slug) + '">' + (isSpanish ? 'Abrir comentarios' : 'Open discussion') + '</a></div>';
    bindModes();
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug)) {
    showError(isSpanish ? 'Enlace no válido' : 'Invalid story link', isSpanish ? 'El enlace no contiene un identificador válido.' : 'This link does not contain a valid story slug.');
    return;
  }
  var headers = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY };
  function fetchWithRetry(url, options, maxAttempts) {
    var attempt = 0;
    // Retry rate limits, gateway timeouts, server errors and dropped connections.
    // A fresh request is made each time; successful 4xx responses are not hidden.
    maxAttempts = Math.max(5, Number(maxAttempts) || 0);
    function retryDelay(response) {
      var retryAfter = response && response.headers && response.headers.get('Retry-After');
      var seconds = retryAfter && /^\\d+(?:\\.\\d+)?$/.test(retryAfter) ? Number(retryAfter) : 0;
      return Math.min(3000, Math.max(350 * Math.pow(2, attempt - 1), seconds * 1000));
    }
    function run() {
      return fetch(url, options).then(function (response) {
        var transient = response.status === 408 || response.status === 425 ||
          response.status === 429 || response.status >= 500;
        if (transient && attempt + 1 < maxAttempts) {
          attempt++;
          return new Promise(function (resolve) { setTimeout(resolve, retryDelay(response)); }).then(run);
        }
        return response;
      }).catch(function (error) {
        if (attempt + 1 >= maxAttempts) throw error;
        attempt++;
        return new Promise(function (resolve) { setTimeout(resolve, retryDelay(null)); }).then(run);
      });
    }
    return run();
  }
  fetchWithRetry(SB_URL + '/rest/v1/news_posts?select=id,slug,section,topic,story_type,title,body,image_url,image_alt,author_name,status,created_at,updated_at&slug=eq.' + encodeURIComponent(slug) + '&status=eq.published&limit=1', { headers: headers, cache: 'no-store' }, 3)
    .then(function (response) { if (!response.ok) throw new Error('Story request failed (' + response.status + ')'); return response.json(); })
    .then(function (rows) {
      if (!rows.length) throw new Error('Story not found');
      var post = rows[0];
      return fetchWithRetry(SB_URL + '/rest/v1/news_translations?select=translated_content,approved_at&source_table=eq.news_posts&source_id=eq.' + encodeURIComponent(post.id) + '&locale=eq.es&status=in.(approved,auto_published)&limit=1', { headers: headers, cache: 'no-store' }, 3)
        .then(function (response) { return response.ok ? response.json() : []; })
        .then(function (translations) { render(post, translations[0] || null); });
    })
    .catch(function () {
      showError(isSpanish ? 'Reportaje no disponible' : 'Story unavailable', isSpanish ? 'No pudimos cargar este reportaje. Inténtalo de nuevo más tarde.' : 'We could not load this story. Please try again later.');
    });
})();