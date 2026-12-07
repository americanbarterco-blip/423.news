(function(){
'use strict';
var strip=document.getElementById('homeLottery');
var items=document.getElementById('homeLotteryItems');
if(!strip||!items)return;
var games=[
 {name:'Powerball',count:6},{name:'Mega Millions',count:6},
 {name:'Millionaire For Life',count:6},{name:'Lotto America',count:6},
 {name:'Daily TN Jackpot',count:5},{name:'Tennessee Cash',count:6},
 {name:'Cash 3',count:4},{name:'Cash 4',count:5}
];
function extract(game,lines){
 var start=-1;
 for(var i=0;i<lines.length;i++){
  if(lines[i].toLowerCase().replace(/\s+/g,' ').indexOf(game.name.toLowerCase())!==-1){start=i;break;}
 }
 if(start<0)return null;
 var end=lines.length;
 for(var j=start+1;j<lines.length;j++){
  if(games.some(function(other){return other!==game&&lines[j].toLowerCase().indexOf(other.name.toLowerCase())!==-1;})){end=j;break;}
 }
 var block=lines.slice(start,end),dateIndex=-1,date='';
 for(var k=0;k<block.length;k++){
  var m=block[k].match(/(?:Start Date|Draw Date|Last Draw)\s*:?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
  if(m){dateIndex=k;date=m[1];break;}
 }
 if(dateIndex<0)return null;
 var nums=[];
 for(var n=dateIndex+1;n<block.length&&nums.length<game.count;n++){
  if(/^(?:Start Date|Draw Date)\s*:?/i.test(block[n]))break;
  if(/^\d{1,3}$/.test(block[n]))nums.push(block[n]);
 }
 return nums.length===game.count?{date:date,numbers:nums}:null;
}
function add(parent,tag,value,css){
 var el=document.createElement(tag);el.textContent=value;if(css)el.style.cssText=css;parent.appendChild(el);return el;
}
fetch('/api/tennessee-lottery?ts='+Date.now(),{cache:'no-store'})
.then(function(r){if(!r.ok)throw new Error('feed unavailable');return r.text();})
.then(function(html){
 var doc=new DOMParser().parseFromString(html,'text/html');
 var lines=(doc.body.innerText||doc.body.textContent||'').split(/\n+/).map(function(x){return x.trim();}).filter(Boolean);
 var found=[];
 games.forEach(function(game){var result=extract(game,lines);if(result)found.push({game:game,result:result});});
 if(!found.length)throw new Error('no verified draw data');
 found.forEach(function(item,index){
  if(index)add(items,'span','•','color:#71869a');
  add(items,'span',item.game.name+':','font-weight:700;color:#d9e7f3');
  var values=add(items,'span',item.result.numbers.join(' · '),'font-weight:800;letter-spacing:.02em;color:#fff');
  values.setAttribute('aria-label',item.game.name+' winning numbers '+item.result.numbers.join(', '));
  add(items,'span',item.result.date,'color:#9aafc2;font-size:.7rem');
 });
 strip.style.display='block';
})
.catch(function(){strip.style.display='none';});
})();