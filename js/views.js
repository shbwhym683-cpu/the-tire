// شاشات التطبيق
import {
  state, searchItems, statusOf, STATUS_LABEL, stats, recentMovements,
  batchesOf, imagesOf, batchImages, imageById, itemById, itemTotal, minQtyOf,
} from './store.js';
import {
  esc, fmtNum, fmtDateTime, fmtDateShort, sizeLabel, itemName, batchLabel, toAsciiDigits, icon, mdateLabel,
  APP_VERSION, BUILD_DATE, cleanSpecsList, mdateShort, isPollutedItem,
} from './util.js';

export const ui = {
  query: '', status: 'all', sort: 'relevance',
  movQuery: '', movType: 'all', movFrom: '', movTo: '',
  pendingImages: [],
  formDraft: null,
};

const urlCache = new Map();
const thumbCache = new Map();

export function imgURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const im = imageById(id);
  if (!im) return '';
  const u = URL.createObjectURL(im.blob);
  urlCache.set(id, u);
  return u;
}

export function thumbURL(id) {
  if (thumbCache.has(id)) return thumbCache.get(id);
  const im = imageById(id);
  if (!im) return '';
  const u = URL.createObjectURL(im.thumb || im.blob);
  thumbCache.set(id, u);
  return u;
}

export function forgetImage(id) {
  for (const c of [urlCache, thumbCache]) {
    if (c.has(id)) { URL.revokeObjectURL(c.get(id)); c.delete(id); }
  }
}

function coverImage(itemId) {
  const list = imagesOf(itemId);
  if (list.length) return thumbURL(list[0].id);
  const bs = batchesOf(itemId);
  for (const b of bs) {
    const bi = batchImages(b.id);
    if (bi.length) return thumbURL(bi[0].id);
  }
  return '';
}

export function dataBlock(it, opts = {}) {
  const bs = batchesOf(it.id);
  const countries = [...new Set(bs.map((b) => b.country).filter(Boolean))];
  const dates = [...new Set(bs.map((b) => b.mdate).filter(Boolean))].map(mdateShort);
  if (opts.compact) {
    const cell = (k, v) => {
      const dir = /[\u0600-\u06FF]/.test(String(v)) ? 'rtl' : 'ltr';
      return `<span class="dc"><i>${k}:</i> <b dir="${dir}">${esc(v)}</b></span>`;
    };
    const specList = cleanSpecsList(it.specs);
    return `<div class="datablock compact">
      ${cell('المقاس', sizeLabel(it) || '—')}${cell('الماركة', it.brand || '—')}
      ${cell('النوع', it.runflat ? 'رن فلات' : 'عادي')}${cell('المواصفات', specList.join(' ') || '—')}
      ${cell('التصنيع', dates.join(' - ') || '—')}${cell('البلد', countries.join(' - ') || '—')}
    </div>`;
  }
  const rows = [
    ['المقاس', sizeLabel(it) || '—'],
    ['الماركة', it.brand || '—'],
    ['الموديل', it.model || '—'],
    ['النوع', it.runflat ? 'رن فلات' : 'عادي'],
    ['المواصفات', cleanSpecsList(it.specs).join(' · ') || '—'],
    ['تاريخ التصنيع', dates.length ? dates.join(' - ') : '—'],
    ['بلد المنشأ', countries.length ? countries.join(' - ') : '—'],
  ];
  return `<div class="datablock">${rows.map(([k, v]) =>
    `<div class="dr"><span class="dk">${k}:</span><span class="dv">${esc(v)}</span></div>`).join('')}</div>`;
}

function statusBadge(st) {
  return `<span class="badge ${st}">${STATUS_LABEL[st]}</span>`;
}

