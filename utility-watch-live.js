(function(){
  'use strict';
  var mapNode=document.getElementById('map');
  var map=window.UtilityWatchMap;
  if(!mapNode||!window.L||!map)return;
  var panel=document.createElement('section');
  panel.className='panel';
  panel.innerHTML='<div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><h2 style="margin:0">Live incident feeds</h2><div id="powerFeedStatus" class="small" role="status">Checking public feeds…</div></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="refreshUtility" type="button">↻ Refresh</button><button class="btn primary" id="utilityNotify" type="button">🔔 Manage utility alerts</button></div></div><p class="small">Electric outages: ODIN county-level reports from participating utilities. Weather hazards: National Weather Service active alerts. Feed timestamps are shown; no report does not prove service is normal.</p><div id="utilityIncidentList" style="display:grid;gap:8px"></div>';
  mapNode.parentNode.parentNode.insertBefore(panel,mapNode.parentNode.nextSibling);
  var powerLayer=L.geoJSON(null,{style:function(){return {color:'#ff5555',weight:2,fillColor:'#ff3333',fillOpacity:.28};},onEachFeature:function(f,l){var p=f.properties||{};l.bindPopup('<b>'+esc(p.county||'County')+' power-outage report</b><br>'+Number(p.meters_out||0).toLocaleString()+' meters reported out<br>'+Number(p.event_count||0)+' report(s)<br>Utilities: '+esc((p.utilities||[]).join(', '))+'<br><small>ODIN county-level data.</small>');}}).addTo(map);
  var nwsLayer=L.geoJSON(null,{style:function(f){var s=String((f.properties||{}).severity||'').toLowerCase();return {color:s==='extreme'?'#ff3333':s==='severe'?'#ff7a36':'#f5c451',weight:2,fillOpacity:.12};},onEachFeature:function(f,l){var p=f.properties||{};l.bindPopup('<b>'+esc(p.headline||p.event)+'</b><br>'+esc(p.severity)+' · '+esc(p.areaDesc)+'<br><a href="'+esc(p.source_url)+'" target="_blank" rel="noopener">NWS alert details</a>');}}).addTo(map);
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function card(title,sub,href,kind){var d=document.createElement('article');d.style.cssText='padding:10px 12px;border:1px solid #294054;border-radius:9px;background:#0b1723';var h=document.createElement('strong');h.textContent=title;var p=document.createElement('div');p.className='small';p.textContent=sub;d.appendChild(h);d.appendChild(p);if(href){var a=document.createElement('a');a.href=href;a.target='_blank';a.rel='noopener';a.textContent=kind||'Official details ↗';d.appendChild(a);}return d;}
  function refresh(){
    var status=document.getElementById('powerFeedStatus'),list=document.getElementById('utilityIncidentList');
    status.textContent='Refreshing ODIN and NWS…';list.textContent='';
    Promise.all([
      fetch('/api/utility-watch/power',{cache:'no-store'}).then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.message||'ODIN unavailable');return d;});}),
      fetch('/api/utility-watch/alerts',{cache:'no-store'}).then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.message||'NWS unavailable');return d;});})
    ]).then(function(results){
      var power=results[0],nws=results[1];
      powerLayer.clearLayers();powerLayer.addData(power.geojson||{type:'FeatureCollection',features:[]});
      nwsLayer.clearLayers();nwsLayer.addData({type:'FeatureCollection',features:(nws.features||[]).filter(function(f){return !!f.geometry;})});
      var events=power.events||[], alerts=nws.features||[];
      events.forEach(function(e){list.appendChild(card('⚡ '+(e.fips||'County')+' — '+Number(e.meters_out||0).toLocaleString()+' meters reported out',(e.utilities||[]).join(', ')+' · '+Number(e.event_count||0)+' ODIN report(s)','https://odin.ornl.gov/map','ODIN source ↗'));});
      alerts.forEach(function(f){var p=f.properties||{};list.appendChild(card('⚠️ '+(p.headline||p.event),p.severity+' · '+p.areaDesc+' · Expires '+(p.expires?new Date(p.expires).toLocaleString():'not listed'),p.source_url,'NWS details ↗'));});
      if(!events.length&&!alerts.length)list.appendChild(card('No active reports returned','This is not confirmation that every utility or neighborhood has normal service.',null));
      status.textContent='Checked '+new Date().toLocaleTimeString()+' · '+events.length+' county outage record(s) · '+alerts.length+' NWS alert(s). '+(power.source_available?'ODIN available.':'ODIN unavailable. ') +(nws.source_available?'NWS available.':'NWS unavailable.');
    }).catch(function(e){status.textContent='A public feed could not be loaded: '+e.message+'. Missing data is not a normal-service indication.';});
  }
  document.getElementById('refreshUtility').addEventListener('click',refresh);
  document.getElementById('utilityNotify').addEventListener('click',function(){if(window.Push423&&window.Push423.open)window.Push423.open();else alert('Notification settings are not available in this browser.');});
  refresh();window.setInterval(refresh,300000);
})();