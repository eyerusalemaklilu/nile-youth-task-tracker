/* ENYN Annual Plan module. Load it AFTER script.js:  <script src="plan.js"></script>
   It adds: Annual plan page, main-board showcase, "My plan tasks", progress updates with
   feedback comments, admin delete tools. It reuses the helpers of script.js. */
(function(){
'use strict';
const PT=['plan_people','plan_items','plan_updates','plan_comments'];
PT.forEach(t=>{ if(!TABLES.includes(t)) TABLES.push(t); });
DEP.plan_items=['plan_updates','plan_comments','attachments'];
DEP.plan_updates=['plan_comments','attachments'];
ICONS.plan='<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9h16M9 9v11"/>';
NAV[0][1].splice(1,0,['plan','Annual plan','teal']);
S.plan={items:[],updates:[],comments:[],people:[]}; S.planFilter={label:'all',goal:'all',lead:'all',q:''}; S.planMissing=false;

/* ---------- data ---------- */
function planRebuild(){
  const rows=t=>RAW[t]||[], ms=v=>v?new Date(v).getTime():null;
  S.planMissing=PT.some(t=>TBL_ERR[t]);
  S.needUpdate=TABLES.filter(t=>!CORE.includes(t)&&!PT.includes(t)).some(t=>TBL_ERR[t]);
  S.plan={
    people:rows('plan_people').map(r=>({name:r.name,email:(r.email||'').trim()})).sort((a,b)=>a.name.localeCompare(b.name)),
    items:rows('plan_items').map(r=>({id:r.id,sn:r.sn,goalNo:r.goal_no,goal:r.goal,title:r.title,priority:r.priority,timeframe:r.timeframe||'',start:r.start_date||'',end:r.end_date||'',rec:r.recurrence||'once',leads:r.leads||[],outcomes:r.outcomes||'',targets:r.targets||'',resources:r.resources||'',status:r.status,progress:r.progress||0,startedAt:ms(r.started_at),workPlan:r.work_plan||'',sort:r.sort||0})).sort((a,b)=>a.sort-b.sort),
    updates:rows('plan_updates').map(r=>({id:r.id,itemId:r.item_id,by:r.user_id,kind:r.kind,progress:r.progress||0,text:r.text||'',next:r.next_steps||'',at:ms(r.created_at)})).sort((a,b)=>b.at-a.at),
    comments:rows('plan_comments').map(r=>({id:r.id,updateId:r.update_id,by:r.user_id,text:r.text,at:ms(r.created_at)})).sort((a,b)=>a.at-b.at)};
}
const _rebuild=rebuild; rebuild=function(){ _rebuild(); planRebuild(); };

/* ---------- who am I / labels ---------- */
const myEmail=()=>((S.me&&S.me.email)||'').toLowerCase();
const myNames=()=>S.plan.people.filter(p=>p.email&&p.email.toLowerCase()===myEmail()).map(p=>p.name);
const isMine=it=>it.leads.some(n=>myNames().includes(n));
const canEdit=it=>S.isAdmin||isMine(it);
const profileOf=name=>{ const p=S.plan.people.find(x=>x.name===name); if(!p||!p.email) return null; return Object.values(S.profiles).find(q=>(q.email||'').toLowerCase()===p.email.toLowerCase())||null; };
const leadChip=n=>{ const pr=profileOf(n); return h('span',{class:'chip'},pr?avatar(pr.id,20):null,n); };
const LBL={carry:['Carry-over','over'],progress:['In progress','progress'],notstarted:['Not started','cnt'],coming:['Coming month','todo'],planned:['Planned','cnt'],ongoing:['Ongoing','cnt'],done:['Done','done']};
const ORDER=['carry','progress','notstarted','coming','ongoing','planned','done'];
function bucket(it){
  if(it.status==='done') return 'done';
  const n=new Date(), cur=iso(new Date(n.getFullYear(),n.getMonth(),1)), nxt=iso(new Date(n.getFullYear(),n.getMonth()+1,1)), nxtEnd=iso(new Date(n.getFullYear(),n.getMonth()+2,0));
  if(it.rec==='once'&&it.end&&it.end<cur) return 'carry';
  if(it.status==='in_progress') return 'progress';
  if(it.rec==='opportunity') return 'ongoing';
  if(it.start&&it.start>=nxt&&it.start<=nxtEnd) return 'coming';
  if(it.start&&it.start>nxtEnd) return 'planned';
  return 'notstarted';
}
const curPlan=()=>S.plan.items.find(i=>i.id===planId);
let planId=null;

/* ---------- rows and panels ---------- */
function planRow(it){
  const b=bucket(it), [l,c]=LBL[b], pct=it.status==='done'?100:it.progress;
  return h('div',{class:'row clickable',onclick:()=>openPlan(it.id)},
    h('span',{class:'tag '+c,text:l,style:'min-width:96px;text-align:center'}),
    h('div',{class:'grow'},h('div',{class:'t',text:it.sn+'  '+it.title}),
      h('div',{class:'s',text:it.timeframe+(it.leads.length?' · '+it.leads.join(', '):' · No lead')+(it.status!=='done'&&!it.workPlan.trim()&&it.rec==='once'?' · work plan missing':'')})),
    h('div',{style:'width:70px'},h('div',{class:'bar'},h('i',{style:'width:'+pct+'%'}))));
}
function countsOf(items){ const c={}; items.forEach(i=>{ const b=bucket(i); c[b]=(c[b]||0)+1; }); return c; }
function annualPanel(compact){
  const F=S.planFilter, q=F.q.trim().toLowerCase();
  let items=S.plan.items.filter(i=>{ const b=bucket(i);
    if(compact) return !['done','planned'].includes(b);
    return (F.label==='all'||b===F.label)&&(F.goal==='all'||String(i.goalNo)===F.goal)&&(F.lead==='all'||i.leads.includes(F.lead))&&(!q||(i.sn+' '+i.title+' '+i.leads.join(' ')).toLowerCase().includes(q)); });
  const goals=[...new Set(items.map(i=>i.goalNo))].sort((a,b)=>a-b);
  const groups=goals.map(g=>{ const gi=items.filter(i=>i.goalNo===g).sort((a,b)=>ORDER.indexOf(bucket(a))-ORDER.indexOf(bucket(b))||a.sort-b.sort);
    return h('details',{class:'pl-goal',open:''},h('summary',{},h('b',{text:'Goal '+g+'. '+gi[0].goal}),h('span',{class:'hint',text:' ('+gi.length+')'})),gi.map(planRow)); });
  return h('div',{class:'panel sec acc-teal'},
    h('div',{class:'ph'},h('h3',{text:compact?'Annual plan 2026/27: what needs attention':'Annual plan 2026/27'}),compact?h('button',{class:'btn small ghost sp',onclick:()=>go('plan')},'Open full plan'):null),
    compact?statChips(false):null,
    groups.length?groups:h('p',{class:'empty',text:S.plan.items.length?'Nothing to show.':'The annual plan is empty. Run plan-setup.sql in Supabase.'}));
}
function statChips(clickable){
  const c=countsOf(S.plan.items), F=S.planFilter;
  return h('div',{class:'pl-chips'},...ORDER.map(k=>h(clickable?'button':'span',{class:'tag '+LBL[k][1]+(clickable?' pl-click':'')+(clickable&&F.label===k?' pl-on':''),onclick:clickable?()=>{ F.label=F.label===k?'all':k; render(); }:null,text:LBL[k][0]+': '+(c[k]||0)})));
}
function myPlanPanel(){
  if(S.planMissing||!myNames().length) return null;
  const mine=S.plan.items.filter(isMine).filter(i=>i.status!=='done'&&['carry','progress','notstarted','coming','ongoing'].includes(bucket(i))).sort((a,b)=>ORDER.indexOf(bucket(a))-ORDER.indexOf(bucket(b)));
  const need=mine.filter(i=>!i.workPlan.trim()&&i.rec==='once');
  return h('div',{class:'panel sec acc-orange'},h('div',{class:'ph'},h('h3',{text:'My annual plan tasks'}),h('button',{class:'btn small ghost sp',onclick:()=>go('plan')},'Open annual plan')),
    need.length?h('div',{class:'banner',text:'Please add your work plan for '+need.length+' task'+(need.length>1?'s':'')+'. Open the task and write how and when you will do it.'}):null,
    mine.length?mine.map(planRow):h('p',{class:'empty',text:'No plan tasks need your attention right now.'}));
}

/* ---------- Annual plan page ---------- */
function planView(view){
  const F=S.planFilter;
  view.append(h('div',{class:'hero acc-teal'},h('div',{},h('h2',{text:'Annual plan 2026/27'}),h('p',{text:'Every task of the work plan, who leads it and where it stands. Carry-over tasks stay here until they are marked Done with a final progress update.'})),
    h('div',{class:'sp'},S.isAdmin&&!S.planMissing?h('button',{class:'btn primary',onclick:()=>planItemForm()},'+ Add task'):null)));
  if(S.planMissing){ view.append(h('div',{class:'banner',text:'The annual plan tables are not in the database yet. In Supabase open SQL Editor, paste plan-setup.sql and press Run, then refresh this page.'})); return; }
  view.append(statChips(true));
  const q=h('input',{type:'text',placeholder:'Search the plan…','aria-label':'Search the plan',value:F.q});
  let t=null; q.addEventListener('input',()=>{ F.q=q.value; clearTimeout(t); t=setTimeout(()=>{ render(); const n=$('#view input[aria-label="Search the plan"]'); if(n){ n.focus(); n.setSelectionRange(n.value.length,n.value.length); } },250); });
  const goalNos=[...new Set(S.plan.items.map(i=>i.goalNo))].sort((a,b)=>a-b);
  const gs=h('select',{'aria-label':'Goal',onchange:e=>{F.goal=e.target.value;render();}},h('option',{value:'all',text:'All goals'}),...goalNos.map(g=>h('option',{value:String(g),text:'Goal '+g}))); gs.value=F.goal;
  const names=[...new Set(S.plan.items.flatMap(i=>i.leads))].sort();
  const ls=h('select',{'aria-label':'Lead',onchange:e=>{F.lead=e.target.value;render();}},h('option',{value:'all',text:'All leads'}),...names.map(n=>h('option',{value:n,text:n}))); ls.value=F.lead;
  view.append(h('div',{class:'filters'},q,gs,ls),annualPanel(false));
  if(S.isAdmin) view.append(peoplePanel());
}
function peoplePanel(){
  const rows=S.plan.people.map(p=>{ const em=h('input',{type:'text',value:p.email,placeholder:'name@gmail.com',inputmode:'email','aria-label':'Email of '+p.name}); const pr=profileOf(p.name);
    return h('div',{class:'row'},h('div',{class:'grow'},h('div',{class:'t',text:p.name}),h('div',{class:'s',text:pr?'Has a tracker account ('+pn(pr.id)+')':(p.email?'No tracker account with this email yet':'No email yet')})),
      h('div',{style:'flex:1;min-width:200px'},em),
      h('button',{class:'btn small',onclick:async()=>{ try{ await dbw(sb.from('plan_people').upsert({name:p.name,email:em.value.trim()},{onConflict:'name'})); await reload(); toast('Saved'); }catch(e){ toast(writeErr(e)); } }},'Save'),
      confirmDel(()=>delRow('plan_people',p.name))); });
  const nn=h('input',{type:'text',placeholder:'Full name (as written in the plan)'}), ne=h('input',{type:'text',placeholder:'Email'});
  return h('div',{class:'panel sec acc-amber',style:'margin-top:16px'},h('div',{class:'ph'},h('h3',{text:'Lead emails'})),
    h('p',{class:'hint',text:'Reminders and calendar invites go to these emails. For a person to see and update their tasks here, the email must be the one they signed up to the tracker with.'}),
    rows,h('div',{class:'gadd'},nn,ne,h('button',{class:'btn small primary',onclick:async()=>{ if(!nn.value.trim()) return; try{ await dbw(sb.from('plan_people').upsert({name:nn.value.trim(),email:ne.value.trim()},{onConflict:'name'})); await reload(); toast('Added'); }catch(e){ toast(writeErr(e)); } }},'Add person')));
}

/* ---------- task dialog ---------- */
const KIND={started:['Started','todo'],progress:['Progress update','progress'],done:['Completed','done'],note:['Note','cnt']};
function openPlan(id){
  planId=id; let dlg=$('#dPlan');
  if(!dlg){ dlg=h('dialog',{id:'dPlan'},h('div',{class:'dlg-in'},h('div',{id:'planBody'}),h('div',{id:'planCompose',class:'compose'})));
    dlg.addEventListener('click',e=>{ if(e.target===dlg) dlg.close(); }); dlg.addEventListener('close',()=>{ planId=null; }); document.body.append(dlg); }
  buildCompose(); paintPlan(); if(!dlg.open) dlg.showModal();
}
async function purgeAtts(kind,id){ for(const a of attsFor(kind,id)){ if(a.path){ try{ await sb.storage.from('attachments').remove([a.path]); }catch(e){} } await dbw(sb.from('attachments').delete().eq('id',a.id)); } }
function updCard(u,it){
  const cs=S.plan.comments.filter(c=>c.updateId===u.id);
  const inp=h('input',{type:'text',placeholder:'Add feedback or a supporting idea…','data-u':u.id,'aria-label':'Comment'});
  const send=async()=>{ const v=inp.value.trim(); if(!v) return; inp.value=''; try{ await dbw(sb.from('plan_comments').insert({update_id:u.id,item_id:it.id,user_id:myId(),text:v})); await reload(); toast('Comment posted'); }catch(e){ toast(writeErr(e)); } };
  inp.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); send(); } });
  const k=KIND[u.kind]||KIND.note;
  return h('div',{class:'pl-upd'},
    h('div',{class:'rowline'},h('span',{class:'tag '+k[1],text:k[0]}),h('b',{text:nm(u.by)}),h('span',{class:'hint',text:ago(u.at)+(u.kind==='progress'?' · '+u.progress+'%':'')}),
      (S.isAdmin||u.by===myId())?confirmDel(async()=>{ await purgeAtts('plan_update',u.id); await delRow('plan_updates',u.id); }):null),
    u.text?h('p',{style:'white-space:pre-wrap;margin:6px 0 0',text:u.text}):null,
    u.next?h('p',{class:'hint',style:'white-space:pre-wrap;margin:4px 0 0',text:'Next steps: '+u.next}):null,
    attList('plan_update',u.id),
    ...cs.map(c=>h('div',{class:'pl-cmt'},h('b',{text:nm(c.by)}),' ',h('span',{class:'hint',text:ago(c.at)}),h('div',{style:'white-space:pre-wrap',text:c.text}),(S.isAdmin||c.by===myId())?confirmDel(()=>delRow('plan_comments',c.id)):null)),
    S.canWrite?h('div',{class:'gadd'},inp,h('button',{class:'btn small',onclick:send},'Comment')):null);
}
function paintPlan(){
  const it=curPlan(), body=$('#planBody'), dlg=$('#dPlan'); if(!body) return;
  if(!it){ if(dlg&&dlg.open) dlg.close(); return; }
  const keep={}; body.querySelectorAll('input[data-u]').forEach(i=>{ if(i.value) keep[i.dataset.u]=i.value; });
  const b=bucket(it), [l,c]=LBL[b], ups=S.plan.updates.filter(u=>u.itemId===it.id);
  const sec=(t,v)=>v?h('div',{class:'field'},h('label',{text:t}),h('div',{style:'white-space:pre-wrap',text:v})):null;
  rc(body,
    h('div',{class:'dlg-head'},h('h3',{text:it.sn+'  '+it.title}),h('button',{class:'x-close','aria-label':'Close',onclick:()=>dlg.close()},'×')),
    h('div',{class:'meta'},h('span',{class:'tag '+c,text:l}),h('span',{class:'prio p-'+(it.priority==='High'?'high':it.priority==='Low'?'low':'med'),text:it.priority+' priority'}),h('span',{text:it.timeframe}),h('span',{text:it.progress+'% done'})),
    h('div',{class:'hint',text:'Goal '+it.goalNo+'. '+it.goal}),
    h('div',{class:'chips',style:'margin:8px 0 12px'},it.leads.length?it.leads.map(leadChip):h('span',{class:'hint',text:'No lead assigned'})),
    sec('Expected outcome',it.outcomes),sec('Annual target',it.targets),sec('Resources',it.resources),
    h('div',{class:'field'},h('label',{text:'Work plan (written by the lead)'}),it.workPlan.trim()?h('div',{style:'white-space:pre-wrap',text:it.workPlan}):h('div',{class:'hint',text:'No work plan yet.'})),
    S.isAdmin?h('div',{class:'actions',style:'justify-content:flex-start;margin:0 0 8px'},h('button',{class:'btn small',onclick:()=>{ dlg.close(); planItemForm(it); }},'Edit task'),confirmDel(async()=>{ for(const u of ups) await purgeAtts('plan_update',u.id); await delRow('plan_items',it.id); planId=null; dlg.close(); },'Delete task')):null,
    h('h3',{style:'font-size:16px;margin:8px 0',text:'Progress updates and feedback'}),
    ups.length?ups.map(u=>updCard(u,it)):h('p',{class:'empty',text:'No updates yet.'}));
  body.querySelectorAll('input[data-u]').forEach(i=>{ if(keep[i.dataset.u]) i.value=keep[i.dataset.u]; });
}
async function planPost(it,kind,text,next,progress,pick){
  if(kind==='progress'&&it.status==='not_started') kind='started';
  const now=new Date().toISOString(), patch={updated_at:now};
  if(kind==='started'){ patch.status='in_progress'; patch.started_at=it.startedAt?new Date(it.startedAt).toISOString():now; patch.progress=Math.max(progress,5); }
  if(kind==='progress'){ patch.progress=progress; }
  if(kind==='done'){ patch.status='done'; patch.progress=100; patch.completed_at=now; if(!it.startedAt) patch.started_at=now; }
  const row=await dbw(sb.from('plan_updates').insert({item_id:it.id,user_id:myId(),kind,progress:patch.progress??it.progress,text,next_steps:next||''}).select('id').single());
  await dbw(sb.from('plan_items').update(patch).eq('id',it.id));
  if(pick) await safeUpload(pick,row.id);
}
function buildCompose(){
  const it=curPlan(), box=$('#planCompose'); if(!box) return;
  if(!it||!canEdit(it)){ box.hidden=true; box.replaceChildren(); return; } box.hidden=false;
  const wp=h('textarea',{rows:4,placeholder:'How and when will you do this task? Key steps, dates, who helps you.'}); wp.value=it.workPlan;
  const text=h('textarea',{rows:3,placeholder:'What did you do? What is blocking you? Where do you need support?'});
  const next=h('textarea',{rows:2,placeholder:'Next steps (optional)'});
  const slider=h('input',{type:'range',min:0,max:95,step:5,value:Math.min(95,it.progress)}), pv=h('b',{text:Math.min(95,it.progress)+'%'});
  slider.addEventListener('input',()=>{ pv.textContent=slider.value+'%'; });
  const pick=attPicker('plan_update',null);
  const run=async(btn,fn)=>{ btn.disabled=true; try{ await fn(); await reload(); buildCompose(); }catch(e){ toast(writeErr(e)); btn.disabled=false; } };
  const saveWp=h('button',{class:'btn small',onclick:()=>run(saveWp,async()=>{ await dbw(sb.from('plan_items').update({work_plan:wp.value.trim(),work_plan_by:myId(),work_plan_at:new Date().toISOString()}).eq('id',it.id)); toast('Work plan saved'); })},'Save work plan');
  const start=h('button',{class:'btn green',onclick:()=>run(start,async()=>{ await planPost(it,'started',text.value.trim()||'Started working on this task.',next.value.trim(),Number(slider.value),pick); toast(it.workPlan.trim()?'Started. The team will be emailed to give feedback.':'Started. Tip: add your work plan too.'); })},'Start task');
  const post=h('button',{class:'btn primary',onclick:()=>{ if(!text.value.trim()){ toast('Write your progress update first.'); return; } run(post,async()=>{ await planPost(it,'progress',text.value.trim(),next.value.trim(),Number(slider.value),pick); toast('Update posted. The team will be emailed to comment.'); }); }},'Post progress update');
  const done=h('button',{class:'btn green',onclick:()=>{ if(!text.value.trim()){ toast('Write your final progress update before marking Done.'); return; } run(done,async()=>{ await planPost(it,'done',text.value.trim(),next.value.trim(),100,pick); toast('Marked as done'); }); }},'Mark as done');
  const reopen=h('button',{class:'btn',onclick:()=>run(reopen,async()=>{ await dbw(sb.from('plan_updates').insert({item_id:it.id,user_id:myId(),kind:'note',progress:it.progress,text:'Reopened'})); await dbw(sb.from('plan_items').update({status:'in_progress',completed_at:null,updated_at:new Date().toISOString()}).eq('id',it.id)); })},'Reopen');
  rc(box,
    h('details',{},h('summary',{class:'hint',style:'cursor:pointer',text:it.workPlan.trim()?'Edit my work plan':'Add my work plan (please do this first)'}),h('div',{style:'margin-top:8px'},wp,h('div',{class:'actions',style:'margin-top:8px'},saveWp))),
    it.status==='done'?h('div',{class:'actions',style:'justify-content:flex-start'},h('span',{class:'hint',text:'This task is done.'}),reopen):[
    h('div',{class:'field',style:'margin-top:12px'},h('label',{text:'Progress update'}),text),
    h('div',{class:'field'},h('label',{text:'Next steps'}),next),
    h('div',{class:'field'},h('label',{},'Progress ',pv),slider),
    h('div',{class:'field'},h('label',{text:'Files and photos'}),pick.el),
    h('div',{class:'actions'},it.status==='not_started'?start:null,post,done)]);
}