// ================= الرئيسية =================
export function viewHome() {
  const s = stats();
  const movs = recentMovements(6);
  const alerts = s.low + s.out;
  return `
  <div class="searchbox">
    <span class="sicon">${icon('search', 20)}</span>
    <input class="input" id="home-search" data-act="home-search" type="search"
      placeholder="ابحث بالمقاس أو الماركة أو الكود…" autocomplete="off">
  </div>

  <div class="stats">
    <div class="stat accent"><div class="v">${fmtNum(s.totalQty)}</div><div class="k">إجمالي الفرد</div></div>
    <div class="stat"><div class="v">${fmtNum(s.items)}</div><div class="k">عدد الأصناف</div></div>
    <div class="stat"><div class="v">${fmtNum(s.batches)}</div><div class="k">الدفعات</div></div>
    <div class="stat ok"><div class="v">${fmtNum(s.available)}</div><div class="k">متوفر</div></div>
    <div class="stat danger"><div class="v">${fmtNum(s.out)}</div><div class="k">نافد</div></div>
    <div class="stat warn"><div class="v">${fmtNum(s.low)}</div><div class="k">قارب على النفاد</div></div>
  </div>

  ${alerts ? `<div class="card" style="margin-top:12px;border-color:rgba(251,191,36,.35)">
    <div style="display:flex;align-items:center;gap:10px">
      <span style="color:var(--warn);display:flex">${icon('warn', 22)}</span>
      <div style="flex:1;font-size:.9rem">${s.out ? `<b>${fmtNum(s.out)}</b> صنف نافد` : ''}${s.out && s.low ? ' و' : ''}${s.low ? `<b>${fmtNum(s.low)}</b> صنف قارب على النفاد` : ''}</div>
      <button class="btn sm" data-act="go" data-href="#/inventory">اعرض</button>
    </div>
  </div>` : ''}

  <div class="btn-row" style="margin-top:12px">
    <button class="btn primary" data-act="go" data-href="#/new">${icon('plus', 18)} إضافة صنف جديد</button>
    <button class="btn" data-act="go" data-href="#/inventory">${icon('box', 18)} كل المخزن</button>
  </div>

  <div class="section-title"><h2>آخر العمليات</h2><a class="more" href="#/movements">السجل الكامل</a></div>
  <div class="card">
    ${movs.length ? movs.map(movRow).join('') : `<div class="empty" style="padding:18px"><p>مفيش حركات لسه. أول ما تضيف أو تسحب كمية هتظهر هنا.</p></div>`}
  </div>

  <div class="section-title"><h2>أصناف محتاجة متابعة</h2><a class="more" href="#/reports">التقارير</a></div>
  <div class="card">
    ${alertList()}
  </div>
  `;
}

function alertList() {
  const rows = state.items
    .filter((i) => !i.archived)
    .map((i) => ({ i, st: statusOf(i), t: itemTotal(i.id) }))
    .filter((r) => r.st !== 'ok')
    .sort((a, b) => a.t - b.t)
    .slice(0, 6);
  if (!rows.length) return `<div style="color:var(--muted);font-size:.9rem;padding:6px 2px">كل الأصناف كمياتها كويسة 👌</div>`;
  return rows.map(({ i, st, t }) => `
    <div class="kv" data-act="open-item" data-id="${i.id}" style="cursor:pointer">
      <span class="k" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(itemName(i))}</span>
      <span class="v"><span class="qty-pill ${st}" style="font-size:.85rem">${fmtNum(t)}</span></span>
    </div>`).join('');
}

export function movRow(m) {
  const isIn = m.type === 'in';
  const live = m.batchId ? state.batches.find((b) => b.id === m.batchId) : null;
  const label = live ? batchLabel(live) : (m.batchLabel || '');
  return `<div class="mov">
    <div class="ic ${isIn ? 'in' : 'out'}">${icon(isIn ? 'down' : 'up', 16)}</div>
    <div class="t">
      <div class="nm">${esc(m.itemName || '')}</div>
      <div class="sub">${esc(label)} • ${esc(fmtDateTime(m.at))} • ${esc(m.user || '')}${m.note ? ' • ' + esc(m.note) : ''}</div>
      <div class="sub">قبل: ${fmtNum(m.before)} ← بعد: ${fmtNum(m.after)}</div>
    </div>
    <div class="q ${isIn ? 'in' : 'out'}">${isIn ? '+' : '−'}${fmtNum(m.qty)}</div>
  </div>`;
}

// ================= المخزن =================
export function viewInventory() {
  const rows = searchItems(ui.query, { status: ui.status, sort: ui.sort });
  return `
  <div class="searchbox">
    <span class="sicon">${icon('search', 20)}</span>
    <input class="input" id="inv-search" data-act="search" type="search" value="${esc(ui.query)}"
      placeholder="ابحث: 255/40 R20 • 2554020 • 255-40-20 • بيريلي • ألمانيا" autocomplete="off">
    ${ui.query ? `<button class="iconbtn clear" data-act="clear-search" title="مسح">${icon('close', 13)}</button>` : ''}
  </div>
  <div class="chips">
    ${chip('all', 'الكل')}${chip('ok', 'متوفر')}${chip('out', 'غير متوفر')}${chip('low', 'قارب على النفاد')}
  </div>
  <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
    <div id="inv-count" style="flex:1;font-size:.85rem;color:var(--muted)">${countLine(rows)}</div>
    <select class="input small" data-act="sort" style="width:auto;min-height:40px;padding:6px 10px">
      <option value="relevance" ${ui.sort === 'relevance' ? 'selected' : ''}>الأدق أولاً</option>
      <option value="newest" ${ui.sort === 'newest' ? 'selected' : ''}>الأحدث</option>
      <option value="qty" ${ui.sort === 'qty' ? 'selected' : ''}>الأكثر كمية</option>
      <option value="name" ${ui.sort === 'name' ? 'selected' : ''}>الاسم</option>
    </select>
  </div>
  <div id="item-list">${rows.length ? rows.map(itemCard).join('') : emptySearch()}</div>
  <button class="btn primary block" style="margin-top:8px" data-act="go" data-href="#/new">${icon('plus', 18)} إضافة صنف جديد</button>
  `;
}

