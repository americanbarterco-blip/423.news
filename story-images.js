/* 423.news - one place for story default images and failed-image handling. */
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  if (root.StoryImages) return;
  /* Backup artwork lives in the public editorial library; every name below exists there. */
  var DIR = 'https://kdiwehqtezlhecxsoysj.supabase.co/storage/v1/object/public/claudia-editorial-library/';
  var FILES = {"arrest": "law/set_b_handcuffs_law_enforcement_symbol", "baseball": "sports/set_c_baseball", "basketball": "sports/set_b_basketball", "business": "business/set_c_local_shop_open", "court": "law/set_c_legal_gavel", "events": "community/set_c_downtown_main_street", "fire": "fire/set_b_fire_engine_response", "fishing": "outdoors/set_c_sunset_fishing", "flood": "weather/set_b_flooded_neighborhood", "food": "food/set_c_restaurant_burger", "football": "sports/set_b_american_football", "government": "government/set_c_tennessee_courthouse", "health": "health/set_c_healthcare_clinician", "holiday": "events/set_b_fireworks_celebration", "hospital": "health/set_b_hospital_building", "housing": "real_estate/set_b_home_for_sale", "hunting": "outdoors/set_c_white_tailed_deer", "jobs": "business/set_c_construction_hard_hat", "lake": "outdoors/set_c_tennessee_lake_boat", "local": "community/set_c_downtown_main_street", "market": "agriculture/set_c_farmers_market", "mountains": "outdoors/set_c_smoky_mountains_sunrise", "music": "events/set_c_live_music_concert", "police": "law/set_c_police_cruiser_lights", "roadwork": "transportation/set_c_road_construction", "school": "education/set_c_school_campus", "skate": "events/set_b_community_event_calendar", "sky": "weather/set_c_lightning_over_trees", "soccer": "sports/set_b_soccer_ball", "stadium": "sports/set_c_football_stadium", "storm": "weather/set_b_lightning_storm", "tornado": "weather/set_c_tornado_field", "traffic": "general/set_c_interstate_highway_sign", "vehicle": "business/set_c_auto_mechanic", "vote": "politics/set_c_voting_booth", "walking": "outdoors/set_c_forest_boardwalk", "winter": "weather/set_b_winter_road_snowplow"};
  function art(key) { return DIR + FILES[key] + '.jpg'; }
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
    ['football', /\b(?:football|bowl)\b/i],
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
  var VARIETY = ['local', 'government', 'mountains', 'lake', 'sky', 'business', 'market'];
  /* Own photo comes first (handled by callers). This picks a related picture when there is none. */
  var TEAM_LOGOS = [
    [/\bMocs\b/, 'https://gomocs.com/images/sng_2026/logo_main.svg'],
    [/\bLady Vols\b|\bVols\b|\bTennessee Volunteers\b/, 'https://utsports.com/images/nextgen_2025/Logo_Tennessee.svg'],
    [/\bETSU Bu(?:cs|ccaneers)\b|\bETSU\b.*\b(?:football|basketball|baseball|softball|soccer|golf)\b/, 'https://dbukjj6eu5tsf.cloudfront.net/sidearm.sites/etsu.sidearmsports.com/images/responsive_2023/logo_main.svg']
  ];
  /* Publisher's own artwork, matched by headline. Same rules as Claudia's writer. */
  var SCENES = [
    ['missing', /\bmissing\b(?!.*\b(?:remains|dead|death|body)\b)/i, 1],
    ['crash', /\b(?:crash\w*|collision|wreck\w*|rollover|hit[- ]and[- ]run)\b/i, 3],
    ['tornado', /\btornado\w*\b/i, 1],
    ['fire', /\b(?:(?:house|home|structure|apartment|brush|building|garage|vehicle|car|barn|kitchen|fatal|deadly|overnight) fires?|wildfires?|firefighters?|blaze|arson|catch(?:es)? fire|caught fire|(?<!open )(?<!opens )(?<!opened )(?<!under )(?<!cease)fire (?:at|in|on)|fire (?:crews?|department|chief|marshal|destroys?|damages?|engulfs|breaks out|displaces))\b/i, 2],
    ['storm', /\b(?:storms?|thunderstorms?|lightning|severe weather)\b/i, 1],
    ['crime', /\b(?:crime\w*|police|sheriff|deput\w+|arrest\w*|charged|suspect\w*|homicide|murder\w*|shoot\w*|shot|stabb\w+|assault\w*|robber\w+|burglar\w+|theft|indict\w+|pursuit)\b/i, 1],
    ['death', /\b(?:dead|death\w*|die[sd]|dying|killed|fatal\w*|deadly|remains discovered|human remains|drown\w*|overdose)\b/i, 1]
  ];
  function scene(title) {
    var text = String(title || '');
    for (var i = 0; i < SCENES.length; i++) {
      if (!SCENES[i][1].test(text)) continue;
      var sum = 0;
      for (var c = 0; c < text.length; c++) sum += text.charCodeAt(c);
      return '/assets/story-scenes/' + SCENES[i][0] + '-' + (sum % SCENES[i][2] + 1) + '.jpg';
    }
    return '';
  }
  function defaultFor(type, section, title) {
    for (var k = 0; k < TEAM_LOGOS.length; k++) {
      if (TEAM_LOGOS[k][0].test(String(title || ''))) return TEAM_LOGOS[k][1];
    }
    if (section === 'classifieds' || section === 'community') return '';
    var t = String(type || 'general').toLowerCase();
    if (section === 'sports' || t === 'sports') {
      /* Sports stories: a sport picture, unless the headline is about a death, crash or arrest. */
      var head = String(title || '');
      if (/\b(?:dies|died|dead|death|killed|fatal\w*|crash\w*|arrest\w*|charged)\b/i.test(head) && scene(head)) return scene(head);
      for (var s = 0; s < RULES.length; s++) {
        if (/^(?:football|basketball|baseball|soccer|fishing|hunting)$/.test(RULES[s][0]) && RULES[s][1].test(head)) return art(RULES[s][0]);
      }
      return art('stadium');
    }
    if (scene(title)) return scene(title);
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i][1].test(String(title || ''))) return art(RULES[i][0]);
    }
    if (t === 'claudia_report') {
      /* No subject match: vary the picture by headline so a list never repeats one image. */
      var n = 0, text = String(title || '');
      for (var j = 0; j < text.length; j++) n += text.charCodeAt(j);
      return art(VARIETY[n % VARIETY.length]);
    }
    return art(BY_TYPE[t] || BY_TYPE.general);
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
  /* Logos are shown whole, never cropped. */
  var logoStyle = document.createElement('style');
  logoStyle.textContent = 'img:not(.tl):not(.es-tm img)[src*="logo" i][src^="http"]{object-fit:contain!important;background:#fff;padding:16px;box-sizing:border-box}';
  document.head.appendChild(logoStyle);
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
