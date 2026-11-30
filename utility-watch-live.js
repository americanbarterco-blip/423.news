(function(){
  'use strict';
  var map=document.getElementById('map')&&window.UtilityWatchMap;
  if(!map||!window.L)return;
  var mapSection=document.getElementById('map').parentNode;
  var panel=document.createElement('section');
  panel.className='panel';
  panel.innerHTML='<div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><h2 style="margin:0">Live incident feeds</h2><div id="utilityFeedStatus" class="small" role="status" aria-live="polite">Connecting to public feeds…</div></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="refreshUtility" type="button">↻ Refresh now</button><button class="btn primary" id="utilityNotify" type="button">🔔 Set up alerts</button></div></div><p class="small">ODIN: utility-reported county-level electric outage data. NWS: official active weather alerts. Each source reports its own availability. No report is not proof of normal service.</p><div id="utilityIncidentList" style="display:grid;gap:8px"></div>';
  mapSection.parentNode.insertBefore(panel,mapSection.nextSibling);
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  var powerLayer=L.geoJSON(null,{style:function(){return {color:'#ff4b4b',weight:2,fillColor:'#ff3333',fillOpacity:.30};},onEachFeature:function(f,l){var p=f.properties||{};l.bindPopup('<b>'+esc(p.county)+' County power-outage report</b><br>'+Number(p.meters_out||0).toLocaleString()+' meters reported out<br>'+Number(p.event_count||0)+' outage report(s)<br>Utilities: '+esc((p.utilities||[]).join(', ')||'Not identified')+'<br><small>County-level ODIN data, not an address-level outage map.</small>');}}).addTo(map);
  var nwsLayer=L.geoJSON(null,{style:function(f){var s=String((f.properties||{}).severity||'').toLowerCase();return {color:s==='extreme'?'#ff3333':s==='severe'?'#ff7a36':'#f5c451',weight:2,fillColor:'#f5c451',fillOpacity:.10};},onEachFeature:function(f,l){var p=f.properties||{};l.bindPopup('<b>'+esc(p.headline||p.event)+'</b><br>'+esc(p.severity)+' · '+esc(p.areaDesc)+'<br><a href="'+esc(p.source_url)+'" target="_blank" rel="noopener">NWS alert details ↗</a>');}}).addTo(map);
  L.control.layers(null,{'ODIN reported power outages':powerLayer,'National Weather Service alerts':nwsLayer},{collapsed:true}).addTo(map);
  function card(title,sub,href,label){var d=document.createElement('article');d.style.cssText='padding:10px 12px;border:1px solid #294054;border-radius:9px;background:#0b1723';var h=document.createElement('strong');h.textContent=title;var p=document.createElement('div');p.className='small';p.textContent=sub;d.appendChild(h);d.appendChild(p);if(href){var a=document.createElement('a');a.href=href;a.target='_blank';a.rel='noopener';a.textContent=label||'Official details ↗';d.appendChild(a);}return d;}
  function getJson(path){return fetch(path,{cache:'no-store'}).then(function(r){return r.json().then(function(d){if(!r.ok&&d.source_available!==false)throw new Error(d.message||d.detail||('HTTP '+r.status));return d;});});}
  function refresh(){
    var status=document.getElementById('utilityFeedStatus'),list=document.getElementById('utilityIncidentList');
    status.textContent='Checking ODIN and NWS…';list.textContent='';
    Promise.allSettled([getJson('/api/utility-watch/power'),getJson('/api/utility-watch/alerts')]).then(function(results){
      var power=results[0].status==='fulfilled'?results[0].value:null;
      var nws=results[1].status==='fulfilled'?results[1].value:null;
      powerLayer.clearLayers();nwsLayer.clearLayers();
      if(power){powerLayer.addData(power.geojson||{type:'FeatureCollection',features:[]});}
      if(nws){nwsLayer.addData({type:'FeatureCollection',features:(nws.features||[]).filter(function(f){return !!f.geometry;})});}
      var powerEvents=power&&power.events||[],alerts=nws&&nws.features||[];
      powerEvents.forEach(function(e){list.appendChild(card('⚡ '+(e.county||'County')+' County — '+Number(e.meters_out||0).toLocaleString()+' meters reported out',(e.utilities||[]).join(', ')+' · '+e.event_count+' report(s)'+(e.estimated_restoration?' · ETR '+new Date(e.estimated_restoration).toLocaleString():''),'https://odin.ornl.gov/map','ODIN source ↗'));});
      alerts.forEach(function(f){var p=f.properties||{};list.appendChild(card('⚠️ '+(p.headline||p.event),p.severity+' · '+p.areaDesc+' · Expires '+(p.expires?new Date(p.expires).toLocaleString():'not listed'),p.source_url,'NWS details ↗'));});
      if(!power&&!nws){list.appendChild(card('Both public feeds are currently unavailable','No outage or all-clear status can be established.',null));}
      else if(!power){list.appendChild(card('Electric outage feed unavailable',power&&power.message||'ODIN did not return data. This is not an all-clear.',null));}
      else if(!nws){list.appendChild(card('Weather alert feed unavailable',nws&&nws.message||'NWS did not return data.',null));}
      if(power&&nws&&power.source_available!==false&&nws.source_available!==false&&!powerEvents.length&&!alerts.length){list.appendChild(card('No active reports returned by these feeds','This does not confirm normal service for every provider or address.',null));}
      var lines=[];
      lines.push(power?'ODIN '+(power.source_available?'available':'unavailable')+' · '+powerEvents.length+' county outage record(s)':'ODIN request failed');
      lines.push(nws?'NWS '+(nws.source_available?'available':'unavailable')+' · '+alerts.length+' active alert(s)':'NWS request failed');
      lines.push('Updated '+new Date().toLocaleTimeString());
      status.textContent=lines.join(' | ');
    });
  }
  document.getElementById('refreshUtility').addEventListener('click',refresh);
  document.getElementById('utilityNotify').addEventListener('click',function(){if(window.Push423&&window.Push423.open)window.Push423.open();else alert('Notification settings are not available in this browser.');});
  refresh();window.setInterval(refresh,300000);
})();