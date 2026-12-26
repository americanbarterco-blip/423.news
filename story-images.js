/* 423.news - one place for story default images and failed-image handling. */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  if (root.StoryImages) return;
  var DIR = '/assets/story-related/';
  /* Headline rules, first match wins. */
  var RULES = [
    ['skate', /\b(?:skate\s?parks?|skateboard\w*)\b/i],
    ['court', /\b(?:court|judge|jury|lawsuit|sentenc\w+|trial|indict\w+|pleads?)\b/i],
    ['police', /\b(?:police|sheriff|deput\w+|shooting|shots?|gunfire|gunman|homicide|murder|robbery|burglary|theft|suspects?|officers?)\b/i],
    ['arrest', /\b(?:arrest\w*|charged|drugs?)\b/i],
    ['fire', /\b(?:fires?|firefighters?|blaze|arson)\b/i],
    ['tornado', /\b(?:tornado\w*)\b/i],
    ['flood', /\b(?:flood\w*)\b/i],
    ['winter', /\b(?:snow\w*|sleet|winter|icy|freez\w+)\b/i],
    ['storm', /\b(?:storms?|thunder\w*|lightning|severe weather)\b/i],
    ['roadwork', /\b(?:road ?work|paving|lane closures?|road construction|bridge repairs?)\b/i],
    ['vehicle', /\b(?:vehicle registrations?|motorists?|car repair|mechanic)\b/i],
    ['traffic', /\b(?:traffic|crash\w*|wreck|collision|interstate|highway|i-\d+|roads?)\b/i],
    ['school', /\b(?:schools?|students?|teachers?|curriculum|classrooms?|college|universit\w+|education)\b/i],
    ['health', /\b(?:health\w*|doctors?|nurses?|disease|cancer|silicosis|flu|medical)\b/i],
    ['hospital', /\b(?:hospitals?|clinics?)\b/i],
    ['vote', /\b(?:elections?|vot(e|es|ing|er|ers)|ballots?|polls)\b/i],
    ['football', /\b(?:football)\b/i],
    ['basketball', /\b(?:basketball)\b/i],
    ['baseball', /\b(?:baseball|softball)\b/i],
    ['soccer', /\b(?:soccer)\b/i],
    ['jobs', /\b(?:construction|redevelopment|workers?|jobs?|factory|manufactur\w+)\b/i],
    ['housing', /\b(?:housing|homes?|real estate|rent)\b/i],
    ['walking', /\b(?:walks?|walking|fitness|hik\w+|trails?|greenway)\b/i],
    ['food', /\b(?:restaurants?|dining|food|cafe)\b/i],
    ['market', /\b(?:farmers|farms?|produce)\b/i],
    ['fishing', /\b(?:fishing|anglers?)\b/i],
    ['hunting', /\b(?:hunt\w*|deer|wildlife)\b/i],
    ['lake', /\b(?:lakes?|boat\w*|river)\b/i],
    ['music', /\b(?:concerts?|music|festival)\b/i],
    ['holiday', /\b(?:fireworks|celebrat\w+|parade)\b/i],
    ['business', /\b(?:business\w*|store|shop\w*|retail|opens?|opening)\b/i]
  ];
  var BY_TYPE = {"traffic": "traffic", "weather": "sky", "public_safety": "police", "education": "school", "sports": "stadium", "outdoors": "mountains", "government": "government", "business": "business", "community": "events", "general": "local", "breaking": "local"};
  /* Own photo comes first (handled by callers). This picks a related picture when there is none. */
  function defaultFor(type, section, title) {
    if (section === 'classifieds' || section === 'community') return '';
    var t = String(type || 'general').toLowerCase();
    if (t === 'claudia_report') return '/assets/story-defaults/claudia-report.webp';
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i][1].test(String(title || ''))) return DIR + RULES[i][0] + '.jpg';
    }
    return DIR + (BY_TYPE[t] || BY_TYPE.general) + '.jpg';
  }
  function report(img, src) {
    var info = { articleId: img.dataset.articleId || '', storyType: img.dataset.storyType || 'general', src: src.split('?')[0].slice(0, 200) };
    console.warn('[423.news] Story image failed', info);
    try { if (window.Sentry) window.Sentry.captureException(new Error('423.news story image failed'), { extra: info }); } catch (e) {}
  }
  function retryButton(original, label) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'story-img-retry';
    b.textContent = label;
    b.addEventListener('click', function (event) {
      event.preventDefault();      /* the button sits inside the story link */
      event.stopPropagation();
      var next = original.cloneNode(false);
      next.dataset.retryCount = '0';
      var host = b.closest('.story-img-state') || b;
      if (host !== b) host.replaceWith(next);
      else { b.previousElementSibling.replaceWith(next); b.remove(); }
    });
    return b;
  }
  root.StoryImages = Object.freeze({ defaultFor: defaultFor });
  if (typeof document === 'undefined') return;
  document.addEventListener('error', function (event) {
    var img = event.target;
    if (!img || img.tagName !== 'IMG' || img.getAttribute('data-article-image') !== '1') return;
    event.stopImmediatePropagation();
    var source = img.getAttribute('src');
    if (!source) return;
    report(img, source);
    var retryCount = Number(img.dataset.retryCount || 0);
    var isDefault = img.dataset.default === '1';
    if (retryCount < 3) {
      img.dataset.retryCount = String(retryCount + 1);
      setTimeout(function () { if (img.isConnected) { img.removeAttribute('src'); img.src = source; } }, 500 * Math.pow(2, retryCount));
      return;
    }
    var fallback = isDefault ? '' : defaultFor(img.dataset.storyType, img.dataset.section, img.dataset.title);
    if (fallback) {
      var original = img.cloneNode(false);
      var next = img.cloneNode(false);
      next.dataset.default = '1';
      next.dataset.original = source;
      next.dataset.retryCount = '0';
      next.alt = 'Illustrative image';
      next.src = fallback;
      img.replaceWith(next);
      next.after(retryButton(original, 'Retry photo'));
      return;
    }
    var box = document.createElement('div');
    box.className = 'ph article-image-placeholder story-img-state';
    var old = img.nextElementSibling;
    if (old && old.classList.contains('story-img-retry')) old.remove();
    var again = img.cloneNode(false);
    if (again.dataset.original) {
      again.setAttribute('src', again.dataset.original);
      delete again.dataset.original;
      delete again.dataset.default;
    }
    box.appendChild(retryButton(again, 'Image failed to load. Tap to retry'));
    img.replaceWith(box);
  }, true);
  var css = document.createElement('style');
  css.textContent = '.story-img-retry{min-height:44px;border:1px solid #49647e;border-radius:8px;background:#13283d;color:#fff;padding:6px 10px;font:600 12px system-ui,sans-serif}' +
    '.story-img-state{min-height:90px}.story-img-state .story-img-retry{color:#ff7777;font-size:12px}';
  document.head.appendChild(css);
})();
