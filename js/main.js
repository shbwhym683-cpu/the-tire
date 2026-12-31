// نقطة التشغيل: التوجيه، الشريط العلوي، الأحداث، النوافذ، التصدير
import {
  state, loadAll, createItem, updateItem, addBatch, updateBatch, moveQty, setBatchQty,
  addImages, deleteImage, setArchived, deleteItemForever, itemById, itemTotal,
  batchesOf, imagesOf, batchImages, imageById, searchItems, stats, logMovement, findDuplicate,
  withdrawFifo, addBatch as storeAddBatch, buildIndex, syncedDelta,
} from './store.js';
import * as dbjs from './db.js';
import * as sync from './sync.js';
import {
  ui, viewHome, viewInventory, viewItem, viewItemForm, viewMovements, viewReports,
  viewSettings, viewArchive, renderItemList, renderMovements, movRow, titleFor,
  imgURL, thumbURL, forgetImage, itemCard,
} from './views.js';
import {
  esc, fmtNum, fmtDateTime, itemName, batchLabel, sizeLabel, parseSizeInput, icon,
  toCSV, downloadText, downloadBlob, blobToDataURL, dataURLToBlob, todayISO, uid,
  parsePasteLine, parsePasteBlock, normalizeMdate, cleanSpecsList, isPollutedItem, cleanPollutedItem, isRunflatText, makeThumb,
} from './util.js';

const app = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');
const toastRoot = document.getElementById('toast-root');
let deferredPrompt = null;
let confirmResolve = null;

// ---------- توست ----------
export function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  toastRoot.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 2400);
  setTimeout(() => el.remove(), 2800);
}

