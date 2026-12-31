// المزامنة بين الأجهزة — سجل إضافي (append-only) على Firebase Realtime Database
import * as db from './db.js';
import { normText, cleanSpecsList, uid } from './util.js';

// الإعدادات العامة للمشروع (مفاتيح عميل عامة، مش أسرار). تتظبط وقت النشر.
const FIREBASE = {
  apiKey: 'AIzaSyCOW0jkEo4cJ2ywkqseg0hhHR8pFHdd9pU',
  authDomain: 'the-tire-sync.firebaseapp.com',
  databaseURL: 'https://the-tire-sync-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'the-tire-sync',
  storageBucket: 'the-tire-sync.firebasestorage.app',
  messagingSenderId: '903034718475',
  appId: '1:903034718475:web:77152d55bb00386af53a0e',
};

const CONFIG = (typeof window !== 'undefined' && window.__TIRE_SYNC__) || FIREBASE;

// حدود الصور: قاعدة البيانات المجانية 1 جيجا، بنسيب مساحة كبيرة للمخزون
const PHOTO_MAX_BYTES = 600 * 1024;          // أكبر صورة واحدة تتزامن (بعد الضغط)
const PHOTO_MAX_PER_ITEM = 6;                // أقصى عدد صور متزامنة للصنف
const PHOTO_BUDGET_BYTES = (CONFIG && Number(CONFIG.photoCap)) || (200 * 1024 * 1024); // سقف الصور في الغرفة

let applier = null;
let applying = false;

export function isApplying() { return applying; }

export async function withRemote(fn) {
  applying = true;
  try { return await fn(); } finally { applying = false; }
}
let stream = null;
let pollTimer = null;
let lastStatus = { state: 'off', lastPull: null, lastPush: null, error: '' };
let statusCb = null;

export function configured() {
  return !!(CONFIG && CONFIG.databaseURL);
}

export function setApplier(fn) {
  applier = fn;
}

export function onStatus(fn) {
  statusCb = fn;
}

export async function pendingCount() {
  return (await getOutbox()).length;
}

export function status() {
  return { ...lastStatus };
}

function setStatus(patch) {
  lastStatus = { ...lastStatus, ...patch };
  if (statusCb) { try { statusCb(status()); } catch (e) { /* ignore */ } }
}

// ---------- الكود والغرفة ----------
export async function getRoom() {
  return (await db.getSetting('syncRoom', '')) || '';
}

export async function getSince() {
  return (await db.getSetting('syncSince', '')) || '';
}

export async function getDevice() {
  let d = await db.getSetting('syncDevice', '');
  if (!d) { d = uid(); await db.setSetting('syncDevice', d); }
  return d;
}

export async function roomId(code) {
  const raw = String(code || '').trim().toUpperCase();
  if (!raw) return '';
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('the-tire:' + raw));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
  } catch (e) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < raw.length; i += 1) {
      h1 = (h1 ^ raw.charCodeAt(i)) * 16777619 >>> 0;
      h2 = (h2 + raw.charCodeAt(i) * (i + 7)) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }
}

