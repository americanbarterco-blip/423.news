/* 423 Arcade shared timed-session bridge. Parent hub controls one timer across all games. */
(function(){
  'use strict';
  if(window.ArcadeSessionBridge)return;
  var layer=null,paused=false;
  if(window.top===window){var key=document.documentElement.getAttribute('data-423-game');var aliases={'game-mr-green':'mrgreen','game-trumps-quarters':'trumps','game-quarter-shoveler':'shoveler','game-atv-deer-dodge':'atv','game-apex-society-hunt':'apex','apex-society-wildlands':'wildlands'};key=aliases[key]||key;if(key){window.location.replace('/arcade/?game='+encodeURIComponent(key));return;}}
  function ensureLayer(){
    if(layer)return layer;
    var style=document.createElement('style');
    style.textContent='#423SessionPause{position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:22px;background:rgba(2,7,13,.94);color:#eef7ff;font:16px system-ui,sans-serif;text-align:center}#423SessionPause .panel{max-width:390px;padding:26px;border:1px solid #42617d;border-radius:18px;background:#111d2c;box-shadow:0 20px 80px #0009}#423SessionPause h2{margin:0 0 10px;color:#00e5ff}#423SessionPause p{margin:0;color:#b9c9da;line-height:1.55}';
    document.head.appendChild(style);
    layer=document.createElement('div');layer.id='423SessionPause';layer.innerHTML='<div class="panel"><h2>423 Arcade · Ad break</h2><p>Your game is paused. Your progress is being held. It will resume automatically when the temporary placeholder slot ends.</p></div>';
    document.body.appendChild(layer);return layer;
  }
  function pause(){if(paused)return;paused=true;ensureLayer().style.display='flex';window.dispatchEvent(new CustomEvent('423:arcade-pause'));}
  function resume(){if(!paused)return;paused=false;if(layer)layer.style.display='none';window.dispatchEvent(new CustomEvent('423:arcade-resume'));}
  window.addEventListener('message',function(e){if(e.origin!==location.origin||e.source!==window.parent||!e.data)return;if(e.data.bdfmPause===true)pause();if(e.data.bdfmResume===true)resume();});
  window.ArcadeSessionBridge={version:1,pause:pause,resume:resume,isPaused:function(){return paused;}};
})();