function chip(key, label) {
  return `<button class="chip ${ui.status === key ? 'active' : ''}" data-act="filter" data-status="${key}">${label}</button>`;
}

function countLine(rows) {
  return `${fmtNum(rows.length)} صنف${ui.query ? ` — نتائج البحث عن «${esc(ui.query)}»` : ''}`;
}

export function renderItemList() {
  const rows = searchItems(ui.query, { status: ui.status, sort: ui.sort });
  const list = document.getElementById('item-list');
  const count = document.getElementById('inv-count');
  if (list) list.innerHTML = rows.length ? rows.map(itemCard).join('') : emptySearch();
  if (count) count.textContent = countLine(rows);
}

function emptySearch() {
  return `<div class="empty"><div class="big" style="opacity:.55">${icon('tire', 46)}</div><p>مفيش صنف بالبحث ده.</p>
    <button class="btn primary" data-act="go" data-href="#/new">أضف صنف جديد</button></div>`;
}

export function itemCard(row) {
  const it = row.item;
  const img = coverImage(it.id);
  const bs = batchesOf(it.id);
  const meta = [
    it.code ? `كود ${esc(it.code)}` : '',
    bs.length === 1 ? 'دفعة واحدة' : bs.length === 2 ? 'دفعتان' : bs.length ? `${fmtNum(bs.length)} دفعات` : 'بدون دفعات',
  ].filter(Boolean).join(' • ');
  return `<div class="item-card" data-act="open-item" data-id="${it.id}">
    <div class="thumb">${img ? `<img src="${img}" alt="" loading="lazy">` : `<span style="opacity:.5">${icon('tire', 34)}</span>`}</div>
    <div class="body">
      <div class="nm" dir="auto">${esc(row.idx.name)}</div>
      ${dataBlock(it, { compact: true })}
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">
        ${statusBadge(row.status)}
        ${it.archived ? '<span class="badge arch">مؤرشف</span>' : ''}
        ${meta ? `<span class="meta">${meta}</span>` : ''}
      </div>
    </div>
    <div class="tail">
      <span class="qty-pill ${row.status}">${fmtNum(row.total)}</span>
      <div style="display:flex;gap:6px">
        <button class="btn sm" data-act="qty-out" data-id="${it.id}" title="سحب">−</button>
        <button class="btn sm" data-act="qty-in" data-id="${it.id}" title="إضافة">+</button>
      </div>
    </div>
    ${bs.length > 1 ? `<div class="card-foot"><button class="btn sm" data-act="open-batches" data-id="${it.id}">${icon('archive', 15)} تفاصيل إضافية (${fmtNum(bs.length)} دفعات)</button></div>` : ''}
  </div>`;
}

