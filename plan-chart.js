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
  return items.map(i=>({title:i.sn+' '+i.title,end:day(i.end+'T00:00:00'),done:i.status==='done'?(done[i.id]||day(Date.now())):null}));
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
  const W=small?330:760, H=small?96:240, L=small?6:34, R=8, T=10, B=small?6:24, iw=W-L-R, ih=H-T-B, max=Math.max(s.total,1);
  const x=t=>L+(t-s.a)/(s.b-s.a)*iw, y=v=>T+ih-(v/max)*ih;
  const f=p=>x(p.t).toFixed(1);
  const past=s.pts.filter(p=>p.actual!==null);
  const area=past.length?'<polygon fill="var(--red)" opacity=".16" points="'
    +past.map(p=>f(p)+','+y(p.plan).toFixed(1)).join(' ')+' '
    +past.slice().reverse().map(p=>f(p)+','+y(p.actual).toFixed(1)).join(' ')+'"/>':'';
  const line=k=>s.pts.filter(p=>p[k]!==null).map(p=>f(p)+','+y(p[k]).toFixed(1)).join(' ');
  let axis='';
  if(!small){
    const mon=['Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar','Apr','May','Jun'], y0=new Date(s.a).getFullYear();
    axis=mon.map((m,i)=>'<text x="'+x(new Date(y0,6+i,1).getTime()).toFixed(1)+'" y="'+(H-7)+'">'+m+'</text>').join('')
      +[0,.5,1].map(q=>{ const v=Math.round(max*q); return '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="var(--line)"/><text x="4" y="'+(y(v)-3)+'">'+v+'</text>'; }).join('');
  } else axis='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+(T+ih)+'" y2="'+(T+ih)+'" stroke="var(--line)"/>';
  const tx=x(s.today).toFixed(1), last=past[past.length-1];
  return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto;display:block" role="img" aria-label="Tasks done: plan '+s.shouldBe+', actual '+s.actual+' of '+s.total+'">'
    +axis+area
    +'<line x1="'+tx+'" x2="'+tx+'" y1="'+T+'" y2="'+(T+ih)+'" stroke="var(--muted)" stroke-dasharray="3 4" opacity=".7"/>'
    +(small?'':'<text x="'+(+tx+4)+'" y="'+(T+8)+'">Today</text>')
    +'<polyline points="'+line('plan')+'" fill="none" stroke="var(--blue)" stroke-width="2.2" stroke-dasharray="5 4" stroke-linecap="round"/>'
    +'<polyline points="'+line('actual')+'" fill="none" stroke="var(--green)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
    +(last?'<circle cx="'+f(last)+'" cy="'+y(last.actual).toFixed(1)+'" r="4" fill="var(--green)"/>':'')+'</svg>';
}
function meter(label,pct,col){
  return h('div',{style:'margin-bottom:10px'},
    h('div',{style:'display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px'},h('span',{class:'hint',text:label}),h('b',{text:pct+'%',style:'color:'+col})),
    h('div',{class:'bar'},h('i',{style:'width:'+pct+'%;background:'+col})));
}
function stat(label,val,col){
  return h('div',{style:'flex:1;min-width:140px;border:1px solid var(--line);border-radius:12px;padding:10px 12px'},
    h('div',{class:'hint',text:label}),h('div',{style:'font-family:var(--head);font-size:26px;font-weight:700;color:'+col,text:String(val)}));
}
function chartPanel(small){
  const items=scoped(), s=series(items), behind=Math.max(0,s.shouldBe-s.actual);
  const badge=behind?h('span',{class:'tag over',text:behind+' behind'}):h('span',{class:'tag done',text:'On track'});
  const box=h('div',{}); box.innerHTML=chartSvg(s,small);
  if(small){
    const pc=v=>s.total?Math.round(v/s.total*100):0;
    const nxt=items.filter(i=>i.done===null&&i.end>=s.today).sort((a,b)=>a.end-b.end)[0];
    return h('div',{class:'panel sec acc-teal',style:'padding:14px 16px'},
      h('div',{class:'ph',style:'margin-bottom:8px'},h('h3',{text:'Annual plan: on track?',style:'font-size:16px;margin:0'}),badge,
        h('button',{class:'btn small ghost sp',onclick:()=>go('plan')},'Details \u203A')),
      h('div',{style:'display:grid;grid-template-columns:minmax(180px,1.2fr) minmax(160px,1fr);gap:18px;align-items:center'},
        box,
        h('div',{},meter('Plan by today ('+s.shouldBe+' of '+s.total+')',pc(s.shouldBe),'var(--blue)'),
          meter('Actually done ('+s.actual+')',pc(s.actual),'var(--green)'),
          nxt?h('div',{class:'hint',text:'Next due: '+nxt.title+' \u00B7 '+new Date(nxt.end).toLocaleDateString(undefined,{day:'numeric',month:'short'})}):null)));
  }
  const legend=h('div',{class:'hint',style:'display:flex;gap:16px;flex-wrap:wrap'},
    h('span',{},h('b',{style:'color:var(--blue)',text:'- - - '}),'Plan (should be done)'),
    h('span',{},h('b',{style:'color:var(--green)',text:'\u2014 '}),'Actual (marked Done)'),
    h('span',{},h('b',{style:'color:var(--red)',text:'\u25A0 '}),'Gap'));
  const mk=(k,l)=>h('button',{class:'btn small'+(SCOPE.who===k?' primary':''),onclick:()=>{ SCOPE.who=k; render(); }},l);
  const names=[...new Set(S.plan.items.flatMap(i=>i.leads))].sort();
  const sel=h('select',{'aria-label':'One lead',onchange:e=>{ SCOPE.lead=e.target.value; SCOPE.who=SCOPE.lead?'lead':'team'; render(); }},
    h('option',{value:'',text:'One lead\u2026'}),...names.map(n=>h('option',{value:n,text:n}))); sel.value=SCOPE.lead;
  return h('div',{class:'panel sec acc-teal'},
    h('div',{class:'ph'},h('h3',{text:'Team progress vs plan'}),badge),
    h('div',{class:'filters'},mk('team','Whole team'),myNamesSafe().length?mk('me','Me'):null,sel),
    h('div',{style:'display:flex;gap:10px;flex-wrap:wrap;margin:6px 0'},
      stat('Should be done by today',s.shouldBe+' of '+s.total,'var(--blue)'),
      stat('Actually done',s.actual,'var(--green)'),
      stat('Behind',behind,behind?'var(--red)':'var(--green)')),
    box,legend);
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
/* ---------- simple private catch-up slot inside a carry-over task (only for that task's lead) ---------- */
const SLOT_WEEKDAY=['19:00','20:00'], SLOT_SAT=['09:00','11:00'];   // Sunday is rest; one task a day
const toMin=t=>{ const [x,y]=t.split(':'); return +x*60+ +y; };
const slotFor=d=>{ const g=d.getDay(); return g===0?null:(g===6?SLOT_SAT:SLOT_WEEKDAY); };
const fmtD=d=>d.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
function startDay(){ const now=new Date(), d=new Date(now), s=slotFor(now); d.setHours(0,0,0,0);
  if(!s||now.getHours()*60+now.getMinutes()>=toMin(s[0])) d.setDate(d.getDate()+1); return d; }
function slotDays(n){ const out=[], d=startDay(); while(out.length<n){ if(slotFor(d)) out.push(new Date(d)); d.setDate(d.getDate()+1); } return out; }
const EFFORT={};            // optional hours per task by task number, e.g. {'1.2':8,'2.1':5}
const DEFAULT_H=4;          // hours a task needs when it is not listed above
const slotH=d=>{ const s=slotFor(d); return s?(toMin(s[1])-toMin(s[0]))/60:0; };
const hoursLeft=i=>Math.max(.5,(EFFORT[i.sn]||DEFAULT_H)*(1-(i.progress||0)/100));
function layout(q){        // fill whole slots, task after task
  const out={}, d=startDay(); let g=0;
  for(const t of q){ let need=hoursLeft(t); const o=out[t.id]={need:need,sessions:[]};
    while(need>1e-9&&g++<800){ if(slotFor(d)){ o.sessions.push(new Date(d)); need-=slotH(d); } d.setDate(d.getDate()+1); }
    o.finish=o.sessions[o.sessions.length-1]; }
  return out;
}
const mk=(tag,css,txt,...kids)=>{ const n=document.createElement(tag); if(css) n.style.cssText=css; if(txt!==null&&txt!==undefined&&txt!=='') n.textContent=txt; kids.forEach(k=>{ if(k) n.append(k); }); return n; };
function catchUpCard(it){
  const names=myNamesSafe(); if(!it.leads.some(n=>names.includes(n))) return null;
  const cur=iso(new Date(new Date().getFullYear(),new Date().getMonth(),1));
  const q=S.plan.items.filter(i=>i.rec==='once'&&i.status!=='done'&&i.end&&i.end<cur&&i.leads.some(n=>names.includes(n)))
    .sort((a,b)=>a.end.localeCompare(b.end)||String(a.sn).localeCompare(String(b.sn),undefined,{numeric:true}));
  const pos=q.findIndex(i=>i.id===it.id); if(pos<0) return null;
  const L=layout(q), me=L[it.id], last=L[q[q.length-1].id].finish;
  const totalH=q.reduce((a,t)=>a+hoursLeft(t),0), weekH=5*(toMin(SLOT_WEEKDAY[1])-toMin(SLOT_WEEKDAY[0]))/60+(toMin(SLOT_SAT[1])-toMin(SLOT_SAT[0]))/60;
  const weeks=Math.max(1,Math.ceil(totalH/weekH)), need=me.need.toFixed(1).replace('.0','');
  const tile=(label,val,col)=>mk('div','flex:1;min-width:110px;background:var(--gray-soft);border-radius:10px;padding:8px 12px',null,
    mk('div','font-size:12px;color:var(--muted)',label), mk('div','font-family:var(--head);font-size:19px;font-weight:700;color:'+col,val));
  const sessionRow=(d,i)=>{ const s=slotFor(d);
    return mk('div','display:flex;align-items:center;gap:12px;padding:7px 0;border-top:1px solid var(--line)',null,
      mk('div','width:44px;text-align:center;border-radius:10px;background:var(--blue-soft);padding:3px 0;flex:none',null,
        mk('div','font-size:11px;color:var(--blue);text-transform:uppercase;letter-spacing:.04em',d.toLocaleDateString('en-GB',{month:'short'})),
        mk('div','font-family:var(--head);font-size:18px;font-weight:700;line-height:1.1',String(d.getDate()))),
      mk('div','flex:1',null,mk('div','font-weight:600;font-size:14px',d.toLocaleDateString('en-GB',{weekday:'long'})),
        mk('div','font-size:13px;color:var(--muted)',s[0]+' \u2013 '+s[1])),
      mk('span','font-size:12px;font-weight:600;color:var(--muted)','Slot '+(i+1))); };
  const step=(n,t)=>mk('div','display:flex;gap:10px;align-items:flex-start;margin-top:7px',null,
    mk('span','flex:none;width:22px;height:22px;border-radius:50%;background:var(--c-teal);color:var(--icon-on);font-size:12px;font-weight:700;display:inline-flex;align-items:center;justify-content:center',String(n)),
    mk('span','font-size:14px;padding-top:1px',t));
  const icon=mk('span','flex:none;width:34px;height:34px;border-radius:10px;background:var(--c-teal);color:var(--icon-on);display:inline-flex;align-items:center;justify-content:center');
  icon.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const steps=[]; steps.push('Put the slots above in your calendar today.');
  if(!it.workPlan.trim()) steps.push('Write the work plan first (about 10 minutes).');
  steps.push('After each slot, post a progress update with the % done.','If you miss a slot, move it to the next Saturday morning.');
  const el=mk('div','border:1px solid var(--line);border-top:4px solid var(--c-teal);border-radius:14px;padding:14px 16px;margin:0 0 12px;background:var(--surface);box-shadow:var(--shadow)',null,
    mk('div','display:flex;align-items:center;gap:10px;margin-bottom:12px',null,icon,
      mk('div','flex:1',null,mk('div','font-family:var(--head);font-size:17px;font-weight:700','Get back on track'),mk('div','font-size:12.5px;color:var(--muted)','Your private catch-up plan')),
      mk('span','background:var(--blue-soft);color:var(--blue);border-radius:99px;padding:3px 12px;font-size:12.5px;font-weight:600','Task '+(pos+1)+' of '+q.length)),
    mk('div','display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px',null,tile('Time needed',need+' h','var(--blue)'),tile('Slots',String(me.sessions.length),'var(--c-teal)'),tile('Done by',fmtD(me.finish),'var(--green)')),
    mk('div','font-weight:600;font-size:13px;margin:4px 0 2px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em','Your sessions'),
    ...me.sessions.slice(0,4).map(sessionRow),
    me.sessions.length>4?mk('div','font-size:13px;color:var(--muted);padding:6px 0 0;border-top:1px solid var(--line)','and '+(me.sessions.length-4)+' more slot'+(me.sessions.length-4>1?'s':'')):null,
    mk('div','margin-top:10px;background:var(--blue-soft);border-radius:10px;padding:9px 12px;font-size:13.5px',null,
      mk('b','color:var(--navy)','To be on track: '),
      mk('span',null,'your '+q.length+' carry-over task'+(q.length>1?'s need':' needs')+' about '+Math.round(totalH)+' h. At '+weekH+' h a week that is about '+weeks+' week'+(weeks>1?'s':'')+', so everything is done by '+fmtD(last)+'.')),
    mk('div','margin-top:6px',null,...steps.map((t,i)=>step(i+1,t))),
    mk('div','font-size:12px;margin-top:10px;color:var(--muted)','Only you can see this. It is not part of the team chart.'));
  el.setAttribute('data-catchup','1');
  return el;
}
(function watch(){
  const run=()=>{ const body=document.getElementById('planBody'); if(!body||body.querySelector('[data-catchup]')) return;
    const head=body.querySelector('.dlg-head h3'), chips=body.querySelector('.chips'); if(!head||!chips) return;
    const it=S.plan.items.find(i=>(i.sn+'  '+i.title)===head.textContent); if(!it||it.status==='done') return;
    const card=catchUpCard(it); if(card) chips.after(card); };
  new MutationObserver(run).observe(document.body,{childList:true,subtree:true});
})();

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
