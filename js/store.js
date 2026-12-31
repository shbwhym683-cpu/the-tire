// الحالة والعمليات: أصناف، دفعات، صور، حركات، بحث
import * as db from './db.js';
import * as sync from './sync.js';
import { normText, normCompact, itemName, uid, sizeLabel, sizeVariants, compressImage, makeThumb, hasRunflatSpec, cleanSpecsList } from './util.js';

export const state = {
  items: [],
  batches: [],
  images: [],
  movements: [],
  settings: { userName: 'المدير', defaultMin: 2 },
  ready: false,
};

export const itemIndex = new Map();

export async function loadAll() {
  const [items, batches, images, movements] = await Promise.all([
    db.all('items'), db.all('batches'), db.all('images'), db.all('movements'),
  ]);
  state.items = items;
  state.batches = batches;
  state.images = images;
  state.movements = movements;
  state.settings = {
    userName: await db.getSetting('userName', 'المدير'),
    defaultMin: Number(await db.getSetting('defaultMin', 2)) || 0,
  };
  buildIndex();
  await ensureBatches();
  state.ready = true;
  fixRunflatTypes();
}

// تصحيح نوع الأصناف القديمة اللي مواصفاتها فيها RUN FLAT / R-F
export async function fixRunflatTypes() {
  for (const it of state.items) {
    if (!it.runflat && hasRunflatSpec(it.specs)) {
      it.runflat = true;
      try { await db.put('items', it); } catch (e) { /* ignore */ }
    }
  }
  buildIndex();
}

export function buildIndex() {
  itemIndex.clear();
  const byItem = new Map();
  for (const b of state.batches) {
    if (!byItem.has(b.itemId)) byItem.set(b.itemId, []);
    byItem.get(b.itemId).push(b);
  }
  const imgCount = new Map();
  for (const im of state.images) {
    if (!im.batchId) imgCount.set(im.itemId, (imgCount.get(im.itemId) || 0) + 1);
  }
  for (const it of state.items) {
    const bs = (byItem.get(it.id) || []).slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    const total = bs.reduce((s, b) => s + (Number(b.qty) || 0), 0);
    const countries = [...new Set(bs.map((b) => b.country).filter(Boolean))];
    const dates = [...new Set(bs.map((b) => b.mdate).filter(Boolean))];
    const name = itemName(it);
    const hay = normText([
      name, sizeLabel(it), sizeVariants(it).join(' '), it.code, it.brand, it.model, it.specs, it.notes,
      it.runflat ? 'runflat رنفلات' : 'عادي',
      countries.join(' '), dates.join(' '), bs.map((b) => b.notes || '').join(' '),
    ].join(' '));
    itemIndex.set(it.id, {
      item: it, batches: bs, total, countries, dates, name,
      hay, hayCompact: hay.replace(/[^\p{L}\p{N}]/gu, ''),
      sizeCompact: normCompact(sizeLabel(it)),
      sizeText: normText(sizeLabel(it)).replace(/[^\p{L}\p{N}]/gu, ''),
      sizeDigits: sizeLabel(it).replace(/\D/g, ''),
      sizeCompacts: [...new Set(sizeVariants(it).map(normCompact))],
      brandCompact: normCompact(it.brand || ''),
      modelCompact: normCompact(it.model || ''),
      codeCompact: normCompact(it.code || ''),
      imagesCount: imgCount.get(it.id) || 0,
    });
  }
}

