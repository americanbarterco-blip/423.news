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
    if (url.indexOf(MEDIA_BASE) === 0 || url.indexOf(SB_URL + '/storage/v1/object/public/claudia-editorial-library/') === 0) return url;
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
      return '<p>' + esc(paragraph) + '</p>';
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
    var libraryIllustration = image.indexOf('data:image/jpeg;base64,') === 0 || image.indexOf('/storage/v1/object/public/claudia-editorial-library/') !== -1;
    var imageAltMatch = String(body || '').match(/<!--\s*CLAUDIA_IMAGE_ALT:\s*([\s\S]*?)\s*-->/i);
    var imageAlt = imageAltMatch ? imageAltMatch[1].replace(/\s+/g, ' ').trim().slice(0, 500) : title;
    var imageCreditMatch = String(body || '').match(/^\*Image\/source attribution:\s*(.*?)\*$/im);
    var imageLicenseMatch = String(body || '').match(/^\*Image license \/ rights basis:\s*(.*?)\*$/im);
    var displayBody = String(body || '').replace(/<!--\s*CLAUDIA_IMAGE_ALT:\s*[\s\S]*?\s*-->/i, '');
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
    root.innerHTML =
      '<p class="story-kicker">' + esc(isSpanish ? 'Noticias 423' : '423.news') + ' · ' + esc(articleSection) + '</p>' +
      '<h1>' + esc(title) + '</h1>' +
      '<p class="story-meta"><time datetime="' + esc(published) + '">' + esc(date(published)) + '</time> · ' + esc(isSpanish ? 'Por ' + author : 'By ' + author) + '</p>' +
      (image ? '<figure class="story-figure"><img class="story-image" src="' + esc(image) + '" alt="' + esc(imageAlt || title) + '">' + (libraryIllustration ? '<figcaption>Illustrative image — representative artwork, not a photograph of this specific event.</figcaption>' : '') + '</figure>' : '') +
      (isSpanish && translated.summary ? '<p class="story-summary">' + esc(translated.summary) + '</p>' : '') +
      '<div class="story-body">' + bodyHtml + '</div>' +
      '<div class="story-actions"><a href="' + (isSpanish ? '/es/noticias.html' : '/news.html') + '">' + (isSpanish ? '← Todas las noticias' : '← All local news') + '</a>' +
      (isSpanish ? '<a href="' + englishUrl + '" lang="en">Read in English</a>' : (translated && translated.title && translated.body ? '<a href="' + spanishUrl + '" lang="es">Leer en español</a>' : '')) +
      '<a href="/#/story/' + encodeURIComponent(post.slug) + '">' + (isSpanish ? 'Abrir comentarios' : 'Open discussion') + '</a></div>';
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
  fetchWithRetry(SB_URL + '/rest/v1/news_posts?select=id,slug,section,topic,title,body,image_url,author_name,status,created_at,updated_at&slug=eq.' + encodeURIComponent(slug) + '&status=eq.published&limit=1', { headers: headers, cache: 'no-store' }, 3)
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