// ---------- نوافذ ----------
function openModal(html) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-act="backdrop"><div class="modal">${html}</div></div>`;
  document.body.style.overflow = 'hidden';
}

export function closeModal() {
  modalRoot.innerHTML = '';
  document.body.style.overflow = '';
  if (confirmResolve) { const r = confirmResolve; confirmResolve = null; r(false); }
}

function askConfirm({ title, text = '', okLabel = 'تأكيد', danger = false }) {
  return new Promise((resolve) => {
    confirmResolve = resolve;
    openModal(`
      <h3>${esc(title)}</h3>
      <div class="sub">${esc(text)}</div>
      <div class="btn-row">
        <button class="btn" data-act="confirm-no">إلغاء</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" data-act="confirm-yes">${esc(okLabel)}</button>
      </div>`);
  });
}

// ---------- اختيار ملفات ----------
function captureDraft(form) {
  if (!form) return;
  const fd = new FormData(form);
  const d = {};
  for (const k of ['width', 'height', 'rim', 'brand', 'model', 'specs', 'code', 'notes', 'minQty', 'b_country', 'b_mdate', 'b_qty']) {
    if (fd.has(k)) d[k] = String(fd.get(k) ?? '');
  }
  d.runflat = fd.get('runflat') === '1';
  const sizeEl = form.querySelector('#f-size');
  if (sizeEl) d.size = sizeEl.value;
  if (form.dataset.id) d.id = form.dataset.id;
  ui.formDraft = d;
}

function persistDraft(form) {
  if (!form) return;
  captureDraft(form);
  try { sessionStorage.setItem('tireFormDraft', JSON.stringify(ui.formDraft || {})); } catch (e) { /* ignore */ }
}

function restoreDraft(id) {
  if (ui.formDraft || id) return;
  try {
    const raw = sessionStorage.getItem('tireFormDraft');
    if (raw) {
      const d = JSON.parse(raw);
      if (d && Object.keys(d).length) ui.formDraft = d;
    }
  } catch (e) { /* ignore */ }
}

function pickFiles({ multiple = true } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = multiple;
    input.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const files = Array.from(input.files || []);
      input.remove();
      resolve(files);
    });
    input.click();
  });
}

function pickJSON() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const f = (input.files || [])[0];
      input.remove();
      resolve(f || null);
    });
    input.click();
  });
}

// ---------- التوجيه ----------
function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/').filter(Boolean);
  if (!parts.length) return { name: 'home' };
  const [p0, p1] = parts;
  if (p0 === 'inventory') return { name: 'inventory' };
  if (p0 === 'item' && p1) return { name: 'item', id: p1 };
  if (p0 === 'new') return { name: 'new' };
  if (p0 === 'edit' && p1) return { name: 'edit', id: p1 };
  if (p0 === 'movements') return { name: 'movements' };
  if (p0 === 'reports') return { name: 'reports' };
  if (p0 === 'settings') return { name: 'settings' };
  if (p0 === 'archive') return { name: 'archive' };
  return { name: 'home' };
}

const NAV = [
  ['#/', 'الرئيسية', icon('home', 22), 'home'],
  ['#/inventory', 'المخزن', icon('box', 22), 'inventory'],
  ['#/movements', 'الحركات', icon('moves', 22), 'movements'],
  ['#/reports', 'التقارير', icon('chart', 22), 'reports'],
];

function renderTopbar(route) {
  const back = ['item', 'new', 'edit', 'archive', 'settings'].includes(route.name);
  const title = titleFor(route);
  document.getElementById('topbar').innerHTML = back
    ? `<button class="iconbtn" data-act="back" aria-label="رجوع">${icon('back', 22)}</button>
       <div class="title">${esc(title)}</div>
       <div class="spacer"></div>
       <button class="iconbtn" data-act="go" data-href="#/settings" aria-label="الإعدادات">${icon('gear', 21)}</button>`
    : `<div class="brand"><span class="dot">${icon('tire', 22)}</span><span>ذا تاير</span></div>
       <div class="spacer"></div>
       <button class="iconbtn" data-act="go" data-href="#/new" aria-label="إضافة">${icon('plus', 22)}</button>
       <button class="iconbtn" data-act="go" data-href="#/settings" aria-label="الإعدادات">${icon('gear', 21)}</button>`;
}

function renderNav(route) {
  document.getElementById('bottomnav').innerHTML = NAV.map(([href, label, ico, key]) =>
    `<a href="${href}" class="${route.name === key ? 'active' : ''}"><span class="ico">${ico}</span>${label}</a>`).join('');
}

export function render({ keepScroll = false } = {}) {
  const route = parseRoute();
  renderTopbar(route);
  renderNav(route);
  let html = '';
  if (route.name === 'new') restoreDraft(null);
  switch (route.name) {
    case 'home': html = viewHome(); break;
    case 'inventory': html = viewInventory(); break;
    case 'item': html = viewItem(route.id); break;
    case 'new': html = viewItemForm(null); break;
    case 'edit': html = viewItemForm(route.id); break;
    case 'movements': html = viewMovements(); break;
    case 'reports': html = viewReports(); break;
    case 'settings': html = viewSettings(); updateStorage(); break;
    case 'archive': html = viewArchive(); break;
  }
  app.innerHTML = html;
  if (!keepScroll) window.scrollTo({ top: 0 });
  if (ui.jumpBatches && route.name === 'item' && route.id === ui.jumpBatches) {
    ui.jumpBatches = null;
    requestAnimationFrame(scrollToBatches);
  }
}

function scrollToBatches() {
  const el = document.getElementById('batches');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- المزامنة ----------
async function refreshSyncState() {
  const st = sync.status();
  let photoText = '—';
  try {
    const ps = await sync.photoStats();
    const localOnly = await sync.localOnlyPhotos();
    photoText = `${(ps.bytes / 1024 / 1024).toFixed(1)} ميجا من ${Math.round(ps.budget / 1024 / 1024)} ميجا`;
    if (localOnly) photoText += ` · ${localOnly} صورة على الجهاز ده بس`;
  } catch (e) { /* ignore */ }
  ui.sync = {
    configured: sync.configured(),
    room: await sync.getRoom(),
    pending: await sync.pendingCount(),
    photoText,
    ...st,
  };
}

async function initSync() {
  await refreshSyncState();
  sync.setApplier(applyRemoteEntry);
  sync.onStatus(async () => {
    await refreshSyncState();
    if (parseRoute().name === 'settings') render({ keepScroll: true });
  });
  if (sync.configured() && ui.sync.room) {
    try { await sync.start(); } catch (e) { /* ignore */ }
    await refreshSyncState();
  }
}

function findItemBySyncKey(key) {
  return state.items.find((it) => sync.itemKey(it) === key) || null;
}

function batchIdFromKey(key) {
  const parts = String(key || '').split('~');
  return parts[parts.length - 1] || '';
}

async function applyRemoteEntry(entry) {
  if (!entry || !entry.kind) return;
  await sync.withRemote(async () => {
    if (entry.kind === 'item') {
      const d = entry.data || {};
      const local = findItemBySyncKey(entry.key);
      if (!local) {
        await createItem({
          width: d.width || '', height: d.height || '', rim: d.rim || '',
          brand: d.brand || '', model: d.model || '', runflat: !!d.runflat,
          specs: d.specs || '', notes: d.notes || '', code: d.code || '',
          minQty: d.minQty == null ? null : Number(d.minQty),
          archived: !!d.archived,
          createdAt: d.createdAt || new Date().toISOString(),
        });
        return;
      }
      const patch = {};
      for (const [k, v] of Object.entries(d)) {
        const cur = local[k];
        if ((cur === '' || cur == null) && v !== '' && v != null) patch[k] = v;
      }
      // المواصفات: اتحاد الاتنين من غير تكرار
      const merged = cleanSpecsList([local.specs, d.specs].filter(Boolean).join(' · '));
      const mergedTxt = merged.join(' ');
      if (mergedTxt && mergedTxt !== String(local.specs || '')) patch.specs = mergedTxt;
      if (d.runflat && !local.runflat) patch.runflat = true;
      if (Object.keys(patch).length) await updateItem(local.id, patch);
      return;
    }
    if (entry.kind === 'batch') {
      const item = findItemBySyncKey(entry.itemKey);
      if (!item) return;
      const country = (entry.data && entry.data.country) || '';
      const mdate = (entry.data && entry.data.mdate) || '';
      let batch = state.batches.find((b) => b.itemId === item.id
        && String(b.country || '') === country && String(b.mdate || '') === mdate);
      if (!batch) {
        batch = await storeAddBatch(item.id, {
          country, mdate,
          qty: Number(entry.opening) || 0,
          createdAt: (entry.data && entry.data.createdAt) || new Date().toISOString(),
        });
      }
      const key = sync.batchKey(entry.itemKey, { country, mdate });
      const base = await sync.bumpBase(key, Number(entry.opening) || 0);
      const qty = Math.max(0, base + syncedDelta(batch.id));
      if (Number(batch.qty) !== qty) await updateBatch(batch.id, { qty });
      return;
    }
    if (entry.kind === 'image') {
      const item = findItemBySyncKey(entry.itemKey);
      if (!item) return;
      if (state.images.some((im) => im.id === entry.id)) return;
      const d = entry.data || {};
      const payload = await sync.fetchPhoto(entry.id);
      if (!payload || !payload.data) return;
      const blob = dataURLToBlob(payload.data);
      const thumb = await makeThumb(blob);
      const row = {
        id: entry.id, itemId: item.id,
        batchId: null,
        blob, thumb, caption: d.caption || '',
        name: d.name || '', type: d.type || 'image/jpeg',
        createdAt: d.createdAt || new Date().toISOString(),
        remote: true,
      };
      await dbjs.put('images', row);
      state.images.push(row);
      buildIndex();
      return;
    }
    if (entry.kind === 'move') {
      const item = findItemBySyncKey(entry.itemKey);
      if (!item) return;
      const country = (entry.data && entry.data.country) || '';
      const mdate = (entry.data && entry.data.mdate) || '';
      const batch = state.batches.find((b) => b.itemId === item.id
        && String(b.country || '') === country && String(b.mdate || '') === mdate)
        || state.batches.find((b) => b.itemId === item.id);
      if (!batch) return;
      if (state.movements.some((m) => m.id === entry.id)) return;
      const before = Number(batch.qty) || 0;
      const row = {
        id: entry.id,
        at: entry.at || new Date(entry.ts || Date.now()).toISOString(),
        user: entry.user || '', note: entry.note || '',
        itemId: item.id, itemName: itemName(item), batchId: batch.id,
        batchLabel: [batch.country, batch.mdate].filter(Boolean).join(' • ') || 'دفعة',
        type: entry.type, qty: Number(entry.qty) || 0,
        before, after: before, itemBefore: itemTotal(item.id), itemAfter: itemTotal(item.id),
        synced: true,
      };
      await dbjs.put('movements', row);
      state.movements.push(row);
      const key = sync.batchKey(entry.itemKey, batch);
      const base = await sync.baseOf(key);
      const after = Math.max(0, base + syncedDelta(batch.id));
      row.after = after;
      row.itemAfter = itemTotal(item.id) - before + after;
      await dbjs.put('movements', row);
      await updateBatch(batch.id, { qty: after });
      buildIndex();
    }
  });
  render({ keepScroll: true });
}

async function migrateIntoRoom() {
  const now = new Date().toISOString();
  await dbjs.setSetting('syncSince', now);
  const items = state.items.slice();
  for (const it of items) {
    await sync.notifyItem(it);
    for (const b of batchesOf(it.id)) {
      const key = sync.batchKey(sync.itemKey(it), b);
      await sync.bumpBase(key, Number(b.qty) || 0);
      await sync.notifyBatch(it, b, Number(b.qty) || 0);
    }
    for (const img of imagesOf(it.id)) {
      const b = img.batchId ? state.batches.find((x) => x.id === img.batchId) : null;
      await sync.notifyImage(img, it, b);
    }
  }
  await sync.flush();
}

async function updateStorage() {
  const el = document.getElementById('storage-size');
  if (!el) return;
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const { usage } = await navigator.storage.estimate();
      el.textContent = `${(usage / 1024 / 1024).toFixed(1)} ميجا`;
    } else el.textContent = '—';
  } catch { el.textContent = '—'; }
}

// ---------- نوافذ الكميات ----------
function openQtyModal(itemId, batchId, type) {
  const it = itemById(itemId);
  if (!it) return;
  const bs = batchesOf(itemId);
  const isIn = type === 'in';
  if (!bs.length) {
    toast('الصنف مفيش عليه دفعات — أضف دفعة الأول', 'err');
    openBatchModal(itemId, null);
    return;
  }
  const usable = isIn ? bs : bs.filter((b) => Number(b.qty) > 0);
  if (!usable.length) {
    toast('مفيش كمية متاحة للسحب في أي دفعة', 'err');
    return;
  }
  const opts = usable.map((b) =>
    `<option value="${b.id}" ${b.id === batchId ? 'selected' : ''}>${esc(batchLabel(b))} — متاح ${fmtNum(b.qty)}</option>`).join('');
  openModal(`
    <h3>${isIn ? 'إضافة كمية' : 'سحب كمية'}</h3>
    <div class="sub">${esc(itemName(it))} • الإجمالي الحالي ${fmtNum(itemTotal(itemId))}</div>
    <form data-form="qty" data-item="${itemId}" data-type="${type}">
      ${isIn ? `<div class="field">
        <label>الدفعة</label>
        <select class="input" name="batch" id="q-batch">
          ${opts}
          <option value="__new">+ دفعة جديدة</option>
        </select>
      </div>
      <div id="new-batch-fields" class="hidden">
        <div class="grid-2">
          <div class="field"><label>بلد المنشأ</label><input class="input" name="country" placeholder="ألمانيا"></div>
          <div class="field"><label>تاريخ التصنيع</label><input class="input" name="mdate" placeholder="2426"></div>
        </div>
      </div>` : `<div class="field">
        <label>من أنهي دفعة؟</label>
        <select class="input" name="batch" id="q-batch">
          <option value="">الأقدم الأول (افتراضي)</option>
          ${usable.map((b) => `<option value="${b.id}">${esc(batchLabel(b))} — متاح ${fmtNum(b.qty)}</option>`).join('')}
        </select>
      </div>`}
      <div class="field">
        <label>الكمية</label>
        <input class="input" name="qty" inputmode="numeric" value="1" required>
      </div>
      <div class="field">
        <label>ملاحظة (اختياري)</label>
        <input class="input" name="note" placeholder="مثال: وصل شحنة، بيع للعميل…">
      </div>
      <div class="btn-row">
        <button type="button" class="btn" data-act="close-modal">إلغاء</button>
        <button type="submit" class="btn ${isIn ? 'ok' : 'danger'}">${isIn ? 'تأكيد الإضافة' : 'تأكيد السحب'}</button>
      </div>
    </form>`);
  const qty = modalRoot.querySelector('input[name="qty"]');
  if (qty) { qty.focus(); qty.select(); }
}

function openBatchModal(itemId, batchId) {
  const it = itemById(itemId);
  const b = batchId ? state.batches.find((x) => x.id === batchId) : null;
  openModal(`
    <h3>${b ? 'تعديل دفعة' : 'دفعة جديدة'}</h3>
    <div class="sub">${esc(itemName(it || {}))}</div>
    <form data-form="batch" data-item="${itemId}" data-id="${b ? b.id : ''}">
      <div class="grid-2">
        <div class="field"><label>بلد المنشأ</label><input class="input" name="country" value="${esc(b?.country || '')}" placeholder="ألمانيا / إيطاليا"></div>
        <div class="field"><label>تاريخ التصنيع</label><input class="input" name="mdate" value="${esc(b?.mdate || '')}" placeholder="2024 أو 2024-W12"></div>
      </div>
      <div class="field">
        <label>${b ? 'الكمية الحالية (تعديل إداري مسجّل)' : 'الكمية'}</label>
        <input class="input" name="qty" inputmode="numeric" value="${b ? Number(b.qty) || 0 : 0}">
      </div>
      <div class="field"><label>ملاحظات الدفعة</label><input class="input" name="notes" value="${esc(b?.notes || '')}" placeholder="اختياري"></div>
      <div class="btn-row">
        <button type="button" class="btn" data-act="close-modal">إلغاء</button>
        <button type="submit" class="btn primary">${b ? 'حفظ' : 'إضافة الدفعة'}</button>
      </div>
    </form>`);
}

function openDuplicateModal(dup, form) {
  const fd = new FormData(form);
  const country = String(fd.get('b_country') || '').trim();
  const mdate = normalizeMdate(fd.get('b_mdate'));
  const qty = parseInt(fd.get('b_qty') || '0', 10) || 0;
  const total = itemTotal(dup.id);
  const bs = batchesOf(dup.id);
  const countries = [...new Set(bs.map((b) => b.country).filter(Boolean))].join(' / ') || '—';
  const dates = [...new Set(bs.map((b) => b.mdate).filter(Boolean))].join(' / ') || '—';
  const fdSpecs = cleanSpecsList(String(fd.get('specs') || '')).join(' · ');
  const oldSpecs = cleanSpecsList(dup.specs).join(' · ');
  const specsDiff = fdSpecs && oldSpecs && fdSpecs !== oldSpecs ? { old: oldSpecs, now: fdSpecs } : null;
  openModal(`
    <h3>الصنف موجود بالفعل</h3>
    <div class="sub">نفس المقاس والماركة والموديل والمواصفات موجودين في المخزن — مش هنعمل صنف مكرر.</div>
    <div class="datablock">
      <div class="dr"><span class="dk">المقاس:</span><span class="dv" dir="ltr">${esc(sizeLabel(dup))}</span></div>
      <div class="dr"><span class="dk">الماركة:</span><span class="dv" dir="ltr">${esc(dup.brand || '—')}</span></div>
      <div class="dr"><span class="dk">الموديل:</span><span class="dv" dir="ltr">${esc(dup.model || '—')}</span></div>
      <div class="dr"><span class="dk">النوع:</span><span class="dv">${dup.runflat ? 'رن فلات' : 'عادي'}</span></div>
      <div class="dr"><span class="dk">المواصفات:</span><span class="dv" dir="ltr">${esc(cleanSpecsList(dup.specs).join(' · ') || '—')}</span></div>
      <div class="dr"><span class="dk">بلد المنشأ:</span><span class="dv">${esc(countries)}</span></div>
      <div class="dr"><span class="dk">تاريخ التصنيع:</span><span class="dv">${esc(dates)}</span></div>
    </div>
    <div class="kv" style="margin-top:10px"><span class="k">الكمية الحالية</span><span class="v" style="color:var(--accent);font-size:1.1rem">${fmtNum(total)} فردة</span></div>
    <div class="kv"><span class="k">عدد الدفعات</span><span class="v">${fmtNum(bs.length)}</span></div>
    <div class="btn-row" style="margin-top:14px">
      <button class="btn primary" data-act="dup-add" data-id="${dup.id}">${qty ? `إضافة ${fmtNum(qty)} على الكمية الموجودة` : 'إضافة كمية على الصنف ده'}</button>
    </div>
    <div class="btn-row" style="margin-top:8px">
      <button class="btn" data-act="dup-open" data-id="${dup.id}">افتح الصنف الموجود</button>
      <button class="btn" data-act="dup-new">أضف كصنف منفصل</button>
    </div>
    <div class="btn-row" style="margin-top:8px">
      <button class="btn ghost" data-act="close-modal">رجوع للتعديل</button>
    </div>
    ${specsDiff ? `<div class="hint" style="color:var(--warn)">المواصفات مختلفة: الموجود «${esc(specsDiff.old)}» — الجديد «${esc(specsDiff.now)}». لو ده منتج مختلف فعلاً اختار «أضف كصنف منفصل».</div>` : ''}
    ${country || mdate || qty ? `<div class="hint">هيتم إنشاء دفعة جديدة (${esc(country || 'بدون بلد')} • ${esc(mdate || 'بدون تاريخ')}) بكمية ${fmtNum(qty)}.</div>` : ''}
  `);
}

// ---------- عارض الصور ----------
function openLightbox(imageId) {
  const im = imageById(imageId);
  if (!im) return;
  const url = imgURL(imageId);
  openModal(`
    <div style="display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div style="font-weight:800;font-size:.95rem">${esc(im.caption || 'صورة')}</div>
        <button class="iconbtn" data-act="close-modal">${icon('close', 18)}</button>
      </div>
      <div style="background:#000;border-radius:14px;overflow:hidden;display:grid;place-items:center;max-height:64vh">
        <img src="${url}" alt="" style="max-height:64vh;width:auto;object-fit:contain">
      </div>
      <div class="btn-row">
        <a class="btn" href="${url}" download="tire-${im.id}.jpg">${icon('download', 17)} تنزيل الصورة</a>
        <button class="btn danger" data-act="del-image" data-id="${im.id}">🗑️ حذف</button>
      </div>
    </div>`);
}

// ---------- التصدير ----------
const STATUS_TXT = { out: 'غير متوفر', low: 'قارب على النفاد', ok: 'متوفر' };

function itemRows(items) {
  return items.map((it) => {
    const bs = batchesOf(it.id);
    const total = bs.reduce((s, b) => s + (Number(b.qty) || 0), 0);
    const min = it.minQty ?? state.settings.defaultMin ?? 0;
    const st = total <= 0 ? 'out' : total <= Number(min) ? 'low' : 'ok';
    return [
      it.code || '', sizeLabel(it), it.width || '', it.height || '', it.rim || '',
      it.brand || '', it.model || '', it.runflat ? 'RUNFLAT' : 'عادي', it.specs || '',
      total, STATUS_TXT[st], min, bs.length,
      [...new Set(bs.map((b) => b.country).filter(Boolean))].join(' / '),
      [...new Set(bs.map((b) => b.mdate).filter(Boolean))].join(' / '),
      it.notes || '', itemName(it),
    ];
  });
}

const ITEM_HEADERS = ['الكود', 'المقاس', 'العرض', 'الارتفاع', 'الجنط', 'الماركة', 'الموديل', 'النوع', 'المواصفات', 'إجمالي الكمية', 'الحالة', 'حد التنبيه', 'عدد الدفعات', 'بلدان المنشأ', 'تواريخ التصنيع', 'ملاحظات', 'الاسم الكامل'];

function movementsRows(list) {
  return list.map((m) => [
    fmtDateTime(m.at), m.itemName || '', m.batchLabel || '', m.type === 'in' ? 'إضافة' : 'سحب',
    m.qty, m.before, m.after, m.user || '', m.note || '',
  ]);
}

const MOV_HEADERS = ['التاريخ والوقت', 'الصنف', 'الدفعة', 'نوع العملية', 'الكمية', 'قبل', 'بعد', 'المستخدم', 'ملاحظات'];

function exportReport(key) {
  const active = state.items.filter((i) => !i.archived);
  const date = todayISO();
  const save = (name, headers, rows) => {
    downloadText(`${name}-${date}.csv`, toCSV(headers, rows));
    toast(`تم تصدير ${fmtNum(rows.length)} سطر`, 'ok');
  };
  if (key === 'all-items') return save('tires-items', ITEM_HEADERS, itemRows(active));
  if (key === 'available') {
    const rows = itemRows(active).filter((r) => Number(r[9]) > 0);
    return save('tires-available', ITEM_HEADERS, rows);
  }
  if (key === 'out') return save('tires-out-of-stock', ITEM_HEADERS, itemRows(active).filter((r) => Number(r[9]) <= 0));
  if (key === 'low') {
    const rows = itemRows(active).filter((r) => { const t = Number(r[9]); return t > 0 && t <= Number(r[11]); });
    return save('tires-low-stock', ITEM_HEADERS, rows);
  }
  if (key === 'batches') {
    const rows = [];
    for (const it of active) {
      for (const b of batchesOf(it.id)) {
        rows.push([itemName(it), it.code || '', b.country || '', b.mdate || '', Number(b.qty) || 0, b.notes || '', fmtDateTime(b.createdAt)]);
      }
    }
    return save('tires-batches', ['الصنف', 'الكود', 'بلد المنشأ', 'تاريخ التصنيع', 'الكمية', 'ملاحظات', 'تاريخ الإضافة'], rows);
  }
  if (key === 'countries') {
    const agg = new Map();
    for (const it of active) {
      for (const b of batchesOf(it.id)) {
        const c = b.country || 'غير محدد';
        const a = agg.get(c) || { qty: 0, batches: 0, items: new Set() };
        a.qty += Number(b.qty) || 0; a.batches += 1; a.items.add(it.id);
        agg.set(c, a);
      }
    }
    const rows = [...agg.entries()].sort((a, b) => b[1].qty - a[1].qty)
      .map(([c, a]) => [c, a.batches, a.items.size, a.qty]);
    return save('tires-countries', ['البلد', 'عدد الدفعات', 'عدد الأصناف', 'إجمالي الكمية'], rows);
  }
  if (key === 'in') return save('tires-movements-in', MOV_HEADERS, movementsRows(state.movements.filter((m) => m.type === 'in')));
  if (key === 'out-mov') return save('tires-movements-out', MOV_HEADERS, movementsRows(state.movements.filter((m) => m.type === 'out')));
  if (key === 'all-mov') return save('tires-movements-all', MOV_HEADERS, movementsRows(state.movements.slice().sort((a, b) => (a.at || '').localeCompare(b.at || ''))));
}

// ---------- النسخ الاحتياطي ----------
async function doBackup() {
  toast('بجهّز النسخة…');
  const images = [];
  for (const im of state.images) {
    images.push({
      id: im.id, itemId: im.itemId, batchId: im.batchId || null, caption: im.caption || '',
      name: im.name || '', type: im.type || '', createdAt: im.createdAt,
      data: await blobToDataURL(im.blob),
      thumbData: im.thumb ? await blobToDataURL(im.thumb) : null,
    });
  }
  const payload = {
    app: 'tire-inventory', version: 1, exportedAt: new Date().toISOString(),
    settings: state.settings, items: state.items, batches: state.batches,
    movements: state.movements, images,
  };
  downloadBlob(`the-tire-backup-${todayISO()}.json`,
    new Blob([JSON.stringify(payload)], { type: 'application/json' }));
  toast('تم تنزيل النسخة الاحتياطية', 'ok');
}

async function doRestore() {
  const file = await pickJSON();
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast('الملف مش نسخة صحيحة', 'err');
    return;
  }
  if (!data || data.app !== 'tire-inventory' || !Array.isArray(data.items)) {
    toast('الملف مش نسخة من التطبيق ده', 'err');
    return;
  }
  const ok = await askConfirm({
    title: 'استرجاع النسخة',
    text: `هيتم استبدال كل البيانات الحالية بـ ${data.items.length} صنف و${(data.images || []).length} صورة من النسخة. متأكد؟`,
    okLabel: 'استرجاع', danger: true,
  });
  if (!ok) return;
  const db = await import('./db.js');
  await db.clear('items'); await db.clear('batches'); await db.clear('movements'); await db.clear('images');
  await db.putMany('items', data.items || []);
  await db.putMany('batches', data.batches || []);
  await db.putMany('movements', data.movements || []);
  const imgs = (data.images || []).map((im) => ({
    id: im.id, itemId: im.itemId, batchId: im.batchId || null, caption: im.caption || '',
    name: im.name || '', type: im.type || '', createdAt: im.createdAt,
    blob: dataURLToBlob(im.data),
    thumb: im.thumbData ? dataURLToBlob(im.thumbData) : dataURLToBlob(im.data),
  }));
  await db.putMany('images', imgs);
  if (data.settings) {
    await db.setSetting('userName', data.settings.userName || 'المدير');
    await db.setSetting('defaultMin', data.settings.defaultMin ?? 2);
  }
  await loadAll();
  render();
  toast('تم استرجاع النسخة', 'ok');
}

// ---------- الأحداث ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const id = el.dataset.id;

  // عناصر داخل نموذج
  if (act === 'backdrop') {
    if (e.target === el) closeModal();
    return;
  }
  if (act === 'close-modal') { closeModal(); return; }
  if (act === 'confirm-yes') { const r = confirmResolve; confirmResolve = null; modalRoot.innerHTML = ''; document.body.style.overflow = ''; if (r) r(true); return; }
  if (act === 'confirm-no') { closeModal(); return; }

  if (act === 'go') { location.hash = el.dataset.href; return; }
  if (act === 'back') { history.length > 1 ? history.back() : (location.hash = '#/'); return; }
  if (act === 'open-item') { location.hash = `#/item/${id}`; return; }

  if (act === 'filter') { ui.status = el.dataset.status; render(); return; }
  if (act === 'mov-type') { ui.movType = el.dataset.v; render(); return; }
  if (act === 'clear-search') { ui.query = ''; render(); return; }

  if (act === 'open-batches') {
    ui.jumpBatches = id;
    if (location.hash === `#/item/${id}`) { scrollToBatches(); } else { location.hash = `#/item/${id}`; }
    return;
  }
  if (act === 'qty-in' || act === 'qty-out') {
    openQtyModal(id, el.dataset.batch || null, act === 'qty-in' ? 'in' : 'out');
    return;
  }
  if (act === 'add-batch') { openBatchModal(id, null); return; }
  if (act === 'edit-batch') { const b = state.batches.find((x) => x.id === id); if (b) openBatchModal(b.itemId, b.id); return; }

  if (act === 'view-image') { openLightbox(id); return; }

  if (act === 'del-image') {
    const ok = await askConfirm({ title: 'حذف الصورة', text: 'الصورة هتتشال من الصنف نهائيًا.', okLabel: 'حذف', danger: true });
    if (!ok) return;
    await deleteImage(id);
    forgetImage(id);
    closeModal();
    render();
    toast('تم حذف الصورة');
    return;
  }

  if (act === 'pick-item-images' || act === 'pick-form-images') {
    const files = await pickFiles();
    if (!files.length) return;
    if (act === 'pick-form-images') {
      const { compressImage, makeThumb } = await import('./util.js');
      captureDraft(document.querySelector('form[data-form="item"]'));
      for (const f of files) {
        const blob = await compressImage(f);
        const thumb = await makeThumb(blob);
        ui.pendingImages.push({ file: f, blob, thumb, url: URL.createObjectURL(thumb) });
      }
      render({ keepScroll: true });
      toast(`تم إضافة ${fmtNum(files.length)} صورة — هتتحفظ مع الصنف`, 'ok');
    } else {
      await addImages({ itemId: id, files });
      render({ keepScroll: true });
      toast('تم حفظ الصور', 'ok');
    }
    return;
  }

  if (act === 'del-pending') {
    captureDraft(document.querySelector('form[data-form="item"]'));
    const i = Number(el.dataset.idx);
    const p = ui.pendingImages[i];
    if (p) { URL.revokeObjectURL(p.url); ui.pendingImages.splice(i, 1); }
    render({ keepScroll: true });
    return;
  }

  if (act === 'batch-images') {
    const batchId = id;
    const itemId = el.dataset.item;
    const files = await pickFiles();
    if (!files.length) return;
    await addImages({ itemId, batchId, files });
    render({ keepScroll: true });
    toast('تم حفظ صور الدفعة', 'ok');
    return;
  }

  if (act === 'parse-paste') {
    const ta = document.getElementById('f-paste');
    const form = document.querySelector('form[data-form="item"]');
    if (!form) return;
    const p = parsePasteBlock(ta ? ta.value : '');
    const isNew = !form.dataset.id;
    form.querySelectorAll('.review').forEach((el) => el.classList.remove('review'));
    const sel = {
      width: '#f-width', height: '#f-height', rim: '#f-rim',
      brand: '[name="brand"]', model: '[name="model"]', specs: '[name="specs"]',
      code: '[name="code"]', notes: '[name="notes"]',
      country: isNew ? '[name="b_country"]' : null,
      mdate: isNew ? '[name="b_mdate"]' : null,
      qty: isNew ? '[name="b_qty"]' : null,
    };
    ['width', 'height', 'rim', 'brand', 'model', 'specs', 'code', 'notes', 'country', 'mdate', 'qty']
      .forEach((k) => {
        const q = sel[k];
        const v = p[k];
        if (!q || v == null || v === '') return;
        const el = form.querySelector(q);
        if (el) el.value = v;
      });
    if (p.width || p.height || p.rim) {
      const sizeEl = form.querySelector('#f-size');
      if (sizeEl) sizeEl.value = `${p.width || '?'}/${p.height || '?'}/${p.rim || '?'}`;
    }
    if (p.label) {
      const notesEl = form.querySelector('[name="notes"]');
      if (notesEl && !notesEl.value.trim()) notesEl.value = p.label.replace(/^\s*(الملصق|ملصق)\s*[:：]\s*/i, '');
    }
    if (p.runflat !== null) {
      const b = form.querySelector(`[data-act="seg-runflat"][data-v="${p.runflat ? '1' : '0'}"]`);
      if (b) b.click();
    }
    const flagged = [];
    p.review.forEach((k) => {
      if (!flagged.includes(k)) flagged.push(k);
      const q = sel[k];
      if (q) { const el = form.querySelector(q); if (el) el.classList.add('review'); }
    });
    const label = { size: 'المقاس', brand: 'الماركة', model: 'الموديل', runflat: 'النوع', specs: 'المواصفات', country: 'بلد المنشأ', mdate: 'تاريخ التصنيع', code: 'رقم الصنف', qty: 'الكمية' };
    const valOf = {
      size: p.width ? `${p.width}/${p.height}/${p.rim}` : '',
      brand: p.brand, model: p.model,
      runflat: p.runflat === null ? '' : (p.runflat ? 'RUNFLAT' : 'عادي'),
      specs: p.specs, country: p.country, mdate: p.mdate, code: p.code, qty: p.qty,
    };
    const order = ['size', 'brand', 'model', 'runflat', 'specs', 'country', 'mdate', 'code', 'qty'];
    const box = document.getElementById('paste-preview');
    if (!p.width && !p.brand && !p.model && !p.code) {
      if (box) box.innerHTML = '<div class="err" style="margin-top:10px">مش قادر أفك النص ده. جرب: 255/40 R20 PIRELLI RUNFLAT SI — أو بلوك فيه «المقاس: …» و«الماركة: …»</div>';
      toast('مش قادر أفك النص', 'err');
      return;
    }
    if (box) {
      box.innerHTML = `
      <div style="margin-top:12px;border-top:1px solid var(--line);padding-top:10px">
        <div style="font-weight:800;font-size:.92rem;margin-bottom:6px">اللي اتفهم (راجعه قبل الحفظ)</div>
        ${order.map((k) => {
          const v = valOf[k];
          const need = flagged.includes(k);
          const shown = v ? esc(String(v)) : '';
          const tail = need ? ` <span style="color:var(--warn);font-size:.78rem">⚠ يحتاج مراجعة</span>` : '';
          return `<div class="kv"><span class="k">${label[k]}</span><span class="v">${shown || (need ? '' : '<span style="color:var(--muted)">—</span>')}${tail}</span></div>`;
        }).join('')}
        ${p.leftover.length ? `<div class="hint">نص مش متصنّف: ${esc(p.leftover.join(' '))}</div>` : ''}
        ${!isNew ? '<div class="hint">البلد وتاريخ التصنيع بيتسجلوا في الدفعات — ضيف دفعة من صفحة الصنف.</div>' : ''}
        ${flagged.length ? '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;font-size:.86rem"><input type="checkbox" id="approve-review" style="margin-top:4px"> أوافق على حفظ الصنف والحقول المعلّمة «يحتاج مراجعة» زي ما هي</label>' : ''}
      </div>`;
    }
    persistDraft(form);
    toast(flagged.length ? `تم الفك — ${flagged.length} حقل محتاج مراجعة` : 'تم الفك — راجع الخانات', flagged.length ? '' : 'ok');
    return;
  }

  if (act === 'seg-runflat') {
    const v = el.dataset.v;
    document.querySelectorAll('[data-act="seg-runflat"]').forEach((b) => b.classList.toggle('active', b.dataset.v === v));
    const hidden = document.getElementById('f-runflat');
    if (hidden) hidden.value = v;
    return;
  }

  if (act === 'archive') {
    const it = itemById(id);
    const ok = await askConfirm({
      title: 'أرشفة الصنف', text: `${itemName(it)} — هيفضل محفوظ بصوره وحركاته وتقدر ترجعه في أي وقت.`,
      okLabel: 'أرشفة',
    });
    if (!ok) return;
    await setArchived(id, true);
    location.hash = '#/inventory';
    toast('تم أرشفة الصنف — بياناته محفوظة');
    return;
  }
  if (act === 'unarchive') {
    await setArchived(id, false);
    render();
    toast('تم استرجاع الصنف', 'ok');
    return;
  }
  if (act === 'delete-forever') {
    const it = itemById(id);
    const ok = await askConfirm({
      title: 'حذف نهائي',
      text: `${itemName(it)} — هيتم حذف الصنف ودفعاته وصوره وحركاته نهائيًا. مفيش رجوع. الأفضل الأرشفة.`,
      okLabel: 'حذف نهائي', danger: true,
    });
    if (!ok) return;
    await deleteItemForever(id);
    render();
    toast('تم الحذف النهائي');
    return;
  }

  if (act === 'export-movements') {
    const rows = document.querySelectorAll('#mov-list .mov').length;
    downloadText(`tires-movements-${todayISO()}.csv`, toCSV(MOV_HEADERS, movementsRows(
      state.movements.slice().sort((a, b) => (b.at || '').localeCompare(a.at || '')))));
    toast(`تم تصدير ${fmtNum(rows ? state.movements.length : state.movements.length)} حركة`, 'ok');
    return;
  }
  if (act === 'dup-add') {
    const form = document.querySelector('form[data-form="item"]');
    const fd = form ? new FormData(form) : new FormData();
    const qty = parseInt(fd.get('b_qty') || '0', 10) || 0;
    const country = String(fd.get('b_country') || '').trim();
    const mdate = normalizeMdate(fd.get('b_mdate'));
    const pending = ui.pendingImages.slice();
    if (!qty) {
      closeModal();
      openQtyModal(id, null, 'in');
      return;
    }
    try {
      let batch;
      if (country || mdate) batch = await addBatch(id, { country, mdate, qty: 0 });
      else {
        const bs = batchesOf(id);
        batch = bs[0] || await addBatch(id, { qty: 0 });
      }
      if (pending.length) await addImages({ itemId: id, batchId: batch.id, files: pending.map((p) => p.file) });
      const res = await moveQty({ itemId: id, batchId: batch.id, type: 'in', qty, note: 'إضافة على صنف موجود' });
      pending.forEach((p) => URL.revokeObjectURL(p.url));
      ui.pendingImages = [];
      ui.formDraft = null;
      try { sessionStorage.removeItem('tireFormDraft'); } catch (e) { /* ignore */ }
      closeModal();
      location.hash = `#/item/${id}`;
      render();
      toast(`تمت إضافة ${fmtNum(qty)} — الإجمالي بقى ${fmtNum(res.itemAfter)}`, 'ok');
    } catch (err) {
      toast(err.message || 'حصل خطأ', 'err');
    }
    return;
  }
  if (act === 'dup-new') {
    closeModal();
    const form = document.querySelector('form[data-form="item"]');
    if (!form) return;
    form.dataset.forceNew = '1';
    form.requestSubmit();
    return;
  }
  if (act === 'dup-open') { closeModal(); location.hash = `#/item/${id}`; return; }

  if (act === 'force-update') {
    toast('بجيب آخر نسخة…');
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch (e) { /* ignore */ }
    location.replace(`${location.pathname}?u=${Date.now()}${location.hash}`);
    return;
  }

  if (act === 'export-report') { exportReport(el.dataset.report); return; }
  if (act === 'print') { window.print(); return; }
  if (act === 'cleanup-preview') {
    const items = state.items.filter((it) => !it.archived && isPollutedItem(it));
    if (!items.length) { toast('مفيش أصناف محتاجة تنظيف', 'ok'); return; }
    const rows = items.map((it) => ({ it, fix: cleanPollutedItem(it) }));
    openModal(`
      <h3>تنظيف أسماء ${fmtNum(rows.length)} صنف</h3>
      <div class="sub">الاسم بس هو اللي هيتغير. الكميات والدفعات والصور والحركات مش هتتلمس، ومفيش أي حذف.</div>
      <div style="max-height:50vh;overflow:auto;margin-top:10px">
        ${rows.map(({ it, fix }) => `
          <div class="card" style="padding:10px">
            <div class="kv"><span class="k">قبل</span><span class="v" style="font-size:.82rem">${esc(itemName(it))}</span></div>
            <div class="kv"><span class="k">بعد</span><span class="v" style="font-size:.82rem;color:var(--accent-2)">${esc(itemName({ ...it, ...fix, runflat: it.runflat || isRunflatText((it.model || '') + ' ' + (it.specs || '')) }))}</span></div>
          </div>`).join('')}
      </div>
      <div class="btn-row" style="margin-top:12px">
        <button class="btn primary" data-act="cleanup-apply">طبّق التنظيف</button>
        <button class="btn ghost" data-act="close-modal">إلغاء</button>
      </div>
    `);
    return;
  }
  if (act === 'cleanup-apply') {
    const items = state.items.filter((it) => !it.archived && isPollutedItem(it));
    let n = 0;
    for (const it of items) {
      const fix = cleanPollutedItem(it);
      const patch = {};
      if (fix.model && fix.model !== it.model) patch.model = fix.model;
      if (fix.specs !== String(it.specs || '')) patch.specs = fix.specs;
      if (!it.runflat && isRunflatText((it.model || '') + ' ' + (it.specs || ''))) patch.runflat = true;
      if (Object.keys(patch).length) { await updateItem(it.id, patch); n += 1; }
    }
    closeModal();
    render({ keepScroll: true });
    toast(`تم تنظيف ${fmtNum(n)} صنف — مفيش أي بيانات اتغيرت غير الاسم`, 'ok');
    return;
  }
  if (act === 'sync-new-code') {
    const el2 = document.getElementById('sync-code');
    if (el2) { el2.value = sync.newCode(); el2.focus(); el2.select(); }
    return;
  }
  if (act === 'sync-link') {
    const el2 = document.getElementById('sync-code');
    const code = (el2 && el2.value || '').trim();
    if (code.length < 8) { toast('اكتب كود الغرفة كامل', 'err'); return; }
    toast('بجهّز المزامنة…');
    try {
      await sync.link(code);
      await migrateIntoRoom();
      await refreshSyncState();
      render({ keepScroll: true });
      toast('تم الربط — البيانات اتزامنت', 'ok');
    } catch (err) {
      toast('مش عارف أربط: ' + (err && err.message ? err.message : ''), 'err');
    }
    return;
  }
  if (act === 'sync-now') {
    await sync.flush();
    const res = await sync.pull();
    await refreshSyncState();
    render({ keepScroll: true });
    toast(res.error ? 'المزامنة محتاجة نت' : 'تمت المزامنة', res.error ? 'err' : 'ok');
    return;
  }
  if (act === 'sync-copy') {
    const room = await sync.getRoom();
    try {
      await navigator.clipboard.writeText(room);
      toast('تم نسخ الكود', 'ok');
    } catch (e) {
      toast(room, 'ok');
    }
    return;
  }
  if (act === 'sync-unlink') {
    const ok = await askConfirm({
      title: 'فك الربط',
      text: 'هيتوقف التزامن على الجهاز ده. بياناتك كلها هتفضل موجودة زي ما هي، والصور كمان.',
      okLabel: 'فك الربط', danger: true,
    });
    if (!ok) return;
    await sync.unlink();
    await refreshSyncState();
    render({ keepScroll: true });
    toast('تم فك الربط — البيانات لسه على الجهاز', 'ok');
    return;
  }
  if (act === 'backup') { await doBackup(); return; }
  if (act === 'restore') { await doRestore(); return; }
  if (act === 'install') { await doInstall(); return; }
});

