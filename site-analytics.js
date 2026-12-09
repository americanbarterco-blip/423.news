/* 423.news first-party site analytics. No names, email addresses, IP addresses, or full referrer URLs are collected. */
(function(){
  if(window.__423SiteAnalyticsLoaded)return;window.__423SiteAnalyticsLoaded=true;
  var endpoint="https://kdiwehqtezlhecxsoysj.supabase.co/functions/v1/site-analytics-track";
  var key="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtkaXdlaHF0ZXpsaGVjeHNveXNqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA2NDQzOTEsImV4cCI6MjEwNjIyMDM5MX0.upw9MEq05Gs3czsmnknR1d37I2n3a681XzTJU-MGWwE";
  function uuid(){return crypto.randomUUID?crypto.randomUUID():"xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,function(c){var r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16)})}
  function getId(store,name){try{var v=store.getItem(name);if(!v){v=uuid();store.setItem(name,v)}return v}catch(e){return uuid()}}
  var visitor=getId(localStorage,"423.analytics.visitor"),session=getId(sessionStorage,"423.analytics.session");
  var started=Date.now(),lastKey="",sentPage=false;
  function device(){var w=innerWidth||1024;return w<700?"mobile":w<1050?"tablet":"desktop"}
  function page(){return location.pathname+(location.hash||"")}
  function send(type,extra){
    var payload=Object.assign({event_type:type,visitor_id:visitor,session_id:session,path:page(),page_title:document.title,
      referrer:(function(){try{return document.referrer?new URL(document.referrer).origin:""}catch(e){return""}})(),
      device_type:device(),duration_ms:0,item_id:"",item_name:"",metadata:{}},extra||{});
    try{return fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json","apikey":key,"Authorization":"Bearer "+key},
      body:JSON.stringify(payload),keepalive:true}).then(function(r){return r.ok}).catch(function(){return false})}catch(e){return Promise.resolve(false)}
  }
  function pageview(){var p=page();if(p===lastKey)return;lastKey=p;started=Date.now();sentPage=true;send("page_view")}
  function engage(){if(!sentPage)return;var ms=Math.max(0,Math.min(3600000,Date.now()-started));if(ms>=1000)send("page_engagement",{duration_ms:ms});sentPage=false}
  pageview();
  addEventListener("hashchange",function(){engage();pageview()});
  addEventListener("popstate",function(){engage();pageview()});
  document.addEventListener("visibilitychange",function(){if(document.visibilityState==="hidden")engage();else if(!sentPage){started=Date.now();sentPage=true}});
  document.addEventListener("click",function(e){
    var a=e.target&&e.target.closest?e.target.closest("a"):null;if(!a)return;
    if(a.hasAttribute("download")||a.dataset.trackDownload!==undefined)send("download",{item_id:a.getAttribute("href")||"",item_name:(a.textContent||"").trim().slice(0,200)});
    else if(a.hostname&&a.hostname!==location.hostname)send("outbound_click",{item_id:a.href,item_name:(a.textContent||"").trim().slice(0,200)});
  },true);
  var form=document.querySelector('form[role="search"],form#srch');
  if(form)form.addEventListener("submit",function(){var q=form.querySelector('input[type="search"],input[name="q"]');if(q&&q.value.trim())send("search",{item_name:q.value.trim().slice(0,200)})});
  window.SiteAnalytics={track:function(type,details){if(!type)return Promise.resolve(false);return send(type,details||{})}};
  window.addEventListener("pagehide",engage);
})();