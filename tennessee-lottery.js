(function(){
'use strict';
var status=document.getElementById('lotteryStatus');
var target=document.getElementById('lotteryResults');
var source='https://tnlottery.com/winning-numbers/';
var activeSource=source;
var officialHome='https://tnlottery.com/';
var games=[
 {name:'Powerball',count:6,special:5},
 {name:'Mega Millions',count:6,special:5},
 {name:'Millionaire For Life',count:6,special:5},
 {name:'Lotto America',count:6,special:5},
 {name:'Daily TN Jackpot',count:5},
 {name:'Tennessee Cash',count:6,special:5},
 {name:'Cash 3',count:4,special:3},
 {name:'Cash 4',count:5,special:4}
];
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function renderPowerballFromMusl(doc){
 // Results are often split across nested spans/divs. Add whitespace at every
 // HTML boundary before reading text so numbers cannot run together.
 var html=doc.body.innerHTML||'';
 html=html.replace(/<(script|style)\\b[^>]*>[\\s\\S]*?<\\/\\1>/gi,' ');
 html=html.replace(/<[^>]*>/g,' ');
 var holder=doc.createElement('div');
 holder.innerHTML=html;
 var normalized=(holder.textContent||holder.innerText||'').replace(/\\u00a0/g,' ').replace(/\\s+/g,' ').trim();
 // Powerball Previous Results row: Sat, Dec 5, 2026 3 8 36 38 44 7 Power Play 2x
 var match=normalized.match(/(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\\s+([A-Za-z]+\\s+\\d{1,2},?\\s+\\d{4})\\s+(\\d{1,2})\\s+(\\d{1,2})\\s+(\\d{1,2})\\s+(\\d{1,2})\\s+(\\d{1,2})\\s+(\\d{1,2})\\s+Power\\s+Play\\s*(X?\\d+|\\d+x)/i);
 if(!match)return null;
 var date=match[1];
 var nums=match.slice(2,8);
 var power=match[8];
 var balls=nums.map(function(num,i){return '<span class="lottery-ball '+(i===5?'special':'')+'">'+esc(num)+'</span>';}).join('');
 var extra='<div class="lottery-extra"><strong>Power Play:</strong> '+esc(power)+'</div>';
 return '<article class="lottery-game lottery-featured"><h2>Powerball</h2><div class="lottery-date">Drawing date: '+esc(date)+'</div><div class="lottery-balls">'+balls+'</div>'+extra+'<a href="'+activeSource+'" target="_blank" rel="noopener noreferrer">Verify at official Powerball results ↗</a></article>';
}
function renderGame(g,html){
 var doc=new DOMParser().parseFromString(html,'text/html');
 var lines=(doc.body.innerText||doc.body.textContent||'').split(/\n+/).map(function(x){return x.trim();}).filter(Boolean);
 var lower=g.name.toLowerCase();
 var start=-1;
 for(var i=0;i<lines.length;i++){
  if(lines[i].toLowerCase().indexOf(lower)!==-1){start=i;break;}
 }
 if(start<0)return null;
 var end=lines.length;
 for(var j=start+1;j<lines.length;j++){
  if(games.some(function(other){return other!==g && lines[j].toLowerCase().indexOf(other.name.toLowerCase())!==-1;})){end=j;break;}
 }
 var block=lines.slice(start,end);
 var datePattern=/(?:Start Date|Draw Date|Last Draw)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4})/i;
 var dateIndex=-1,date='';
 for(var k=0;k<block.length;k++){
  var dm=block[k].match(datePattern);
  if(dm){dateIndex=k;date=dm[1]||dm[2];break;}
 }
 if(dateIndex<0)return null;
 var nums=[];
 // MUSL repeats the draw date under "Winning Numbers"; skip that date and
 // read only the six standalone number lines that follow the heading.
 var winningHeading=block.findIndex(function(line){return /^Winning Numbers$/i.test(line);});
 var numberStart=winningHeading>=0?winningHeading+1:dateIndex+1;
 for(var n=numberStart;n<block.length && nums.length<g.count;n++){
  if(winningHeading>=0 && /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+[A-Za-z]+\s+\d{1,2},?\s+\d{4}$/i.test(block[n]))continue;
  if(/Double Play Numbers/i.test(block[n]))break;
  if(/^(?:Power Play|Estimated Jackpot|Cash Value|Winners|Video|All)$/i.test(block[n]))break;
  if(/^\d{1,2}$/.test(block[n]))nums.push(block[n]);
 }
 if(nums.length<g.count)return null;
 var cards=[];
 var balls=nums.map(function(num,i){return '<span class="lottery-ball '+(g.special===i?'special':'')+'">'+esc(num)+'</span>';}).join('');
 var extra='';
 if(g.name==='Cash 3'||g.name==='Cash 4')extra='<div class="lottery-extra">Wild Ball is included in the final result digit shown above.</div>';
 var powerIndex=block.findIndex(function(line){return /^Power Play$/i.test(line)||/Power Play\s*:?\s*X?\d+/i.test(line);});
 if(powerIndex>=0){
  var power=block[powerIndex].match(/Power Play\s*:?\s*(X?\d+)/i);
  var powerValue=power?power[1]:(block[powerIndex+1]||'');
  if(powerValue)extra+='<div class="lottery-extra"><strong>Power Play:</strong> '+esc(powerValue)+'</div>';
 }
 var jackpotIndex=block.findIndex(function(line){return /^Estimated Jackpot:?$/i.test(line);});
 if(jackpotIndex>=0 && block[jackpotIndex+1])extra+='<div class="lottery-extra"><strong>Estimated Jackpot:</strong> '+esc(block[jackpotIndex+1])+'</div>';
 var cashIndex=block.findIndex(function(line){return /^Cash Value:?$/i.test(line);});
 if(cashIndex>=0 && block[cashIndex+1])extra+='<div class="lottery-extra"><strong>Cash Value:</strong> '+esc(block[cashIndex+1])+'</div>';
 var allstar=block.find(function(line){return /ALL STAR BONUS\s*X?\d+/i.test(line);});
 if(allstar)extra+='<div class="lottery-extra">'+esc(allstar)+'</div>';
 var doubleIndex=block.findIndex(function(line){return /Double Play Numbers/i.test(line);});
 if(doubleIndex>=0){
  var dp=[];
  for(var d=doubleIndex+1;d<block.length && dp.length<6;d++){
   var vals=block[d].match(/\b\d{1,2}\b/g);
   if(vals)vals.forEach(function(v){if(dp.length<6)dp.push(v);});
  }
  if(dp.length===6)extra+='<div class="lottery-extra"><strong>Double Play:</strong> '+dp.map(esc).join(' · ')+'</div>';
 }
 return '<article class="lottery-game '+(g.name==='Powerball'?'lottery-featured':'')+'"><h2>'+esc(g.name)+'</h2><div class="lottery-date">Drawing date: '+esc(date)+'</div><div class="lottery-balls">'+balls+'</div>'+extra+'<a href="'+activeSource+'" target="_blank" rel="noopener noreferrer">Verify at official results source ↗</a></article>';
}
function load(){
 status.classList.remove('is-error');
 status.textContent='Loading current results directly from the Tennessee Lottery…';
 target.innerHTML='';
 fetch('/api/tennessee-lottery?ts='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(25000)}).then(function(r){
  if(!r.ok)throw new Error('Official results feed unavailable ('+r.status+')');
  activeSource=r.headers.get('X-Lottery-Source')||source;
  return r.text();
 }).then(function(html){
  var doc=new DOMParser().parseFromString(html,'text/html');;
  var powerballCard=activeSource.indexOf('powerball.com')!==-1?renderPowerballFromMusl(doc):null;;
  var cards=powerballCard?[powerballCard]:games.map(function(g){return renderGame(g,html);}).filter(Boolean);
  if(!cards.length)throw new Error('The official page format changed; results were not guessed.');
  target.innerHTML=cards.join('');
  status.textContent=(activeSource.indexOf('powerball.com')!==-1?'Official Powerball source':'Official Tennessee Lottery source')+' · '+cards.length+' game result'+(cards.length===1?'':'s')+' loaded · Updated '+new Date().toLocaleString();
 }).catch(function(error){
  status.classList.add('is-error');
  status.textContent='Could not load verified results: '+error.message+'. Open the official results page below.';
  target.innerHTML='<article class="lottery-game"><h2>Official results</h2><p>We could not retrieve the live results just now. No numbers are displayed unless verified from the Lottery source.</p><a href="'+source+'" target="_blank" rel="noopener noreferrer">Open Tennessee Lottery winning numbers ↗</a><button id="retryLottery" type="button" style="display:block;margin-top:14px;padding:10px">Try again</button></article>';
  var retry=document.getElementById('retryLottery');if(retry)retry.addEventListener('click',load);
 });
}
document.getElementById('refreshResults').addEventListener('click',load);
load();
})();