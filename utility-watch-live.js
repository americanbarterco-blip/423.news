(function(){
  'use strict';
  var map=document.getElementById('map')&&window.UtilityWatchMap;
  if(!map||!window.L)return;
  var mapSection=document.getElementById('map').parentNode;
  var panel=document.createElement('section');
  panel.className='panel';
  panel.innerHTML='<div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><h2 style="margin:0">Live incident feeds</h2><div id="utilityFeedStatus" class="small" role="status" aria-live="polite">Connecting to public feeds…</div></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="refreshUtility" type="button">↻ Refresh now</button><button class="btn primary" id="utilityNotify" type="button">🔔 Set up alerts</button></div></div><p class="small">Electric outages: MassOutage's live aggregation of public utility outage maps and DOE/ORNL ODIN, with ODIN fallback. Coverage is partial and county-level; feeds can be delayed. Push alerts cover new county-level reports from MassOutage and ODIN; ODIN feed-clearance notices still require two successful checks. NWS: official active weather alerts. Tennessee water polygons: reference service areas, not current outage status.</p><div id="utilityIncidentList" style="display:grid;gap:8px"></div>';
  mapSection.parentNode.insertBefore(panel,mapSection.nextSibling);
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  var powerLayer=L.geoJSON(null,{style:function(){return {color:'#ff4b4b',weight:2,fillColor:'#ff3333',fillOpacity:.30};},onEachFeature:function(f,l){var p=f.properties||{};l.bindPopup('<b>'+esc(p.county)+' County power-outage report</b><br>'+Number(p.meters_out||0).toLocaleString()+' customers reported out<br>'+Number(p.event_count||0)+' outage report(s)<br>Utilities: '+esc((p.utilities||[]).join(', ')||'Not identified')+'<br><small>County-level aggregated public-feed data, not an address-level outage map.</small>');}}).addTo(map);
  var nwsLayer=L.geoJSON(null,{style:function(f){var s=String((f.properties||{}).severity||'').toLowerCase();return {color:s==='extreme'?'#ff3333':s==='severe'?'#ff7a36':'#f5c451',weight:2,fillColor:'#f5c451',fillOpacity:.10};},onEachFeature:function(f,l){var p=f.properties||{};l.bindPopup('<b>'+esc(p.headline||p.event)+'</b><br>'+esc(p.severity)+' · '+esc(p.areaDesc)+'<br><a href="'+esc(p.source_url)+'" target="_blank" rel="noopener">NWS alert details ↗</a>');}}).addTo(map);
  var powerIconLayer=L.layerGroup().addTo(map), nwsIconLayer=L.layerGroup().addTo(map);
  function incidentIcon(symbol,background){return L.divIcon({className:'',html:'<span style="display:grid;place-items:center;width:30px;height:30px;border-radius:50%;border:2px solid #fff;background:'+background+';color:#fff;font-size:16px;font-weight:900;box-shadow:0 1px 5px #000">'+symbol+'</span>',iconSize:[30,30],iconAnchor:[15,15]});}
  var waterFeatures=[];
  var waterLayer=L.geoJSON(null,{style:function(){return {color:'#49b8ff',weight:1.6,fillColor:'#168bd0',fillOpacity:.08,dashArray:'5 4'};},onEachFeature:function(f,l){var p=f.properties||{};var link=String(p.drinking_water_watch||'');var extra=/^https:\/\//i.test(link)?'<br><a href="'+esc(link)+'" target="_blank" rel="noopener">Tennessee Drinking Water Watch ↗</a>':'';l.bindPopup('<b>Possible public water service area</b><br>'+esc(p.system_name||'Water system not named')+'<br>PWSID: '+esc(p.pwsid||'Not listed')+'<br>'+esc(p.system_type||'')+extra+'<br><small>Reference boundary data; confirm your address with the provider.</small>');}}).addTo(map);
  L.control.layers(null,{'ODIN reported power outage areas':powerLayer,'⚡ Power outage markers':powerIconLayer,'National Weather Service alert areas':nwsLayer,'⚠ Weather alert markers':nwsIconLayer,'Tennessee public water service areas (reference)':waterLayer},{collapsed:true}).addTo(map);
  function card(title,sub,href,label){var d=document.createElement('article');d.style.cssText='padding:10px 12px;border:1px solid #294054;border-radius:9px;background:#0b1723';var h=document.createElement('strong');h.textContent=title;var p=document.createElement('div');p.className='small';p.textContent=sub;d.appendChild(h);d.appendChild(p);if(href){var a=document.createElement('a');a.href=href;a.target='_blank';a.rel='noopener';a.textContent=label||'Official details ↗';d.appendChild(a);}return d;}
  function getJson(path){return fetch(path,{cache:'no-store'}).then(function(r){return r.json().then(function(d){if(!r.ok&&d.source_available!==false)throw new Error(d.message||d.detail||('HTTP '+r.status));return d;});});}
  var waterPromise=null;
  function loadWater(){if(!waterPromise)waterPromise=getJson('/api/utility-watch/water-territories');return waterPromise;}
  function inRing(point,ring){var x=point[0],y=point[1],inside=false;for(var i=0,j=ring.length-1;i<ring.length;j=i++){var xi=ring[i][0],yi=ring[i][1],xj=ring[j][0],yj=ring[j][1];var cross=((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi);if(cross)inside=!inside;}return inside;}
  function inPolygon(point,polygon){if(!polygon||!polygon.length||!inRing(point,polygon[0]))return false;for(var i=1;i<polygon.length;i++)if(inRing(point,polygon[i]))return false;return true;}
  function inGeometry(point,geometry){if(!geometry)return false;if(geometry.type==='Polygon')return inPolygon(point,geometry.coordinates);if(geometry.type==='MultiPolygon')return geometry.coordinates.some(function(p){return inPolygon(point,p);});return false;}
  window.UtilityWatchLocateResult=function(lat,lng){
    var names=waterFeatures.filter(function(f){return inGeometry([lng,lat],f.geometry);}).map(function(f){return f.properties&&f.properties.system_name;}).filter(Boolean);
    names=[...new Set(names)];
    var status=document.getElementById('gpsStatus');
    if(names.length)status.textContent='GPS centered. Possible public water service area: '+names.join('; ')+'. Boundary data is indicative and dated 2024; confirm your exact address with the provider. Electric provider is not determined by this map.';
    else status.textContent='GPS centered. No water service-area polygon matched this point in the available dataset. This is not proof that no provider serves you. Contact the utility to confirm. Electric provider is not determined by this map.';
    return names;
  };
  function refresh(){
    var status=document.getElementById('utilityFeedStatus'),list=document.getElementById('utilityIncidentList');
    status.textContent='Checking ODIN, NWS and water service-area data…';list.textContent='';
    Promise.allSettled([getJson('/api/utility-watch/power'),getJson('/api/utility-watch/alerts'),loadWater()]).then(function(results){
      var power=results[0].status==='fulfilled'?results[0].value:null;
      var nws=results[1].status==='fulfilled'?results[1].value:null;
      var water=results[2].status==='fulfilled'?results[2].value:null;
      powerLayer.clearLayers();nwsLayer.clearLayers();waterLayer.clearLayers();powerIconLayer.clearLayers();nwsIconLayer.clearLayers();
      var powerFeatures=power&&power.geojson&&power.geojson.features||[];
      if(power){powerLayer.addData(power.geojson||{type:'FeatureCollection',features:[]});powerFeatures.forEach(function(f){var b=L.geoJSON(f).getBounds(),p=f.properties||{};if(b.isValid())L.marker(b.getCenter(),{icon:incidentIcon('⚡','#c62828')}).bindPopup('<b>⚡ '+esc(p.county)+' County power-outage report</b><br>'+Number(p.meters_out||0).toLocaleString()+' customers reported out<br><small>County-level aggregated report; not an address-specific marker.</small>').addTo(powerIconLayer);});}
      var weatherFeatures=nws&&nws.features||[];
      if(nws){nwsLayer.addData({type:'FeatureCollection',features:weatherFeatures.filter(function(f){return !!f.geometry;})});weatherFeatures.forEach(function(f){if(!f.geometry)return;var b=L.geoJSON(f).getBounds(),p=f.properties||{};if(b.isValid())L.marker(b.getCenter(),{icon:incidentIcon('⚠','#a66a00')}).bindPopup('<b>'+esc(p.headline||p.event)+'</b><br>'+esc(p.severity)+' · '+esc(p.areaDesc)+'<br><a href="'+esc(p.source_url)+'" target="_blank" rel="noopener">NWS alert details ↗</a>').addTo(nwsIconLayer);});}
      if(water){waterFeatures=(water.geojson&&water.geojson.features)||[];waterLayer.addData(water.geojson||{type:'FeatureCollection',features:[]});}
      var powerEvents=power&&power.events||[],alerts=nws&&nws.features||[];
      function normalizeName(value){return String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');}
      function updateProviderCards(events){
        var aliases={
          'clevelandutilities':['clevelandutilities'],
          'volunteerenergycooperative':['volunteerenergycooperative','volunteerelectriccooperative','veccoop'],
          'epb':['epb','electricpowerboard'],
          'sequacheevalleyelectriccooperative':['sequacheevalleyelectriccooperative','sequacheevalleyelectriccoop']
        };
        document.querySelectorAll('#providers .provider').forEach(function(node){
          var heading=node.querySelector('h3'),badge=node.querySelector('.status');
          if(!heading||!badge)return;
          var key=normalizeName(heading.textContent);
          var terms=aliases[key]||[key];
          var match=null;
          events.some(function(event){
            var names=event.utilities||[];
            var found=names.some(function(name){
              var candidate=normalizeName(name);
              return terms.some(function(term){return candidate===term||candidate.indexOf(term)>=0||term.indexOf(candidate)>=0;});
            });
            if(found){match=event;return true;}
            return false;
          });
          if(match){
            badge.textContent='● ACTIVE OUTAGE REPORTED — '+Number(match.meters_out||0).toLocaleString()+' customers';
            badge.style.color='#ff7777';
            badge.title='Live report from '+(match.source||'public outage feed')+'. This is not address-level confirmation.';
          }
        });
      }
      updateProviderCards(powerEvents);
      powerEvents.forEach(function(e){var details=Array.isArray(e.utility_details)?e.utility_details.map(function(u){return u.name+': '+Number(u.customers_out||0).toLocaleString()+' out';}).join(' · '):(e.utilities||[]).join(', ');list.appendChild(card('⚡ '+(e.county||'County')+' County — '+Number(e.meters_out||0).toLocaleString()+' customers reported out',(details||'Utility not identified')+' · '+e.event_count+' provider report(s)'+(e.estimated_restoration?' · Latest ETR '+new Date(e.estimated_restoration).toLocaleString():''),(power&&power.source_url)||'https://odin.ornl.gov/map','Live outage source ↗'));});
      alerts.forEach(function(f){var p=f.properties||{};list.appendChild(card('⚠️ '+(p.headline||p.event),p.severity+' · '+p.areaDesc+' · Expires '+(p.expires?new Date(p.expires).toLocaleString():'not listed'),p.source_url,'NWS details ↗'));});
      if(!power&&!nws)list.appendChild(card('Both incident feeds are currently unavailable','No outage or all-clear status can be established.',null));
      if(power&&power.source_available===false)list.appendChild(card('Electric outage feed unavailable',power.message||'ODIN did not return data. This is not an all-clear.',null));
      if(power&&power.source_available&&power.attribution)list.appendChild(card('Electric outage data source',power.attribution,power.source_url||'https://odin.ornl.gov/map','Source and coverage details ↗'));
      if(nws&&nws.source_available===false)list.appendChild(card('Weather alert feed unavailable',nws.message||'NWS did not return data.',null));
      if(water&&water.source_available===false)list.appendChild(card('Water service-area boundaries unavailable',water.message||'Water provider matching is unavailable.',null));
      if(power&&nws&&power.source_available!==false&&nws.source_available!==false&&!powerEvents.length&&!alerts.length)list.appendChild(card('No active reports returned by ODIN or NWS','This does not confirm normal service for every provider or address.',null));
      if(water&&water.source_available)list.appendChild(card('💧 '+waterFeatures.length+' public water-system service-area polygons loaded','Tennessee reference layer · data vintage '+water.data_vintage+'. GPS can identify possible polygon matches; provider must confirm exact service.',water.source_url,'Tennessee source layer ↗'));
      var lines=[];
      lines.push(power?(power.source||'Electric feed')+' '+(power.source_available?'available':'unavailable')+' · '+powerEvents.length+' county outage record(s)'+(power.feed_status==='delayed'?' · DELAYED':'')+(power.data_as_of?' · data '+new Date(power.data_as_of).toLocaleTimeString():''):'Electric outage request failed');
      lines.push(nws?'NWS '+(nws.source_available?'available':'unavailable')+' · '+alerts.length+' active alert(s)':'NWS request failed');
      lines.push(water?'Water boundaries '+(water.source_available?'available':'unavailable')+' · '+waterFeatures.length+' polygon(s)':'Water boundary request failed');
      lines.push('Updated '+new Date().toLocaleTimeString());
      status.textContent=lines.join(' | ');
    });
  }
  document.getElementById('refreshUtility').addEventListener('click',refresh);
  document.getElementById('utilityNotify').addEventListener('click',function(){if(window.Push423&&window.Push423.open)window.Push423.open();else alert('Notification settings are not available in this browser.');});
  refresh();window.setInterval(refresh,300000);
})();