// ---------- مفاتيح موحّدة للطرفين ----------
export function itemKey(it) {
  const parts = [
    String(it.width || '').trim(), String(it.height || '').trim(), String(it.rim || '').trim(),
    normText(it.brand || ''), normText(it.model || ''),
  ];
  return parts.join('~').replace(/[.#$/\[\]]/g, '-');
}

export function batchKey(itemK, b) {
  return [itemK, normText(b.country || ''), String(b.mdate || '')].join('~').replace(/[.#$/\[\]]/g, '-');
}

// أساس الكمية لكل دفعة: أكبر «رصيد افتتاحي» اتقال من أي جهاز (مش مجموع، عشان مايتضاعفش)
async function baseMap() {
  return (await db.getSetting('syncBase', {})) || {};
}

export async function bumpBase(key, value) {
  const map = await baseMap();
  const cur = Number(map[key]) || 0;
  const next = Math.max(cur, Number(value) || 0);
  if (next !== cur) { map[key] = next; await db.setSetting('syncBase', map); }
  return next;
}

export async function baseOf(key) {
  const map = await baseMap();
  return Number(map[key]) || 0;
}

function keyOf(e) {
  return `${e.ts}-${e.id}`.replace(/[.#$/\[\]]/g, '-');
}

function base() {
  return String(CONFIG.databaseURL || '').replace(/\/+$/, '');
}

async function roomPath() {
  const room = await getRoom();
  if (!room) return '';
  return `rooms/${await roomId(room)}`;
}

// ---------- صندوق الصادر ----------
async function getOutbox() {
  return (await db.getSetting('syncOutbox', [])) || [];
}

async function setOutbox(list) {
  await db.setSetting('syncOutbox', list.slice(-500));
}

async function getApplied() {
  return new Set((await db.getSetting('syncApplied', [])) || []);
}

async function markApplied(ids) {
  const cur = (await db.getSetting('syncApplied', [])) || [];
  const next = cur.concat(ids).slice(-4000);
  await db.setSetting('syncApplied', next);
}

async function enqueue(entry) {
  if (!configured()) return;
  const room = await getRoom();
  if (!room) return;
  const dev = await getDevice();
  const e = { id: entry.id || uid(), ts: entry.ts || Date.now(), dev, ...entry };
  await serial(async () => {
    const out = await getOutbox();
    if (!out.some((x) => x.id === e.id)) out.push(e);
    await setOutbox(out);
    await markApplied([e.id]);
  });
  flush();
}

// ---------- إشعارات من المخزن ----------
export async function notifyItem(it) {
  await enqueue({ kind: 'item', key: itemKey(it), data: itemData(it) });
}

export async function notifyBatch(it, b, opening = 0) {
  const k = itemKey(it);
  await enqueue({
    kind: 'batch', key: batchKey(k, b), itemKey: k,
    data: { country: b.country || '', mdate: b.mdate || '', createdAt: b.createdAt || new Date().toISOString() },
    opening: Number(opening) || 0,
  });
}

export async function notifyMove(it, m) {
  const b = m.batch || m;
  await enqueue({
    kind: 'move', id: m.id, ts: new Date(m.at || Date.now()).getTime() || Date.now(),
    itemKey: itemKey(it), batchKey: batchKey(itemKey(it), b),
    data: { country: b.country || '', mdate: b.mdate || '' },
    type: m.type, qty: Number(m.qty) || 0, at: m.at, user: m.user || '', note: m.note || '',
  });
}

function blobToDataURL(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}

export async function photoUsage() {
  return Number(await db.getSetting('syncPhotoBytes', 0)) || 0;
}

export async function photoStats() {
  return {
    bytes: await photoUsage(),
    budget: PHOTO_BUDGET_BYTES,
    maxPerItem: PHOTO_MAX_PER_ITEM,
    maxOne: PHOTO_MAX_BYTES,
  };
}

async function addPhotoBytes(n) {
  const cur = await photoUsage();
  await db.setSetting('syncPhotoBytes', cur + (Number(n) || 0));
}

export async function photosForItem(itemK) {
  const list = (await db.getSetting('syncPhotoCount', {})) || {};
  return Number(list[itemK]) || 0;
}

async function bumpPhotoCount(itemK) {
  const list = (await db.getSetting('syncPhotoCount', {})) || {};
  list[itemK] = (Number(list[itemK]) || 0) + 1;
  await db.setSetting('syncPhotoCount', list);
}

// صورة: بنرفع الملف نفسه في مسار لوحده، والسجل بيشيل بيانات خفيفة بس
export async function notifyImage(img, it, batch) {
  if (!configured()) return false;
  const room = await getRoom();
  if (!room) return false;
  try {
    if (!img || !img.blob) return false;
    if (img.blob.size > PHOTO_MAX_BYTES) { await bumpLocalOnly(); return false; }
    const key = itemKey(it);
    const used = await photoUsage();
    if (used + img.blob.size > PHOTO_BUDGET_BYTES) { await bumpLocalOnly(); return false; }
    if (await photosForItem(key) >= PHOTO_MAX_PER_ITEM) { await bumpLocalOnly(); return false; }
    const data = await blobToDataURL(img.blob);
    const path = `rooms/${await roomId(room)}/img/${img.id}`;
    await put(path, { data, type: img.type || 'image/jpeg', bytes: img.blob.size });
    await addPhotoBytes(img.blob.size);
    await bumpPhotoCount(key);
    await enqueue({
      kind: 'image', id: img.id, itemKey: key,
      data: {
        name: img.name || '', type: img.type || 'image/jpeg', caption: img.caption || '',
        createdAt: img.createdAt || new Date().toISOString(),
        batchCountry: batch ? (batch.country || '') : '',
        batchMdate: batch ? (batch.mdate || '') : '',
        bytes: img.blob.size,
      },
    });
    return true;
  } catch (e) {
    await bumpLocalOnly();
    return false;
  }
}

async function bumpLocalOnly() {
  const n = Number(await db.getSetting('syncLocalOnlyPhotos', 0)) || 0;
  await db.setSetting('syncLocalOnlyPhotos', n + 1);
}

export async function localOnlyPhotos() {
  return Number(await db.getSetting('syncLocalOnlyPhotos', 0)) || 0;
}

export async function fetchPhoto(id) {
  const room = await roomPath();
  if (!room) return null;
  return getJSON(`${room}/img/${id}`);
}

function itemData(it) {
  return {
    width: it.width || '', height: it.height || '', rim: it.rim || '',
    brand: it.brand || '', model: it.model || '', runflat: !!it.runflat,
    specs: it.specs || '', notes: it.notes || '', code: it.code || '',
    minQty: it.minQty == null ? null : Number(it.minQty),
    archived: !!it.archived,
    createdAt: it.createdAt || new Date().toISOString(),
  };
}

// ---------- الدخول المجهول ----------
async function token() {
  if (CONFIG && CONFIG.noAuth) return '';
  const cached = await db.getSetting('syncAuth', null);
  const now = Date.now();
  if (cached && cached.idToken && cached.expiresAt > now + 60000) return cached.idToken;
  if (cached && cached.refreshToken) {
    try {
      const res = await fetch(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(CONFIG.apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(cached.refreshToken)}`,
      });
      if (res.ok) {
        const j = await res.json();
        const next = {
          idToken: j.id_token, refreshToken: j.refresh_token,
          expiresAt: now + (Number(j.expires_in) || 3600) * 1000,
        };
        await db.setSetting('syncAuth', next);
        return next.idToken;
      }
    } catch (e) { /* fall through */ }
  }
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(CONFIG.apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  if (!res.ok) throw new Error('تعذر الدخول للسيرفر (' + res.status + ')');
  const j = await res.json();
  const next = { idToken: j.idToken, refreshToken: j.refreshToken, expiresAt: now + (Number(j.expiresIn) || 3600) * 1000 };
  await db.setSetting('syncAuth', next);
  return next.idToken;
}

async function withAuth(url) {
  const t = await token();
  if (!t) return url;
  return url + (url.includes('?') ? '&' : '?') + 'auth=' + encodeURIComponent(t);
}

// ---------- الشبكة ----------
async function put(path, body) {
  const res = await fetch(await withAuth(`${base()}/${path}.json`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PUT ${res.status}`);
  return res;
}

async function getJSON(path) {
  const res = await fetch(await withAuth(`${base()}/${path}.json`));
  if (!res.ok) throw new Error(`GET ${res.status}`);
  return res.json();
}

let chain = Promise.resolve();

function serial(fn) {
  const p = chain.then(fn);
  chain = p.then(() => {}, () => {});
  return p;
}

let flushChain = Promise.resolve();

export function flush() {
  // الطلبات بتتصف ورا بعضها بدل ما تتلغى لو فيه واحدة شغالة
  flushChain = flushChain.then(() => doFlush()).catch(() => {});
  return flushChain;
}

async function doFlush() {
  if (!configured()) return;
  const room = await roomPath();
  if (!room) return;
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    let pending = await getOutbox();
    while (pending.length) {
      const e = pending[0];
      await put(`${room}/log/${keyOf(e)}`, e);
      await serial(async () => {
        const cur = await getOutbox();
        await setOutbox(cur.filter((x) => x.id !== e.id));
      });
      pending = await getOutbox();
    }
    setStatus({ state: 'on', lastPush: new Date().toISOString(), error: '' });
  } catch (err) {
    setStatus({ state: 'error', error: String(err && err.message ? err.message : err) });
  }
}

export function pull() {
  // منع إن سحبتين يطبقوا نفس السطور في نفس اللحظة
  return serial(() => doPull());
}

async function doPull() {
  if (!configured()) return { applied: 0 };
  const room = await roomPath();
  if (!room) return { applied: 0 };
  try {
    const data = await getJSON(`${room}/log`);
    const rank = { item: 0, batch: 1, move: 2 };
    const entries = Object.values(data || {}).sort((a, b) =>
      (rank[a.kind] ?? 3) - (rank[b.kind] ?? 3) || (a.ts || 0) - (b.ts || 0));
    const applied = await getApplied();
    const fresh = entries.filter((e) => e && e.id && !applied.has(e.id));
    if (fresh.length && applier) {
      for (const e of fresh) await applier(e);
      await markApplied(fresh.map((e) => e.id));
    }
    setStatus({ state: 'on', lastPull: new Date().toISOString(), error: '' });
    return { applied: fresh.length };
  } catch (err) {
    setStatus({ state: 'error', error: String(err && err.message ? err.message : err) });
    return { applied: 0, error: true };
  }
}

function startStream() {
  if (typeof EventSource === 'undefined' || !configured()) return;
  stopStream();
  (async () => {
    const room = await roomPath();
    if (!room) return;
    try {
      stream = new EventSource(await withAuth(`${base()}/${room}/log.json`));
      const onEvent = () => { pull(); };
      stream.addEventListener('put', onEvent);
      stream.addEventListener('patch', onEvent);
      stream.onerror = () => { /* الفحص الدوري بيكمّل */ };
    } catch (e) { /* ignore */ }
  })();
}

function stopStream() {
  if (stream) { try { stream.close(); } catch (e) { /* ignore */ } stream = null; }
}

// ---------- الربط وفك الربط ----------
export async function link(code) {
  const clean = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
  if (clean.length < 8) throw new Error('الكود قصير — لازم 8 حروف على الأقل');
  await db.setSetting('syncRoom', clean);
  await db.setSetting('syncSince', new Date().toISOString());
  setStatus({ state: 'on' });
  await pull();
  await flush();
  start();
  return clean;
}

export async function unlink() {
  await db.setSetting('syncRoom', '');
  await db.setSetting('syncOutbox', []);
  stopStream();
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  setStatus({ state: 'off' });
}

export async function start() {
  if (!configured()) return;
  const room = await getRoom();
  if (!room) return;
  await pull();
  await flush();
  startStream();
  if (!pollTimer) {
    pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') pull();
    }, 20000);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => { flush(); pull(); });
  }
}

export function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const buf = new Uint8Array(16);
  try { crypto.getRandomValues(buf); } catch (e) { for (let i = 0; i < buf.length; i += 1) buf[i] = Math.floor(Math.random() * 256); }
  for (let i = 0; i < buf.length; i += 1) out += alphabet[buf[i] % alphabet.length];
  return out.match(/.{1,4}/g).join('-');
}
