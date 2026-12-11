// UI: renders the screens and handles taps. Data rules live in logic.js, saving/sync in store.js.
import * as L from './logic.js';
import { state, save, sync, doLogin, logout, setStatusFn, newId, mergeDb, fromLegacy } from './store.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const db = () => state.db;
const NAV = [['pat', '👶', 'Patients'], ['rem', '🔔', 'Reminders'], ['send', '📣', 'Send'], ['set', '⚙️', 'Settings']];
const TITLE = { pat: 'Patients', rem: 'Reminders', send: 'Send a message', set: 'Settings' };
const SYNC = { synced: '● Synced', syncing: '↻ Syncing…', offline: '○ Offline – saved on phone', error: '⚠ Sync problem', saved: '● Saved on phone', auth: '' };

let view = 'pat', q = '', filter = 'all', aud = 'all', sendMsg = '', open = new Set(), editId = null, editDone = {}, tt;

/* ---------- small helpers ---------- */
function toast(m, bad) {
  const t = $('#toast'); t.textContent = m; t.className = 'toast on' + (bad ? ' bad' : '');
  clearTimeout(tt); tt = setTimeout(() => (t.className = 'toast'), 2600);
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const isSent = (r) => !!(r.p.sent && r.p.sent[r.id]);
function dueMap() {
  const m = {};
  for (const r of L.reminders(db())) if (r.dds <= 0 && !isSent(r)) m[r.p.id] = (m[r.p.id] || 0) + 1;
  return m;
}
const findByRid = (rid) => { const i = rid.indexOf(':'); return { p: db().patients.find((x) => x.id === rid.slice(0, i)), sfx: rid.slice(i + 1) }; };
const touch = (p) => { p.u = Date.now(); save(); };

/* ---------- patients ---------- */
function card(p, due) {
  const g = p.gender === 'Male' ? 'm' : p.gender === 'Female' ? 'f' : '', isOpen = open.has(p.id), d = db();
  const f = p.fu ? L.fmt(L.noSunday(L.parse(p.fu))) : '';
  return `<article class="pcard ${g}">
    <div class="top" data-act="toggle" data-id="${esc(p.id)}">
      <div class="av">${esc((p.child || '?').trim().charAt(0).toUpperCase())}</div>
      <div class="info"><div class="name">${esc(p.child)} ${p.dob ? `<span class="mut">· ${L.ageText(p.dob)}</span>` : ''}</div>
        <div class="mut ell">${esc(p.parent || 'Parent')} · ${esc(p.phone)}${p.village ? ' · ' + esc(p.village) : ''}</div></div>
      ${due ? `<span class="badge">${due} due</span>` : ''}
    </div>
    <div class="acts">
      <a class="btn wa" target="_blank" rel="noopener" href="${L.wa(d, p.phone, '')}">WhatsApp</a>
      <a class="btn sec" href="tel:+${L.norm(d, p.phone)}">Call</a>
      <button class="sec" data-act="edit" data-id="${esc(p.id)}">Edit</button>
    </div>
    ${isOpen ? `<div class="more">
      <div class="kv"><span>Parent</span><span>${esc(p.parent || '—')}</span></div>
      ${p.village ? `<div class="kv"><span>Village</span><span>${esc(p.village)}</span></div>` : ''}
      <div class="kv"><span>Registered</span><span>${p.reg ? L.fmt(L.parse(p.reg)) : '—'}</span></div>
      <div class="kv"><span>Birth date</span><span>${p.dob ? L.fmt(L.parse(p.dob)) + ' (' + L.ageText(p.dob) + ')' : '—'}</span></div>
      <div class="kv"><span>Next vaccine</span><span>${esc(L.nextVaccine(d, p))}</span></div>
      ${f ? `<div class="kv"><span>Follow-up</span><span>${f}${p.fur ? ' — ' + esc(p.fur) : ''}</span></div>` : ''}
      ${p.notes ? `<div class="kv"><span>Notes</span><span>${esc(p.notes)}</span></div>` : ''}
    </div>` : ''}
  </article>`;
}
function vPat() {
  const dm = dueMap(), all = db().patients;
  const list = all.filter((p) => {
    if ((filter === 'Male' || filter === 'Female') && p.gender !== filter) return false;
    if (filter === 'due' && !dm[p.id]) return false;
    return !q || [p.child, p.parent, p.phone, p.village, p.notes].join(' ').toLowerCase().includes(q);
  }).sort((a, b) => a.child.localeCompare(b.child));
  const chip = (k, t) => `<button class="chip ${filter === k ? 'on' : ''}" data-act="filter" data-k="${k}">${t}</button>`;
  return `<div class="chips">${chip('all', `All (${all.length})`)}${chip('due', 'Due now')}${chip('Male', '👦 Boys')}${chip('Female', '👧 Girls')}</div>` +
    (list.length ? `<div class="grid">${list.map((p) => card(p, dm[p.id] || 0)).join('')}</div>`
      : `<div class="empty">${all.length ? 'No patients match.' : 'No patients yet. Tap ＋ to add the first one.'}</div>`);
}

/* ---------- reminders ---------- */
function rRow(r) {
  const d = db(), m = L.msgFor(d, r), sent = isSent(r);
  return `<div class="card rrow ${sent ? 'sent' : ''}">
    <div class="row between" style="align-items:flex-start"><div><b>${esc(r.p.child)}</b> <span class="mut">(${esc(r.p.parent || 'Parent')})</span>
      <div class="mut">${esc(r.what)}</div>
      <div class="mut sm-t">Due ${L.fmt(r.due)}${r.dd < 0 ? ` · <span class="over">${-r.dd} day${r.dd === -1 ? '' : 's'} overdue</span>` : r.dd === 0 ? ' · today' : ''}</div></div>
      <span class="mut sm-t">${esc(r.p.phone)}</span></div>
    <div class="row wrap" style="margin-top:10px">
      <a class="btn wa sm" target="_blank" rel="noopener" href="${L.wa(d, r.p.phone, m)}">WhatsApp</a>
      <a class="btn ghost sm" href="${L.sms(d, r.p.phone, m)}">SMS</a>
      <button class="sec sm" data-act="sent" data-id="${esc(r.id)}">${sent ? '✓ Sent' : 'Mark sent'}</button>
      <button class="ghost sm" data-act="done" data-id="${esc(r.id)}">${r.kind === 'vac' ? '💉 Given' : '✓ Visited'}</button>
    </div></div>`;
}
function vRem() {
  const R = L.reminders(db());
  if (!R.length) return '<div class="empty">Nothing to send. Reminders appear here before each vaccine or follow-up.</div>';
  const g = new Map();
  for (const r of R) { const k = r.dds < 0 ? 'overdue' : L.iso(r.send); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
  let h = `<p class="mut">Tap WhatsApp, press send there, then come back and tap “Mark sent”. After the visit tap “Given” or “Visited”.</p>`;
  for (const [k, items] of g) {
    const unsent = items.filter((r) => !isSent(r)).length, first = items[0];
    const title = k === 'overdue' ? '⚠️ Overdue' : first.dds === 0 ? 'Today' : (first.dds === 1 ? 'Tomorrow · ' : '') + first.send.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    h += `<div class="gh ${k === 'overdue' ? 'overdue' : first.dds === 0 ? 'today' : ''}"><span>${title} (${items.length})</span>
      ${unsent ? `<button class="ghost sm" data-act="allsent" data-k="${k}">Mark all sent</button>` : '<span class="sm-t">✓ all sent</span>'}</div>
      <div class="grid">${items.map(rRow).join('')}</div>`;
  }
  return h;
}

/* ---------- send ---------- */
function audList() {
  const dm = dueMap(), P = db().patients;
  if (aud === 'due') return P.filter((p) => dm[p.id]);
  if (aud === 'Male' || aud === 'Female') return P.filter((p) => p.gender === aud);
  if (aud.startsWith('v:')) return P.filter((p) => p.village === aud.slice(2));
  return P;
}
function vSend() {
  const d = db(), villages = [...new Set(d.patients.map((p) => (p.village || '').trim()).filter(Boolean))].sort();
  if (!sendMsg && d.tpls[0]) sendMsg = d.tpls[0];
  const o = (v, t) => `<option value="${esc(v)}" ${aud === v ? 'selected' : ''}>${esc(t)}</option>`;
  return `<label style="margin-top:0">Send to</label>
    <select id="aud">${o('all', `All patients (${d.patients.length})`)}${o('due', 'Reminder due now')}${o('Male', 'Boys')}${o('Female', 'Girls')}${villages.map((v) => o('v:' + v, 'Village: ' + v)).join('')}</select>
    <label>Quick message</label>
    <select id="tpl"><option value="">Choose a saved message…</option>${d.tpls.map((t, i) => `<option value="${i}">${esc(t.slice(0, 60))}</option>`).join('')}</select>
    <label>Message (use {parent} and {child})</label><textarea id="msg">${esc(sendMsg)}</textarea>
    <div class="card" style="background:#e9f7ef;margin-top:14px"><b>One message to everyone</b>
      <div class="mut" style="margin:4px 0 10px">Opens your phone's share menu. Pick WhatsApp and then your broadcast list. The same text goes to all, so {parent} and {child} become general words.</div>
      <button class="wa" style="width:100%" data-act="share">Share to all</button>
      <button class="sec sm" style="margin-top:10px" data-act="vcf">Export contacts (.vcf) for a broadcast list</button></div>
    <div class="mut" style="margin:16px 0 8px">Or send one by one with each parent's name filled in:</div>
    <button class="sec" style="width:100%" data-act="queue">Prepare personalised messages</button>
    <div id="queue" style="margin-top:14px"></div>`;
}
function buildQueue() {
  const raw = $('#msg').value.trim(), pts = audList();
  if (!raw) return toast('Write a message first', true);
  $('#queue').innerHTML = pts.length ? `<div class="mut" style="margin-bottom:8px">${pts.length} message${pts.length > 1 ? 's' : ''}</div><div class="grid">` + pts.map((p) => {
    const t = L.fill(raw, { parent: p.parent || 'વાલી', child: p.child });
    return `<div class="card"><div class="row between"><b>${esc(p.child)}</b><span class="mut sm-t">${esc(p.parent || '')} · ${esc(p.phone)}</span></div>
      <div style="margin:6px 0 10px;white-space:pre-wrap" class="mut">${esc(t)}</div>
      <div class="row"><a class="btn wa sm" target="_blank" rel="noopener" href="${L.wa(db(), p.phone, t)}" data-act="qdone">WhatsApp</a>
      <a class="btn ghost sm" href="${L.sms(db(), p.phone, t)}" data-act="qdone">SMS</a></div></div>`;
  }).join('') + '</div>' : '<div class="empty">No patients in this group.</div>';
}
async function shareAll() {
  const raw = $('#msg').value.trim();
  if (!raw) return toast('Write a message first', true);
  const text = L.generalMsg(raw);
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
}

/* ---------- settings ---------- */
function vSet() {
  const d = db();
  return `<div class="card"><b>Backup</b><div class="mut" style="margin:4px 0 10px">Data is saved on this phone and synced to the server. A weekly backup file is still a good habit.</div>
    <div class="row wrap"><button class="sec sm" data-act="expjson">Export backup</button>
    <button class="sec sm" data-act="impjson">Import backup</button><button class="sec sm" data-act="expcsv">Spreadsheet (CSV)</button></div>
    <input id="imp" type="file" accept=".json,application/json" hidden></div>
  <details open><summary>Basic</summary>
    <label>Country code (added to 10-digit numbers)</label><input id="s-cc" inputmode="numeric" value="${esc(d.cc)}">
    <label>Remind this many days before the due date</label><input id="s-lead" inputmode="numeric" value="${esc(d.lead)}"></details>
  <details><summary>Messages</summary>
    <label>Vaccine reminder — {parent} {child} {vaccines} {date}</label><textarea id="s-mv">${esc(d.msgVac)}</textarea>
    <label>Follow-up reminder — {parent} {child} {date} {reason}</label><textarea id="s-mf">${esc(d.msgFu)}</textarea>
    <label>Quick messages for “Send” (one per line)</label><textarea id="s-tpls">${esc(d.tpls.join('\n'))}</textarea>
    <button class="ghost sm" style="margin-top:8px" data-act="defmsg">Reset reminder messages to default</button></details>
  <details><summary>Vaccine schedule</summary>
    <div class="mut" style="margin-top:6px">One visit per line as age|vaccines. Age like 6w, 9m, 5y (birth = 0d). Please check it against the latest IAP chart.</div>
    <textarea id="s-sched" style="min-height:260px;margin-top:8px">${esc(d.sched)}</textarea>
    <button class="ghost sm" style="margin-top:8px" data-act="defsched">Reset schedule to default</button></details>
  <button style="width:100%" data-act="saveset">Save settings</button>
  <button class="ghost" style="width:100%;margin-top:18px" data-act="logout">Sign out of this phone</button>
  <p class="mut sm-t">Keep your phone locked and do not share the password or backup files.</p>`;
}
function saveSettings() {
  const d = db();
  d.cc = $('#s-cc').value.replace(/\D/g, '') || '91';
  d.lead = Math.max(0, parseInt($('#s-lead').value, 10) || 0);
  d.msgVac = $('#s-mv').value.trim() || L.DEF_MSG.vac;
  d.msgFu = $('#s-mf').value.trim() || L.DEF_MSG.fu;
  d.tpls = $('#s-tpls').value.split('\n').map((x) => x.trim()).filter(Boolean);
  d.sched = $('#s-sched').value.trim() || L.DEF_SCHED;
  d.u = Date.now(); save(); toast('✓ Settings saved');
}

/* ---------- add / edit sheet ---------- */
function openSheet(id) {
  const p = (id && db().patients.find((x) => x.id === id)) || { child: '', gender: '', parent: '', phone: '', village: '', reg: L.iso(L.today()), dob: '', fu: '', fur: '', notes: '' };
  editId = id || null; editDone = { ...(p.done || {}) };
  const villages = [...new Set(db().patients.map((x) => (x.village || '').trim()).filter(Boolean))];
  const g = (v, t) => `<option value="${v}" ${p.gender === v ? 'selected' : ''}>${t}</option>`;
  $('#sheet').innerHTML = `<div class="sheet-in">
    <div class="row between"><h2 style="margin:0">${id ? 'Edit patient' : 'Add patient'}</h2><button class="ghost sm" data-act="close">✕ Close</button></div>
    <label>Child's name *</label><input id="e-child" value="${esc(p.child)}">
    <label>Gender</label><select id="e-gender">${g('', 'Not specified')}${g('Male', '👦 Boy')}${g('Female', '👧 Girl')}${g('Other', 'Other')}</select>
    <label>Parent / guardian name</label><input id="e-parent" value="${esc(p.parent)}">
    <label>WhatsApp phone *</label><input id="e-phone" inputmode="numeric" maxlength="15" placeholder="10 digits, e.g. 9876543210" value="${esc(p.phone)}">
    <label>Village</label><input id="e-village" list="villages" value="${esc(p.village)}"><datalist id="villages">${villages.map((v) => `<option value="${esc(v)}">`).join('')}</datalist>
    <label>Date of registration *</label><input id="e-reg" type="date" value="${esc(p.reg)}">
    <label>Date of birth (adds vaccine reminders)</label><input id="e-dob" type="date" value="${esc(p.dob)}">
    <label class="row" style="margin:8px 0 0;color:var(--ink)"><input type="checkbox" id="e-same"> Registration date is the birth date</label>
    <label>Next follow-up date</label><input id="e-fu" type="date" value="${esc(p.fu)}">
    <label>Follow-up reason</label><input id="e-fur" placeholder="e.g. fever review" value="${esc(p.fur)}">
    <label>Notes</label><textarea id="e-notes">${esc(p.notes)}</textarea>
    <details open style="margin-top:14px"><summary>Vaccines and follow-ups done</summary>
      <div class="mut" style="margin:4px 0">Tick each one after it is given or the child has visited. Ticked items stop reminding.</div>
      <div id="e-done"></div><button class="sec sm" style="margin-top:10px" data-act="pastall">Tick all past vaccines</button></details>
    <div class="row" style="margin-top:14px"><button style="flex:1;font-weight:700" data-act="savep">Save</button><button class="ghost" data-act="close">Cancel</button></div>
    ${id ? '<button class="danger" style="width:100%;margin-top:14px" data-act="delp">🗑️ Delete patient</button>' : ''}</div>`;
  $('#sheet').classList.add('on'); $('#sheet').scrollTop = 0; drawDone();
}
function drawDone() {
  const dob = $('#e-dob').value, reg = $('#e-reg').value;
  const row = (k, t, s) => `<label class="vrow"><input type="checkbox" data-d="${esc(k)}" ${editDone[k] ? 'checked' : ''}><div><b>${esc(t)}</b><div class="mut">${esc(s)}</div></div></label>`;
  let h = dob ? '<b>💉 Vaccines</b>' + L.schedule(db()).map((s) => row('v:' + s.key, `${s.key} · ${L.fmt(L.addAge(dob, s.key))}`, s.vac)).join('') : '<div class="mut">Enter a birth date to track vaccines.</div>';
  if (reg) h += '<b style="display:block;margin-top:12px">📅 Follow-up visits</b>' + L.REG_STEPS.map((s) => row('r:' + s.k, `${s.t} after registration`, L.fmt(L.noSunday(L.addAge(reg, s.k))))).join('');
  $('#e-done').innerHTML = h;
}
function saveP() {
  const g = (id) => $('#' + id).value.trim();
  const child = g('e-child'), phone = g('e-phone').replace(/\D/g, ''), reg = $('#e-reg').value, errs = [];
  if (!child) errs.push("child's name"); if (phone.length < 10) errs.push('a 10-digit phone'); if (!reg) errs.push('registration date');
  if (errs.length) return toast('Please enter ' + errs.join(', '), true);
  const dup = db().patients.find((x) => x.id !== editId && L.norm(db(), x.phone) === L.norm(db(), phone));
  if (dup && !confirm(`This number is already saved for ${dup.child}. Save anyway (for example a sibling)?`)) return;
  const old = editId && db().patients.find((x) => x.id === editId);
  const p = { id: editId || newId(), child, gender: $('#e-gender').value, parent: g('e-parent'), phone, village: g('e-village'), reg, dob: $('#e-dob').value, fu: $('#e-fu').value, fur: g('e-fur'), notes: g('e-notes'), done: { ...editDone }, sent: old ? old.sent || {} : {}, u: Date.now() };
  if (old) Object.assign(old, p); else db().patients.push(p);
  save(); $('#sheet').classList.remove('on'); render(); toast('✓ Saved');
}
function deleteP() {
  const p = db().patients.find((x) => x.id === editId);
  if (!p || !confirm(`Delete ${p.child}? This removes the record permanently.`)) return;
  db().patients = db().patients.filter((x) => x.id !== editId); db().del[editId] = Date.now();
  save(); $('#sheet').classList.remove('on'); render(); toast('Patient deleted');
}

/* ---------- render & events ---------- */
function render() {
  const n = Object.values(dueMap()).reduce((a, b) => a + b, 0);
  $('#nav').innerHTML = NAV.map(([k, i, t]) => `<button data-act="nav" data-k="${k}" class="${view === k ? 'on' : ''}"><b>${i}</b>${t}${k === 'rem' && n ? `<i class="nb">${n}</i>` : ''}</button>`).join('');
  $('#title').textContent = TITLE[view];
  $('#search').hidden = view !== 'pat'; $('#fab').hidden = view !== 'pat';
  $('#view').innerHTML = { pat: vPat, rem: vRem, send: vSend, set: vSet }[view]();
}
const showLogin = () => { $('#login').classList.add('on'); $('#pw').focus(); };
async function boot() {
  $('#login').classList.remove('on'); render();
  await sync();
  if (!state.token) return showLogin();
  if (view === 'pat' || view === 'rem') render();
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const a = el.dataset.act, id = el.dataset.id, k = el.dataset.k;
  if (a === 'nav') { view = k; render(); scrollTo(0, 0); }
  else if (a === 'filter') { filter = k; render(); }
  else if (a === 'toggle') { open.has(id) ? open.delete(id) : open.add(id); render(); }
  else if (a === 'add') openSheet();
  else if (a === 'edit') openSheet(id);
  else if (a === 'close') $('#sheet').classList.remove('on');
  else if (a === 'savep') saveP();
  else if (a === 'delp') deleteP();
  else if (a === 'pastall') {
    const dob = $('#e-dob').value; if (!dob) return toast('Enter the birth date first', true);
    for (const s of L.schedule(db())) { const d = L.addAge(dob, s.key); if (d && d <= L.today()) editDone['v:' + s.key] = Date.now(); }
    drawDone();
  }
  else if (a === 'sent') { const { p, sfx } = findByRid(id); if (!p) return; p.sent = p.sent || {}; p.sent[id] ? delete p.sent[id] : (p.sent[id] = Date.now()); touch(p); render(); }
  else if (a === 'done') { const { p, sfx } = findByRid(id); if (!p) return; p.done = p.done || {}; p.done[sfx] = Date.now(); touch(p); render(); toast('✓ Marked done'); }
  else if (a === 'allsent') {
    for (const r of L.reminders(db())) if ((k === 'overdue' ? r.dds < 0 : r.dds >= 0 && L.iso(r.send) === k) && !isSent(r)) { r.p.sent = r.p.sent || {}; r.p.sent[r.id] = Date.now(); r.p.u = Date.now(); }
    save(); render();
  }
  else if (a === 'share') shareAll();
  else if (a === 'queue') buildQueue();
  else if (a === 'qdone') el.closest('.card').style.opacity = '.5';
  else if (a === 'vcf') { const pts = audList(); pts.length ? download('patient_contacts.vcf', L.toVCF(db(), pts), 'text/vcard;charset=utf-8') : toast('No patients in this group', true); }
  else if (a === 'saveset') saveSettings();
  else if (a === 'defmsg') { $('#s-mv').value = L.DEF_MSG.vac; $('#s-mf').value = L.DEF_MSG.fu; }
  else if (a === 'defsched') $('#s-sched').value = L.DEF_SCHED;
  else if (a === 'expjson') download(`patient-contacts-backup-${L.iso(L.today())}.json`, JSON.stringify(db(), null, 2), 'application/json');
  else if (a === 'expcsv') download(`patients-${L.iso(L.today())}.csv`, L.toCSV(db()), 'text/csv;charset=utf-8');
  else if (a === 'impjson') $('#imp').click();
  else if (a === 'logout') {
    if (state.status !== 'synced' && !confirm('Some changes may not be synced yet. Sign out anyway? This phone’s copy will be erased.')) return;
    logout(); view = 'pat'; render(); showLogin();
  }
  else if (a === 'login') {
    const b = el; b.disabled = true; $('#lerr').textContent = '';
    try { await doLogin($('#pw').value); $('#pw').value = ''; boot(); }
    catch (err) { $('#lerr').textContent = err.message; }
    b.disabled = false;
  }
});
document.addEventListener('input', (e) => {
  const id = e.target.id;
  if (id === 'search') { q = e.target.value.trim().toLowerCase(); $('#view').innerHTML = vPat(); }
  else if (id === 'msg') sendMsg = e.target.value;
  else if (id === 'e-dob' || id === 'e-reg') {
    if ($('#e-same').checked) { const o = id === 'e-dob' ? '#e-reg' : '#e-dob'; $(o).value = e.target.value; }
    drawDone();
  }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.d) { t.checked ? (editDone[t.dataset.d] = Date.now()) : delete editDone[t.dataset.d]; }
  else if (t.id === 'aud') { aud = t.value; $('#queue').innerHTML = ''; }
  else if (t.id === 'tpl' && t.value !== '') { sendMsg = db().tpls[+t.value]; $('#msg').value = sendMsg; }
  else if (t.id === 'e-same' && t.checked) { const v = $('#e-reg').value || $('#e-dob').value; $('#e-reg').value = $('#e-dob').value = v; drawDone(); }
  else if (t.id === 'imp' && t.files[0]) {
    const f = t.files[0], r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result); if (!d || !Array.isArray(d.patients)) throw 0;
        state.db = mergeDb(state.db, { ...fromLegacy(d), u: Date.now() }); save(); render();
        toast(`✓ Imported ${d.patients.length} patient${d.patients.length === 1 ? '' : 's'}`);
      } catch { toast('That is not a valid backup file', true); }
      t.value = '';
    };
    r.readAsText(f);
  }
});
$('#pw').addEventListener('keydown', (e) => { if (e.key === 'Enter') document.querySelector('[data-act=login]').click(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.token) { render(); sync().then(() => (view === 'pat' || view === 'rem') && render()); } });
window.addEventListener('online', () => sync());
setStatusFn((s) => { $('#sync').textContent = SYNC[s] || ''; if (s === 'auth') showLogin(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
state.token ? boot() : (render(), showLogin());