/* ---------- admin: add / edit a plan task ---------- */
function planItemForm(it){
  const ex=!!it, goals=[...new Map(S.plan.items.map(i=>[i.goalNo,i.goal])).entries()].sort((a,b)=>a[0]-b[0]);
  const sn=h('input',{type:'text',value:ex?it.sn:'',placeholder:'e.g. 3.8'});
  const goal=h('select',{},...goals.map(([n,g])=>h('option',{value:String(n),text:'Goal '+n+'. '+trunc(g,60)}))); goal.value=ex?String(it.goalNo):String(goals.length?goals[0][0]:1);
  const title=h('textarea',{rows:2}); title.value=ex?it.title:'';
  const prio=h('select',{},...['High','Medium','Low'].map(p=>h('option',{value:p,text:p}))); prio.value=ex?it.priority:'Medium';
  const tf=h('input',{type:'text',value:ex?it.timeframe:'',placeholder:'e.g. Oct 2026 or Monthly (Ongoing)'});
  const st=h('input',{type:'date',value:ex?it.start:''}), en=h('input',{type:'date',value:ex?it.end:''});
  const rec=h('select',{},h('option',{value:'once',text:'One-time (has an end date)'}),h('option',{value:'ongoing',text:'Ongoing (monthly check-in)'}),h('option',{value:'opportunity',text:'As opportunities arise (no reminders)'})); rec.value=ex?it.rec:'once';
  const boxes=S.plan.people.map(p=>h('label',{class:'chk',style:'margin-right:12px'},h('input',{type:'checkbox',value:p.name,checked:ex&&it.leads.includes(p.name)?'':null}),p.name));
  const out=h('textarea',{rows:2}); out.value=ex?it.outcomes:''; const tg=h('textarea',{rows:2}); tg.value=ex?it.targets:''; const rs=h('input',{type:'text',value:ex?it.resources:''});
  openForm(ex?'Edit plan task':'New plan task',[h('div',{class:'two'},field('S/N',sn),field('Priority',prio)),field('Goal',goal),field('Task',title),field('Timeframe (as shown)',tf),
    h('div',{class:'two'},field('Starts',st,'Reminders count from this date.'),field('Ends',en,'After this month the task becomes Carry-over until Done.')),field('Type',rec),
    field('Lead(s)',h('div',{},boxes),'Add people first in Lead emails if someone is missing.'),field('Expected outcome',out),field('Annual target',tg),field('Resources',rs)],async()=>{
    if(!sn.value.trim()||!title.value.trim()){ toast('Add the S/N and the task.'); return false; }
    const gno=Number(goal.value), parts=sn.value.trim().split('.');
    const data={sn:sn.value.trim(),goal_no:gno,goal:(goals.find(g=>g[0]===gno)||[0,''])[1],title:title.value.trim(),priority:prio.value,timeframe:tf.value.trim(),start_date:st.value||null,end_date:en.value||null,recurrence:rec.value,
      leads:boxes.map(b=>b.querySelector('input')).filter(i=>i.checked).map(i=>i.value),outcomes:out.value.trim(),targets:tg.value.trim(),resources:rs.value.trim(),sort:(Number(parts[0])||0)*100+(Number(parts[1])||0),updated_at:new Date().toISOString()};
    if(ex) await dbw(sb.from('plan_items').update(data).eq('id',it.id)); else await dbw(sb.from('plan_items').insert(data));
    toast('Saved'); reload();
  },ex?'Save changes':'Add task');
}