// إدخال
const draftDebounce = (() => {
  let t = null;
  return (form) => { clearTimeout(t); t = setTimeout(() => persistDraft(form), 350); };
})();

document.addEventListener('input', (e) => {
  const f = e.target && e.target.closest && e.target.closest('form[data-form="item"]');
  if (f) draftDebounce(f);
  if (e.target && e.target.classList && e.target.classList.contains('review')) {
    e.target.classList.remove('review');
  }
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;

  if (act === 'search') {
    ui.query = el.value;
    renderItemList();
    const clearBtn = document.querySelector('.searchbox .clear');
    if (clearBtn) clearBtn.classList.toggle('hidden', !el.value);
    return;
  }
  if (act === 'home-search') {
    ui.query = el.value;
    if (el.value.trim()) location.hash = '#/inventory';
    return;
  }
  if (act === 'mov-search') { ui.movQuery = el.value; renderMovements(); return; }
  if (act === 'size-input') {
    const p = parseSizeInput(el.value);
    const w = document.getElementById('f-width');
    const h = document.getElementById('f-height');
    const r = document.getElementById('f-rim');
    if (w) w.value = p.width;
    if (h) h.value = p.height;
    if (r) r.value = p.rim;
    const hint = document.getElementById('size-hint');
    if (hint) {
      hint.textContent = p.width || p.height || p.rim
        ? `اتفهم: ${p.width || '؟'}/${p.height || '؟'} R${p.rim || '؟'}`
        : 'مثال: 255/40 R20 — أو 255 40 20 — أو 2554020 — أو 255-40-20';
    }
    return;
  }
});

