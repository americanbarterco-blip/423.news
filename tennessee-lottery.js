(function(){
'use strict';
var status=document.getElementById('lotteryStatus');
var target=document.getElementById('lotteryResults');
var source='https://tnlottery.com/winning-numbers/';
var activeSource=source;
var officialHome='https://tnlottery.com/';
var games=[
 {name:'Powerball',aliases:['Powerball'],count:6,special:5},
 {name:'Mega Millions',aliases:['Mega Millions'],count:6,special:5},
 {name:'Millionaire For Life',aliases:['Millionaire For Life','Millionaire for Life'],count:6,special:5},
 {name:'Lotto America',aliases:['Lotto America'],count:6,special:5},
 {name:'Powerball Xs & Os',aliases:['Powerball Xs & Os','Powerball X’s & O’s'],count:0},
 {name:'Daily TN Jackpot',aliases:['Daily TN Jackpot','Daily Tennessee Jackpot'],count:5},
 {name:'Tennessee Cash',aliases:['Tennessee Cash'],count:6,special:5},
 {name:'Keno to Go',aliases:['Keno to Go'],count:20},
 {name:'Cash 3',aliases:['Cash 3'],count:4,special:3,draws:true},
 {name:'Cash 4',aliases:['Cash 4'],count:5,special:4,draws:true}
];
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function renderPowerballFromMusl(doc){
 // Results are split across nested spans/divs. Add whitespace at every HTML boundary.
 var html=doc.body.innerHTML||'';
 html=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
 html=html.replace(/<[^>]*>/g,' ');
 var holder=doc.createElement('div');
 holder.innerHTML=html;
 var normalized=(holder.textContent||holder.innerText||'').replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim();
 // Powerball Previous Results row: Sat, Dec 5, 2026 3 8 36 38 44 7 Power Play 2x
 var match=normalized.match(/(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+Power\s+Play\s*(X?\d+|\d+x)/i);
 if(!match)return null;
 var date=match[1];
 var nums=match.slice(2,8);
 var power=match[8];
 var balls=nums.map(function(num,i){return '<span class="lottery-ball '+(i===5?'special':'')+'">'+esc(num)+'</span>';}).join('');
 var extra='<div class="lottery-extra"><strong>Power Play:</strong> '+esc(power)+'</div>';
 return '<article class="lottery-game lottery-featured"><h2>Powerball</h2><div class="lottery-date">Drawing date: '+esc(date)+'</div><div class="lottery-balls">'+balls+'</div>'+extra+'<a href="'+activeSource+'" target="_blank" rel="noopener noreferrer">Verify at official Powerball results ↗</a></article>';
}
function orderedLines(doc){
 var out=[];
 function walk(node){
  if(node.nodeType===3){var t=node.nodeValue.replace(/\u00a0/g,' ').trim();if(t)out.push(t);return;}
  if(node.nodeType!==1)return;
  var tag=node.tagName.toLowerCase();
  if(tag==='script'||tag==='style'||tag==='noscript')return;
  if(tag==='img'){var alt=node.getAttribute('alt');if(alt)out.push(alt.replace(/^Image:\s*/i,''));return;}
  var block=/^(address|article|aside|blockquote|br|div|footer|h1|h2|h3|h4|header|li|main|p|section|table|tr)$/i.test(tag);
  if(block)out.push('\n');
  Array.prototype.forEach.call(node.childNodes,walk);
  if(block)out.push('\n');
 }
 walk(doc.body);
 return out.join('').split(/\s*\n+\s*/).map(function(x){return x.replace(/\s+/g,' ').trim();}).filter(Boolean);
}
function renderGame(g,lines){
 var lower=g.name.toLowerCase(),start=-1;
 for(var i=0;i<lines.length;i++){
  if(g.aliases.some(function(a){return lines[i].toLowerCase().indexOf(a.toLowerCase())!==-1;})){start=i;break;}
 }
 if(start<0)return null;
 var end=lines.length;
 for(var j=start+1;j<lines.length;j++){
  if(games.some(function(other){return other!==g && other.aliases.some(function(a){return lines[j].toLowerCase().indexOf(a.toLowerCase())!==-1;});})){end=j;break;}
 }
 var block=lines.slice(start+1,end);
 var headingDate=/(?:Start Date|Draw Date)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i;
 var records=[],current=null;
 block.forEach(function(line){
  var dm=line.match(headingDate);
  if(dm){if(current)records.push(current);current={date:dm[1],lines:[]};return;}
  if(current)current.lines.push(line);
 });
 if(current)records.push(current);
 if(!records.length)return null;
 if(g.name==='Powerball Xs & Os'){
  var xos=records[0].lines.map(function(x){var m=x.match(/^Image:\s*([A-Z]{2,4})\s+\1$/i);return m?m[1]:x;}).filter(function(x){return /^[A-Z]{2,4}$/i.test(x);});
  if(!xos.length)return null;
  return '<article class="lottery-game"><h2>'+esc(g.name)+'</h2><div class="lottery-date">Drawing date: '+esc(records[0].date)+'</div><p>Winning team symbols: '+xos.map(esc).join(' · ')+'</p><a href="'+activeSource+'" target="_blank" rel="noopener noreferrer">Verify at official Tennessee Lottery results ↗</a></article>';
 }
 var chosen=g.draws?records.filter(function(r){return r.date===records[0].date;}).slice(0,3):records.slice(0,1);
 var cards=chosen.map(function(rec){
  var time='',nums=[],extras=[],kenoLine='';
  rec.lines.forEach(function(line){
   var tm=line.match(/^Time\s*:?\s*(Morning|Midday|Evening)$/i);if(tm)time=tm[1];
   var keno=line.match(/^([0-9]+(?:-[0-9]+){10,})$/);if(keno)kenoLine=keno[1];
   var bulls=line.match(/^Bulls-Eye\s*:?\s*(\d+)/i);if(bulls)extras.push('<div class="lottery-extra"><strong>Bulls-Eye:</strong> '+esc(bulls[1])+'</div>');
   var pp=line.match(/Power Play\s*:?\s*(X?\d+)/i);if(pp)extras.push('<div class="lottery-extra"><strong>Power Play:</strong> '+esc(pp[1])+'</div>');
   var asb=line.match(/ALL STAR BONUS\s*X?(\d+)/i);if(asb)extras.push('<div class="lottery-extra"><strong>All Star Bonus:</strong> X'+esc(asb[1])+'</div>');
   var wild=line.match(/^Wild Ball\s*:?\s*(\d+)/i);if(wild){if(g.draws)nums.push(wild[1]);extras.push('<div class="lottery-extra"><strong>Wild Ball:</strong> '+esc(wild[1])+'</div>');}
   var dp=line.match(/^Double Play Numbers:?\s*(.*)$/i);if(dp)extras.push('<div class="lottery-extra"><strong>Double Play:</strong> '+esc(dp[1])+'</div>');
   if(/^\d{1,2}$/.test(line))nums.push(line);
  });
  if(g.name==='Keno to Go'&&kenoLine){nums=kenoLine.split('-');}
  if(nums.length<g.count)return '';
  nums=nums.slice(0,g.count);
  var balls=nums.map(function(num,i){return '<span class="lottery-ball '+(g.special===i?'special':'')+'">'+esc(num)+'</span>';}).join('');
  return '<div class="lottery-draw"><div class="lottery-date">Drawing date: '+esc(rec.date)+(time?' · '+esc(time):'')+'</div><div class="lottery-balls">'+balls+'</div>'+extras.join('')+'</div>';
 }).filter(Boolean);
 if(!cards.length)return null;
 return '<article class="lottery-game '+(g.name==='Powerball'?'lottery-featured':'')+'"><h2>'+esc(g.name)+'</h2>'+cards.join('')+'<a href="'+activeSource+'" target="_blank" rel="noopener noreferrer">Verify at official Tennessee Lottery results ↗</a></article>';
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
  var doc=new DOMParser().parseFromString(html,'text/html');
  var powerballCard=activeSource.indexOf('powerball.com')!==-1?renderPowerballFromMusl(doc):null;
  var lines=orderedLines(doc);
  var cards=powerballCard?[powerballCard]:games.map(function(g){return renderGame(g,lines);}).filter(Boolean);
  if(!cards.length)throw new Error('The official page format changed; results were not guessed.');
  target.innerHTML=cards.length>1?cards[0]+'<div class="lottery-section-label" style="grid-column:1/-1">OTHER TENNESSEE LOTTERY GAMES</div>'+cards.slice(1).join(''):cards.join('');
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