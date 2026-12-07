/* 423 Arcade coin-machine bridge.
 * Include this script only in coin-machine games after defining window.ArcadeMachine:
 *   { addCoins(amount, redeemId), pause(), resume() }
 */
(function(){
  'use strict';
  if(window.ArcadePocketBridge)return;
  var processedKey='423.arcade.machine.redemptions.v1';
  function processed(){try{return JSON.parse(localStorage.getItem(processedKey)||'[]');}catch(_){return [];}}
  function remember(id){var ids=processed();if(ids.indexOf(id)<0){ids.push(id);localStorage.setItem(processedKey,JSON.stringify(ids.slice(-200)));}}
  function post(data){if(window.parent&&window.parent!==window)window.parent.postMessage(data,location.origin);}
  var pauseLayer=null;
  function ensurePauseLayer(){
    if(pauseLayer)return pauseLayer;
    var style=document.createElement('style');
    style.textContent='#423ArcadePauseLayer{position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:24px;background:rgba(3,8,13,.94);color:#f4f8ff;text-align:center;font:600 16px system-ui,sans-serif;pointer-events:auto}#423ArcadePauseLayer .inner{max-width:360px;border:1px solid #42617d;border-radius:18px;background:#111d2c;padding:26px;box-shadow:0 20px 70px #0009}#423ArcadePauseLayer h2{margin:0 0 8px;color:#00e5ff;font-size:22px}#423ArcadePauseLayer p{margin:0;color:#b7c7d9;line-height:1.5}';
    document.head.appendChild(style);
    pauseLayer=document.createElement('div');
    pauseLayer.id='423ArcadePauseLayer';
    pauseLayer.setAttribute('role','status');
    pauseLayer.setAttribute('aria-live','assertive');
    pauseLayer.innerHTML='<div class="inner"><h2>423 Arcade · Paused</h2><p>Your play session is on an ad break. Your game is being held here; it will resume when the ad break is complete.</p></div>';
    (document.body||document.documentElement).appendChild(pauseLayer);
    return pauseLayer;
  }
  function pause(){var api=window.ArcadeMachine;if(api&&typeof api.pause==='function')api.pause();ensurePauseLayer().style.display='flex';window.dispatchEvent(new CustomEvent('423:arcade-pause'));}
  function resume(){var api=window.ArcadeMachine;if(api&&typeof api.resume==='function')api.resume();if(pauseLayer)pauseLayer.style.display='none';window.dispatchEvent(new CustomEvent('423:arcade-resume'));}
  window.ArcadePocket={
    depositBonus:function(amount){var n=Math.floor(Number(amount));if(!Number.isFinite(n)||n<=0||n>100000)return false;post({bdfmBonus:n});return true;},
    requestAdBonus:function(){post({bdfm:'ad'});},
    getContract:function(){return 'ArcadeMachine.addCoins(amount, redeemId) must return true only after coins are safely added to the active machine balance.';}
  };
  window.addEventListener('message',function(event){
    if(event.source!==window.parent||event.origin!==location.origin||!event.data)return;
    var data=event.data;
    if(data.bdfmPause===true){pause();return;}
    if(data.bdfmResume===true){resume();return;}
    if(data.bdfmPocketRedeem===undefined||!data.redeemId)return;
    var amount=Math.floor(Number(data.bdfmPocketRedeem)),id=String(data.redeemId);
    if(!Number.isFinite(amount)||amount<=0||amount>100000||id.length>100)return;
    var ids=processed();
    if(ids.indexOf(id)>=0){post({bdfmPocketRedeemAccepted:amount,redeemId:id});return;}
    var api=window.ArcadeMachine;
    if(!api||typeof api.addCoins!=='function')return;
    try{
      if(api.addCoins(amount,id)===true){remember(id);post({bdfmPocketRedeemAccepted:amount,redeemId:id});}
    }catch(_){}
  });
  window.ArcadePocketBridge={version:1,pause:pause,resume:resume};
})();