// ================= تفاصيل الصنف =================
export function viewItem(id) {
  const it = itemById(id);
  if (!it) return `<div class="empty"><div class="big" style="opacity:.55">${icon('tire', 46)}</div><p>الصنف غير موجود.</p></div>`;
  const bs = batchesOf(id);
  const total = itemTotal(id);
  const st = statusOf(it);
  const imgs = imagesOf(id);
  const movs = state.movements.filter((m) => m.itemId === id).sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 8);
  const min = minQtyOf(it);

  return `
  <div class="card">
    <div style="display:flex;gap:12px;align-items:flex-start">
      <div style="flex:1">
        <div style="font-weight:900;font-size:1.08rem;line-height:1.4" dir="auto">${esc(itemName(it))}</div>
        <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">
          ${statusBadge(st)} ${it.runflat ? '<span class="badge runflat">رن فلات</span>' : ''}
          ${it.archived ? '<span class="badge arch">مؤرشف</span>' : ''}
        </div>
      </div>
      <div style="text-align:center">
        <div style="font-size:2rem;font-weight:900;color:var(--accent);line-height:1">${fmtNum(total)}</div>
        <div style="font-size:.7rem;color:var(--muted)">فردة متاحة</div>
      </div>
    </div>
    <div class="btn-row" style="margin-top:12px">
      <button class="btn ok" data-act="qty-in" data-id="${id}">${icon('plus', 17)} إضافة كمية</button>
      <button class="btn danger" data-act="qty-out" data-id="${id}">− سحب كمية</button>
    </div>
  </div>

  <div class="section-title"><h2>صور الصنف (${fmtNum(imgs.length)})</h2>
    <button class="btn sm" data-act="pick-item-images" data-id="${id}">${icon('plus', 16)} صورة</button>
  </div>
  <div class="card">
    <div class="gallery">
      ${imgs.map((im) => `<div class="ph">
        <img src="${thumbURL(im.id)}" data-act="view-image" data-id="${im.id}" alt="">
        <button class="del" data-act="del-image" data-id="${im.id}" title="حذف">${icon('close', 13)}</button>
      </div>`).join('')}
      <div class="add" data-act="pick-item-images" data-id="${id}">${icon('plus', 20)}</div>
    </div>
    <div class="hint">اضغط على الصورة للتكبير والتنزيل. صور الصنف العامة (شكل الفردة، المقاس، الاستيكر).${ui.sync && ui.sync.room ? ' الصور بتتزامن مع الأجهزة التانية (لحد ٦ صور للصنف).' : ''}</div>
  </div>

  <div class="section-title"><h2>بيانات الصنف</h2><a class="more" href="#/edit/${id}">تعديل</a></div>
  <div class="card">
    ${dataBlock(it)}
    <div class="kv" style="margin-top:10px"><span class="k">الكود الداخلي</span><span class="v">${esc(it.code || '—')}</span></div>
    <div class="kv"><span class="k">حد التنبيه</span><span class="v">${fmtNum(min)} فردة</span></div>
    <div class="kv"><span class="k">ملاحظات</span><span class="v">${esc(it.notes || '—')}</span></div>
  </div>

  <div class="section-title" id="batches"><h2>الدفعات (${fmtNum(bs.length)})</h2>
    <button class="btn sm primary" data-act="add-batch" data-id="${id}">${icon('plus', 16)} دفعة</button>
  </div>
  ${bs.length > 1 ? `<div class="card" style="padding:10px 12px">
    <div class="kv"><span class="k">البلد</span><span class="v">${esc([...new Set(bs.map((b) => b.country).filter(Boolean))].join(' - ') || '—')}</span></div>
    <div class="kv"><span class="k">التصنيع</span><span class="v">${esc([...new Set(bs.map((b) => b.mdate).filter(Boolean))].map(mdateShort).join(' - ') || '—')}</span></div>
  </div>` : ''}
  ${bs.length ? bs.map((b) => batchCard(b, it)).join('') : `<div class="card"><div class="empty" style="padding:16px"><p>مفيش دفعات. أضف أول دفعة بالبلد وتاريخ التصنيع والكمية.</p></div></div>`}

  <div class="section-title"><h2>آخر حركات الصنف</h2></div>
  <div class="card">
    ${movs.length ? movs.map(movRow).join('') : `<div style="color:var(--muted);font-size:.9rem;padding:6px 2px">مفيش حركات على الصنف ده.</div>`}
  </div>

  <div class="btn-row" style="margin-top:6px">
    <button class="btn" data-act="go" data-href="#/edit/${id}">${icon('edit', 17)} تعديل الصنف</button>
    ${it.archived
      ? `<button class="btn ok" data-act="unarchive" data-id="${id}">استرجاع من الأرشيف</button>`
      : `<button class="btn danger" data-act="archive" data-id="${id}">أرشفة الصنف</button>`}
  </div>
  `;
}

function batchCard(b, it) {
  const imgs = batchImages(b.id);
  const qty = Number(b.qty) || 0;
  return `<div class="batch">
    <div class="head">
      <div class="nm">${esc(batchLabel(b))}</div>
      <span class="qty-pill ${qty <= 0 ? 'out' : qty <= 2 ? 'low' : ''}">${fmtNum(qty)}</span>
    </div>
    ${b.notes ? `<div class="row"><span>ملاحظات: <b>${esc(b.notes)}</b></span></div>` : ''}
    ${imgs.length ? `<div class="gallery" style="grid-template-columns:repeat(auto-fill,minmax(64px,1fr));margin-bottom:8px">
      ${imgs.map((im) => `<div class="ph"><img src="${thumbURL(im.id)}" data-act="view-image" data-id="${im.id}" alt="">
        <button class="del" data-act="del-image" data-id="${im.id}">${icon('close', 13)}</button></div>`).join('')}
    </div>` : ''}
    <div class="acts">
      <button class="btn sm ok" data-act="qty-in" data-id="${it.id}" data-batch="${b.id}">${icon('plus', 16)} إضافة</button>
      <button class="btn sm danger" data-act="qty-out" data-id="${it.id}">سحب</button>
      <button class="btn sm" data-act="batch-images" data-id="${b.id}" data-item="${it.id}">${icon('camera', 16)} صور</button>
      <button class="btn sm" data-act="edit-batch" data-id="${b.id}">${icon('edit', 15)}</button>
    </div>
  </div>`;
}

