// أدوات مساعدة عامة: أرقام، نصوص عربية، مقاسات، تواريخ، ملفات
const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

export function toAsciiDigits(v) {
  return String(v == null ? '' : v).replace(AR_DIGITS, (d) => {
    const c = d.charCodeAt(0);
    return String(c >= 0x0660 && c <= 0x0669 ? c - 0x0660 : c - 0x06f0);
  });
}

export function stripMarks(s) {
  return s.replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u0610-\u061A]/g, '');
}

export function normText(v) {
  let t = toAsciiDigits(v).toLowerCase();
  t = stripMarks(t);
  t = t
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0626/g, '\u064A');
  t = t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return t;
}

export function normCompact(v) {
  return normText(v).replace(/[^\p{L}\p{N}]/gu, '');
}

export function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function fmtNum(n) {
  const v = Number(n) || 0;
  return new Intl.NumberFormat('en-US').format(v);
}

const pad = (n) => String(n).padStart(2, '0');

export function fmtDateTime(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  let h = d.getHours();
  const ampm = h < 12 ? 'ص' : 'م';
  h = h % 12 || 12;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} - ${h}:${pad(d.getMinutes())} ${ampm}`;
}

export function fmtDateShort(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ---- المقاسات ----
// يحوّل أي كتابة للمقاس إلى عرض/ارتفاع/جنط
export function parseSizeInput(input) {
  const raw = toAsciiDigits(input || '').trim();
  if (!raw) return { width: '', height: '', rim: '', symbol: '' };
  const groups = raw.match(/\d+(?:\.\d+)?/g) || [];
  let width = '', height = '', rim = '';

  if (groups.length >= 3) {
    [width, height, rim] = groups;
  } else if (groups.length === 2) {
    const [a, b] = groups;
    if (a.length >= 5) {
      width = a.slice(0, 3);
      height = a.slice(3);
      rim = b;
    } else {
      width = a;
      height = b;
    }
  } else if (groups.length === 1) {
    const a = groups[0];
    if (a.length === 7) {
      width = a.slice(0, 3); height = a.slice(3, 5); rim = a.slice(5);
    } else if (a.length === 6) {
      width = a.slice(0, 3); height = a.slice(3, 5); rim = a.slice(5);
    } else if (a.length === 5) {
      width = a.slice(0, 3); height = a.slice(3);
    } else if (a.length === 4) {
      width = a.slice(0, 2); height = a.slice(2);
    } else {
      width = a;
    }
  }
  return { width, height, rim, symbol: sizeSymbol(raw) };
}

export function sizeLabel(it) {
  if (!it) return '';
  const w = it.width || '';
  const h = it.height || '';
  const r = it.rim || '';
  if (!w && !h && !r) return '';
  return `${w || '؟'}/${h || '؟'}/${r || '؟'}`;
}

// كل أشكال كتابة المقاس — للبحث
export function sizeVariants(it) {
  const w = it.width || '', h = it.height || '', r = it.rim || '';
  if (!w && !h && !r) return [];
  return [
    `${w}/${h}/${r}`, `${w}/${h} R${r}`, `${w}/${h} ZR${r}`, `${w}/${h}R${r}`, `${w}/${h}ZR${r}`,
    `${w} ${h} ${r}`, `${w}${h}${r}`, `${w}${h}R${r}`, `${w}${h}ZR${r}`, `${w}-${h}-${r}`,
  ];
}

// رمز التركيب R / ZR لو مكتوب
export function sizeSymbol(raw) {
  const t = toAsciiDigits(raw || '').toUpperCase();
  const m = t.match(/(ZR|R)\s*-?\s*\d{2}\b/) || t.match(/(ZR|R)\d{2}\b/);
  return m ? m[1] : '';
}

export function cleanSpecsList(specs) {
  let t = String(specs || '').toUpperCase();
  t = t.replace(/RUN\s*-?\s*FLAT/g, 'RUNFLAT');
  const tokens = t.split(/[·,•\/|]+|\s+/).map((x) => x.trim()).filter(Boolean);
  const out = [];
  const seen = new Set();
  for (const tok of tokens) {
    const key = tok.replace(/[\s\-_.]/g, '');
    if (key === 'R' || key === 'ZR') continue;
    const isRunflat = /^(RUNFLAT|RFT|RF|ZP|SSR|ROF)$/.test(key);
    const norm = isRunflat ? 'RUNFLAT' : key;
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(tok);
  }
  return out;
}

export function hasRunflatSpec(specs) {
  return cleanSpecsList(specs).some((t) => /^(RUNFLAT|RFT|RF|ZP|SSR|ROF)$/i.test(t.replace(/[\s\-_.]/g, '')));
}

export function itemName(it) {
  if (!it) return '';
  const parts = [];
  const s = sizeLabel(it);
  if (s) parts.push(s);
  if (it.brand) parts.push(String(it.brand).toUpperCase());
  if (it.model) parts.push(String(it.model).toUpperCase());
  const specsList = cleanSpecsList(it.specs);
  const specsHasRf = specsList.some((t) => /^(RUNFLAT|RFT|RF|ZP|SSR|ROF)$/i.test(t.replace(/[\s\-_.]/g, '')));
  if (it.runflat && !specsHasRf) parts.push('RUNFLAT');
  if (specsList.length) parts.push(specsList.join(' ').toUpperCase());
  if (!parts.length) parts.push(it.code ? `صنف ${it.code}` : 'صنف بدون بيانات');
  return parts.join(' ');
}

export function itemSubName(it) {
  const bits = [];
  if (it.code) bits.push(`كود ${it.code}`);
  if (it.model) bits.push(it.model);
  return bits.join(' • ');
}

export function batchLabel(b, idx) {
  const bits = [];
  if (b.country) bits.push(b.country);
  if (b.mdate) bits.push(mdateShort(b.mdate));
  if (!bits.length) bits.push('دفعة');
  return bits.join(' • ');
}

// ---- ملفات ----
export function readFileAsDataURL(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

export function dataURLToBlob(dataURL) {
  const [head, body] = String(dataURL).split(',');
  const mime = (head.match(/data:([^;]+)/) || [, 'application/octet-stream'])[1];
  const bin = atob(body || '');
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export function blobToDataURL(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

async function loadBitmap(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file); } catch (e) { /* fallback */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

export async function compressImage(file, maxSide = 1400, quality = 0.82) {
  const bmp = await loadBitmap(file);
  const w0 = bmp.width, h0 = bmp.height;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
  return blob || file;
}

export async function makeThumb(blob, maxSide = 320) {
  const bmp = await loadBitmap(blob);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
  if (bmp.close) bmp.close();
  return await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.7));
}

export function toCSV(headers, rows) {
  const cell = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '\ufeff' + [headers.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n');
}

export function downloadBlob(name, blob) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
}

export function downloadText(name, text, mime = 'text/csv;charset=utf-8') {
  downloadBlob(name, new Blob([text], { type: mime }));
}

export function debounce(fn, ms = 120) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ---- فك سطر جاهز (لصق) ----
const BRANDS = [
  'BFGOODRICH', 'BRIDGESTONE', 'CONTINENTAL', 'GOODYEAR', 'MICHELIN', 'PIRELLI', 'YOKOHAMA',
  'HANKOOK', 'KUMHO', 'NOKIAN', 'DUNLOP', 'TOYO', 'MAXXIS', 'FALKEN', 'COOPER', 'LINGLONG',
  'SAILUN', 'TRIANGLE', 'DOUBLESTAR', 'DOUBLE STAR', 'WESTLAKE', 'ROVELO', 'NEXEN', 'KLEBER',
  'FIRESTONE', 'VREDESTEIN', 'APOLLO', 'MRF', 'SUNFULL', 'ROADSTONE', 'IMPERIAL', 'BARUM',
  'SAVA', 'DEBICA', 'KENDA', 'NANKANG', 'ACHILLES', 'DELINTE', 'BLACKHAWK', 'GENERAL',
  'SEMPERIT', 'GISLAVED', 'HIFLY', 'COMPASAL', 'MAGGI', 'ROADX', 'ZEETEX', 'PETLAS', 'LASSA',
  'FULDA', 'MATADOR', 'TIGAR', 'RIKEN', 'MABOR', 'MALOYA', 'STARMAXX', 'NITTO', 'FEDERAL',
  'SONAR', 'LAUFENN', 'KAPSEN', 'ANNAITE', 'HAIDA', 'ROADLUX', 'JOYROAD', 'WANLI', 'KELLY',
  'DURATURN', 'MASTERCRAFT', 'GT RADIAL', 'SPORTRAK', 'TORQUE', 'ZEETEX', 'AUTOGRIP',
  'VITOUR', 'ROADHUGGER', 'MAXXIS', 'BLACK LION', 'CARBON', 'CST', 'CENTARA', 'MIRAJE',
  'SPORTIVA', 'ARMSTRONG', 'ZEETEX', 'POWERTRAC', 'MILESTONE', 'OHTSU', 'GOODRIDE',
  'LINGLONG', 'SPORTMASTER', 'ONYX', 'PRINX', 'SENTURY', 'GREENTRAC', 'AMBERSTONE',
];

const COUNTRIES = [
  ['مصر', 'EGYPT'], ['ألمانيا', 'GERMANY'], ['المانيا', 'GERMANY'], ['إيطاليا', 'ITALY'],
  ['ايطاليا', 'ITALY'], ['فرنسا', 'FRANCE'], ['إسبانيا', 'SPAIN'], ['اسبانيا', 'SPAIN'],
  ['البرتغال', 'PORTUGAL'], ['رومانيا', 'ROMANIA'], ['بولندا', 'POLAND'], ['المجر', 'HUNGARY'],
  ['صربيا', 'SERBIA'], ['التشيك', 'CZECH'], ['سلوفاكيا', 'SLOVAKIA'], ['سلوفينيا', 'SLOVENIA'],
  ['تركيا', 'TURKEY'], ['روسيا', 'RUSSIA'], ['أوكرانيا', 'UKRAINE'], ['المغرب', 'MOROCCO'],
  ['تونس', 'TUNISIA'], ['الجزائر', 'ALGERIA'], ['جنوب أفريقيا', 'SOUTH AFRICA'],
  ['الصين', 'CHINA'], ['تايلاند', 'THAILAND'], ['إندونيسيا', 'INDONESIA'],
  ['اندونيسيا', 'INDONESIA'], ['ماليزيا', 'MALAYSIA'], ['فيتنام', 'VIETNAM'],
  ['الفلبين', 'PHILIPPINES'], ['الهند', 'INDIA'], ['اليابان', 'JAPAN'], ['كوريا', 'KOREA'],
  ['تايوان', 'TAIWAN'], ['أمريكا', 'USA'], ['امريكا', 'USA'], ['المكسيك', 'MEXICO'],
  ['البرازيل', 'BRAZIL'], ['الأرجنتين', 'ARGENTINA'], ['كندا', 'CANADA'],
  ['هولندا', 'NETHERLANDS'], ['بلجيكا', 'BELGIUM'], ['السويد', 'SWEDEN'], ['فنلندا', 'FINLAND'],
  ['النرويج', 'NORWAY'], ['الدنمارك', 'DENMARK'], ['النمسا', 'AUSTRIA'], ['سويسرا', 'SWITZERLAND'],
  ['اليونان', 'GREECE'], ['إنجلترا', 'ENGLAND'], ['انجلترا', 'ENGLAND'], ['بريطانيا', 'BRITAIN'],
  ['المملكة المتحدة', 'UK'], ['أيرلندا', 'IRELAND'], ['السعودية', 'SAUDI'],
  ['الإمارات', 'UAE'], ['الامارات', 'UAE'],
];

export function isRunflatText(v) {
  const t = String(v || '');
  if (/\b(RUN\s?-?\s?FLAT|RUNFLAT|RFT|ZP|SSR|ROF|R-F)\b/i.test(t)) return true;
  return /رن\s?-?\s?فلات|ران\s?-?\s?فلات|رنفلات/.test(t);
}

const SPEC_CODES = new Set([
  'SI', 'XL', 'RF', 'R-F', 'RFT', 'FR', 'MFS', 'MO', 'MO1', 'AO', 'RO1', 'RO2', 'N0', 'N1', 'N2',
  'KS', 'EL', 'TL', 'TT', 'BSW', 'OWL', 'SCT', 'LT', 'CP', 'EV', 'VOL', 'SUV', 'M+S', 'MS',
  '3PMSF', 'MUD', 'AT', 'HT', 'HP', 'UHP', 'ZP', 'SSR', 'ROF', 'AO1', 'SEAL', 'CS', 'DT',
]);

const STOP_WORDS = new Set(['TIRE', 'TYRE', 'TIRES', 'NEW', 'ORIGINAL', 'ORIG', 'KOUTCH', 'CAR', 'SUV', 'PASSENGER', 'كاوتش', 'فردة', 'اصلي', 'أصلي']);

function pickCountry(s) {
  const up = s.toUpperCase();
  let best = null;
  for (const [ar, en] of COUNTRIES) {
    for (const needle of [ar, en]) {
      const idx = up.indexOf(needle.toUpperCase());
      if (idx >= 0) {
        if (!best || needle.length > best.needle.length) best = { needle, name: ar };
      }
    }
  }
  return best;
}

export function parsePasteLine(raw) {
  let s = ' ' + toAsciiDigits(raw || '').toUpperCase().replace(/[\u060C,]/g, ' ') + ' ';
  const out = {
    width: '', height: '', rim: '', symbol: '', brand: '', model: '', runflat: false,
    specs: '', country: '', mdate: '', leftover: [], sizeText: '',
  };
  if (!s.trim()) return out;

  const sizePats = [
    /(\d{3})\s*\/\s*(\d{2,3})\s*\/\s*(\d{2})\b/,
    /(\d{3})\s*\/\s*(\d{2,3})\s*(?:Z?R)\s*(\d{2})\b/,
    /(\d{3})\s+(\d{2,3})\s+(?:Z?R)?\s*(\d{2})\b/,
    /(\d{3})\s*-\s*(\d{2,3})\s*-\s*(\d{2})\b/,
    /\b(\d{3})(\d{2})(\d{2})\b/,
  ];
  for (const re of sizePats) {
    const m = s.match(re);
    if (m) {
      out.width = m[1]; out.height = m[2]; out.rim = m[3];
      out.sizeText = m[0].trim();
      const sym = sizeSymbol(m[0]);
      if (sym) out.symbol = sym;
      s = s.replace(m[0], ' ');
      break;
    }
  }

  // Runflat
  if (isRunflatText(s)) {
    out.runflat = true;
    s = s.replace(/\b(RUN\s?-?\s?FLAT|RUNFLAT|RFT|ZP|SSR|ROF|R-F)\b/g, ' ').replace(/رن\s?-?\s?فلات|ران\s?-?\s?فلات|رنفلات/g, ' ');
  }

  // تاريخ التصنيع
  let dm;
  if ((dm = s.match(/\bDOT\s*([A-Z0-9]{3,})\b/))) {
    const code = dm[1].slice(-4);
    if (/^\d{4}$/.test(code)) {
      out.mdate = `20${code.slice(2)}-W${code.slice(0, 2)}`;
      s = s.replace(dm[0], ' ');
    }
  }
  if (!out.mdate && (dm = s.match(/\b(?:W|WK|WEEK)\s?(\d{1,2})[\s\-\/]*(20\d{2}|\d{2})\b/i))) {
    const wk = dm[1].padStart(2, '0');
    const yr = dm[2].length === 2 ? `20${dm[2]}` : dm[2];
    out.mdate = `${yr}-W${wk}`;
    s = s.replace(dm[0], ' ');
  }
  if (!out.mdate && (dm = s.match(/\b(20[0-2]\d|19[89]\d)\b/))) {
    out.mdate = dm[1];
    s = s.replace(dm[0], ' ');
  }

  // بلد المنشأ
  const c = pickCountry(s);
  if (c) {
    out.country = c.name;
    const re = new RegExp(c.needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
    s = s.replace(re, ' ');
  }

  // الماركة
  let brand = '';
  for (const b of BRANDS.slice().sort((a, z) => z.length - a.length)) {
    const re = new RegExp(`(^|[^A-Z])${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Z]|$)`);
    if (re.test(s)) { brand = b; break; }
  }
  if (brand) {
    const re = new RegExp(brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
    s = s.replace(re, ' ');
    out.brand = brand;
  }

  // المواصفات والبقايا
  const specs = [];
  const rest = [];
  const tokens = s.split(/[\s\/,;|+]+/).filter(Boolean);
  for (const t of tokens) {
    const up = t.toUpperCase();
    if (STOP_WORDS.has(up)) continue;
    if (SPEC_CODES.has(up) || /^\d{2,3}[A-Z]{1,2}$/.test(up)) {
      specs.push(up);
    } else if (/^[A-Z\u0621-\u064A0-9][A-Z\u0621-\u064A0-9\-\.]*$/.test(up)) {
      rest.push(t);
    }
  }
  out.specs = specs.join(' ');
  if (out.symbol && !out.specs.split(/[\s·,]+/).includes(out.symbol)) {
    out.specs = [out.symbol, out.specs].filter(Boolean).join(' ');
  }
  if (!out.brand && rest.length) {
    out.brand = rest.shift();
  }
  out.model = rest.join(' ');
  out.leftover = [];
  return out;
}

// ---- فك بلوك الحقول (اسم الصنف: ... / المقاس: ...) ----
const REVIEW_RE = /(يحتاج\s*مراجعة|يحتاج\s*مراجعه|مراجعة|مراجعه|needs?\s*review|غير\s*واضح|مش\s*واضح|unknown|n\/a|^\s*[-—؟?]+\s*$)/i;

export function isReviewValue(v) {
  const t = String(v == null ? '' : v).trim();
  if (!t) return true;
  return REVIEW_RE.test(t);
}

function normKey(k) {
  return normText(k).replace(/^ال/, '').replace(/\s+/g, ' ').trim();
}

const RAW_KEYS = {
  'اسم الصنف': 'name', 'اسم القطعة': 'name', 'الاسم': 'name', 'الصنف': 'name',
  'name': 'name', 'item name': 'name', 'item': 'name', 'title': 'name',
  'المقاس': 'size', 'مقاس': 'size', 'size': 'size', 'tyre size': 'size', 'tire size': 'size',
  'الماركة': 'brand', 'ماركة': 'brand', 'brand': 'brand', 'make': 'brand',
  'الموديل': 'model', 'موديل': 'model', 'model': 'model', 'pattern': 'model',
  'النوع': 'type', 'نوع': 'type', 'type': 'type',
  'المواصفات': 'specs', 'مواصفات': 'specs', 'specs': 'specs', 'spec': 'specs',
  'تاريخ التصنيع': 'mdate', 'سنة التصنيع': 'mdate', 'السنة': 'mdate', 'سنه التصنيع': 'mdate',
  'mdate': 'mdate', 'dot': 'mdate', 'manufacture date': 'mdate', 'year': 'mdate',
  'بلد المنشأ': 'country', 'بلد المنشا': 'country', 'البلد': 'country', 'بلد': 'country',
  'country': 'country', 'origin': 'country', 'made in': 'country',
  'رقم الصنف': 'code', 'الكود': 'code', 'كود': 'code', 'code': 'code', 'sku': 'code',
  'ملاحظات': 'notes', 'notes': 'notes', 'note': 'notes', 'comment': 'notes',
  'الكمية': 'qty', 'الكميه': 'qty', 'العدد': 'qty', 'qty': 'qty', 'quantity': 'qty',
};

const KEY_MAP = {};
for (const [k, v] of Object.entries(RAW_KEYS)) KEY_MAP[normKey(k)] = v;

// ---- الشكل التلات سطور اللي المستخدم بيبعته ----
// سطر 1: الماركة والموديل · المقاس والمواصفات · الحمل/السرعة · النوع
// سطر 2: ملصق أوروبي (وقود / تماسك / ضجيج) — بيروح للملاحظات
// سطر 3: صناعة <البلد> · DOT <WWYY> (أسبوع X سنة YYYY)
const TYPE_WORDS = /^(RUN\s*-?\s*FLAT|RUNFLAT|RFT|R-F|RF|SEAL\s*INSIDE|S-I|SELF\s*SEAL|عادي|رن\s*-?\s*فلات|ران\s*-?\s*فلات)$/i;
const LABEL_WORDS = /(وقود|تماسك|ضجيج|الملصق|ملصق|فئة|db)/i;
const SIZE_IN_TOKEN = /(\d{3})\s*\/\s*(\d{2,3})\s*(Z?R)\s*(\d{2})/i;
const KNOWN_BRANDS = BRANDS.map((b) => b.replace(/\s+/g, ' '));

function splitBrandModel(txt) {
  const t = String(txt || '').trim();
  if (!t) return { brand: '', model: '' };
  const up = t.toUpperCase();
  const hit = KNOWN_BRANDS
    .slice()
    .sort((a, b) => b.length - a.length)
    .find((b) => up === b || up.startsWith(b + ' ') || up.startsWith(b + '('));
  if (!hit) return { brand: '', model: t };
  return { brand: t.slice(0, hit.length).trim(), model: t.slice(hit.length).trim() };
}

export function parsePasteTriple(raw) {
  const lines = String(raw || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out = {
    width: '', height: '', rim: '', symbol: '', brand: '', model: '', runflat: null,
    specs: '', country: '', mdate: '', leftover: [], sizeText: '', nameLine: '',
    review: [], mode: 'triple', parsed: 0,
  };
  if (!lines.length) return out;

  const first = lines[0];
  const tokens = first.split(/\s*[·•|]\s*/).map((t) => t.trim()).filter(Boolean);
  const sizeToken = tokens.find((t) => SIZE_IN_TOKEN.test(t));
  if (!sizeToken) {
    out.review.push('size');
  } else {
    const m = sizeToken.match(SIZE_IN_TOKEN);
    out.width = m[1]; out.height = m[2]; out.rim = m[4];
    out.symbol = m[3].toUpperCase();
    out.sizeText = m[0].toUpperCase().replace(/\s+/g, '');
    const restOfSize = sizeToken.replace(SIZE_IN_TOKEN, ' ').trim();
    if (restOfSize) tokens.splice(tokens.indexOf(sizeToken), 1, restOfSize);
    else tokens.splice(tokens.indexOf(sizeToken), 1);
    out.parsed += 1;
  }

  // النوع: أي توكن فيه كلمة نوع معروفة
  const typeIdx = tokens.findIndex((t) => TYPE_WORDS.test(t.split(/\s+/)[0] || '') || TYPE_WORDS.test(t));
  if (typeIdx >= 0) {
    const t = tokens[typeIdx];
    out.runflat = /RUN|R-F|RF|RFT|رن|ران/i.test(t) ? true : false;
    tokens.splice(typeIdx, 1);
    out.parsed += 1;
  }

  // الماركة والموديل = أول توكن
  const head = tokens.shift() || '';
  const bm = splitBrandModel(head);
  out.brand = bm.brand;
  out.model = bm.model;
  if (!out.brand) out.review.push('brand');
  if (!out.model) out.review.push('model');
  if (bm.brand || bm.model) out.parsed += 1;

  // الباقي = مواصفات
  const specBits = tokens.map((t) => t.replace(/[()]/g, '').trim()).filter(Boolean);
  if (specBits.length) { out.specs = specBits.join(' · '); out.parsed += 1; }

  // السطور التانية
  const labelLines = [];
  for (const line of lines.slice(1)) {
    const l = line.replace(/^\s*(الملصق|ملصق)\s*[:：]\s*/i, '');
    const countryM = l.match(/(?:صناعة|بلد\s*المنشأ|بلد\s*المنشا|made\s*in)\s*[:：]?\s*([^·•|]+)/i);
    const dotM = l.match(/DOT\s*(\d{4})/i);
    const weekM = l.match(/(?:أسبوع|اسبوع|week)\s*(\d{1,2})\s*(?:سنة|سنه)?\s*(20\d{2})/i);
    const yearM = l.match(/(?:تاريخ\s*التصنيع|سنة\s*التصنيع)\s*[:：]?\s*((?:19|20)\d{2})/);
    let used = false;
    if (countryM) {
      out.country = countryM[1].replace(/[:：]/g, '').trim();
      used = true;
    }
    if (dotM) {
      out.mdate = dotM[1];
      used = true;
    } else if (weekM) {
      out.mdate = `${String(weekM[1]).padStart(2, '0')}${weekM[2].slice(2)}`;
      used = true;
    } else if (yearM) {
      out.mdate = yearM[1];
      used = true;
    }
    const qtyM = l.match(/(?:الكمية|الكميه|العدد|qty|quantity)\s*[:：]\s*(\d+)/i);
    if (qtyM) out.qty = parseInt(qtyM[1], 10);
    if (LABEL_WORDS.test(l) && !countryM && !dotM) {
      labelLines.push(line.trim());
    } else if (!used && l && !LABEL_WORDS.test(l)) {
      out.leftover.push(line.trim());
    }
  }
  if (labelLines.length) out.label = labelLines.join(' · ');
  if (!out.country) out.review.push('country');
  if (!out.mdate) out.review.push('mdate');
  return out;
}

// يفك بلوك حقول كامل، أو سطر واحد مختصر
export function parsePasteBlock(text) {
  const raw = String(text || '').trim();
  const res = {
    width: null, height: null, rim: null, symbol: null, brand: null, model: null, runflat: null,
    specs: null, country: null, mdate: null, code: null, notes: null, qty: null,
    nameLine: null, review: [], leftover: [], mode: 'line', parsed: 0,
  };
  if (!raw) return res;

  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const kvLines = lines.filter((l) => /^[^:：]{2,40}[:：]/.test(l));

  // الشكل التلات سطور: سطر فيه · ومقاس — حتى لو قبله كلام أو بعده كلام
  const triIdx = lines.findIndex((l) => /[·•|]/.test(l) && SIZE_IN_TOKEN.test(l));
  if (triIdx >= 0) {
    const slice = lines.slice(triIdx, triIdx + 3);
    const tri = parsePasteTriple(slice.join('\n'));
    const q = raw.match(/(?:الكمية|الكميه|العدد|qty|quantity)\s*[:：]\s*(\d+)/i);
    if (q) tri.qty = parseInt(q[1], 10);
    tri.leftover = lines.filter((l) => !slice.includes(l)).slice(0, 6);
    return tri;
  }

  if (kvLines.length) {
    res.mode = 'block';
    for (const line of lines) {
      const m = line.match(/^([^:：]{2,40})[:：]\s*(.*)$/);
      if (!m) { res.leftover.push(line); continue; }
      const field = KEY_MAP[normKey(m[1])];
      const value = (m[2] || '').trim();
      if (!field) { res.leftover.push(line); continue; }
      res.parsed += 1;
      if (!value) continue;            // قيمة فاضية = الحقل مش موجود، مش «يحتاج مراجعة»
      if (field === 'name') { res.nameLine = value; continue; }
      if (field === 'type') {
        if (isReviewValue(value)) { res.review.push('runflat'); continue; }
        res.runflat = isRunflatText(value);
        continue;
      }
      if (isReviewValue(value)) { res.review.push(field); continue; }
      if (field === 'size') {
        const p = parseSizeInput(value);
        res.width = p.width; res.height = p.height; res.rim = p.rim;
        if (p.symbol) res.symbol = p.symbol;
        continue;
      }
      if (field === 'qty') {
        const n = parseInt(toAsciiDigits(value), 10);
        if (isNaN(n)) res.review.push('qty'); else res.qty = n;
        continue;
      }
      res[field] = value;
    }
  }

  const src = res.nameLine || (res.mode === 'line' ? raw : '');
  let lineParsed = null;
  if (src) {
    const p = parsePasteLine(src);
    lineParsed = p;
    if (!res.width && !res.height && !res.rim && p.width) {
      res.width = p.width; res.height = p.height; res.rim = p.rim;
    }
    if (!res.brand && p.brand) res.brand = p.brand;
    if (!res.model && p.model) res.model = p.model;
    if (res.runflat === null && p.runflat) res.runflat = true;
    if (!res.specs && p.specs) res.specs = p.specs;
    if (!res.country && p.country) res.country = p.country;
    if (!res.mdate && p.mdate) res.mdate = p.mdate;
    if (!res.symbol && p.symbol) res.symbol = p.symbol;
    if (!res.leftover.length) res.leftover = p.leftover;
  }

  if (res.runflat === null && isRunflatText(res.specs || '')) res.runflat = true;
  if (res.runflat === null && lineParsed && typeof lineParsed.runflat === 'boolean') res.runflat = lineParsed.runflat;
  if (res.symbol) {
    const parts = String(res.specs || '').split(/[\s·,]+/).filter(Boolean);
    if (!parts.includes(res.symbol)) res.specs = [res.symbol, res.specs].filter(Boolean).join(' ');
  }
  if (!res.width && !res.height && !res.rim && !res.review.includes('size')) res.review.push('size');
  if (!res.brand && !res.review.includes('brand')) res.review.push('brand');
  if (!res.runflat && res.runflat !== false && !res.review.includes('runflat')) { /* النوع عادي افتراضيًا */ }
  return res;
}

// ---- أيقونات SVG (بدل الإيموجي عشان تظهر على كل الأجهزة) ----
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  moves: '<path d="M4 8h10a4 4 0 0 1 0 8H9"/><path d="M7 5 4 8l3 3"/><path d="m16 12 3 4-3 4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M2 20h20"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 4.6 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 12 4.6a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 19.4 11a2 2 0 1 1 0 4z"/>',
  back: '<path d="M9 6l6 6-6 6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  tire: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.4"/><path d="M12 3v5.6M12 15.4V21M3 12h5.6M15.4 12H21"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  download: '<path d="M12 3v12M7 11l5 5 5-5M4 21h16"/>',
  print: '<path d="M7 8V3h10v5"/><path d="M5 8h14a2 2 0 0 1 2 2v6h-4v5H7v-5H3v-6a2 2 0 0 1 2-2z"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="14" r="3.4"/>',
  edit: '<path d="M4 20h4L18 10l-4-4L4 16z"/><path d="m14 6 4 4"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  warn: '<path d="M12 3 2 21h20z"/><path d="M12 9v6M12 18h.01"/>',
  install: '<path d="M12 3v10M8 9l4 4 4-4"/><path d="M4 17v3h16v-3"/>',
  archive: '<path d="M3 4h18v4H3z"/><path d="M5 8v12h14V8"/><path d="M10 12h4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 4v15M6 13l6 6 6-6"/>',
};

// ---- تنظيف الأصناف اللي اتلوثت من اللصق القديم (اسم الموديل فيه وقود/ضجيج/صناعة) ----
const JUNK_RE = /(وقود|تماسك|ضجيج|صناعة|بلد\s*المنشأ|فئة|DOT|أسبوع|اسبوع|سنة|سنه|dB|DB)/;
const SPEC_TOKEN_RE = /^(XL|ZR|R-F|RF|RFT|MOE|MO|MFS|AO|SEAL\s*INSIDE|S-I|SI|\*|\(\*\)|\d{2,3}[A-Z]{1,2}|\d{2}[A-Z])$/i;

export function isPollutedItem(it) {
  const model = String(it && it.model || '');
  const specs = String(it && it.specs || '');
  return JUNK_RE.test(model) || /RUNFLAT|RUN FLAT/i.test(model) || JUNK_RE.test(specs);
}

export function cleanPollutedItem(it) {
  const modelRaw = String(it.model || '');
  const specsRaw = String(it.specs || '');
  let model = modelRaw;
  const cut = modelRaw.search(JUNK_RE);
  if (cut > 0) model = modelRaw.slice(0, cut);
  model = model.replace(/\b(RUNFLAT|RUN\s*FLAT|R-F)\b/gi, ' ').replace(/\s+/g, ' ').trim();

  const pool = [specsRaw, modelRaw.slice(cut > 0 ? cut : modelRaw.length)]
    .join(' · ')
    .split(/[·•|,]+|\s+/)
    .map((t) => t.replace(/[()]/g, '').trim())
    .filter(Boolean);
  const keep = [];
  for (const tok of pool) {
    if (!SPEC_TOKEN_RE.test(tok)) continue;
    const up = tok.toUpperCase();
    if (keep.some((k) => k.toUpperCase() === up)) continue;
    keep.push(tok);
  }
  return { model, specs: keep.join(' ') };
}

export const APP_VERSION = '1.4.0';
export const BUILD_DATE = '2026-12-27';

export function icon(name, size = 20) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:inline-block;vertical-align:-0.18em">${ICONS[name] || ''}</svg>`;
}


