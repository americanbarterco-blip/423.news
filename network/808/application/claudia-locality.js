/* Hawaii edition locality guard for Claudia Green public feeds. */
(function (w) {
  'use strict';
  var LOCAL_RE = /\b(hawaii|hawaii island|big island|oahu|oʻahu|kauai|kauaʻi|maui|molokai|molokaʻi|lanai|lānaʻi|niihau|niʻihau|honolulu|waikiki|waikīkī|kailua|kaneohe|kāneʻohe|waimanalo|waianae|ewa|kapolei|pearl city|mililani|wahiawa|haleiwa|north shore|kahului|wailuku|kihei|kīhei|lahaina|hana|upcountry maui|kaunakakai|maunaloa|lanai city|hilo|kona|kailua-kona|waimea|hamakua|hāmākua|kohala|puna|kau district|volcano|poipu|poʻipū|lihue|līhuʻe|kapaa|kapaʻa|hanalei|waimea canyon|garden isle|aloha state|state of hawaii|hawaiian islands|islas hawaianas|honolulú|isla de hawaii|isla grande)\b/i;
  var LOCAL_DATELINE_RE = /\b(honolulu|oahu|oʻahu|maui|kahului|wailuku|hilo|kona|kailua-kona|kauai|lihue|līhuʻe|molokai|kaunakakai|lanai|lanai city|hawaii island|big island|hawaii)\b/i;
  var WORLD_RE = /\b(argentina|egypt|iran|iraq|israel|gaza|hamas|nato|putin|ukraine|russia|kremlin|china|beijing|taiwan|riyadh|venezuela|wall street|nasdaq|hollywood|white house|congress|supreme court)\b/i;
  var NONLOCAL_ROUTE_RE = /\/(national|international|world)(\/|$)/i;
  var LOCAL_ROUTE_RE = /\/(hawaii|oahu|maui|kauai|hawaii-island|local-news|news\/local)(\/|$)/i;
  var LOCAL_PUBLISHER_RE = /(^|\.)((hawaiinewsnow)|(civilbeat)|(hawaiipublicradio)|(mauinow)|(bigislandnow)|(thegardenisland)|(staradvertiser)|(khon2)|(kitv))\.(com|org)$/i;
  function getHostAndPath(rawUrl) {
    var match = String(rawUrl || '').match(/^https?:\/\/([^/?#]+)([^?#]*)/i);
    return match ? { hostname: match[1].toLowerCase().replace(/:\d+$/, ''), pathname: match[2] || '/' } : null;
  }
  function isLocal(report) {
    if (!report || typeof report !== 'object') return false;
    var headline=String(report.headline||''), summary=String(report.summary||''), dateline=String(report.dateline||'');
    var location=String(report.location||report.area||''), zone=String(report.zone||report.county||'');
    var tags=Array.isArray(report.tags)?report.tags.join(' '):String(report.tags||'');
    var sources=Array.isArray(report.sources)?report.sources:[];
    var placeholder=/^.+ reports this story\. Claudia has not independently confirmed it; open the original report for the full details\.?$/i.test(summary.trim());
    var storyText=headline+' '+(placeholder?'':summary)+' '+tags+' '+location+' '+zone;
    if (NONLOCAL_ROUTE_RE.test(sources.map(function(s){return String((s&&s.url)||'');}).join(' ')) || WORLD_RE.test(headline+' '+summary)) return false;
    if (LOCAL_RE.test(storyText)) return true;
    var localDateline=LOCAL_DATELINE_RE.test(dateline)||LOCAL_DATELINE_RE.test(location)||LOCAL_DATELINE_RE.test(zone);
    var localPublisherSection=sources.some(function(s){var p=getHostAndPath(s&&s.url);return !!p&&LOCAL_PUBLISHER_RE.test(p.hostname)&&LOCAL_ROUTE_RE.test(p.pathname);});
    return localDateline&&localPublisherSection;
  }
  w.ClaudiaLocality={isLocal:isLocal};
})(window);