// ================= نموذج صنف =================
export function viewItemForm(id) {
  const it = id ? itemById(id) : null;
  const imgs = id ? imagesOf(id) : [];
  const draft = ui.formDraft && (ui.formDraft.id || '') === (id || '') ? ui.formDraft : null;
  const base = {
    width: it?.width || '', height: it?.height || '', rim: it?.rim || '',
    brand: it?.brand || '', model: it?.model || '', specs: it?.specs || '',
    code: it?.code || '', notes: it?.notes || '', minQty: it?.minQty ?? '',
    runflat: !!it?.runflat, size: it && (it.width || it.height || it.rim) ? sizeLabel(it) : '',
    b_country: '', b_mdate: '', b_qty: '',
  };
  const f = draft ? { ...base, ...draft } : base;
  return `
  <form data-form="item" data-id="${id || ''}" autocomplete="off">
    <div class="card" style="border-color:rgba(245,165,36,.4)">
      <div class="field" style="margin-bottom:10px">
        <label>لصق سطر أو بلوك بيانات جاهز</label>
        <textarea class="input" id="f-paste" rows="4" placeholder="255/40 R20 PIRELLI RUNFLAT SI&#10;&#10;أو البلوك كامل:&#10;اسم الصنف: 255/40 R20 PIRELLI RUNFLAT SI&#10;المقاس: 255/40 R20&#10;الماركة: PIRELLI&#10;النوع: RUNFLAT&#10;المواصفات: SI&#10;تاريخ التصنيع: يحتاج مراجعة&#10;بلد المنشأ: يحتاج مراجعة"></textarea>
        <div class="hint">الصق السطر المختصر أو البلوك كامل — البرنامج يفكّه ويملأ الخانات. أي حقل «يحتاج مراجعة» هيفضل معلّم لحد ما تعدّله أو توافق على حفظه.</div>
      </div>
      <button type="button" class="btn primary block" data-act="parse-paste">⚡ فكّ البيانات واملأ الخانات</button>
      <div id="paste-preview"></div>
    </div>

    <div class="card">
      <div class="field">
        <label>المقاس (اكتبه بأي شكل)</label>
        <input class="input" id="f-size" data-act="size-input" value="${esc(f.size || '')}"
          placeholder="275/35/21" inputmode="numeric">
        <div class="hint" id="size-hint">مثال: 275/35/21 — أو 275/35 ZR21 — أو 275/35R21 — أو 275 35 21</div>
      </div>
      <div class="grid-3">
        <div class="field"><label>العرض</label><input class="input" id="f-width" name="width" value="${esc(f.width)}" inputmode="numeric" placeholder="255"></div>
        <div class="field"><label>الارتفاع</label><input class="input" id="f-height" name="height" value="${esc(f.height)}" inputmode="numeric" placeholder="40"></div>
        <div class="field"><label>الجنط</label><input class="input" id="f-rim" name="rim" value="${esc(f.rim)}" inputmode="numeric" placeholder="20"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label>الماركة</label><input class="input" name="brand" value="${esc(f.brand)}" placeholder="PIRELLI"></div>
        <div class="field"><label>الموديل</label><input class="input" name="model" value="${esc(f.model)}" placeholder="P ZERO"></div>
      </div>
      <div class="field">
        <label>النوع</label>
        <div class="seg" id="f-runflat-seg">
          <button type="button" data-act="seg-runflat" data-v="1" class="${f.runflat ? 'active' : ''}">رن فلات</button>
          <button type="button" data-act="seg-runflat" data-v="0" class="${!f.runflat ? 'active' : ''}">عادي</button>
        </div>
        <input type="hidden" name="runflat" id="f-runflat" value="${f.runflat ? '1' : '0'}">
      </div>
      <div class="grid-2">
        <div class="field"><label>المواصفات (SI وغيره)</label><input class="input" name="specs" value="${esc(f.specs)}" placeholder="SI 100Y"></div>
        <div class="field"><label>رقم الصنف الداخلي</label><input class="input" name="code" value="${esc(f.code)}" placeholder="T-0001"></div>
      </div>
      <div class="grid-2">
        <div class="field"><label>حد التنبيه (فردة)</label><input class="input" name="minQty" value="${esc(f.minQty)}" inputmode="numeric" placeholder="${state.settings.defaultMin}"></div>
        <div class="field"><label>ملاحظات</label><input class="input" name="notes" value="${esc(f.notes)}" placeholder="اختياري"></div>
      </div>
    </div>

    <div class="section-title"><h2>صور الصنف</h2>
      <button type="button" class="btn sm" data-act="pick-form-images">${icon('plus', 16)} إضافة صور</button>
    </div>
    <div class="card">
      <div class="gallery" id="form-gallery">
        ${imgs.map((im) => `<div class="ph">
          <img src="${thumbURL(im.id)}" data-act="view-image" data-id="${im.id}" alt="">
          <button class="del" type="button" data-act="del-image" data-id="${im.id}">${icon('close', 13)}</button>
        </div>`).join('')}
        ${ui.pendingImages.map((p, i) => `<div class="ph">
          <img src="${p.url}" alt="">
          <button class="del" type="button" data-act="del-pending" data-idx="${i}">${icon('close', 13)}</button>
        </div>`).join('')}
        <div class="add" data-act="pick-form-images">${icon('plus', 20)}</div>
      </div>
      <div class="hint">صورة كاملة للفردة، المقاس، الاستيكر، تاريخ DOT… عدد غير محدود.</div>
    </div>

    ${!id ? `
    <div class="section-title"><h2>أول دفعة (اختياري)</h2></div>
    <div class="card">
      <div class="grid-2">
        <div class="field"><label>بلد المنشأ</label><input class="input" name="b_country" value="${esc(f.b_country)}" placeholder="ألمانيا"></div>
        <div class="field"><label>تاريخ التصنيع</label><input class="input" name="b_mdate" value="${esc(f.b_mdate)}" placeholder="2426 أو 2026-24"></div>
      </div>
      <div class="field"><label>الكمية الافتتاحية</label><input class="input" name="b_qty" inputmode="numeric" value="${esc(f.b_qty)}" placeholder="0"></div>
    </div>` : ''}

    <div class="sticky-actions">
      <button class="btn" type="button" data-act="back">إلغاء</button>
      <button class="btn primary" type="submit">${id ? 'حفظ التعديلات' : 'حفظ الصنف'}</button>
    </div>
  </form>
  `;
}

