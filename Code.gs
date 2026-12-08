/**** ENYN Task Tracker automation (Google Apps Script) ****
 * Does 3 things, automatically:
 *  1. dailyJob        every morning: calendar invite 1 month before a task starts, "start today" notice,
 *                     "send your progress update" 15 days after start, and ONE monthly digest per person
 *                     (carry-over, this month, next month, missing work plan).
 *  2. processNewPosts every 10 min: emails the team when someone starts a task or posts a progress update
 *                     (To: the person, CC: the team, asking for feedback), and when someone comments.
 *  3. monthlyExport   on the 2nd of every month: COPIES finished items older than 2 months (done tasks, their
 *                     conversations and files, old minutes/finance...) to a Google Sheet + Drive folder.
 *                     Nothing is removed from the tracker. The annual plan table is NOT exported.
 * Secrets: the Supabase secret key lives ONLY in Script Properties (never in GitHub).
 */
const CFG = {
  APP_URL: 'https://eyerusalemaklilu.github.io/nile-youth-task-tracker/',
  SUPABASE_URL: 'https://sqnkqhujoyexzlanaafd.supabase.co',
  ARCHIVE_FOLDER: 'ENYN Monthly Archive',
  FIRST_NOTICE_DAYS: 30,          // calendar invite this many days before the start date
  PROGRESS_AFTER_DAYS: 15,        // ask for a progress update this many days after the start
  DRY_RUN: true,                  // true = only write to the log (View > Executions). Set false when happy.
  KEEP_MONTHS: 2,                 // export only items that are finished AND at least this many months old
  PURGE_FILES_AFTER_EXPORT: false // true = after copying a file to Drive, delete it from Supabase storage
};                                // and turn the attachment into a Drive link (frees storage)