// تغيير
document.addEventListener('change', async (e) => {
  const f0 = e.target && e.target.closest && e.target.closest('form[data-form="item"]');
  if (f0) persistDraft(f0);
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'sort') { ui.sort = el.value; renderItemList(); return; }
  if (act === 'mov-from') { ui.movFrom = el.value; renderMovements(); return; }
  if (act === 'mov-to') { ui.movTo = el.value; renderMovements(); return; }
  if (act === 'user-name') {
    const db = await import('./db.js');
    state.settings.userName = el.value.trim() || 'المدير';
    await db.setSetting('userName', state.settings.userName);
    toast('تم حفظ الاسم', 'ok');
    return;
  }
  if (act === 'default-min') {
    const db = await import('./db.js');
    const v = Math.max(0, parseInt(el.value, 10) || 0);
    state.settings.defaultMin = v;
    await db.setSetting('defaultMin', v);
    toast('تم حفظ حد التنبيه', 'ok');
    return;
  }
  if (act === 'q-batch') {
    const box = document.getElementById('new-batch-fields');
    if (box) box.classList.toggle('hidden', el.value !== '__new');
    return;
  }
});

// إرسال النماذج
document.addEventListener('submit', async (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.form;

  try {
    if (kind === 'item') {
      const fd = new FormData(form);
      const data = {
        width: String(fd.get('width') || '').trim(),
        height: String(fd.get('height') || '').trim(),
        rim: String(fd.get('rim') || '').trim(),
        brand: String(fd.get('brand') || '').trim(),
        model: String(fd.get('model') || '').trim(),
        runflat: fd.get('runflat') === '1',
        specs: cleanSpecsList(String(fd.get('specs') || '')).join(' '),
        code: String(fd.get('code') || '').trim(),
        notes: String(fd.get('notes') || '').trim(),
        minQty: fd.get('minQty') === '' || fd.get('minQty') == null ? null : Number(fd.get('minQty')),
      };
      if (!data.width && !data.height && !data.rim && !data.brand && !data.code && !data.model) {
        toast('اكتب المقاس أو الماركة على الأقل', 'err');
        return;
      }
      const flaggedEls = [...form.querySelectorAll('.review')];
      const approved = !!form.querySelector('#approve-review')?.checked;
      if (flaggedEls.length && !approved) {
        toast('فيه حقول معلّمة «يحتاج مراجعة» — عبّيها أو وافق على الحفظ زي ما هي', 'err');
        flaggedEls[0].scrollIntoView({ block: 'center' });
        flaggedEls[0].focus();
        return;
      }
      const editingId = form.dataset.id;
      if (!editingId && !form.dataset.forceNew) {
        const dup = findDuplicate(data);
        if (dup) { openDuplicateModal(dup, form); return; }
      }
      let itemId;
      if (editingId) {
        await updateItem(editingId, data);
        itemId = editingId;
      } else {
        const item = await createItem(data);
        itemId = item.id;
      }
      if (ui.pendingImages.length) {
        const files = ui.pendingImages.map((p) => p.file);
        await addImages({ itemId, files });
        ui.pendingImages.forEach((p) => URL.revokeObjectURL(p.url));
        ui.pendingImages = [];
      }
      if (!editingId) {
        const country = String(fd.get('b_country') || '').trim();
        const mdate = normalizeMdate(fd.get('b_mdate'));
        const qty = parseInt(fd.get('b_qty') || '0', 10) || 0;
        if (country || mdate || qty > 0) {
          const b = await addBatch(itemId, { country, mdate, qty: 0 });
          if (qty > 0) await moveQty({ itemId, batchId: b.id, type: 'in', qty, note: 'رصيد افتتاحي' });
        }
      }
      ui.formDraft = null;
      try { sessionStorage.removeItem('tireFormDraft'); } catch (e) { /* ignore */ }
      location.hash = `#/item/${itemId}`;
      toast(editingId ? 'تم حفظ التعديلات' : 'تم إضافة الصنف', 'ok');
      return;
    }

    if (kind === 'qty') {
      const fd = new FormData(form);
      const itemId = form.dataset.item;
      const type = form.dataset.type;
      const qty = parseInt(fd.get('qty') || '0', 10) || 0;
      const note = String(fd.get('note') || '').trim();
      if (qty <= 0) { toast('اكتب كمية أكبر من صفر', 'err'); return; }
      if (type === 'out') {
        const pick = String(fd.get('batch') || '');
        if (pick) {
          const res = await moveQty({ itemId, batchId: pick, type: 'out', qty, note });
          closeModal();
          render({ keepScroll: true });
          toast(`تم سحب ${fmtNum(qty)} — المتبقي ${fmtNum(res.itemAfter)}`, 'ok');
          return;
        }
        const res = await withdrawFifo({ itemId, qty, note });
        closeModal();
        render({ keepScroll: true });
        toast(`تم سحب ${fmtNum(qty)} — المتبقي ${fmtNum(res.itemAfter)}`, 'ok');
        return;
      }
      let batchId = fd.get('batch');
      if (batchId === '__new') {
        const b = await addBatch(itemId, {
          country: String(fd.get('country') || '').trim(),
          mdate: normalizeMdate(fd.get('mdate')),
          qty: 0,
        });
        batchId = b.id;
      }
      const res = await moveQty({ itemId, batchId, type, qty, note });
      closeModal();
      render({ keepScroll: true });
      toast(type === 'in'
        ? `تمت إضافة ${fmtNum(qty)} — الإجمالي ${fmtNum(res.itemAfter)}`
        : `تم سحب ${fmtNum(qty)} — المتبقي ${fmtNum(res.itemAfter)}`, 'ok');
      return;
    }

    if (kind === 'batch') {
      const fd = new FormData(form);
      const itemId = form.dataset.item;
      const batchId = form.dataset.id;
      const data = {
        country: String(fd.get('country') || '').trim(),
        mdate: normalizeMdate(fd.get('mdate')),
        notes: String(fd.get('notes') || '').trim(),
      };
      const qty = parseInt(fd.get('qty') || '0', 10) || 0;
      if (batchId) {
        await updateBatch(batchId, data);
        const cur = state.batches.find((b) => b.id === batchId);
        if (cur && Number(cur.qty) !== qty) {
          await setBatchQty(batchId, qty, 'تعديل كمية من صفحة الدفعة');
        }
        toast('تم حفظ الدفعة', 'ok');
      } else {
        const b = await addBatch(itemId, { ...data, qty: 0 });
        if (qty > 0) await moveQty({ itemId, batchId: b.id, type: 'in', qty, note: 'رصيد افتتاحي' });
        toast('تمت إضافة الدفعة — اضغط «صور» عليها لتحميل صور الشحنة', 'ok');
      }
      closeModal();
      render({ keepScroll: true });
      return;
    }
  } catch (err) {
    console.error(err);
    toast(err.message || 'حصل خطأ', 'err');
  }
});