/* ---------- admin: clean up test data ---------- */
const CLEAN=[['task_updates','Task conversations (updates and comments)'],['plan_comments','Annual plan feedback comments'],['plan_updates','Annual plan progress updates'],['attachments','All uploaded files and links (frees storage)'],['media_confirmations','Media confirmations'],['meeting_rsvps','Meeting replies'],['weekly_goals','Weekly goals'],['tasks','All tasks (with their conversations)'],['minutes','Meeting minutes'],['meetings','Meetings, events and trainings'],['media_posts','Media posts'],['area_posts','Work-area posts'],['training_docs','Training documents'],['finance_entries','Finance entries'],['finance_budgets','Finance budgets']];
const countOf=t=>({task_updates:()=>S.tasks.reduce((a,x)=>a+x.updates.length,0),plan_comments:()=>S.plan.comments.length,plan_updates:()=>S.plan.updates.length,attachments:()=>S.attachments.length,media_confirmations:()=>S.confirms.length,meeting_rsvps:()=>S.rsvps.length,weekly_goals:()=>S.goals.length,tasks:()=>S.tasks.length,minutes:()=>S.minutes.length,meetings:()=>S.meetings.length,media_posts:()=>S.posts.length,area_posts:()=>S.areaPosts.length,training_docs:()=>S.trainDocs.length,finance_entries:()=>S.fin.length,finance_budgets:()=>S.budgets.length}[t]());
function cleanupPanel(){
  const picks=CLEAN.map(([t,l])=>({t,box:h('input',{type:'checkbox'}),l}));
  const word=h('input',{type:'text',placeholder:'Type DELETE to confirm',style:'max-width:220px'}), go_=h('button',{class:'btn danger',disabled:''},'Delete selected');
  const check=()=>{ go_.disabled=!(word.value==='DELETE'&&picks.some(p=>p.box.checked)); };
  word.addEventListener('input',check); picks.forEach(p=>p.box.addEventListener('change',check));
  go_.addEventListener('click',async()=>{
    const sel=picks.filter(p=>p.box.checked).map(p=>p.t); go_.disabled=true;
    try{
      if(sel.includes('attachments')){ const paths=S.attachments.filter(a=>a.path).map(a=>a.path); for(let i=0;i<paths.length;i+=100) await sb.storage.from('attachments').remove(paths.slice(i,i+100)); }
      for(const t of sel) await dbw(sb.from(t).delete().not('id','is',null));
      await reload(TABLES); toast('Deleted'); render();
    }catch(e){ toast(writeErr(e)); go_.disabled=false; }
  });
  return h('div',{class:'panel sec acc-red',style:'margin-top:16px'},h('div',{class:'ph'},h('h3',{text:'Delete test data'})),
    h('p',{class:'hint',text:'Permanent. Tick what to delete. The annual plan itself, people, profiles and settings are never touched here. To delete one conversation, open the task and press Delete beside it.'}),
    picks.map(p=>h('label',{class:'ck'},p.box,h('span',{text:p.l+' ('+countOf(p.t)+')'}))),
    h('div',{class:'rowline',style:'margin-top:10px'},word,go_));
}

