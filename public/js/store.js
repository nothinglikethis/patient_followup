// Data store: keeps everything on the phone (localStorage) and syncs it to the server (/api/data).
import { DEF_SCHED, DEF_MSG, DEF_TPLS } from './logic.js';

const LS = 'pc_db_v2', TK = 'pc_token';
const DEF = () => ({ patients: [], del: {}, cc: '91', lead: 2, sched: DEF_SCHED, msgVac: DEF_MSG.vac, msgFu: DEF_MSG.fu, tpls: DEF_TPLS.slice(), u: 0 });
const load = () => { try { return { ...DEF(), ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch { return DEF(); } };

export const state = { db: load(), token: localStorage.getItem(TK) || '', rev: 0, status: '' };
let statusFn = () => {}, timer;
export const setStatusFn = (f) => { statusFn = f; };
const setStatus = (s) => { state.status = s; statusFn(s); };
const persist = () => { try { localStorage.setItem(LS, JSON.stringify(state.db)); } catch { alert('Could not save on this device. Export a backup.'); } };

export const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export function save() { persist(); setStatus('saved'); clearTimeout(timer); timer = setTimeout(sync, 1200); }

// Newer copy of each patient wins; deletions are remembered so they are not resurrected.
export function mergeDb(a, b) {
  const del = { ...(b.del || {}), ...(a.del || {}) }, map = new Map();
  for (const p of [...(b.patients || []), ...(a.patients || [])]) {
    const o = map.get(p.id);
    if (!o || (p.u || 0) >= (o.u || 0)) map.set(p.id, p);
  }
  const patients = [...map.values()].filter((p) => !(del[p.id] && del[p.id] >= (p.u || 0)));
  const base = (a.u || 0) >= (b.u || 0) ? a : b;
  return { ...DEF(), ...base, patients, del };
}
// Accept backups made by the old single-file app.
export function fromLegacy(d) {
  const o = { ...d };
  if (d.mfu && !d.msgFu) o.msgFu = d.mfu;
  o.patients = (d.patients || []).map((p) => {
    const done = {};
    for (const [k, v] of Object.entries(p.done || {})) done[k.includes(':') ? k : 'v:' + k] = v === true ? Date.now() : v;
    return { ...p, done, sent: p.sent || {}, u: p.u || Date.now() };
  });
  ['vmsg', 'mfu', 'v', 'rtime'].forEach((k) => delete o[k]);
  return o;
}

async function api(method, body) {
  const r = await fetch('/api/data', { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + state.token }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401) { const e = new Error('auth'); e.auth = true; throw e; }
  const j = await r.json().catch(() => ({}));
  if (r.status === 409) return { ok: false, ...j };
  if (!r.ok) throw new Error(j.error || 'Server error');
  return { ok: true, ...j };
}
const canon = (d) => JSON.stringify({ ...d, patients: [...d.patients].sort((x, y) => (x.id < y.id ? -1 : 1)) });

export async function sync() {
  if (!state.token) return;
  if (!navigator.onLine) return setStatus('offline');
  setStatus('syncing');
  try {
    for (let i = 0; i < 3; i++) {
      const r = await api('GET');
      if (r.db) state.db = mergeDb(state.db, r.db);
      persist();
      if (r.db && canon(r.db) === canon(state.db)) { state.rev = r.rev; return setStatus('synced'); }
      const w = await api('PUT', { baseRev: r.rev, db: state.db });
      if (w.ok) { state.rev = w.rev; return setStatus('synced'); }
    }
    setStatus('error');
  } catch (e) {
    if (e.auth) { state.token = ''; localStorage.removeItem(TK); return setStatus('auth'); }
    setStatus(navigator.onLine ? 'error' : 'offline');
  }
}

export async function doLogin(password) {
  const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Could not sign in');
  state.token = j.token; localStorage.setItem(TK, j.token);
}
export function logout() {
  state.token = ''; localStorage.removeItem(TK); localStorage.removeItem(LS); state.db = DEF();
}