// التثبيت
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const bar = document.getElementById('installbar');
  if (bar) bar.classList.remove('hidden');
});

async function doInstall() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const res = await deferredPrompt.userChoice;
    if (res.outcome === 'accepted') toast('تم تثبيت التطبيق', 'ok');
    deferredPrompt = null;
    document.getElementById('installbar')?.classList.add('hidden');
    return;
  }
  toast('التثبيت: من قائمة المتصفح اختار «إضافة إلى الشاشة الرئيسية»');
}

document.getElementById('installbar')?.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'install-go') doInstall();
  if (act === 'install-close') document.getElementById('installbar').classList.add('hidden');
});

// التشغيل
window.addEventListener('hashchange', () => {
  ui.pendingImages.forEach((p) => URL.revokeObjectURL(p.url));
  ui.pendingImages = [];
  ui.formDraft = null;
  try { sessionStorage.removeItem('tireFormDraft'); } catch (e) { /* ignore */ }
  render();
});

async function boot() {
  try {
    await loadAll();
  } catch (err) {
    console.error(err);
    app.innerHTML = `<div class="card">مشكلة في فتح قاعدة البيانات المحلية: ${esc(err.message)}</div>`;
    return;
  }
  if (!location.hash) location.hash = '#/';
  render();
  initSync().then(() => { if (parseRoute().name === 'settings') render({ keepScroll: true }); }).catch(() => {});
  if ('serviceWorker' in navigator) {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloaded) return;
        reloaded = true;
        location.reload();
      });
      const reg = await navigator.serviceWorker.register('sw.js');
      if (reg.waiting) reg.waiting.postMessage('skip');
      reg.update();
    } catch (e) { console.warn('SW', e); }
  }
}

boot();