// ---- تاريخ التصنيع: 2426 = 2026 أسبوع 24 ----
export function normalizeMdate(raw) {
  const t = toAsciiDigits(raw || '').trim().toUpperCase();
  if (!t) return '';
  const cleaned = t
    .replace(/[()\[\]]/g, ' ')
    .replace(/الأسبوع|اسبوع|WEEK|WK|W/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let m;
  if (/^20\d{2}$/.test(cleaned)) return cleaned;
  if ((m = cleaned.match(/^(20\d{2})\s*[-/ ]?\s*(\d{1,2})$/))) return `${String(m[2]).padStart(2, '0')}${m[1].slice(2)}`;
  if ((m = cleaned.match(/^(\d{1,2})\s*[/-]\s*(20\d{2})$/))) return `${String(m[1]).padStart(2, '0')}${m[2].slice(2)}`;
  if ((m = cleaned.match(/^(\d{1,2})\s*[/-]\s*(\d{2})$/))) return `${String(m[1]).padStart(2, '0')}${m[2]}`;
  if ((m = cleaned.match(/^(\d{2})(\d{2})$/))) {
    const wk = parseInt(m[1], 10);
    if (wk >= 1 && wk <= 53) return `${m[1]}${m[2]}`;
  }
  return raw.trim();
}

export function mdateShort(v) {
  const t = toAsciiDigits(v || '').trim();
  if (/^(19|20)\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{2})(\d{2})$/);
  if (m) {
    const wk = parseInt(m[1], 10), yr = 2000 + parseInt(m[2], 10);
    if (wk >= 1 && wk <= 53) return `أسبوع ${wk} ${yr}`;
  }
  return t;
}

export function mdateLabel(v) {
  const t = toAsciiDigits(v || '').trim();
  if (/^(19|20)\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{2})(\d{2})$/);
  if (m) {
    const wk = parseInt(m[1], 10), yr = 2000 + parseInt(m[2], 10);
    if (wk >= 1 && wk <= 53) return `${t} · ${yr} أسبوع ${wk}`;
  }
  return t;
}
