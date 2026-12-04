(function(){
'use strict';
var es=document.documentElement.getAttribute('data-traffic-language')==='es';
var T=es?{
 all:'Toda la región',areas:['Cleveland','Benton','Chattanooga','Athens','Knoxville','Morristown','Johnson City','Kingsport','Bristol'],
 filters:[['all','Todos'],['accident','Accidentes'],['congestion','Congestión'],['closed','Cierres'],['works','Obras'],['hazard','Peligros']],
 connecting:'Conectando con TomTom…',ok:'Datos recientes de TomTom',stale:'Instantánea de TomTom desactualizada',bad:'No se pudo verificar el servicio TomTom',
 updated:'Actualizado',notUpdated:'No hay una fecha de actualización disponible',mapAll:'Todas las zonas',reports:'incidentes ubicados',
 loading:'Cargando incidentes…',none:'No hay incidentes ubicados en esta zona y en esta copia de datos. Esto no confirma que las carreteras estén despejadas.',
 error:'No se pudo cargar el informe de tráfico. Inténtalo de nuevo más tarde.', refresh:'↻ Actualizar datos', hub:'Zona',
 noLocation:'Sin ubicación en el mapa', source:'Fuente: TomTom', other:'Incidente', accident:'Accidente', jam:'Congestión', closed:'Cierre de carretera', works:'Obras viales', breakdown:'Vehículo averiado', weather:'Condición peligrosa', delay:'Demora estimada', length:'Longitud del atasco', at:'Actualizado en el dispositivo', count:'incidentes', allMapped:'Incidentes ubicados', disclaimer:'Un mapa sin incidentes no demuestra que la carretera esté despejada.'
}:{
 all:'All region',areas:['Cleveland','Benton','Chattanooga','Athens','Knoxville','Morristown','Johnson City','Kingsport','Bristol'],
 filters:[['all','All'],['accident','Accidents'],['congestion','Congestion'],['closed','Closures'],['works','Construction'],['hazard','Hazards']],
 connecting:'Connecting to TomTom…',ok:'Recent TomTom snapshot',stale:'TomTom snapshot is stale',bad:'TomTom service could not be verified',
 updated:'Snapshot updated',notUpdated:'No snapshot timestamp available',mapAll:'All coverage hubs',reports:'mapped incidents',
 loading:'Loading incidents…',none:'No mapped incidents are listed for this area in this snapshot. This does not confirm that roads are clear.',
 error:'Traffic data could not be loaded. Please try again later.',refresh:'↻ Refresh snapshot',hub:'Area',
 noLocation:'No mapped location',source:'Source: TomTom',other:'Incident',accident:'Accident',jam:'Traffic jam',closed:'Road closure',works:'Road works',breakdown:'Broken-down vehicle',weather:'Hazardous condition',delay:'Estimated delay',length:'Backup length',at:'Retrieved on this device',count:'incidents',allMapped:'Mapped incidents',disclaimer:'A map with no incidents does not prove the road is clear.'
};
var hubs=[
{name:'Cleveland',lat:35.1595,lon:-84.8766},{name:'Benton',lat:35.1740,lon:-84.6530},{name:'Chattanooga',lat:35.0456,lon:-85.3097},
{name:'Athens',lat:35.4429,lon:-84.5927},{name:'Knoxville',lat:35.9606,lon:-83.9207},
{name:'Morristown',lat:36.2140,lon:-83.2949},{name:'Johnson City',lat:36.3134,lon:-82.3535},
{name:'Kingsport',lat:36.5484,lon:-82.5618},{name:'Bristol',lat:36.5951,lon:-82.1887}
];
var state={hub:'all',filter:'all',search:'',items:[],loaded:false,error:null,updated:null,map:null,layer:null,loading:false,userLocation:null,locationLayer:null,radiusKm:25,nearbyMode:false};
function $(id){return document.getElementById(id)}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function kind(x){if(x.type==='Accident')return 'accident';if(x.type==='Road closed'||x.type==='Lane closed')return 'closed';if(x.type==='Road works')return 'works';if(x.type==='Jam')return 'congestion';if(['Fog','Dangerous conditions','Rain','Ice','Wind','Flooding','Broken down vehicle'].indexOf(x.type)>=0)return 'hazard';return 'other'}
function typeLabel(x){var k=kind(x);return k==='accident'?T.accident:k==='closed'?T.closed:k==='works'?T.works:k==='congestion'?T.jam:x.type||T.other}
function color(x){var k=kind(x);return k==='accident'||k==='closed'?'#f05252':k==='congestion'?'#f5c542':k==='works'?'#a78bfa':'#24c982'}
function distanceKm(a,b){var R=6371,toRad=Math.PI/180,dLat=(b.lat-a.lat)*toRad,dLon=(b.lon-a.lon)*toRad,s=Math.sin(dLat/2)*Math.sin(dLat/2)+Math.cos(a.lat*toRad)*Math.cos(b.lat*toRad)*Math.sin(dLon/2)*Math.sin(dLon/2);return 2*R*Math.atan2(Math.sqrt(s),Math.sqrt(1-s))}
function inNearbyArea(x){if(!state.nearbyMode||!state.userLocation)return true;if(x.lat==null||x.lon==null)return false;return distanceKm(state.userLocation,{lat:x.lat,lon:x.lon})<=state.radiusKm}
function selected(){return state.items.filter(function(x){return inNearbyArea(x)&&(state.hub==='all'||x.hub===state.hub)&&(state.filter==='all'||kind(x)===state.filter)&&(state.search===''||[x.type,x.text,x.road,x.from,x.to,x.hub].join(' ').toLowerCase().indexOf(state.search)>=0)}).sort(function(a,b){return (b.severe?1:0)-(a.severe?1:0)})}
function initMap(){if(!window.L)return;state.map=L.map('traffic-map',{scrollWheelZoom:false}).setView([35.75,-84.35],7);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; OpenStreetMap'}).addTo(state.map);state.layer=L.layerGroup().addTo(state.map)}


var speedLayer=null,speedLoaded=false;
function speedColor(d){if(d.road_closure)return '#f05252';var ratio=d.current_speed_mph/Math.max(1,d.free_flow_speed_mph);return ratio<.6?'#f05252':ratio<.8?'#f5c542':'#24c982'}
function loadRegionalSpeeds(){
 var btn=$('traffic-speed-refresh'),statusNode=$('traffic-speed-status'),grid=$('traffic-speed-grid');
 if(!btn||btn.disabled)return;btn.disabled=true;btn.textContent=es?'Consultando…':'Loading…';
 statusNode.textContent=es?'Consultando nueve puntos regionales de TomTom…':'Requesting TomTom readings for nine regional sample points…';
 var requests=Promise.all(hubs.map(function(h){return fetch('/api/traffic/flow?lat='+encodeURIComponent(h.lat)+'&lon='+encodeURIComponent(h.lon),{headers:{Accept:'application/json'},cache:'no-store'}).then(function(r){return r.json().then(function(d){if(!r.ok||!d.ok)throw new Error(d.error||('HTTP '+r.status));return {hub:h,data:d}})}).catch(function(e){return {hub:h,error:e.message||'Unavailable'}})}));
 requests.then(function(rows){
  var good=rows.filter(function(x){return x.data}),bad=rows.length-good.length;
  grid.innerHTML=rows.map(function(x){if(!x.data)return '<article class="traffic-speed-card"><h3>'+esc(x.hub.name)+'</h3><div class="traffic-speed-meta">'+esc(x.error||'Unavailable')+'</div></article>';
   var d=x.data,ratio=Math.max(0,Math.min(100,Math.round(d.current_speed_mph/Math.max(1,d.free_flow_speed_mph)*100))),delay=Math.max(0,Math.round((d.current_travel_time_seconds-d.free_flow_travel_time_seconds)/60)),c=speedColor(d),cls=d.road_closure?'closed':ratio<80?'slow':'fast';
   return '<article class="traffic-speed-card '+cls+'"><h3>'+esc(x.hub.name)+'</h3><div class="traffic-speed-number" style="color:'+c+'">'+Math.round(d.current_speed_mph)+' mph</div><div class="traffic-speed-meta">'+(es?'Flujo libre':'Free flow')+': '+Math.round(d.free_flow_speed_mph)+' mph · '+(es?'Confianza':'Confidence')+': '+Math.round(d.confidence*100)+'%</div><div class="traffic-speed-bar"><i style="width:'+ratio+'%;background:'+c+'"></i></div><div class="traffic-speed-meta">'+(d.road_closure?(es?'Cierre indicado por TomTom':'TomTom reports road closure'):ratio+'% '+(es?'de velocidad libre':'of free-flow speed'))+' · '+(es?'Demora estimada':'Estimated delay')+': '+delay+' min<br>'+new Date(d.retrieved_at).toLocaleTimeString(es?'es-US':'en-US')+'</div></article>';
  }).join('');
  if(speedLayer)state.map.removeLayer(speedLayer);speedLayer=L.layerGroup();
  rows.forEach(function(x){if(!x.data||!x.data.coordinates||!Array.isArray(x.data.coordinates.coordinate))return;var pts=x.data.coordinates.coordinate.map(function(p){return [p.latitude,p.longitude]});if(pts.length>1)L.polyline(pts,{color:speedColor(x.data),weight:5,opacity:.85}).bindPopup('<strong>'+esc(x.hub.name)+' · TomTom Flow</strong><br>'+Math.round(x.data.current_speed_mph)+' mph / '+Math.round(x.data.free_flow_speed_mph)+' mph').addTo(speedLayer)});
  if(state.map)speedLayer.addTo(state.map);speedLoaded=true;
  statusNode.textContent=(es?'Lecturas correctas: ':'Successful readings: ')+good.length+'/'+rows.length+(bad?' · '+bad+(es?' sin datos':' unavailable'):'')+' · '+(es?'Actualizado ':'Updated ')+new Date().toLocaleTimeString(es?'es-US':'en-US');
 }).catch(function(e){statusNode.textContent=(es?'No se pudieron cargar las velocidades: ':'Could not load speeds: ')+(e.message||'Error')})
 .then(function(){btn.disabled=false;btn.textContent=es?'Actualizar velocidades':'Refresh regional speeds'});
}

var flowLayer=null,flowEnabled=false;
function initTrafficFlow(){
 var toggle=$('traffic-flow-toggle'),statusNode=$('traffic-flow-status');
 if(!toggle||!state.map)return;
 flowLayer=L.tileLayer('/api/traffic/tiles/flow/{z}/{x}/{y}.png',{tileSize:256,opacity:.78,attribution:'Traffic flow © TomTom',maxZoom:18});
 toggle.addEventListener('click',function(){
  if(!flowEnabled){
   statusNode.textContent='Checking TomTom Flow access…';
   var flowCenter=state.userLocation||{lat:35.1595,lon:-84.8766};fetch('/api/traffic/flow?lat='+encodeURIComponent(flowCenter.lat)+'&lon='+encodeURIComponent(flowCenter.lon),{headers:{Accept:'application/json'},cache:'no-store'})
   .then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.error||'TomTom flow unavailable');return d})})
   .then(function(){flowLayer.addTo(state.map);flowEnabled=true;toggle.setAttribute('aria-pressed','true');toggle.textContent='Hide live road speeds';statusNode.textContent='Live TomTom road-speed overlay enabled. Tap a road for speed and free-flow comparison.'})
   .catch(function(e){statusNode.textContent=e.message||'Live road speeds are not configured yet.'});
  }else{state.map.removeLayer(flowLayer);flowEnabled=false;toggle.setAttribute('aria-pressed','false');toggle.textContent='Show live road speeds';statusNode.textContent='Live speed overlay is off.'}
 });
 state.map.on('click',function(event){
  fetch('/api/traffic/flow?lat='+encodeURIComponent(event.latlng.lat)+'&lon='+encodeURIComponent(event.latlng.lng),{headers:{Accept:'application/json'}})
  .then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.error||'Road speed unavailable');return d})})
  .then(function(d){
   var diff=Math.max(0,Math.round((1-d.current_speed_mph/Math.max(1,d.free_flow_speed_mph))*100));
   var html='<strong>TomTom road speed</strong><br>Current: '+Math.round(d.current_speed_mph)+' mph<br>Free-flow: '+Math.round(d.free_flow_speed_mph)+' mph<br>Speed reduction: '+diff+'%<br>Confidence: '+Math.round(d.confidence*100)+'%'+(d.road_closure?'<br><strong>Road closure reported</strong>':'')+'<br><small>Retrieved '+new Date(d.retrieved_at).toLocaleTimeString()+'</small>';
   L.popup().setLatLng(event.latlng).setContent(html).openOn(state.map);
  }).catch(function(e){if(flowEnabled)L.popup().setLatLng(event.latlng).setContent('<strong>Road speed unavailable</strong><br>'+esc(e.message)).openOn(state.map);});
 });
}
function renderHubs(){var html=[{name:T.all,key:'all'}].concat(hubs.map(function(h){return {name:h.name,key:h.name}})).map(function(h){return '<button type="button" class="traffic-chip" data-hub="'+esc(h.key)+'" aria-pressed="'+(state.hub===h.key)+'">'+esc(h.name)+'</button>'}).join('');$('traffic-hubs').innerHTML=html;Array.prototype.forEach.call($('traffic-hubs').querySelectorAll('button'),function(b){b.onclick=function(){state.hub=this.getAttribute('data-hub');render()}})}
function renderFilters(){ $('traffic-filters').innerHTML=T.filters.map(function(f){return '<button type="button" class="traffic-chip" data-filter="'+f[0]+'" aria-pressed="'+(state.filter===f[0])+'">'+f[1]+'</button>'}).join('');Array.prototype.forEach.call($('traffic-filters').querySelectorAll('button'),function(b){b.onclick=function(){state.filter=this.getAttribute('data-filter');render()}})}
function render(){
 renderHubs();renderFilters();
 var rows=selected(), areaRows=state.items.filter(function(x){return inNearbyArea(x)&&(state.hub==='all'||x.hub===state.hub)}), hubLabel=state.nearbyMode&&state.userLocation?'Nearby · '+state.radiusKm+' km':(state.hub==='all'?T.mapAll:state.hub);
 $('traffic-map-label').textContent=hubLabel;
 $('traffic-count').textContent=rows.length+' '+T.count;
 $('stat-total').textContent=areaRows.length;
 $('stat-accidents').textContent=areaRows.filter(function(x){return kind(x)==='accident'}).length;
 $('stat-congestion').textContent=areaRows.filter(function(x){return kind(x)==='congestion'}).length;
 $('stat-closures').textContent=areaRows.filter(function(x){return kind(x)==='closed'||kind(x)==='works'}).length;
 $('traffic-feed').innerHTML=rows.length?rows.map(function(x){var route=x.from&&x.to?x.from+' → '+x.to:(x.road||x.from||'');return '<article class="traffic-card"><div class="traffic-card-top"><span class="traffic-tag '+kind(x)+'">'+esc(typeLabel(x))+'</span><span class="traffic-muted">'+(x.severe?'⚠ '+(es?'Importante':'Major'):'TomTom')+'</span></div><h3>'+esc(x.road||x.from||typeLabel(x))+'</h3><p>'+esc(x.text||typeLabel(x))+'</p>'+(route?'<p>'+esc(route)+'</p>':'')+'<div class="traffic-card-meta">'+esc(x.hub)+' · '+(x.delay?esc(T.delay+': '+Math.round(x.delay/60)+' min'):'')+(x.length? ' · '+esc(T.length+': '+(x.length/1000).toFixed(1)+' km'):'')+'</div></article>'}).join(''):'<div class="traffic-empty">'+(state.error?esc(T.error):esc(T.none))+'</div>';
 if(state.layer){state.layer.clearLayers();var bounds=[];rows.forEach(function(x){if(x.lat==null||x.lon==null)return;var marker=L.circleMarker([x.lat,x.lon],{radius:x.severe?9:7,color:color(x),fillColor:color(x),fillOpacity:.9,weight:2}).bindPopup('<strong>'+esc(typeLabel(x))+'</strong><br>'+esc(x.road||x.from||x.hub)+'<br>'+esc(x.text||''));marker.addTo(state.layer);bounds.push([x.lat,x.lon])});if(state.locationLayer)state.locationLayer.clearLayers();if(state.userLocation){if(!state.locationLayer)state.locationLayer=L.layerGroup().addTo(state.map);var pin=L.divIcon({className:'',html:'<div class=\"traffic-location-pin\"></div>',iconSize:[24,24],iconAnchor:[12,12]});L.marker([state.userLocation.lat,state.userLocation.lon],{icon:pin,zIndexOffset:1000}).bindPopup('<strong>Your selected area</strong><br>'+esc(state.userLocation.label||'Current location')+'<br>Nearby radius: '+state.radiusKm+' km').addTo(state.locationLayer);L.circle([state.userLocation.lat,state.userLocation.lon],{radius:state.radiusKm*1000,color:'#38bdf8',weight:2,fillColor:'#38bdf8',fillOpacity:.07}).addTo(state.locationLayer);state.map.setView([state.userLocation.lat,state.userLocation.lon],11)}else if(bounds.length){state.map.fitBounds(bounds,{padding:[24,24],maxZoom:10})}else if(state.hub!=='all'){var h=hubs.find(function(x){return x.name===state.hub});if(h)state.map.setView([h.lat,h.lon],9)}else state.map.setView([35.75,-84.35],7);setTimeout(function(){state.map.invalidateSize()},120)}
}
function status(){
 var dot=$('traffic-dot'),title=$('traffic-status-title'),updated=$('traffic-updated');
 if(state.error){dot.className='traffic-dot bad';title.textContent=T.bad;updated.textContent=state.error}
 else if(state.loaded){var stamp=state.updated?Date.parse(state.updated):NaN,age=Date.now()-stamp,isFresh=isFinite(stamp)&&age>=0&&age<=90*60*1000;dot.className='traffic-dot '+(isFresh?'ok':'stale');title.textContent=isFresh?T.ok:T.stale;updated.textContent=isFinite(stamp)?T.updated+' '+new Date(stamp).toLocaleString(es?'es-US':'en-US')+' · '+(isFresh?(es?'menos de 90 min':'within 90 min'):(es?'más de 90 min o fecha inválida':'older than 90 min or invalid timestamp')):T.notUpdated}
 else{dot.className='traffic-dot';title.textContent=T.connecting;updated.textContent=T.notUpdated}
}
function load(){
 if(state.loading)return;state.loading=true;state.error=null;$('traffic-refresh').disabled=true;$('traffic-refresh').textContent=T.loading;status();
 if(!window.TomTom||!TomTom.incidents){state.error='tomtom.js unavailable';state.loading=false;status();render();return}
 var meta=TomTom.snapshot?TomTom.snapshot().catch(function(){return null}):Promise.resolve(null);
 Promise.all(hubs.map(function(h){return TomTom.incidents(h.lat,h.lon,12).then(function(list){return list.map(function(x){x.hub=h.name;return x})})})).then(function(groups){
 state.items=[].concat.apply([],groups);var seen={};state.items=state.items.filter(function(x){var k=[x.type,x.text,x.lat==null?'':x.lat.toFixed(3),x.lon==null?'':x.lon.toFixed(3)].join('|');if(seen[k])return false;seen[k]=1;return true});
 return meta.then(function(m){state.updated=m&&m.updated||null;state.error=null;state.loaded=true});
 }).catch(function(e){state.error=e&&e.message||'TomTom request failed';state.items=[]}).then(function(){state.loading=false;$('traffic-refresh').disabled=false;$('traffic-refresh').textContent=T.refresh;status();render()});
}