// ================= الحركات =================
export function viewMovements() {
  const rows = filteredMovements();
  return `
  <div class="searchbox">
    <span class="sicon">${icon('search', 20)}</span>
    <input class="input" data-act="mov-search" type="search" value="${esc(ui.movQuery)}" placeholder="ابحث في الحركات (اسم الصنف أو الكود)" autocomplete="off">
  </div>
  <div class="chips">
    ${[['all', 'الكل'], ['in', 'إضافة'], ['out', 'سحب']].map(([k, l]) =>
      `<button class="chip ${ui.movType === k ? 'active' : ''}" data-act="mov-type" data-v="${k}">${l}</button>`).join('')}
  </div>
  <div class="grid-2" style="margin-bottom:10px">
    <div class="field" style="margin:0"><label>من تاريخ</label><input class="input small" type="date" data-act="mov-from" value="${esc(ui.movFrom)}"></div>
    <div class="field" style="margin:0"><label>إلى تاريخ</label><input class="input small" type="date" data-act="mov-to" value="${esc(ui.movTo)}"></div>
  </div>
  <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
    <div style="flex:1;font-size:.85rem;color:var(--muted)">${fmtNum(rows.length)} حركة</div>
    <button class="btn sm" data-act="export-movements">${icon('download', 17)} تصدير CSV</button>
  </div>
  <div class="card" id="mov-list">
    ${rows.length ? rows.slice(0, 300).map(movRow).join('') : `<div class="empty" style="padding:18px"><p>مفيش حركات مطابقة.</p></div>`}
  </div>`;
}

