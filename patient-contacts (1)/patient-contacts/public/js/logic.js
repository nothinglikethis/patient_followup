// Pure logic: dates, vaccine schedule, reminders, message building. No DOM here.
export const AHEAD_DAYS = 15;     // show reminders this many days ahead
export const OVERDUE_DAYS = 180;  // keep missed reminders visible this long

export const DEF_SCHED = `0d|BCG, OPV-0, Hep B-1
6w|DTwP/DTaP-1, IPV-1, Hib-1, Hep B-2, Rotavirus-1, PCV-1
10w|DTwP/DTaP-2, IPV-2, Hib-2, Rotavirus-2
14w|DTwP/DTaP-3, IPV-3, Hib-3, Rotavirus-3, PCV-2
6m|Influenza-1, Hep B-3 (if not given)
7m|Influenza-2
9m|MMR-1, Typhoid conjugate
12m|Hep A-1
15m|MMR-2, Varicella-1, PCV booster
16m|DTwP/DTaP booster-1, IPV booster, Hib booster
18m|Hep A-2
5y|DTwP/DTaP booster-2, Varicella-2, OPV-3`;

export const DEF_MSG = {
  vac: 'નમસ્તે {parent}, આપના બાળક {child} ને {vaccines} રસી {date} ના રોજ આપવાની છે. કૃપા કરીને ક્લિનિક પર આવો અથવા સમય માટે સંપર્ક કરો.',
  fu: 'નમસ્તે {parent}, {child} ની ફોલો-અપ તપાસ {date} ના રોજ છે ({reason}). કૃપા કરીને ક્લિનિક પર આવો.'
};
export const DEF_TPLS = [
  'નમસ્તે {parent}, {child} ની રસીનો સમય થઈ ગયો છે. કૃપા કરીને ક્લિનિક પર સંપર્ક કરો.',
  'નમસ્તે {parent}, ક્લિનિક [તારીખ] ના રોજ બંધ રહેશે. કટોકટી માટે નજીકની હોસ્પિટલનો સંપર્ક કરો.',
  '🎉 નમસ્તે {parent}, ક્લિનિક પર [તારીખ] ના રોજ ખાસ રસીકરણ કેમ્પ છે. કૃપા કરીને {child} ને લઈને પધારશો.'
];
export const REG_STEPS = [
  { k: '5d', t: '5 days' }, { k: '1m', t: '1 month' }, { k: '3m', t: '3 months' },
  { k: '6m', t: '6 months' }, { k: '1y', t: '1 year' }
];

/* ---- dates ---- */
const p2 = (n) => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const parse = (s) => new Date(s + 'T00:00:00');
export const iso = (d) => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
export const fmt = (d) => `${p2(d.getDate())}-${p2(d.getMonth() + 1)}-${d.getFullYear()}`;
export const days = (d) => Math.round((d - today()) / 864e5);

export function addAge(base, tok) {
  const m = /^(\d+)([dwmy])$/.exec(tok); if (!m) return null;
  const n = +m[1], d = parse(base);
  if (m[2] === 'd') d.setDate(d.getDate() + n);
  if (m[2] === 'w') d.setDate(d.getDate() + 7 * n);
  if (m[2] === 'm') d.setMonth(d.getMonth() + n);
  if (m[2] === 'y') d.setFullYear(d.getFullYear() + n);
  return d;
}
// Clinic is closed on Sunday: a Sunday date moves one day earlier (Saturday).
export function noSunday(d) {
  const o = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (o.getDay() === 0) o.setDate(o.getDate() - 1);
  return o;
}
export function ageText(dob) {
  const d = Math.max(0, -days(parse(dob)));
  if (d < 30) return d + ' d';
  const t = today(), b = parse(dob);
  let m = (t.getFullYear() - b.getFullYear()) * 12 + t.getMonth() - b.getMonth();
  if (t.getDate() < b.getDate()) m--;
  return m < 24 ? m + ' mo' : Math.floor(m / 12) + ' yr';
}

/* ---- schedule & reminders ---- */
export function schedule(db) {
  return String(db.sched || '').split('\n').map((l) => {
    const i = l.indexOf('|');
    return i < 0 ? null : { key: l.slice(0, i).trim(), vac: l.slice(i + 1).trim() };
  }).filter((x) => x && /^\d+[dwmy]$/.test(x.key) && x.vac);
}