function setTrafficLocation(lat,lon,label,source){
 state.userLocation={lat:Number(lat),lon:Number(lon),label:label||'Selected area'};state.nearbyMode=true;state.hub='all';
 var statusNode=$('traffic-location-status');
 if(statusNode)statusNode.textContent=(source==='gps'?'GPS location enabled: ':'Selected area: ')+(label||'Location selected')+'. Showing mapped incidents within '+state.radiusKm+' km where the 423 traffic snapshot has coverage. GPS coordinates are used locally to filter the cached incident snapshot.';
 render();
}
function requestTrafficLocation(){
 var btn=$('traffic-use-location'),statusNode=$('traffic-location-status');
 if(!navigator.geolocation){statusNode.textContent='This browser does not provide GPS location. Search for a city, ZIP code or address instead.';return}
 btn.disabled=true;btn.textContent='Locating…';statusNode.textContent='Requesting location permission from your browser…';
 navigator.geolocation.getCurrentPosition(function(pos){
  setTrafficLocation(pos.coords.latitude,pos.coords.longitude,'Your current location','gps');
  btn.disabled=false;btn.textContent='◎ Refresh my location';
 },function(err){
  var messages={1:'Location permission was denied. Search for a city, ZIP code or address to continue.',2:'Your location could not be determined. Check device location services or search for an area.',3:'Location request timed out. Try again or search for an area.'};
  statusNode.textContent=messages[err.code]||'Location is unavailable. Search for an area instead.';
  btn.disabled=false;btn.textContent='◎ Use my location';
 },{enableHighAccuracy:true,timeout:15000,maximumAge:60000});
}
function searchTrafficLocation(){
 var input=$('traffic-location-search'),btn=$('traffic-location-search-button'),statusNode=$('traffic-location-status'),q=input.value.trim();
 if(!q){statusNode.textContent='Enter a city, ZIP code or address to search.';return}
 btn.disabled=true;btn.textContent='Searching…';statusNode.textContent='Finding the selected area…';
 var url='https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=us&q='+encodeURIComponent(q);
 fetch(url,{headers:{Accept:'application/json'},cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('Location search is temporarily unavailable.');return r.json()}).then(function(rows){
  if(!Array.isArray(rows)||!rows.length)throw new Error('No matching location found. Try a nearby city or ZIP code.');
  var hit=rows[0],label=hit.display_name||q;
  setTrafficLocation(Number(hit.lat),Number(hit.lon),label,'search');
 }).catch(function(e){statusNode.textContent=(e.message||'Search failed')+' You can still choose a regional hub below.'})
 .then(function(){btn.disabled=false;btn.textContent='Search'});
}
function initTrafficLocation(){
 var locate=$('traffic-use-location'),searchBtn=$('traffic-location-search-button'),input=$('traffic-location-search'),radius=$('traffic-radius');
 if(locate)locate.addEventListener('click',requestTrafficLocation);
 if(searchBtn)searchBtn.addEventListener('click',searchTrafficLocation);
 if(input)input.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();searchTrafficLocation()}});
 if(radius)radius.addEventListener('change',function(){state.radiusKm=Math.max(1,Math.min(100,Number(this.value)||25));if(state.userLocation)render();});
}

