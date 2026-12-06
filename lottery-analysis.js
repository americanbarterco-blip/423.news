(function () {
  'use strict';
  var root = document.getElementById('lotteryAnalysis');
  if (!root) return;

  // Historical snapshot transcribed from the results supplied to 423.news.
  // Keep the snapshot date visible; these values are not represented as a live feed.
  var data = {
    'Powerball': {
      label: 'Powerball · main balls',
      range: 69,
      draws: [
        {date:'12/02/2026',main:[1,28,34,39,44],bonus:16,doublePlay:[5,8,17,24,66],doubleBonus:12,powerPlay:'X4'},
        {date:'11/30/2026',main:[1,4,32,51,68],bonus:23,doublePlay:[8,35,57,63,66],doubleBonus:14,powerPlay:'X2'},
        {date:'11/28/2026',main:[1,25,38,44,67],bonus:2,doublePlay:[16,26,41,54,65],doubleBonus:14,powerPlay:'X3'},
        {date:'11/25/2026',main:[23,43,57,58,68],bonus:12,doublePlay:[22,23,54,65,68],doubleBonus:23,powerPlay:'X3'},
        {date:'11/23/2026',main:[7,9,27,40,58],bonus:19,doublePlay:[35,36,40,48,51],doubleBonus:3,powerPlay:'X2'}
      ]
    },
    'Powerball Xs & Os': {
      label:'Powerball Xs & Os · team selections',range:0,
      draws:[
        {date:'11/29/2026',teams:['CHI','CIN','CLE','LAC','LAR','PHI','SEA','TB']},
        {date:'11/22/2026',teams:['CAR','CIN','DAL','GB','KC','MIA','MIN','PHI']},
        {date:'11/15/2026',teams:['CAR','DEN','IND','LAR','PHI','PIT','TB','WAS']},
        {date:'11/08/2026',teams:['ATL','CAR','DAL','DEN','DET','NE','PHI','SF']},
        {date:'11/01/2026',teams:['ARI','ATL','BAL','DET','GB','LV','PIT','WAS']}
      ]
    },
    'Mega Millions': {
      label:'Mega Millions · main balls',range:70,
      draws:[
        {date:'12/04/2026',main:[10,17,23,33,49],bonus:13},
        {date:'12/01/2026',main:[11,26,29,31,52],bonus:10},
        {date:'11/27/2026',main:[8,16,18,33,48],bonus:19},
        {date:'11/24/2026',main:[38,42,44,45,62],bonus:16},
        {date:'11/20/2026',main:[32,35,48,58,61],bonus:21}
      ]
    },
    'Millionaire For Life': {
      label:'Millionaire For Life · main balls',range:58,
      draws:[
        {date:'12/04/2026',main:[1,20,25,45,46],bonus:3},
        {date:'12/03/2026',main:[6,11,20,21,28],bonus:5},
        {date:'12/02/2026',main:[8,11,29,42,56],bonus:5},
        {date:'12/01/2026',main:[1,15,37,47,48],bonus:3},
        {date:'11/30/2026',main:[8,16,46,47,54],bonus:1}
      ]
    },
    'Lotto America': {
      label:'Lotto America · main balls',range:52,
      draws:[
        {date:'12/05/2026',main:[6,19,35,40,48],bonus:10,extra:'All Star Bonus X3'},
        {date:'12/02/2026',main:[4,8,13,16,36],bonus:7,extra:'All Star Bonus X3'},
        {date:'11/30/2026',main:[12,28,32,33,49],bonus:10,extra:'All Star Bonus X5'},
        {date:'11/28/2026',main:[18,20,21,45,46],bonus:9,extra:'All Star Bonus X4'},
        {date:'11/25/2026',main:[4,24,38,43,46],bonus:7,extra:'All Star Bonus X3'}
      ]
    },
    'Daily TN Jackpot': {
      label:'Daily TN Jackpot',range:38,
      draws:[
        {date:'12/05/2026',main:[4,15,24,29,30]},
        {date:'12/04/2026',main:[8,14,24,32,36]},
        {date:'12/03/2026',main:[2,9,29,35,38]},
        {date:'12/02/2026',main:[3,7,17,29,34]},
        {date:'12/01/2026',main:[13,16,17,26,31]}
      ]
    },
    'Tennessee Cash': {
      label:'Tennessee Cash · main balls',range:35,
      draws:[
        {date:'12/04/2026',main:[8,12,16,17,35],bonus:4},
        {date:'12/02/2026',main:[18,23,24,27,29],bonus:5},
        {date:'11/30/2026',main:[4,7,15,33,35],bonus:1},
        {date:'11/27/2026',main:[2,5,14,16,28],bonus:4},
        {date:'11/25/2026',main:[14,18,24,27,31],bonus:3}
      ]
    },
    'Keno to Go': {
      label:'Keno to Go · 20 numbers',range:80,
      draws:[
        {date:'12/05/2026',main:[5,12,21,23,24,28,30,41,43,44,46,50,52,53,68,73,74,75,76,78],bull:76,drawNo:947364},
        {date:'12/05/2026',main:[2,13,15,17,20,25,28,32,34,37,40,44,48,51,54,60,65,66,77,79],bull:65,drawNo:947363},
        {date:'12/05/2026',main:[2,3,16,18,23,34,35,42,43,45,49,52,53,57,63,65,66,70,72,73],bull:45,drawNo:947362},
        {date:'12/05/2026',main:[3,4,5,8,10,18,21,23,25,35,36,39,40,42,43,50,52,55,64,73],bull:55,drawNo:947361},
        {date:'12/05/2026',main:[5,7,12,13,18,26,27,34,44,49,51,55,58,61,64,65,67,72,75,76],bull:18,drawNo:947360}
      ]
    },
    'Cash 3': {
      label:'Cash 3 · three-digit result',range:10,
      draws:[
        {date:'12/05/2026',main:[1,9,2],wild:3,drawTime:'Morning'},
        {date:'12/05/2026',main:[0,9,5],wild:1,drawTime:'Midday'},
        {date:'12/05/2026',main:[5,5,9],wild:6,drawTime:'Evening'},
        {date:'12/04/2026',main:[3,5,6],wild:2,drawTime:'Morning'},
        {date:'12/04/2026',main:[0,8,1],wild:8,drawTime:'Midday'}
      ]
    },
    'Cash 4': {
      label:'Cash 4 · four-digit result',range:10,
      draws:[
        {date:'12/05/2026',main:[4,2,2,8],wild:9,drawTime:'Morning'},
        {date:'12/05/2026',main:[3,7,2,4],wild:2,drawTime:'Midday'},
        {date:'12/05/2026',main:[8,1,4,5],wild:8,drawTime:'Evening'},
        {date:'12/04/2026',main:[2,7,4,5],wild:1,drawTime:'Morning'},
        {date:'12/04/2026',main:[4,8,5,0],wild:1,drawTime:'Midday'}
      ]
    }
  };

  var labels = {
    en:{snapshot:'Analysis snapshot: December 5, 2026 · transcribed from the results supplied for this report.',game:'Choose a game',frequency:'Number frequency',hot:'Most frequent',cold:'Least frequent in this sample',pairs:'Repeated pairs',bonus:'Special-ball frequency',noRepeat:'No repeated pairs in this sample.',disclaimer:'This is descriptive analysis of a small historical sample, not a prediction. Lottery drawings are random; past results do not improve the odds of future numbers.',draws:'drawings',appearances:'appearances',number:'Number',count:'Times drawn',sample:'Sample size',bonusLabel:'Special ball',doublePlay:'Double Play',allStar:'Multiplier / feature',wild:'Wild Ball',bull:'Bulls-Eye',doublePlayHot:'Double Play frequency',noData:'No occurrences in this sample.'},
    es:{snapshot:'Corte del análisis: 5 de diciembre de 2026 · transcrito de los resultados compartidos para este informe.',game:'Elige un juego',frequency:'Frecuencia de números',hot:'Más frecuentes',cold:'Menos frecuentes en esta muestra',pairs:'Pares repetidos',bonus:'Frecuencia de bola especial',noRepeat:'No hay pares repetidos en esta muestra.',disclaimer:'Este análisis describe una muestra histórica pequeña; no predice resultados. Los sorteos son aleatorios y los resultados anteriores no mejoran las probabilidades futuras.',draws:'sorteos',appearances:'apariciones',number:'Número',count:'Veces sorteado',sample:'Tamaño de muestra',bonusLabel:'Bola especial',doublePlay:'Doble oportunidad',allStar:'Multiplicador / función',wild:'Bola comodín',bull:'Bulls-Eye',doublePlayHot:'Frecuencia de Double Play',noData:'Sin apariciones en esta muestra.'}
  };
  var es = document.documentElement.lang.toLowerCase().indexOf('es') === 0 || location.pathname.indexOf('/es/') === 0;
  var t = es ? labels.es : labels.en;
  var select = document.getElementById('lotteryGameSelect');
  var out = document.getElementById('lotteryAnalysisOutput');
  if (!select || !out) return;

  function el(tag, cls, value) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = value;
    return node;
  }
  function frequency(draws, key) {
    var counts = {};
    draws.forEach(function (d) { (d[key] || []).forEach(function (n) { counts[n] = (counts[n] || 0) + 1; }); });
    return counts;
  }
  function sortedCounts(counts, max, min) {
    var rows = [];
    min = min === undefined ? 1 : min;
    for (var n = min; n <= max; n++) rows.push({n:n,count:counts[n] || 0});
    rows.sort(function(a,b){ return b.count-a.count || a.n-b.n; });
    return rows;
  }
  function addList(parent, rows, title, emptyText) {
    var section = el('section','analysis-block');
    section.appendChild(el('h3','',title));
    if (!rows.length) section.appendChild(el('p','analysis-muted',emptyText));
    else {
      var list = el('div','analysis-rank-list');
      rows.forEach(function(row){
        var line=el('div','analysis-rank');
        line.appendChild(el('span','analysis-rank-num',String(row.n).padStart(2,'0')));
        var bar=el('span','analysis-bar-track');
        var fill=el('span','analysis-bar-fill');
        fill.style.width=(row.count?Math.max(4,row.count/Math.max(1,rows[0].count)*100):0)+'%';
        bar.appendChild(fill);line.appendChild(bar);
        line.appendChild(el('strong','analysis-rank-count',String(row.count)));
        list.appendChild(line);
      });
      section.appendChild(list);
    }
    parent.appendChild(section);
  }
  function render() {
    var name=select.value, game=data[name]; if(!game)return;
    out.innerHTML='';
    var meta=el('div','analysis-meta',game.draws.length+' '+t.draws+' · '+t.snapshot);
    out.appendChild(meta);
    var isTeams=game.draws.some(function(d){return d.teams;});
    var main=frequency(game.draws,isTeams?'teams':'main');
    var ranked=isTeams?Object.keys(main).map(function(n){return {n:n,count:main[n]};}).sort(function(a,b){return b.count-a.count||a.n.localeCompare(b.n);}):sortedCounts(main,game.range,game.range===10?0:1);
    var max=ranked[0].count;
    var hot=ranked.filter(function(r){return r.count===max&&r.count>0;}).slice(0,8);
    var cold=isTeams?ranked.slice().sort(function(a,b){return a.count-b.count||a.n.localeCompare(b.n);}).slice(0,8):ranked.filter(function(r){return r.count===0;}).slice(0,8);
    if (!cold.length && ranked.length) { var min=ranked[ranked.length-1].count; cold=ranked.filter(function(r){return r.count===min;}).slice(0,8); }
    var summary=el('div','analysis-summary');
    summary.appendChild(el('div','analysis-stat',t.sample+': '+game.draws.length));
    summary.appendChild(el('div','analysis-stat',(isTeams?(es?'Equipos más seleccionados':'Most selected teams'):t.hot)+': '+(hot.length?hot.map(function(r){return r.n;}).join(', '):'—')));
    summary.appendChild(el('div','analysis-stat',(isTeams?(es?'Equipos menos seleccionados':'Least selected teams'):t.cold)+': '+(cold.length?cold.map(function(r){return r.n;}).join(', '):'—')));
    out.appendChild(summary);
    var columns=el('div','analysis-columns');
    addList(columns,ranked.filter(function(r){return r.count>0;}).slice(0,12),isTeams?(es?'Frecuencia de equipos':'Team frequency'):t.frequency,t.noData);
    var pairs={};
    if(!isTeams) game.draws.forEach(function(d){
      var nums=(d.main||[]).slice().sort(function(a,b){return a-b;});
      for(var i=0;i<nums.length;i++)for(var j=i+1;j<nums.length;j++){
        var key=nums[i]+'-'+nums[j];pairs[key]=(pairs[key]||0)+1;
      }
    });
    var pairRows=Object.keys(pairs).map(function(k){return {n:k,count:pairs[k]};}).filter(function(r){return r.count>1;}).sort(function(a,b){return b.count-a.count||a.n.localeCompare(b.n);}).slice(0,10);
    if(!isTeams) addList(columns,pairRows,t.pairs,t.noRepeat);
    out.appendChild(columns);
    if (game.draws.some(function(d){return d.bonus!==undefined;})) {
      var bCounts={};game.draws.forEach(function(d){if(d.bonus!==undefined)bCounts[d.bonus]=(bCounts[d.bonus]||0)+1;});
      var bRows=Object.keys(bCounts).map(function(n){return {n:n,count:bCounts[n]};}).sort(function(a,b){return b.count-a.count||Number(a.n)-Number(b.n);});
      addList(out,bRows,t.bonus,t.noData);
    }
    if (game.draws.some(function(d){return d.doublePlay;})) {
      var dp=frequency(game.draws,'doublePlay');
      var dpRows=Object.keys(dp).map(function(n){return {n:n,count:dp[n]};}).sort(function(a,b){return b.count-a.count||Number(a.n)-Number(b.n);});
      addList(out,dpRows,t.doublePlayHot,t.noData);
    }
    var extras=game.draws.filter(function(d){return d.wild!==undefined||d.bull!==undefined||d.extra||d.powerPlay;});
    if(extras.length){
      var detail=el('section','analysis-block');
      detail.appendChild(el('h3','',t.allStar));
      extras.forEach(function(d){
        var parts=[d.date,d.drawTime,d.drawNo?'#'+d.drawNo:'',d.wild!==undefined?t.wild+': '+d.wild:'',d.bull!==undefined?t.bull+': '+d.bull:'',d.extra||'',d.powerPlay||''].filter(Boolean);
        detail.appendChild(el('p','analysis-detail',parts.join(' · ')));
      });
      out.appendChild(detail);
    }
    var note=el('p','analysis-disclaimer',t.disclaimer);out.appendChild(note);
  }
  Object.keys(data).forEach(function(name){var option=document.createElement('option');option.value=name;option.textContent=name;select.appendChild(option);});
  select.addEventListener('change',render);
  render();
})();