export function filteredMovements() {
  const q = ui.movQuery.trim().toLowerCase();
  const from = ui.movFrom ? new Date(ui.movFrom + 'T00:00:00').getTime() : null;
  const to = ui.movTo ? new Date(ui.movTo + 'T23:59:59').getTime() : null;
  return state.movements
    .filter((m) => {
      if (ui.movType !== 'all' && m.type !== ui.movType) return false;
      const t = new Date(m.at).getTime();
      if (from && t < from) return false;
      if (to && t > to) return false;
      if (q) {
        const hay = `${m.itemName || ''} ${m.batchLabel || ''} ${m.note || ''} ${m.user || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''));
}

export function renderMovements() {
  const rows = filteredMovements();
  const el = document.getElementById('mov-list');
  if (el) el.innerHTML = rows.length ? rows.slice(0, 300).map(movRow).join('') : `<div class="empty" style="padding:18px"><p>مفيش حركات مطابقة.</p></div>`;
  const countEl = document.querySelector('[data-act="mov-count"]');
  if (countEl) countEl.textContent = `${fmtNum(rows.length)} حركة`;
}

// ================= التقارير =================
export function viewReports() {
  const s = stats();
  const byCountry = {};
  for (const b of state.batches) {
    const it = itemById(b.itemId);
    if (!it || it.archived) continue;
    const k = b.country || 'غير محدد';
    byCountry[k] = byCountry[k] || { qty: 0, batches: 0 };
    byCountry[k].qty += Number(b.qty) || 0;
    byCountry[k].batches += 1;
  }
  const countryRows = Object.entries(byCountry).sort((a, b) => b[1].qty - a[1].qty);
  const reportBtn = (key, label, icon) =>
    `<button class="btn" data-act="export-report" data-report="${key}" style="justify-content:flex-start">${icon} ${label}</button>`;

  return `
  <div class="stats" style="grid-template-columns:repeat(2,1fr)">
    <div class="stat accent"><div class="v">${fmtNum(s.totalQty)}</div><div class="k">إجمالي الفرد</div></div>
    <div class="stat"><div class="v">${fmtNum(s.items)}</div><div class="k">الأصناف</div></div>
  </div>

  <div class="section-title"><h2>تصدير التقارير (Excel / CSV)</h2></div>
  <div class="card">
    <div class="btn-row" style="flex-direction:column;align-items:stretch">
      ${reportBtn('all-items', 'تقرير بجميع الأصناف', icon('chart', 16))}
      ${reportBtn('available', 'تقرير الكميات المتوفرة', icon('check', 16))}
      ${reportBtn('out', 'تقرير الأصناف المنتهية', icon('close', 16))}
      ${reportBtn('low', 'تقرير أصناف قاربت على النفاد', icon('warn', 16))}
      ${reportBtn('batches', 'تقرير الدفعات وتواريخ التصنيع', icon('archive', 16))}
      ${reportBtn('countries', 'تقرير بلدان المنشأ', icon('box', 16))}
      ${reportBtn('in', 'تقرير حركات الإضافة', icon('down', 16))}
      ${reportBtn('out-mov', 'تقرير حركات السحب', icon('up', 16))}
      ${reportBtn('all-mov', 'تقرير كل الحركات', icon('moves', 16))}
    </div>
  </div>

  <div class="section-title"><h2>بلدان المنشأ</h2></div>
  <div class="card">
    ${countryRows.length ? countryRows.map(([c, v]) => `<div class="kv"><span class="k">${esc(c)}</span><span class="v">${fmtNum(v.qty)} فردة • ${fmtNum(v.batches)} دفعة</span></div>`).join('')
      : `<div style="color:var(--muted);font-size:.9rem">مفيش بيانات لسه.</div>`}
  </div>

  <div class="section-title"><h2>طباعة</h2></div>
  <div class="card">
    <button class="btn block" data-act="print">${icon('print', 18)} طباعة الصفحة (أو حفظ PDF)</button>
    <div class="hint">من نافذة الطباعة اختار «حفظ كـ PDF» عشان تحتفظ بتقرير PDF.</div>
  </div>
  `;
}

// ================= الإعدادات =================
function pollutedCount() {
  try { return state.items.filter((it) => !it.archived && isPollutedItem(it)).length; } catch (e) { return 0; }
}

function syncBlock() {
  const st = ui.sync || {};
  if (!st.configured) {
    return `<div style="font-size:.9rem;color:var(--muted)">المزامنة لسه مش متظبطة على السيرفر. التطبيق شغال عادي على الجهاز ده لوحده.</div>`;
  }
  if (!st.room) {
    return `
      <div style="font-size:.9rem;color:var(--muted);margin-bottom:10px">لو انت وشخص تاني عايزين تشوفوا نفس المخزون: اكتبوا نفس الكود على الجهازين مرة واحدة بس. اللي عنده بيانات دلوقتي يكتب الكود الأول ويدوس «ربط»، والتاني يكتب نفس الكود.</div>
      <div class="field">
        <label>كود الغرفة</label>
        <input class="input" id="sync-code" placeholder="مثال: K7QM-4XTR-9PLB-2WSD" autocomplete="off" autocapitalize="characters" dir="ltr">
      </div>
      <div class="btn-row">
        <button class="btn" data-act="sync-new-code">توليد كود جديد</button>
        <button class="btn primary" data-act="sync-link">ربط</button>
      </div>
      <div class="hint">الكود ده هو مفتاح المخزون المشترك. متبعتوش لحد تاني.</div>`;
  }
  const stateTxt = st.state === 'error'
    ? `<span style="color:#fecaca">مشكلة في الاتصال${st.error ? ': ' + esc(st.error) : ''}</span>`
    : `<span style="color:#a7f3d0">متصل</span>`;
  const last = st.lastPull ? fmtDateTime(st.lastPull) : '—';
  const pending = Number(st.pending) || 0;
  return `
    <div class="kv"><span class="k">الحالة</span><span class="v">${stateTxt}</span></div>
    <div class="kv"><span class="k">كود الغرفة</span><span class="v" dir="ltr" style="font-weight:900">${esc(st.room)}</span></div>
    <div class="kv"><span class="k">آخر تحديث من السيرفر</span><span class="v">${esc(last)}</span></div>
    <div class="kv"><span class="k">عمليات مستنية ترفع</span><span class="v">${fmtNum(pending)}</span></div>
    <div class="btn-row" style="margin-top:10px">
      <button class="btn" data-act="sync-now">مزامنة الآن</button>
      <button class="btn" data-act="sync-copy">نسخ الكود</button>
      <button class="btn danger" data-act="sync-unlink">فك الربط</button>
    </div>
    <div class="kv"><span class="k">الصور المتزامنة</span><span class="v">${esc(ui.sync.photoText || '—')}</span></div>
    <div class="hint">الصور بتتزامن مع الأجهزة التانية (لحد ٦ صور للصنف، والصورة الكبيرة أوي بتفضل على جهازها). البيانات والأرقام والدفعات بتتزامن دايمًا.</div>`;
}

export function viewSettings() {
  const s = stats();
  return `
  <div class="card">
    <div class="field">
      <label>اسم المستخدم (بيتسجل مع كل حركة)</label>
      <input class="input" data-act="user-name" value="${esc(state.settings.userName || '')}" placeholder="المدير">
    </div>
    <div class="field">
      <label>حد التنبيه الافتراضي (فردة)</label>
      <input class="input" data-act="default-min" value="${state.settings.defaultMin ?? 2}" inputmode="numeric">
      <div class="hint">أي صنف كميته أقل من أو تساوي الرقم ده يظهر «قارب على النفاد». تقدر تظبط حد مختلف لكل صنف من صفحته.</div>
    </div>
  </div>

  ${pollutedCount() ? `<div class="section-title"><h2>تنظيف الأسماء</h2></div>
  <div class="card">
    <div style="font-size:.9rem;color:var(--muted);margin-bottom:10px">فيه ${fmtNum(pollutedCount())} صنف اسمهم متلوث من لصق قديم (دخل في الموديل كلام زي «وقود C» أو «صناعة … سنة»). هنظف الاسم بس — كل البيانات والدفعات والكميات والصور زي ما هي.</div>
    <button class="btn block" data-act="cleanup-preview">${icon('edit', 17)} معاينة التنظيف قبل التطبيق</button>
  </div>` : ''}

  <div class="section-title"><h2>المزامنة بين الأجهزة</h2></div>
  <div class="card">
    ${syncBlock()}
  </div>

  <div class="section-title"><h2>النسخ الاحتياطي</h2></div>
  <div class="card">
    <div class="btn-row">
      <button class="btn" data-act="backup">${icon('download', 17)} نسخة احتياطية (JSON)</button>
      <button class="btn" data-act="restore">${icon('up', 17)} استرجاع نسخة</button>
    </div>
    <div class="hint">النسخة بتشمل الأصناف والدفعات والصور والحركات. احفظها على الكمبيوتر أو جوجل درايف.</div>
  </div>

  <div class="section-title"><h2>الأرشيف</h2></div>
  <div class="card">
    <div style="font-size:.9rem;color:var(--muted);margin-bottom:10px">مفيش صنف بيتحذف نهائيًا. الصنف اللي بيتأرشف بيختفي من القائمة العادية ويفضل بياناته وصوره محفوظة.</div>
    <button class="btn block" data-act="go" data-href="#/archive">${icon('archive', 18)} عرض الأصناف المؤرشفة</button>
  </div>

  <div class="section-title"><h2>التطبيق</h2></div>
  <div class="card">
    <div class="kv"><span class="k">الأصناف</span><span class="v">${fmtNum(s.items)}</span></div>
    <div class="kv"><span class="k">الدفعات</span><span class="v">${fmtNum(s.batches)}</span></div>
    <div class="kv"><span class="k">الصور</span><span class="v">${fmtNum(s.images)}</span></div>
    <div class="kv"><span class="k">الحركات</span><span class="v">${fmtNum(s.movements)}</span></div>
    <div class="kv"><span class="k">التخزين المستخدم</span><span class="v" id="storage-size">—</span></div>
    <div class="kv"><span class="k">الإصدار</span><span class="v">${APP_VERSION} · ${BUILD_DATE}</span></div>
    <div class="btn-row" style="margin-top:12px">
      <button class="btn primary" data-act="install">${icon('install', 18)} تثبيت التطبيق</button>
      <button class="btn" data-act="force-update">تحديث التطبيق (${APP_VERSION})</button>
    </div>
    <div class="hint">البيانات والصور محفوظة على الجهاز نفسه (IndexedDB) وشغالة بدون إنترنت. اعمل نسخة احتياطية كل فترة.</div>
  </div>
  `;
}

export function viewArchive() {
  const rows = state.items.filter((i) => i.archived);
  return `
  <div class="section-title"><h2>الأصناف المؤرشفة (${fmtNum(rows.length)})</h2></div>
  ${rows.length ? rows.map((it) => `
    <div class="card">
      <div style="font-weight:800">${esc(itemName(it))}</div>
      <div style="font-size:.82rem;color:var(--muted);margin:4px 0 10px">${esc(it.code ? 'كود ' + it.code : '')} • ${fmtNum(itemTotal(it.id))} فردة</div>
      <div class="btn-row">
        <button class="btn sm ok" data-act="unarchive" data-id="${it.id}">استرجاع</button>
        <button class="btn sm danger" data-act="delete-forever" data-id="${it.id}">حذف نهائي</button>
      </div>
    </div>`).join('')
    : `<div class="empty"><div class="big" style="opacity:.55">${icon('archive', 46)}</div><p>مفيش أصناف مؤرشفة.</p></div>`}
  `;
}

export function titleFor(route) {
  switch (route.name) {
    case 'home': return '';
    case 'inventory': return 'المخزن';
    case 'item': return 'تفاصيل الصنف';
    case 'new': return 'صنف جديد';
    case 'edit': return 'تعديل الصنف';
    case 'movements': return 'سجل الحركات';
    case 'reports': return 'التقارير';
    case 'settings': return 'الإعدادات';
    case 'archive': return 'الأرشيف';
    default: return 'مخزن الكاوتش';
  }
}