function loadHamiltonCad(){
 var statusNode=$('traffic-cad-status'),feedNode=$('traffic-cad-feed');
 if(!statusNode||!feedNode)return;
 fetch('/api/hamilton-cad',{cache:'no-store',headers:{Accept:'application/json'}})
 .then(function(r){return r.json().then(function(d){if(!r.ok||!d.source_available)throw new Error(d.message||'Public CAD source unavailable');return d})})
 .then(function(data){
  var rows=Array.isArray(data.incidents)?data.incidents:[];
  statusNode.textContent=rows.length+' active public CAD record(s) returned. Retrieved '+new Date(data.fetched_at).toLocaleString(es?'es-US':'en-US')+'. This source is limited and may omit incident types.';
  feedNode.innerHTML=rows.length?rows.slice(0,12).map(function(x){
   return '<article class="traffic-cad-item"><div class="traffic-card-top"><span class="traffic-tag">'+esc(x.type||'Dispatch')+'</span><span class="traffic-muted">'+esc(x.status||'Status unavailable')+'</span></div><h3>'+esc(x.event||'Public-safety incident')+'</h3><p>'+esc(x.agency||'Agency not listed')+' · '+esc(x.area||'Area not listed')+'</p><div class="traffic-cad-meta">'+esc(x.created||'Time not supplied')+' · Public CAD</div></article>';
  }).join(''):'<div class="traffic-empty">No public CAD records were returned in this snapshot. This does not mean emergency services are inactive or roads are clear.</div>';
 })
 .catch(function(e){statusNode.textContent='Hamilton County public CAD is unavailable: '+(e.message||'source error');feedNode.innerHTML='';});
}
function loadWeatherAlerts(){
 var statusNode=$('traffic-weather-status'),feedNode=$('traffic-weather-feed');
 if(!statusNode||!feedNode)return;
 fetch('/api/traffic/weather',{cache:'no-store',headers:{'Accept':'application/json'}})
 .then(function(response){if(!response.ok)throw new Error('Weather alerts unavailable');return response.json()})
 .then(function(data){
  if(!data||!data.ok||!Array.isArray(data.alerts))throw new Error('Invalid weather alert response');
  statusNode.textContent=data.count?data.count+' active travel-related weather alert(s) across the 10-county 423 coverage area. Retrieved '+new Date(data.retrieved_at).toLocaleString(es?'es-US':'en-US')+'.':'No active travel-related alerts were returned for the tracked counties. This does not mean roads are clear.';
  feedNode.innerHTML=data.alerts.length?data.alerts.map(function(a){
   var url=String(a.url||'');if(url.indexOf('https://')!==0)url='https://www.weather.gov/mrx/';
   var time=a.effective?'Effective '+new Date(a.effective).toLocaleString(es?'es-US':'en-US'):'';
   if(a.expires)time+=(time?' · ':'')+'Expires '+new Date(a.expires).toLocaleString(es?'es-US':'en-US');
   return '<article class="traffic-alert" data-severity="'+esc(a.severity)+'"><div class="traffic-card-top"><span class="traffic-tag">'+esc(a.severity)+' · '+esc(a.urgency)+'</span><span class="traffic-muted">NWS</span></div><h3>'+esc(a.headline||a.event)+'</h3><div class="traffic-alert-meta">'+esc(a.area)+'</div><p>'+esc(a.description||a.event)+'</p><div class="traffic-alert-meta">'+esc(time)+'</div><a href="'+esc(url)+'" target="_blank" rel="noopener">Official alert details ↗</a></article>';
  }).join(''):'';
 })
 .catch(function(){
  statusNode.textContent=es?'No se pudo conectar el servicio de alertas. Consulta el sitio oficial del Servicio Meteorológico Nacional.':'The official weather-alert connection is unavailable right now. Check the National Weather Service directly.';
  feedNode.innerHTML='';
 });
}

var search=document.createElement('input');search.type='search';search.id='traffic-search';search.placeholder=es?'Buscar carretera, zona o incidente…':'Search road, area or incident…';search.setAttribute('aria-label',search.placeholder);search.style.cssText='margin:0 0 10px;background:#081827;border:1px solid #29465e;border-radius:12px;padding:12px 14px;color:#fff;width:100%;font:inherit';$('traffic-filters').parentNode.insertBefore(search,$('traffic-filters'));search.addEventListener('input',function(){state.search=this.value.trim().toLowerCase();render()});
$('traffic-refresh').addEventListener('click',load);
initMap();initTrafficLocation();initTrafficFlow();var speedButton=$('traffic-speed-refresh');if(speedButton)speedButton.addEventListener('click',loadRegionalSpeeds);render();load();loadWeatherAlerts();loadHamiltonCad();
})();
