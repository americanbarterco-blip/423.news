(function(){
  'use strict';
  var mapNode=document.getElementById('map');
  if(!mapNode||!window.L)return;
  var panel=document.createElement('section');
  panel.className='panel';
  panel.innerHTML='<div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div><h2 style="margin:0">Live electric outage layer</h2><div id="powerFeedStatus" class="small" role="status">Checking participating utility feeds…</div></div><button class="btn" id="refreshPower" type="button">↻ Refresh outages</button></div><p class="small">County-level reports from ODIN (Oak Ridge National Laboratory). Only participating utilities appear. No report does not mean power is on; confirm exact customer status with your provider.</p>';
  mapNode.parentNode.insertBefore(panel,mapNode.parentNode.querySelector('p.small'));
  var outageLayer=L.geoJSON(null,{
    style:function(){return {color:'#ff5555',weight:2,fillColor:'#ff3333',fillOpacity:.28};},
    onEachFeature:function(feature,layer){
      var p=feature.properties||{};
      layer.bindPopup('<b>'+String(p.county||'423-area county')+' outage report</b><br>'+Number(p.meters_out||0).toLocaleString()+' meters reported out<br>'+Number(p.event_count||0)+' report(s)<br>Utilities: '+(p.utilities||[]).join(', ')+'<br><small>County-level data; verify with your provider.</small>');
    }
  }).addTo(window.UtilityWatchMap||map);
  function refresh(){
    var status=document.getElementById('powerFeedStatus');
    status.textContent='Refreshing ODIN outage data…';
    fetch('/api/utility-watch/power',{cache:'no-store'}).then(function(r){return r.json().then(function(d){if(!r.ok)throw new Error(d.message||'Feed unavailable');return d;});})
    .then(function(d){
      outageLayer.clearLayers();
      outageLayer.addData(d.geojson||{type:'FeatureCollection',features:[]});
      var n=(d.events||[]).length;
      status.textContent='Feed checked '+new Date(d.fetched_at).toLocaleTimeString()+' · '+(n?n+' county outage record(s). ':'No local outage records returned. ')+d.message;
    }).catch(function(e){outageLayer.clearLayers();status.textContent='Live feed unavailable: '+e.message+' No outage status can be inferred.';});
  }
  document.getElementById('refreshPower').addEventListener('click',refresh);
  refresh();
  window.setInterval(refresh,300000);
})();