// Every open reminder: vaccines, registration follow-ups (5d,1m,3m,6m,1y) and the manual follow-up.
// "Done" items (given / visited) are skipped. Missed ones stay for OVERDUE_DAYS.
export function reminders(db) {
  const S = schedule(db), lead = +db.lead || 0, out = [];
  for (const p of db.patients) {
    const add = (sfx, kind, what, raw) => {
      if (!raw || (p.done && p.done[sfx])) return;
      const due = noSunday(raw), send = new Date(due);
      send.setDate(send.getDate() - lead);
      const dds = days(send);
      if (dds > AHEAD_DAYS || dds < -OVERDUE_DAYS) return;
      out.push({ id: p.id + ':' + sfx, sfx, p, kind, what, due, send, dd: days(due), dds });
    };
    if (p.dob) for (const s of S) add('v:' + s.key, 'vac', s.vac, addAge(p.dob, s.key));
    if (p.reg) for (const st of REG_STEPS) add('r:' + st.k, 'fu', st.t + ' after registration' + (p.fur ? ` (${p.fur})` : ''), addAge(p.reg, st.k));
    if (p.fu) add('f:' + p.fu, 'fu', p.fur || 'Follow-up visit', parse(p.fu));
  }
  return out.sort((a, b) => a.send - b.send || a.p.child.localeCompare(b.p.child));
}
export function nextVaccine(db, p) {
  if (!p.dob) return 'No birth date (vaccine reminders off)';
  let best = null;
  for (const s of schedule(db)) {
    if (p.done && p.done['v:' + s.key]) continue;
    const d = addAge(p.dob, s.key);
    if (d && (!best || d < best.d)) best = { d, t: `${s.vac} (${fmt(d)})` };
  }
  return best ? best.t : 'All scheduled vaccines done';
}

/* ---- messages & links ---- */
export const fill = (t, o) => String(t || '').replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '').replace(/\s*\(\s*\)/g, '');
export function norm(db, phone) {
  let d = String(phone).replace(/\D/g, '').replace(/^0+/, '');
  if (d.length === 10) d = db.cc + d;
  return d;
}
export const wa = (db, ph, m) => `https://wa.me/${norm(db, ph)}` + (m ? `?text=${encodeURIComponent(m)}` : '');
export const sms = (db, ph, m) => `sms:+${norm(db, ph)}?&body=${encodeURIComponent(m)}`;
export function msgFor(db, r) {
  const o = { parent: r.p.parent || 'વાલી', child: r.p.child, date: fmt(r.due) };
  return r.kind === 'vac' ? fill(db.msgVac, { ...o, vaccines: r.what }) : fill(db.msgFu, { ...o, reason: r.what });
}
export function generalMsg(raw) {
  const gu = /[\u0A80-\u0AFF]/.test(raw);
  return fill(raw, { parent: gu ? 'વાલી' : 'Parent', child: gu ? 'આપના બાળક' : 'your child' });
}

/* ---- exports ---- */
const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
export function toCSV(db) {
  const S = schedule(db);
  const head = ['Child', 'Gender', 'Parent', 'Phone', 'Village', 'Registered', 'DOB', 'Age', 'Follow-up', 'Reason', 'Notes'].concat(S.map((s) => s.key + ' (' + s.vac + ')'));
  const rows = [head.map(q).join(',')];
  for (const p of db.patients) {
    const vs = S.map((s) => (p.done && p.done['v:' + s.key] ? 'Given' : p.dob ? fmt(addAge(p.dob, s.key)) : ''));
    rows.push([p.child, p.gender, p.parent, p.phone, p.village, p.reg, p.dob, p.dob ? ageText(p.dob) : '', p.fu, p.fur, p.notes].concat(vs).map(q).join(','));
  }
  return '\uFEFF' + rows.join('\r\n');
}
export function toVCF(db, pts) {
  return pts.map((p) => ['BEGIN:VCARD', 'VERSION:3.0',
    `N:${p.parent ? p.parent + ' (' + p.child + ')' : p.child + ' Parent'};;;;`,
    `FN:${p.parent ? p.parent + ' (' + p.child + ')' : p.child + ' Parent'}`,
    `TEL;TYPE=CELL:+${norm(db, p.phone)}`, 'END:VCARD'].join('\r\n')).join('\r\n');
}