export function info(id) { return itemIndex.get(id); }
export function itemById(id) { return state.items.find((i) => i.id === id); }
export function batchesOf(id) { return state.batches.filter((b) => b.itemId === id).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')); }
export function imagesOf(itemId) { return state.images.filter((i) => i.itemId === itemId && !i.batchId).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')); }
export function batchImages(batchId) { return state.images.filter((i) => i.batchId === batchId).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')); }
export function imageById(id) { return state.images.find((i) => i.id === id); }

export function itemTotal(id) {
  return state.batches.filter((b) => b.itemId === id).reduce((s, b) => s + (Number(b.qty) || 0), 0);
}

export function minQtyOf(it) {
  const v = it && it.minQty;
  if (v === 0 || v === '0') return 0;
  return Number(v) || state.settings.defaultMin || 0;
}

export function statusOf(it) {
  const total = itemTotal(it.id);
  if (total <= 0) return 'out';
  if (total <= minQtyOf(it)) return 'low';
  return 'ok';
}

export const STATUS_LABEL = { out: 'غير متوفر', low: 'قارب على النفاد', ok: 'متوفر' };

// ---------- البحث ----------
export function searchItems(query, opts = {}) {
  const { status = 'all', sort = 'relevance', includeArchived = false } = opts;
  const q = normText(query || '');
  const qc = normCompact(query || '');
  const tokens = q ? q.split(' ').filter(Boolean) : [];
  const rows = [];

  for (const it of state.items) {
    if (!includeArchived && it.archived) continue;
    const idx = itemIndex.get(it.id);
    if (!idx) continue;
    const st = statusOf(it);
    if (status !== 'all' && status !== st) continue;

    let score = 0;
    const sc = idx.sizeCompacts || [];
    const sizeEq = sc.includes(qc) || (idx.sizeDigits && idx.sizeDigits === qc);
    const sizePrefix = sc.some((v) => v.startsWith(qc)) || (idx.sizeDigits || '').startsWith(qc);
    const sizeHas = sc.some((v) => v.includes(qc)) || (idx.sizeDigits || '').includes(qc);
    if (qc) {
      if (normCompact(idx.name) === qc) score = 100;
      else if (idx.codeCompact && idx.codeCompact === qc) score = 96;
      else if (sizeEq) score = 94;
      else if (sizePrefix) score = 82;
      else if (idx.sizeText && idx.sizeText.startsWith(qc)) score = 78;
      else if (idx.sizeText && idx.sizeText.includes(qc)) score = 70;
      else if (sizeHas) score = 66;
      else if (idx.brandCompact && idx.brandCompact.startsWith(qc)) score = 60;
      else if (idx.modelCompact && idx.modelCompact.startsWith(qc)) score = 56;
      else if (idx.hayCompact.includes(qc)) score = 44;
      else if (tokens.length > 1 && tokens.every((t) => idx.hay.includes(t))) score = 36;
      else score = 0;
    } else {
      score = 1;
    }
    if (score <= 0) continue;
    rows.push({ item: it, idx, score, status: st, total: idx.total });
  }

  rows.sort((a, b) => {
    if (sort === 'qty') return b.total - a.total;
    if (sort === 'newest') return (b.item.updatedAt || '').localeCompare(a.item.updatedAt || '');
    if (sort === 'name') return a.idx.name.localeCompare(b.idx.name, 'ar');
    return b.score - a.score || (b.item.updatedAt || '').localeCompare(a.item.updatedAt || '');
  });
  return rows;
}

// ---------- الأصناف ----------
function cleanPayload(data) {
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (k.startsWith('_')) continue;
    out[k] = v;
  }
  return out;
}

export async function createItem(data) {
  const now = new Date().toISOString();
  const item = cleanPayload({
    id: uid(),
    code: '', width: '', height: '', rim: '', brand: '', model: '',
    runflat: false, specs: '', notes: '', minQty: null,
    archived: false,
    createdAt: now, updatedAt: now,
    ...data,
  });
  await db.put('items', item);
  state.items.push(item);
  buildIndex();
  if (!sync.isApplying()) sync.notifyItem(item);
  return item;
}

export async function updateItem(id, data) {
  const item = itemById(id);
  if (!item) throw new Error('الصنف غير موجود');
  const next = cleanPayload({ ...item, ...data, id, updatedAt: new Date().toISOString() });
  await db.put('items', next);
  const i = state.items.findIndex((x) => x.id === id);
  state.items[i] = next;
  buildIndex();
  if (!sync.isApplying()) sync.notifyItem(next);
  return next;
}

export async function setArchived(id, archived) {
  return updateItem(id, { archived: !!archived });
}

export async function deleteItemForever(id) {
  const batches = state.batches.filter((b) => b.itemId === id);
  const imgs = state.images.filter((i) => i.itemId === id);
  const movs = state.movements.filter((m) => m.itemId === id);
  await db.removeMany('batches', batches.map((b) => b.id));
  await db.removeMany('images', imgs.map((i) => i.id));
  await db.removeMany('movements', movs.map((m) => m.id));
  await db.remove('items', id);
  state.items = state.items.filter((i) => i.id !== id);
  state.batches = state.batches.filter((b) => b.itemId !== id);
  state.images = state.images.filter((i) => i.itemId !== id);
  state.movements = state.movements.filter((m) => m.itemId !== id);
  buildIndex();
}

// ---------- الدفعات ----------
export async function addBatch(itemId, data) {
  const now = new Date().toISOString();
  const batch = cleanPayload({
    id: uid(),
    itemId,
    country: '', mdate: '', qty: 0, notes: '',
    createdAt: now, updatedAt: now,
    ...data,
  });
  batch.qty = Number(batch.qty) || 0;
  await db.put('batches', batch);
  state.batches.push(batch);
  if (!sync.isApplying()) {
    const it = itemById(itemId);
    if (it) sync.notifyBatch(it, batch, Number(batch.qty) || 0);
  }
  await updateItem(itemId, {}); // تحديث وقت التعديل
  buildIndex();
  return batch;
}

export async function updateBatch(id, data) {
  const batch = state.batches.find((b) => b.id === id);
  if (!batch) throw new Error('الدفعة غير موجودة');
  const next = cleanPayload({ ...batch, ...data, id, updatedAt: new Date().toISOString() });
  next.qty = Number(next.qty) || 0;
  await db.put('batches', next);
  const i = state.batches.findIndex((b) => b.id === id);
  state.batches[i] = next;
  buildIndex();
  return next;
}

// ---------- الحركات ----------
export async function logMovement(entry) {
  const row = {
    id: uid(),
    at: new Date().toISOString(),
    user: state.settings.userName || 'المدير',
    note: '',
    ...entry,
  };
  if (!sync.isApplying() && entry.synced !== false) {
    const since = await sync.getSince();
    if (since && String(row.at) >= since) row.synced = true;
  }
  await db.put('movements', row);
  state.movements.push(row);
  if (!sync.isApplying() && entry.synced !== false) {
    const it = itemById(row.itemId);
    const b = state.batches.find((x) => x.id === row.batchId);
    if (it && b) sync.notifyMove(it, { ...row, batch: b });
  }
  return row;
}

export async function moveQty({ itemId, batchId, type, qty, note = '' }) {
  const batch = state.batches.find((b) => b.id === batchId);
  const item = itemById(itemId);
  if (!batch || !item) throw new Error('البيانات غير مكتملة');
  const amount = Math.floor(Number(qty));
  if (!amount || amount <= 0) throw new Error('اكتب كمية صحيحة أكبر من صفر');
  const before = Number(batch.qty) || 0;
  if (type === 'out' && amount > before) {
    throw new Error(`الكمية المتاحة في الدفعة ${before} فردة فقط — لا يمكن سحب ${amount}`);
  }
  const after = type === 'out' ? before - amount : before + amount;
  const itemBefore = itemTotal(itemId);
  await updateBatch(batchId, { qty: after });
  const itemAfter = itemTotal(itemId);
  await logMovement({
    itemId, itemName: itemName(item), batchId,
    batchLabel: [batch.country, batch.mdate].filter(Boolean).join(' • ') || 'دفعة',
    type, qty: amount, before, after, itemBefore, itemAfter, note,
  });
  return { after, itemAfter };
}

// سحب من الصنف: بيتخصم من أقدم دفعة للأحدث، وكل دفعة ليها حركة
export async function withdrawFifo({ itemId, qty, note = '' }) {
  const item = itemById(itemId);
  if (!item) throw new Error('الصنف غير موجود');
  const amount = Math.floor(Number(qty));
  if (!amount || amount <= 0) throw new Error('اكتب كمية صحيحة أكبر من صفر');
  const available = itemTotal(itemId);
  if (amount > available) {
    throw new Error(`الكمية المتاحة ${available} فردة فقط — لا يمكن سحب ${amount}`);
  }
  const bs = batchesOf(itemId)
    .filter((b) => Number(b.qty) > 0)
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  let left = amount;
  const used = [];
  for (const b of bs) {
    if (left <= 0) break;
    const before = Number(b.qty) || 0;
    const take = Math.min(before, left);
    const itemBefore = itemTotal(itemId);
    await updateBatch(b.id, { qty: before - take });
    const itemAfter = itemTotal(itemId);
    await logMovement({
      itemId, itemName: itemName(item), batchId: b.id,
      batchLabel: [b.country, b.mdate].filter(Boolean).join(' • ') || 'دفعة',
      type: 'out', qty: take, before, after: before - take, itemBefore, itemAfter, note,
    });
    used.push({ batchId: b.id, take });
    left -= take;
  }
  return { itemAfter: itemTotal(itemId), used };
}

// تحويل البيانات القديمة: أي صنف ملوش دفعات ياخد دفعة واحدة ببياناته القديمة
export async function ensureBatches() {
  const has = new Set(state.batches.map((b) => b.itemId));
  for (const it of state.items) {
    if (has.has(it.id)) continue;
    const now = it.createdAt || new Date().toISOString();
    const b = {
      id: uid(), itemId: it.id,
      country: it.country || '', mdate: it.mdate || '',
      qty: Number(it.qty) || 0, notes: '',
      createdAt: now, updatedAt: now,
    };
    try {
      await db.put('batches', b);
      state.batches.push(b);
      has.add(it.id);
    } catch (e) { /* ignore */ }
  }
  buildIndex();
}

export async function setBatchQty(batchId, newQty, note = 'تعديل كمية بصلاحية إدارية') {
  const batch = state.batches.find((b) => b.id === batchId);
  if (!batch) throw new Error('الدفعة غير موجودة');
  const item = itemById(batch.itemId);
  const before = Number(batch.qty) || 0;
  const after = Math.max(0, Math.floor(Number(newQty) || 0));
  if (before === after) return { after, itemAfter: itemTotal(batch.itemId) };
  const itemBefore = itemTotal(batch.itemId);
  await updateBatch(batchId, { qty: after });
  const itemAfter = itemTotal(batch.itemId);
  await logMovement({
    itemId: batch.itemId, itemName: itemName(item), batchId,
    batchLabel: [batch.country, batch.mdate].filter(Boolean).join(' • ') || 'دفعة',
    type: after > before ? 'in' : 'out', qty: Math.abs(after - before),
    before, after, itemBefore, itemAfter, note,
  });
  return { after, itemAfter };
}

// ---------- الصور ----------
export async function addImages({ itemId, batchId = null, files, caption = '' }) {
  const out = [];
  for (const file of files) {
    const blob = await compressImage(file);
    const thumb = await makeThumb(blob);
    const row = {
      id: uid(), itemId, batchId: batchId || null,
      blob, thumb, caption, name: file.name || '', type: blob.type,
      createdAt: new Date().toISOString(),
    };
    await db.put('images', row);
    state.images.push(row);
    out.push(row);
  }
  buildIndex();
  if (!sync.isApplying()) {
    const it = itemById(itemId);
    const b = batchId ? state.batches.find((x) => x.id === batchId) : null;
    if (it) for (const row of out) sync.notifyImage(row, it, b);
  }
  return out;
}

export async function deleteImage(id) {
  await db.remove('images', id);
  state.images = state.images.filter((i) => i.id !== id);
  buildIndex();
}

export async function replaceImage(id, file) {
  const img = imageById(id);
  if (!img) return null;
  const blob = await compressImage(file);
  const thumb = await makeThumb(blob);
  const next = { ...img, blob, thumb, type: blob.type, createdAt: img.createdAt };
  await db.put('images', next);
  const i = state.images.findIndex((x) => x.id === id);
  state.images[i] = next;
  return next;
}

// ---------- إحصاءات ----------
// ---------- كشف التكرار ----------
export function specsKey(specs) {
  // الرن فلات عنصر واحد مهما اختلف شكله، وبيتقارن لوحده في findDuplicate
  return cleanSpecsList(specs || '')
    .map((t) => normText(t))
    .filter((t) => t && !/^(r|zr)$/.test(t) && !/^(runflat|rft|rf|zp|ssr|rof)$/.test(t))
    .sort()
    .join(' ');
}

// التكرار = نفس المقاس بالظبط (عرض/ارتفاع/جنط) + نفس الماركة + نفس الموديل.
// المواصفات مش جزء من الهوية: لو اختلفت بنورّيه الفرق في نافذة التكرار ويقرر بنفسه.
export function findDuplicate(data, excludeId = null) {
  const w = String(data.width || '').trim();
  const h = String(data.height || '').trim();
  const r = String(data.rim || '').trim();
  const brand = normText(data.brand || '');
  const model = normText(data.model || '');
  if (!w || !h || !r) return null;      // مقاس ناقص = مفيش تكرار
  if (!brand || !model) return null;    // ماركة أو موديل ناقص = مفيش تكرار
  for (const it of state.items) {
    if (it.archived) continue;
    if (excludeId && it.id === excludeId) continue;
    if (String(it.width || '').trim() !== w) continue;
    if (String(it.height || '').trim() !== h) continue;
    if (String(it.rim || '').trim() !== r) continue;
    if (normText(it.brand || '') !== brand) continue;
    if (normText(it.model || '') !== model) continue;
    return it;
  }
  return null;
}

// مجموع الحركات المتزامنة لدفعة (بعد الربط بس)
export function syncedDelta(batchId) {
  return state.movements
    .filter((m) => m.batchId === batchId && m.synced)
    .reduce((sum, m) => sum + (m.type === 'in' ? Number(m.qty) || 0 : -(Number(m.qty) || 0)), 0);
}

export function stats() {
  const active = state.items.filter((i) => !i.archived);
  let total = 0, available = 0, out = 0, low = 0;
  for (const it of active) {
    const t = itemTotal(it.id);
    total += t;
    if (t <= 0) out++;
    else if (t <= minQtyOf(it)) low++;
    if (t > 0) available++;
  }
  return {
    totalQty: total,
    items: active.length,
    batches: state.batches.filter((b) => active.some((i) => i.id === b.itemId)).length,
    available,
    out,
    low,
    images: state.images.length,
    movements: state.movements.length,
  };
}

export function recentMovements(n = 8) {
  return state.movements.slice().sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, n);
}