/* ---------- Supabase helpers ---------- */
function key_() { const k = PropertiesService.getScriptProperties().getProperty('SUPABASE_SECRET_KEY'); if (!k) throw new Error('Add SUPABASE_SECRET_KEY in Project Settings > Script properties'); return k; }
function headers_(extra) {
  const k = key_(), h = { apikey: k, 'Content-Type': 'application/json' };
  if (k.indexOf('eyJ') === 0) h.Authorization = 'Bearer ' + k;
  for (const x in (extra || {})) h[x] = extra[x];
  return h;
}
function sb_(method, path, body, extra) {
  const res = UrlFetchApp.fetch(CFG.SUPABASE_URL + '/rest/v1/' + path, { method: method, headers: headers_(extra), payload: body ? JSON.stringify(body) : undefined, muteHttpExceptions: true });
  if (res.getResponseCode() >= 300) throw new Error(method + ' ' + path + ' -> ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 300));
  const t = res.getContentText(); return t ? JSON.parse(t) : null;
}
const get_ = p => sb_('GET', p);
function mark_(c, k) { c.sent[k] = 1; if (!CFG.DRY_RUN) { try { sb_('POST', 'plan_notifications?on_conflict=key', { key: k }, { Prefer: 'resolution=ignore-duplicates,return=minimal' }); } catch (e) { console.error(e); } } }

/* ---------- date helpers ---------- */
const TZ_ = () => Session.getScriptTimeZone();
const fmt_ = (d, f) => Utilities.formatDate(d, TZ_(), f);
const today_ = () => fmt_(new Date(), 'yyyy-MM-dd');
const dt_ = s => new Date(s + 'T00:00:00');
const days_ = (a, b) => Math.round((dt_(b) - dt_(a)) / 864e5);
const pad_ = n => (n < 10 ? '0' : '') + n;
function nextMonthStart_(ym) { const [y, m] = ym.split('-').map(Number); return m === 12 ? (y + 1) + '-01-01' : y + '-' + pad_(m + 1) + '-01'; }
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- shared context ---------- */
function ctx_() {
  const people = get_('plan_people?select=*'), items = get_('plan_items?select=*&order=sort'), profiles = get_('profiles?select=id,email,full_name,active');
  const emailOf = {}; people.forEach(p => { if (p.email) emailOf[p.name] = p.email.trim(); });
  const sent = {}; get_('plan_notifications?select=key').forEach(r => sent[r.key] = 1);
  return { people: people, items: items, profiles: profiles, emailOf: emailOf, sent: sent, team: profiles.filter(p => p.active && p.email).map(p => p.email) };
}
const leadEmails_ = (c, it) => it.leads.map(n => c.emailOf[n]).filter(Boolean);
const label_ = it => it.sn + ' ' + it.title + (it.timeframe ? ' (' + it.timeframe + ')' : '');
function mail_(to, subject, html, cc) {
  console.log((CFG.DRY_RUN ? '[DRY RUN] ' : '') + 'MAIL to ' + to + (cc ? ' cc ' + cc : '') + ' | ' + subject);
  if (CFG.DRY_RUN) return;
  GmailApp.sendEmail(to, subject, 'Open the tracker: ' + CFG.APP_URL, { htmlBody: html + '<p><a href="' + CFG.APP_URL + '">Open the task tracker</a></p>', cc: cc || '', name: 'ENYN Task Tracker' });
}
const list_ = (title, arr, hint) => arr && arr.length ? '<h3 style="margin:14px 0 4px">' + title + '</h3>' + (hint ? '<div style="color:#666;font-size:13px">' + hint + '</div>' : '') + '<ul>' + arr.map(i => '<li>' + esc_(label_(i)) + '</li>').join('') + '</ul>' : '';

/* ---------- 1. daily reminders ---------- */
function dailyJob() {
  const c = ctx_(), t = today_(), ym = t.slice(0, 7), cur = ym + '-01', nxt = nextMonthStart_(ym), nxtEnd = fmt_(new Date(dt_(nextMonthStart_(nxt.slice(0, 7))) - 864e5), 'yyyy-MM-dd');
  const per = {}, S = e => per[e] = per[e] || { coming: [], start: [], progress: [], carry: [], ongoing: [], thisMonth: [], nextMonth: [], noPlan: [] };
  const byEmail = {};
  c.items.forEach(it => {
    const emails = leadEmails_(c, it); emails.forEach(e => (byEmail[e] = byEmail[e] || []).push(it));
    if (it.status === 'done' || !it.start_date || !emails.length) return;
    const dStart = days_(t, it.start_date);
    // a) one month before: calendar invite (silent if the start date already passed)
    const k30 = 't30:' + it.id;
    if (!c.sent[k30]) {
      if (dStart >= 0 && dStart <= CFG.FIRST_NOTICE_DAYS) { invite_(it, emails); mark_(c, k30); emails.forEach(e => S(e).coming.push(it)); }
      else if (dStart < 0) mark_(c, k30);
    }
    // b) start day (up to 7 days late)
    const kS = 'start:' + it.id, since = -dStart;
    if (!c.sent[kS] && it.status === 'not_started' && since >= 0 && since <= 7) { emails.forEach(e => S(e).start.push(it)); mark_(c, kS); }
    // c) progress update 15 days after the start
    const ref = it.started_at ? it.started_at.slice(0, 10) : it.start_date, sp = days_(ref, t), kP = 'p15:' + it.id;
    if (!c.sent[kP] && sp >= CFG.PROGRESS_AFTER_DAYS && sp <= CFG.PROGRESS_AFTER_DAYS + 14) { emails.forEach(e => S(e).progress.push(it)); mark_(c, kP); }
  });
  // d) monthly digest, once per person per month
  Object.keys(byEmail).forEach(e => {
    const kD = 'digest:' + ym + ':' + e; if (c.sent[kD]) return;
    const mine = byEmail[e].filter(i => i.status !== 'done'), s = S(e);
    mine.forEach(i => {
      if (i.recurrence === 'once' && i.end_date && i.end_date < cur) s.carry.push(i);
      else if (i.recurrence === 'ongoing') s.ongoing.push(i);
      else if (i.recurrence === 'once' && i.start_date && i.start_date >= cur && i.start_date < nxt) s.thisMonth.push(i);
      else if (i.recurrence === 'once' && i.start_date && i.start_date >= nxt && i.start_date <= nxtEnd) s.nextMonth.push(i);
      if (i.recurrence === 'once' && !(i.work_plan || '').trim() && i.start_date && i.start_date < nxtEnd) s.noPlan.push(i);
    });
    s._digest = kD;
  });
  Object.keys(per).forEach(e => {
    const s = per[e], any = s.coming.length + s.start.length + s.progress.length + s.carry.length + s.ongoing.length + s.thisMonth.length + s.nextMonth.length + s.noPlan.length;
    if (!any) { if (s._digest) mark_(c, s._digest); return; }
    const html = '<p>Hello, this is your automatic reminder for the ENYN annual work plan.</p>'
      + list_('Start today', s.start, 'Open the tracker, press Start task and post your first update.')
      + list_('Send your progress update', s.progress, 'It has been about ' + CFG.PROGRESS_AFTER_DAYS + ' days since the start. Post a short update so the team can give feedback.')
      + list_('Carry-over: not finished yet', s.carry, 'These stay on the board until you mark them Done with a final progress update.')
      + list_('This month', s.thisMonth) + list_('Coming next month', s.nextMonth, 'Please add your work plan (how and when) before it starts.')
      + list_('Ongoing: post this month\'s update', s.ongoing) + list_('Work plan still missing', s.noPlan, 'Open the task and write your work plan.')
      + (s.coming.length ? '<p>You will also receive a Google Calendar invite for: ' + esc_(s.coming.map(label_).join('; ')) + '</p>' : '');
    mail_(e, 'ENYN annual plan: your tasks (' + t + ')', html);
    if (s._digest) mark_(c, s._digest);
  });
}
function invite_(it, emails) {
  console.log((CFG.DRY_RUN ? '[DRY RUN] ' : '') + 'CALENDAR invite ' + it.sn + ' -> ' + emails.join(','));
  if (CFG.DRY_RUN) return;
  const ev = CalendarApp.getDefaultCalendar().createAllDayEvent('ENYN ' + it.sn + ' starts: ' + it.title, dt_(it.start_date), {
    guests: emails.join(','), sendInvites: true,
    description: 'Planned start of this annual work plan task.\nPlease add your work plan in the tracker before it starts.\n' + CFG.APP_URL + '\n\nExpected outcome: ' + (it.outcomes || '') });
  ev.removeAllReminders(); ev.addEmailReminder(7 * 24 * 60); ev.addPopupReminder(24 * 60);
}

/* ---------- 2. team emails for starts, progress updates and comments ---------- */
function processNewPosts() {
  const c = ctx_(), emailOfId = {}, nameOfId = {};
  c.profiles.forEach(p => { emailOfId[p.id] = p.email; nameOfId[p.id] = p.full_name || p.email; });
  get_('plan_updates?notified_at=is.null&select=*&order=created_at').forEach(u => {
    const it = c.items.find(i => i.id === u.item_id), who = nameOfId[u.user_id] || 'A team member', to = emailOfId[u.user_id];
    try {
      if (it && to && u.kind !== 'note') {
        const cc = c.team.filter(e => e !== to).join(',');
        const verb = u.kind === 'started' ? 'started working on' : u.kind === 'done' ? 'completed' : 'shared a progress update on';
        const html = '<p><b>' + esc_(who) + '</b> ' + verb + ': <b>' + esc_(label_(it)) + '</b> (' + u.progress + '%)</p>'
          + (u.text ? '<p style="white-space:pre-wrap">' + esc_(u.text) + '</p>' : '') + (u.next_steps ? '<p><i>Next steps:</i> ' + esc_(u.next_steps) + '</p>' : '')
          + '<p>Team: if you have feedback, a suggestion or a supporting idea, please write it as a comment under this update in the tracker.</p>';
        mail_(to, (u.kind === 'started' ? 'Started: ' : u.kind === 'done' ? 'Completed: ' : 'Progress update: ') + it.sn + ' ' + it.title, html, cc);
      }
      if (!CFG.DRY_RUN) sb_('PATCH', 'plan_updates?id=eq.' + u.id, { notified_at: new Date().toISOString() }, { Prefer: 'return=minimal' });
    } catch (e) { console.error(e); }   // not marked, so it is retried in 10 minutes
  });
  get_('plan_comments?notified_at=is.null&select=*&order=created_at').forEach(cm => {
    const it = c.items.find(i => i.id === cm.item_id), up = get_('plan_updates?id=eq.' + cm.update_id + '&select=user_id');
    try {
      if (it) {
        const own = up[0] && emailOfId[up[0].user_id], from = emailOfId[cm.user_id];
        const to = [own].concat(leadEmails_(c, it)).filter((e, i, a) => e && e !== from && a.indexOf(e) === i);
        if (to.length) mail_(to.join(','), 'New feedback: ' + it.sn + ' ' + it.title, '<p><b>' + esc_(nameOfId[cm.user_id] || 'A team member') + '</b> commented on <b>' + esc_(label_(it)) + '</b>:</p><p style="white-space:pre-wrap">' + esc_(cm.text) + '</p>');
      }
      if (!CFG.DRY_RUN) sb_('PATCH', 'plan_comments?id=eq.' + cm.id, { notified_at: new Date().toISOString() }, { Prefer: 'return=minimal' });
    } catch (e) { console.error(e); }
  });
}

/* ---------- 3. monthly export: only FINISHED and OLD items, copy only, nothing is removed from the tracker ----------
 * Rule: an item is copied to the archive sheet only when it is "not kept" any more:
 *   - tasks and plan tasks: status Done for at least KEEP_MONTHS months, with all their conversations and files
 *   - minutes, meetings, finance, published media posts, weekly goals: dated at least KEEP_MONTHS months ago
 * Carry-over, in-progress and not-started tasks are never exported. The annual plan table is never exported.
 * Each copied record is remembered (ledger in plan_notifications) so it is exported only once. */
function monthlyExport() {
  const c = ctx_(), P = PropertiesService.getScriptProperties();
  const cd = new Date(); cd.setMonth(cd.getMonth() - CFG.KEEP_MONTHS);
  const cut = fmt_(cd, 'yyyy-MM-dd'), old = v => !!v && String(v).slice(0, 10) <= cut;
  const ledger = {}; getAll_('plan_notifications?select=key&key=like.exp:*').forEach(r => ledger[r.key] = 1);
  const fresh = (table, rows) => rows.filter(r => !ledger['exp:' + table + ':' + r.id]);
  const who = {}; c.profiles.forEach(p => who[p.id] = p.full_name || p.email);
  const D = v => v ? fmt_(new Date(v), 'yyyy-MM-dd HH:mm') : '';
  const tasksAll = getAll_('tasks?select=*'), tName = {}; tasksAll.forEach(t => tName[t.id] = t.title);
  const doneT = {}; tasksAll.filter(t => t.status === 'done' && old(t.completed_at)).forEach(t => doneT[t.id] = t);
  const pi = {}; c.items.forEach(i => pi[i.id] = i);
  const doneP = {}; c.items.filter(i => i.status === 'done' && old(i.completed_at)).forEach(i => doneP[i.id] = i);
  const pl = id => pi[id] ? pi[id].sn + ' ' + pi[id].title : '';
  const tUpd = getAll_('task_updates?select=*&order=created_at').filter(u => doneT[u.task_id]);
  const pUpd = getAll_('plan_updates?select=*&order=created_at').filter(u => doneP[u.item_id]);
  const pCom = getAll_('plan_comments?select=*&order=created_at').filter(u => doneP[u.item_id]);
  const minutes = getAll_('minutes?select=*&order=date').filter(r => old(r.date));
  const meetings = getAll_('meetings?select=*&order=date').filter(r => old(r.date));
  const finance = getAll_('finance_entries?select=*&order=entry_date').filter(r => old(r.entry_date));
  const media = getAll_('media_posts?select=*&order=post_date').filter(r => r.status === 'published' && old(r.post_date));
  const goals = getAll_('weekly_goals?select=*&order=week_start').filter(r => old(r.week_start));
  const ids = a => { const o = {}; a.forEach(r => o[r.id] = 1); return o; };
  const owners = { task: doneT, task_update: ids(tUpd), plan_update: ids(pUpd), minute: ids(minutes), meeting: ids(meetings), media_post: ids(media), transaction: ids(finance) };
  const atts = fresh('attachments', getAll_('attachments?select=*&order=created_at').filter(a => owners[a.owner_kind] && owners[a.owner_kind][a.owner_id]));
  const specs = [
    ['Tasks', 'tasks', ['Created', 'Title', 'Team', 'Owner', 'Priority', 'Progress %', 'Due', 'Completed'], fresh('tasks', Object.keys(doneT).map(k => doneT[k])), r => [D(r.created_at), r.title, r.team, who[r.owner_id] || '', r.priority, r.progress, r.due || '', D(r.completed_at)]],
    ['Task_Updates', 'task_updates', ['Date', 'Task', 'Posted by', 'Type', 'Text'], fresh('task_updates', tUpd), r => [D(r.created_at), tName[r.task_id] || '', who[r.user_id] || '', r.kind, r.kind === 'mention' ? 'Mention' : r.text]],
    ['Plan_Updates', 'plan_updates', ['Date', 'Plan task', 'Posted by', 'Type', 'Progress %', 'Update', 'Next steps'], fresh('plan_updates', pUpd), r => [D(r.created_at), pl(r.item_id), who[r.user_id] || '', r.kind, r.progress, r.text, r.next_steps]],
    ['Plan_Comments', 'plan_comments', ['Date', 'Plan task', 'Comment by', 'Comment'], fresh('plan_comments', pCom), r => [D(r.created_at), pl(r.item_id), who[r.user_id] || '', r.text]],
    ['Minutes', 'minutes', ['Date', 'Title', 'Attendees', 'Discussion', 'Decisions', 'Action items'], fresh('minutes', minutes), r => [r.date, r.title, r.attendees, r.summary, r.decisions, r.actions]],
    ['Meetings', 'meetings', ['Date', 'Time', 'Type', 'Title', 'Place', 'Led by', 'Agenda'], fresh('meetings', meetings), r => [r.date, r.time, r.kind, r.title, r.place, who[r.host_id] || '', r.agenda]],
    ['Finance', 'finance_entries', ['Date', 'Type', 'Category', 'Description', 'From/To', 'Amount'], fresh('finance_entries', finance), r => [r.entry_date, r.kind, r.category, r.description, r.party, r.amount]],
    ['Media_Posts', 'media_posts', ['Post date', 'Title', 'Platform', 'Status', 'Caption'], fresh('media_posts', media), r => [r.post_date, r.title, r.platform, r.status, r.caption]],
    ['Weekly_Goals', 'weekly_goals', ['Week start', 'Person', 'Goal', 'Done'], fresh('weekly_goals', goals), r => [r.week_start, who[r.user_id] || '', r.text, r.done ? 'Yes' : 'No']]
  ];
  const total = specs.reduce((n, s) => n + s[4].length, 0) + atts.length;
  if (!total) { console.log('Nothing is old and finished enough to export yet (rule: ' + CFG.KEEP_MONTHS + ' months).'); return; }
  const day = today_(), root = folder_(DriveApp.getRootFolder(), CFG.ARCHIVE_FOLDER), month = folder_(root, day.slice(0, 7)), files = folder_(month, 'files');
  const fileRows = [], doneKeys = [];
  atts.forEach(a => {
    let link = a.url || '', note = '', ok = true;
    if (a.path) {
      ok = false;
      try {
        const u = CFG.SUPABASE_URL + '/storage/v1/object/attachments/' + a.path.split('/').map(encodeURIComponent).join('/'), res = UrlFetchApp.fetch(u, { headers: headers_(), muteHttpExceptions: true });
        if (res.getResponseCode() === 200) {
          const f = files.createFile(res.getBlob().setName(D(a.created_at).slice(0, 10) + ' ' + a.name)); link = f.getUrl(); ok = true;
          if (CFG.PURGE_FILES_AFTER_EXPORT && f.getSize() === a.size) {   // OFF by default: nothing leaves the tracker
            UrlFetchApp.fetch(u, { method: 'delete', headers: headers_(), muteHttpExceptions: true });
            sb_('PATCH', 'attachments?id=eq.' + a.id, { path: '', url: link, size: 0, mime: 'link' }, { Prefer: 'return=minimal' }); note = 'moved to Drive';
          }
        } else note = 'download failed ' + res.getResponseCode() + ' (will retry next month)';
      } catch (e) { note = 'error ' + e.message + ' (will retry next month)'; }
    }
    if (ok) doneKeys.push('exp:attachments:' + a.id);
    fileRows.push([D(a.created_at), a.owner_kind, a.name, a.mime, Math.round((a.size || 0) / 1024), who[a.uploaded_by] || '', link, note]);
  });
  specs.push(['Files', 'attachments', ['Uploaded', 'Attached to', 'File name', 'Type', 'Size KB', 'Uploaded by', 'Drive / link', 'Note'], fileRows, r => r]);
  const ss = SpreadsheetApp.create('ENYN Archive ' + day); DriveApp.getFileById(ss.getId()).moveTo(month);
  const safe = v => (typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : (v == null ? '' : v);
  const summary = [['ENYN archive (copy only, nothing was removed from the tracker)', day], ['Rule', 'Done for at least ' + CFG.KEEP_MONTHS + ' months, or dated at least ' + CFG.KEEP_MONTHS + ' months ago'], ['Not included', 'Carry-over / open tasks and the annual work plan table']];
  specs.forEach(s => {
    const sh = ss.insertSheet(s[0]), rows = s[3].map(s[4]).map(r => r.map(safe));
    sh.getRange(1, 1, 1, s[2].length).setValues([s[2]]).setFontWeight('bold').setBackground('#e8f0fe'); sh.setFrozenRows(1);
    if (rows.length) sh.getRange(2, 1, rows.length, s[2].length).setValues(rows);
    summary.push([s[0] + ' rows', rows.length]);
    if (s[1] !== 'attachments') s[3].forEach(r => doneKeys.push('exp:' + s[1] + ':' + r.id));
  });
  const sm = ss.getSheets()[0]; sm.setName('Summary'); sm.getRange(1, 1, summary.length, 2).setValues(summary); sm.getRange(1, 1, 1, 2).setFontWeight('bold'); sm.autoResizeColumns(1, 2);
  for (let i = 0; i < doneKeys.length; i += 200) sb_('POST', 'plan_notifications?on_conflict=key', doneKeys.slice(i, i + 200).map(k => ({ key: k })), { Prefer: 'resolution=ignore-duplicates,return=minimal' });
  console.log('Exported ' + total + ' records -> ' + ss.getUrl());
  if (!CFG.DRY_RUN) GmailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'ENYN archive ready', 'Spreadsheet: ' + ss.getUrl() + '\nFiles folder: ' + files.getUrl());
}
function getAll_(path) { let out = [], off = 0; for (;;) { const p = get_(path + '&limit=1000&offset=' + off); out = out.concat(p); if (p.length < 1000) return out; off += 1000; } }
function folder_(parent, name) { const it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }

/* ---------- setup helpers (run once, by hand) ---------- */
function checkSetup() {
  const c = ctx_(), miss = c.people.filter(p => !p.email).map(p => p.name);
  console.log('Connected. Plan tasks: ' + c.items.length + ' | people: ' + c.people.length + ' | active members with email: ' + c.team.length);
  console.log(miss.length ? 'STILL MISSING EMAIL: ' + miss.join(', ') : 'All lead emails are filled in.');
}
function setupTriggers() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyJob').timeBased().everyDays(1).atHour(7).create();
  ScriptApp.newTrigger('processNewPosts').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('monthlyExport').timeBased().onMonthDay(2).atHour(3).create();
  console.log('Triggers created.');
}