/* ---------- hooks into script.js ---------- */
const _render=render;
render=function(){
  _render();
  if(S.stage!=='app') return;
  const view=$('#view');
  if(S.view==='plan'){ view.replaceChildren(); planView(view); }
  else if(S.view==='main'&&!S.planMissing){ const st=view.querySelector('.stats'); if(st){ const n=[myPlanPanel(),annualPanel(true)].filter(Boolean); st.after(...n); } }
  else if(S.view==='admin') view.append(cleanupPanel());
  if(planId){ paintPlan(); }
};
const _pt=paintTask;
paintTask=function(){
  _pt(); if(!S.isAdmin) return; const t=curTask(); if(!t) return;
  const tl=[...(t.updates||[])].sort((a,b)=>b.at-a.at);
  document.querySelectorAll('#tdBody .tl .it').forEach((el,i)=>{ const u=tl[i]; if(u) el.append(confirmDel(()=>delRow('task_updates',u.id))); });
};

const css=document.createElement('style');
css.textContent='.pl-goal{margin-bottom:10px}.pl-goal>summary{cursor:pointer;padding:8px 0;list-style:none;border-bottom:1px solid var(--line)}.pl-goal>summary::-webkit-details-marker{display:none}'
+'.pl-chips{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 12px}.pl-click{border:0;cursor:pointer;font:inherit;font-size:12px;font-weight:600}.pl-click.pl-on{outline:2px solid var(--blue)}'
+'.pl-upd{border:1px solid var(--line);border-left:5px solid var(--c-teal);border-radius:12px;padding:10px 12px;margin-bottom:10px;background:var(--surface)}'
+'.pl-cmt{margin:8px 0 0 10px;padding-left:10px;border-left:2px solid var(--line);font-size:14px}'
+'dialog#dPlan{width:min(760px,calc(100vw - 20px))}';
document.head.append(css);
window.ENYN_PLAN={planRow,openPlan,bucket};
})();
