/* ENYN Plan vs Actual chart. Load it AFTER plan.js:
   <script src="script.js"></script><script src="plan.js"></script><script src="plan-chart.js"></script>
   Adds a "Progress vs plan" chart to the Annual plan page and a small card on the Main board. */
(function(){
'use strict';
const SCOPE={who:'team',lead:''};          // who='team' | 'me' | 'lead'
const day=v=>{ const d=new Date(v); d.setHours(0,0,0,0); return d.getTime(); };
const DAY=86400000;

function planYear(){ // plan runs July to June
  const n=new Date(), y=n.getMonth()>=6?n.getFullYear():n.getFullYear()-1;
  return [new Date(y,6,1).getTime(), new Date(y+1,5,30).getTime()];
}
function scoped(){
  const raw=(typeof RAW!=='undefined'&&RAW.plan_items)||[];
  let items=S.plan.items.filter(i=>i.rec==='once'&&i.end);
  if(SCOPE.who==='me'){ const m=myNamesSafe(); items=items.filter(i=>i.leads.some(n=>m.includes(n))); }
  if(SCOPE.who==='lead'&&SCOPE.lead) items=items.filter(i=>i.leads.includes(SCOPE.lead));
  const done={}; raw.forEach(r=>{ done[r.id]=r.completed_at?day(r.completed_at):null; });
  return items.map(i=>({end:day(i.end+'T00:00:00'),done:i.status==='done'?(done[i.id]||day(Date.now())):null}));
}
function myNamesSafe(){
  const em=((S.me&&S.me.email)||'').toLowerCase();
  return S.plan.people.filter(p=>p.email&&p.email.toLowerCase()===em).map(p=>p.name);
}
function series(items){
  const [a,b]=planYear(), today=day(Date.now()), pts=[];
  for(let t=a;t<=b;t+=7*DAY){
    pts.push({t,plan:items.filter(i=>i.end<=t).length,
      actual:t<=today?items.filter(i=>i.done!==null&&i.done<=t).length:null});
  }
  return {pts,a,b,today,total:items.length,
    shouldBe:items.filter(i=>i.end<=today).length,
    actual:items.filter(i=>i.done!==null).length};
}
function chartSvg(s,small){
  const W=small?420:760, H=small?170:280, L=34, R=10, T=12, B=26, iw=W-L-R, ih=H-T-B, max=Math.max(s.total,1);
  const x=t=>L+(t-s.a)/(s.b-s.a)*iw, y=v=>T+ih-(v/max)*ih;
  const line=k=>s.pts.filter(p=>p[k]!==null).map(p=>x(p.t).toFixed(1)+','+y(p[k]).toFixed(1)).join(' ');
  const mon=['Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar','Apr','May','Jun'];
  const y0=new Date(s.a).getFullYear();
  const ticks=mon.map((m,i)=>{ if(small&&i%3) return ''; const t=new Date(y0,6+i,1).getTime();
    return '<text x="'+x(t).toFixed(1)+'" y="'+(H-8)+'">'+m+'</text>'; }).join('');
  const grid=[0,.5,1].map(f=>{ const v=Math.round(max*f);
    return '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="var(--line)"/><text x="4" y="'+(y(v)+4)+'">'+v+'</text>'; }).join('');
  const tx=x(s.today).toFixed(1);
  return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Tasks done: plan '+s.shouldBe+', actual '+s.actual+' of '+s.total+'">'
    +grid+ticks
    +'<line x1="'+tx+'" x2="'+tx+'" y1="'+T+'" y2="'+(T+ih)+'" stroke="var(--muted)" stroke-dasharray="3 4"/><text x="'+(+tx+4)+'" y="'+(T+10)+'">Today</text>'
    +'<polyline points="'+line('plan')+'" fill="none" stroke="var(--blue)" stroke-width="2.5" stroke-dasharray="6 5"/>'
    +'<polyline points="'+line('actual')+'" fill="none" stroke="var(--green)" stroke-width="3" stroke-linejoin="round"/></svg>';
}
function stat(label,val,col){
  return h('div',{style:'flex:1;min-width:140px;border:1px solid var(--line);border-radius:12px;padding:10px 12px'},
    h('div',{class:'hint',text:label}),h('div',{style:'font-family:var(--head);font-size:26px;font-weight:700;color:'+col,text:String(val)}));
}
function chartPanel(small){
  const s=series(scoped()), behind=Math.max(0,s.shouldBe-s.actual);
  const legend=h('div',{class:'hint',style:'display:flex;gap:16px;flex-wrap:wrap'},
    h('span',{},h('b',{style:'color:var(--blue)',text:'- - - '}),'Plan (should be done)'),
    h('span',{},h('b',{style:'color:var(--green)',text:'\u2014 '}),'Actual (marked Done)'));
  const box=h('div',{}); box.innerHTML=chartSvg(s,small);
  const head=h('div',{class:'ph'},h('h3',{text:small?'Annual plan: are we on track?':'Team progress vs plan'}),
    behind?h('span',{class:'tag over',text:behind+' task'+(behind>1?'s':'')+' behind'}):h('span',{class:'tag done',text:'On track'}));
  const tools=[];
  if(!small){
    const mk=(k,l)=>h('button',{class:'btn small'+(SCOPE.who===k?' primary':''),onclick:()=>{ SCOPE.who=k; render(); }},l);
    const names=[...new Set(S.plan.items.flatMap(i=>i.leads))].sort();
    const sel=h('select',{'aria-label':'One lead',onchange:e=>{ SCOPE.lead=e.target.value; SCOPE.who=SCOPE.lead?'lead':'team'; render(); }},
      h('option',{value:'',text:'One lead…'}),...names.map(n=>h('option',{value:n,text:n}))); sel.value=SCOPE.lead;
    tools.push(h('div',{class:'filters'},mk('team','Whole team'),myNamesSafe().length?mk('me','Me'):null,sel));
  }
  return h('div',{class:'panel sec acc-teal'},head,...tools,
    h('div',{style:'display:flex;gap:10px;flex-wrap:wrap;margin:6px 0'},
      stat('Should be done by today',s.shouldBe+' of '+s.total,'var(--blue)'),
      stat('Actually done',s.actual,'var(--green)'),
      stat('Behind',behind,behind?'var(--red)':'var(--green)')),
    box,legend,
    small?h('button',{class:'btn small ghost',onclick:()=>go('plan')},'Open full plan'):null);
}
/* ---------- count plan tasks on the Main board and show them on My board ---------- */
function mainStats(view){
  const P=S.plan.items, T=S.tasks, today=iso(new Date()), wk=Date.now()-7*DAY;
  const raw=(typeof RAW!=='undefined'&&RAW.plan_items)||[];
  const total=T.length+P.length; if(!total) return;
  const sum=T.reduce((a,t)=>a+(t.status==='done'?100:(t.progress||0)),0)+P.reduce((a,i)=>a+(i.status==='done'?100:(i.progress||0)),0);
  const avg=Math.round(sum/total);
  const open=T.filter(t=>t.status!=='done').length+P.filter(i=>i.status!=='done').length;
  const over=(typeof isOver==='function'?T.filter(isOver).length:0)+P.filter(i=>i.rec==='once'&&i.status!=='done'&&i.end&&i.end<today).length;
  const doneWk=T.filter(t=>t.completedAt&&t.completedAt>=wk).length+raw.filter(r=>r.completed_at&&new Date(r.completed_at).getTime()>=wk).length;
  const b=view.querySelectorAll('.stats .stat b'); if(b.length<4) return;
  b[0].textContent=avg+'%'; const bar=view.querySelector('.stats .stat .bar i'); if(bar) bar.style.width=avg+'%';
  b[1].textContent=open;
  b[2].replaceChildren(...(over?[h('span',{class:'pulse-dot',style:'margin-right:8px'})]:[]),String(over));
  b[3].textContent=doneWk;
}
function mineBoard(view){
  const E=window.ENYN_PLAN, m=myNamesSafe(); if(!E||!m.length) return;
  const mine=S.plan.items.filter(i=>i.leads.some(n=>m.includes(n)));
  const cols=view.querySelectorAll('.cols .col'); if(cols.length<3) return;
  const map={not_started:0,in_progress:1,done:2};
  mine.forEach(it=>{ const col=cols[map[it.status]]; if(!col) return;
    const empty=col.querySelector('.empty'); if(empty) empty.remove();
    const n=col.querySelector('h3 span'); if(n) n.textContent=String((+n.textContent||0)+1);
    col.append(h('div',{class:'tcard',style:'cursor:default'},h('span',{class:'tag cnt',text:'Annual plan'}),E.planRow(it))); });
}
const _r=render;
render=function(){
  _r();
  if(S.stage!=='app'||S.planMissing) return;
  const view=$('#view'); if(!view) return;
  if(S.view==='plan'){ const hero=view.querySelector('.hero'); if(hero) hero.after(chartPanel(false)); }
  else if(S.view==='main'){ mainStats(view); const st=view.querySelector('.stats'); if(st) st.after(chartPanel(true)); }
  else if(S.view==='mine') mineBoard(view);
};
})();
