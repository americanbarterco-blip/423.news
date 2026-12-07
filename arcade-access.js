/* 423 Arcade — shared timed-play controller.
 * Schedule: 5, 10, 5, 10, 15 minutes, then repeat.
 * Timer state is shared across game pages on this browser. It is an access-control
 * convenience only; wallet balances and ad rewards must be verified server-side.
 * Rewarded/interstitial ads are NOT simulated: connect window.ArcadeAds.showInterstitial().
 */
(function(){
  'use strict';
  if(window.ArcadeAccess) return;
  var KEY='423.arcade.access.v1', LEASE='423.arcade.access.lease.v1';
  var MINUTES=[5,10,5,10,15], OWNER='tab-'+(window.crypto&&crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random());
  var state={index:0,remainingMs:MINUTES[0]*60000,updatedAt:Date.now()}, active=false, paused=false, timer=null, leaseTimer=null, modal=null, status=null, lastTick=Date.now(), showingAd=false;
  function read(){try{var x=JSON.parse(localStorage.getItem(KEY)||'null');if(x&&Number.isInteger(x.index)&&x.index>=0&&x.index<MINUTES.length&&Number.isFinite(x.remainingMs))state={index:x.index,remainingMs:Math.max(0,x.remainingMs),updatedAt:Number(x.updatedAt)||Date.now()};}catch(_){}}
  function save(){state.updatedAt=Date.now();try{localStorage.setItem(KEY,JSON.stringify(state));}catch(_){}}
  function fmt(ms){var s=Math.max(0,Math.ceil(ms/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
  function lease(){try{var x=JSON.parse(localStorage.getItem(LEASE)||'null');return x&&x.expires>Date.now()&&x.owner!==OWNER?false:true;}catch(_){return true;}}
  function claim(){if(!lease())return false;try{localStorage.setItem(LEASE,JSON.stringify({owner:OWNER,expires:Date.now()+4000}));}catch(_){}return true;}
  function release(){try{var x=JSON.parse(localStorage.getItem(LEASE)||'null');if(x&&x.owner===OWNER)localStorage.removeItem(LEASE);}catch(_){}}
  function fire(name,detail){try{window.dispatchEvent(new CustomEvent(name,{detail:detail||{}}));}catch(_){}}
  function ensureUI(){
    if(modal)return;
    var css=document.createElement('style');css.textContent='.arcade-access-pill{position:fixed;z-index:9997;right:12px;bottom:12px;background:#101c13;border:1px solid #416447;color:#eaf6ec;border-radius:999px;padding:9px 13px;font:700 12px system-ui;box-shadow:0 5px 25px #0008}.arcade-access-pill b{color:#8ff0a8}.arcade-ad-shade{position:fixed;inset:0;z-index:10000;background:#050906ed;display:none;place-items:center;padding:20px;font:15px system-ui;color:#f3f8f3}.arcade-ad-card{width:min(440px,100%);background:#102016;border:1px solid #52745a;border-radius:20px;padding:24px;text-align:center;box-shadow:0 20px 80px #000b}.arcade-ad-card h2{margin:0 0 9px;font-size:24px}.arcade-ad-card p{color:#b9cabb;line-height:1.55}.arcade-ad-card .arcade-ad-state{border:1px dashed #55745b;border-radius:12px;padding:22px;margin:16px 0;color:#b8e8c2}.arcade-ad-card button{border:0;border-radius:10px;padding:11px 16px;background:#79e49a;color:#06200d;font-weight:900}.arcade-ad-card button[disabled]{opacity:.5}';
    document.head.appendChild(css);
    status=document.createElement('div');status.className='arcade-access-pill';status.setAttribute('aria-live','polite');document.body.appendChild(status);
    modal=document.createElement('div');modal.className='arcade-ad-shade';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');
    modal.innerHTML='<div class="arcade-ad-card"><div style="font-size:11px;letter-spacing:.16em;color:#8fe8a5;font-weight:900">423 ARCADE • AD BREAK</div><h2>Time for a quick break</h2><p>Your game is paused and your progress is preserved. Complete the advertisement to continue.</p><div class="arcade-ad-state" id="arcadeAdState">Preparing advertisement…</div><p id="arcadeAdError" style="font-size:12px"></p><button id="arcadeAdRetry" type="button" style="display:none">Try advertisement again</button></div>';
    document.body.appendChild(modal);
  }
  function paint(){if(!status)return;status.innerHTML='423 ARCADE · <b>'+fmt(state.remainingMs)+'</b> left';}
  function pauseGame(){paused=true;fire('423:arcade-pause',{reason:'ad-break'});if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();}
  function resumeGame(){paused=false;fire('423:arcade-resume',{});lastTick=Date.now();}
  function adBreak(){
    if(showingAd)return;showingAd=true;active=false;pauseGame();ensureUI();modal.style.display='grid';
    var box=modal.querySelector('#arcadeAdState'),err=modal.querySelector('#arcadeAdError'),retry=modal.querySelector('#arcadeAdRetry');
    box.textContent='Loading advertisement…';err.textContent='';retry.style.display='none';
    var provider=window.ArcadeAds&&window.ArcadeAds.showInterstitial;
    if(typeof provider!=='function'){box.textContent='Advertisement provider is not connected yet.';err.textContent='The game will remain paused until a verified ad provider is configured. No simulated ad completion is accepted.';return;}
    Promise.resolve().then(function(){return provider({placement:'arcade-play-break',sequence:MINUTES[state.index]});}).then(function(result){
      if(!result||result.completed!==true){box.textContent='Advertisement was not completed.';err.textContent='Close or incomplete ads do not unlock the next session.';showingAd=false;retry.style.display='inline-block';return;}
      state.index=(state.index+1)%MINUTES.length;state.remainingMs=MINUTES[state.index]*60000;save();
      modal.style.display='none';showingAd=false;active=true;resumeGame();paint();
    }).catch(function(){box.textContent='Advertisement unavailable.';err.textContent='Please try again when the ad service is available.';showingAd=false;retry.style.display='inline-block';});
    retry.onclick=function(){adBreak();};
  }
  function tick(){
    if(!active||paused||document.hidden||showingAd)return;
    if(!claim())return;
    var now=Date.now(),elapsed=Math.max(0,Math.min(1500,now-lastTick));lastTick=now;
    state.remainingMs=Math.max(0,state.remainingMs-elapsed);save();paint();
    if(state.remainingMs<=0){release();adBreak();}
  }
  function start(){
    read();ensureUI();paint();
    if(!/\\/arcade\\/games\\//.test(location.pathname)){status.textContent='423 ARCADE · SHARED PLAY TIMER';return;}
    var member=window.ArcadeMembership&&typeof window.ArcadeMembership.isAdFree==='function'&&window.ArcadeMembership.isAdFree();
    if(member){status.textContent='423 ARCADE · AD-FREE';active=false;return;}
    active=true;lastTick=Date.now();tick();timer=setInterval(tick,500);leaseTimer=setInterval(function(){if(active&&!paused&&!document.hidden)claim();},2000);
  }
  window.addEventListener('storage',function(e){if(e.key===KEY){read();paint();}});
  document.addEventListener('visibilitychange',function(){lastTick=Date.now();if(document.hidden)release();else if(active)claim();});
  window.addEventListener('pagehide',function(){save();release();if(timer)clearInterval(timer);if(leaseTimer)clearInterval(leaseTimer);});
  window.ArcadeAccess={getState:function(){return {sequence:MINUTES.slice(),step:state.index,minutes:MINUTES[state.index],remainingMs:state.remainingMs,paused:paused};},registerGame:function(){active=true;},pause:function(){active=false;pauseGame();},resume:function(){if(!showingAd){active=true;resumeGame();}},isPaused:function(){return paused;}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();