/* Shared locality guard for every public Claudia Green feed on 423.news.
   A publisher dateline alone is not proof that a syndicated story is local. */
(function (w) {
  'use strict';

  var LOCAL_RE = /\\b(chattanooga|hamilton county|condado de hamilton|red bank|signal mountain|collegedale|east ridge|ooltewah|cleveland|bradley county|condado de bradley|athens|mcminn county|condado de mcminn|dayton|rhea county|condado de rhea|jasper|ringgold|dalton|catoosa county|polk county|copper basin|copperhill|copper hill|ducktown|benton tn|ocoee|oecoe|ocoee river|hiwassee|hiwassee river|reliance|delano|etowah|englewood|madisonville|monroe county|condado de monroe|tellico|telico|tellico plains|coker creek|north river|bald river falls|parksville lake|tri-cities|tri cities|kingsport|johnson city|bristol|sullivan county|condado de sullivan|washington county|carter county|elizabethton|unicoi county|erwin|greeneville|greene county|hawkins county|rogersville|jonesborough|blountville|morristown|hamblen county|newport|cocke county|sevierville|gatlinburg|knoxville|knox county|anderson county|blount county|loudon county|meigs county|sequatchie county|marion county|bledsoe county|roane county|claiborne county|grainger county|jefferson county|east tennessee|este de tennessee|northeast tennessee|noreste de tennessee|southeast tennessee|sudeste de tennessee|north georgia|norte de georgia|northwest georgia|noroeste de georgia|southwest virginia|suroeste de virginia|área 423|area 423|423)\\b/i;
  var LOCAL_DATELINE_RE = /\b(chattanooga|cleveland|athens|knoxville|morristown|johnson city|kingsport|bristol|tri[ -]cities|northeast tennessee|noreste de tennessee|east tennessee|este de tennessee|north georgia|norte de georgia|southwest virginia|423 area|área 423|area 423|condado de (hamilton|bradley|mcminn|rhea|sullivan))\b/i;
  var WORLD_RE = /\b(argentina|egypt|iran|iraq|israel|gaza|hamas|nato|putin|ukraine|russia|kremlin|china|beijing|taiwan|riyadh|venezuela|microsoft|nvidia|wall street|nasdaq|hollywood|white house|congress|supreme court|president trump|melania trump|lsu|transatlantic|artificial reef)\b/i;
  var NONLOCAL_ROUTE_RE = /\/(regional-national|en-espanol)(\/|$)/i;
  var LOCAL_ROUTE_RE = /\/(local-news|news\/local|news\/knox-county-news|knox-county-news|local|article\/news\/community|article\/sports\/college\/vols)(\/|$)/i;
  var LOCAL_PUBLISHER_RE = /(^|\.)((local3news)|(wjhl)|(wate)|(wbir)|(timesfreepress)|(chattanoogan)|(clevelandbanner)|(mainstreetnews)|(nooga))\.com$/i;

  function getHostAndPath(rawUrl) {
    var match = String(rawUrl || '').match(/^https?:\/\/([^/?#]+)([^?#]*)/i);
    if (!match) return null;
    return {
      hostname: match[1].toLowerCase().replace(/:\d+$/, ''),
      pathname: match[2] || '/'
    };
  }

  function isLocal(report) {
    if (!report || typeof report !== 'object') return false;
    var headline = String(report.headline || '');
    var summary = String(report.summary || '');
    var dateline = String(report.dateline || '');
    var location = String(report.location || report.area || '');
    var zone = String(report.zone || report.county || '');
    var tags = Array.isArray(report.tags) ? report.tags.join(' ') : String(report.tags || '');
    var sources = Array.isArray(report.sources) ? report.sources : [];
    /* Automated feed summaries often repeat the publisher name and a broad
       dateline. Neither is proof that the story itself is about the 423 area. */
    var placeholderSummary = /^.+ reports this story\. Claudia has not independently confirmed it; open the original report for the full details\.?$/i.test(summary.trim());
    var substantiveSummary = placeholderSummary ? '' : summary;
    var storyText = headline + ' ' + substantiveSummary + ' ' + tags + ' ' + location + ' ' + zone;
    var explicitLocal = LOCAL_RE.test(storyText);
    var urls = sources.map(function (s) { return String((s && s.url) || ''); });
    var regionalSyndication = urls.some(function (u) { return NONLOCAL_ROUTE_RE.test(u); });

    /* A dateline or publisher name alone cannot make syndicated content local. */
    if (regionalSyndication || WORLD_RE.test(headline + ' ' + substantiveSummary)) return false;
    if (explicitLocal) return true;

    /* Permit generic local service items only when both the dateline and
       the source's URL identify a local publisher/local-news section. */
    var localDateline = LOCAL_DATELINE_RE.test(dateline) || LOCAL_DATELINE_RE.test(location) || LOCAL_DATELINE_RE.test(zone);
    var localPublisherSection = sources.some(function (s) {
      var parsed = getHostAndPath(s && s.url);
      return !!parsed && LOCAL_PUBLISHER_RE.test(parsed.hostname) && LOCAL_ROUTE_RE.test(parsed.pathname);
    });
    return localDateline && localPublisherSection;
  }

  w.ClaudiaLocality = { isLocal: isLocal };
})(window);
