import { t, has, money } from './i18n.js';
// h`...` escapes every value; only strings already produced by h pass through as markup.
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => v instanceof Safe ? v.s : Array.isArray(v) ? v.map(esc).join('') : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const h = (s, ...v) => new Safe(s.reduce((a, x, i) => a + esc(v[i - 1]) + x));
export const $ = (q, el = document) => el.querySelector(q);

export async function api(path, body, method) {
  let r;
  try { r = await fetch('/api' + path, body !== undefined || method ? { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) } : undefined); }
  catch { throw { error: 'offline' }; }
  const j = await r.json().catch(() => ({ error: 'server' }));
  if (!r.ok) throw j;
  return j;
}
const FIELD = { company: 'company_name', name: 'name', part: 'part', subject: 'subject', branch: 'branch', order_limit: 'cap', label: 'label' };
export function errText(e) {
  if (!e?.error) { console.error(e); return t('e_server'); }
  const f = e.field && (FIELD[e.field] || e.field);
  return t(has('e_' + e.error) ? 'e_' + e.error : 'e_server', { ...e, field: f && has(f) ? t(f) : f });
}
let timer;
export function toast(msg, bad) { const el = $('#toast'); el.textContent = msg; el.className = 'on' + (bad ? ' bad' : ''); clearTimeout(timer); timer = setTimeout(() => el.className = '', bad ? 6000 : 3000); }

const TONE = { completed: 'ok', accepted: 'ok', approved: 'ok', credited: 'ok', closed: 'ok', cancelled: 'bad', rejected: 'bad', declined: 'bad', suspended: 'bad', awaiting_approval: 'wait', awaiting_payment: 'wait', priced: 'wait', pending: 'wait' };
export const tag = s => h`<span class="tag ${TONE[s] || 'go'}">${t('s_' + s)}</span>`;
export const opts = (list, sel) => list.map(([v, l]) => h`<option value="${v}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${l}</option>`);
export const field = (name, label, o = {}) => h`<label class="${o.all ? 'all' : ''}">${label} ${o.opt ? h`<small>(${t('optional')})</small>` : ''}<input name="${name}" id="f-${name}" type="${o.type || 'text'}" value="${o.value ?? ''}" ${o.opt ? '' : 'required'} ${o.ltr ? h`dir="ltr"` : ''} ${o.auto ? h`autocomplete="${o.auto}"` : ''} ${o.min != null ? h`min="${o.min}"` : ''} ${o.max != null ? h`max="${o.max}"` : ''} ${o.step ? h`step="${o.step}"` : ''}>${o.hint ? h`<small>${o.hint}</small>` : ''}</label>`;
// cols: [label, row => cell, numeric?]
export const table = (cols, rows) => rows.length ? h`<div class="tbl"><table class="stack"><thead><tr>${cols.map(c => h`<th class="${c[2] ? 'n' : ''}">${c[0]}</th>`)}</tr></thead><tbody>${rows.map(r => h`<tr>${cols.map(c => h`<td class="${c[2] ? 'n' : ''}" data-l="${c[0]}">${c[1](r)}</td>`)}</tr>`)}</tbody></table></div>` : h`<div class="empty"><p>${t('none')}</p></div>`;
export const sumRows = o => h`<dl><dt>${t('subtotal')}</dt><dd>${money(o.subtotal)}</dd><dt>${t('shipping')}</dt><dd>${o.shipping ? money(o.shipping) : t('free')}</dd><dt>${t('vat')}</dt><dd>${money(o.vat)}</dd><dt class="tot">${t('total')}</dt><dd class="tot">${money(o.total)}</dd></dl>`;
export const plateFmt = p => p.length === 8 ? `${p.slice(0, 3)}-${p.slice(3, 5)}-${p.slice(5)}` : p.length === 7 ? `${p.slice(0, 2)}-${p.slice(2, 5)}-${p.slice(5)}` : p;

export function csv(name, rows) {
  // A leading = + - @ in text would run as a formula in Excel.
  const cell = v => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function parseCsv(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split('\n')[0], sep = ['\t', ';', ','].find(s => first.includes(s)) || ',';
  const rows = [[]]; let cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"' && !cur) q = true;
    else if (c === sep) { rows.at(-1).push(cur); cur = ''; }
    else if (c === '\n') { rows.at(-1).push(cur); cur = ''; rows.push([]); }
    else if (c !== '\r') cur += c;
  }
  rows.at(-1).push(cur);
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}

// ---- drawings
const M = '#8b95a5', D = '#3b4658', L = '#d5dae2', R = '#d93a22', B = '#1f7fc9', C = '#b9773a';
const svg = s => new Safe(`<svg viewBox="0 0 120 80" aria-hidden="true">${s}</svg>`);
const rect = (x, y, w, hh, f, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" fill="${f}" rx="${r}"/>`;
const core = (x, y, w, hh, n, f = M) => rect(x, y, w, hh, L) + Array.from({ length: n }, (_, i) => rect(x, y + (i + .3) * hh / n, w, hh / n * .4, f)).join('');
const blades = (cx, cy, r, n, f) => Array.from({ length: n }, (_, i) => `<path transform="rotate(${i * 360 / n} ${cx} ${cy})" d="M${cx} ${cy}q${r * .5} ${-r * .15} ${r * .35} ${-r}q${-r * .45} 0 ${-r * .5} ${r * .35}z" fill="${f}"/>`).join('');
const circ = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
const PICS = {
  radiator: rect(20, 6, 80, 11, D, 3) + core(24, 17, 72, 46, 9) + rect(20, 63, 80, 11, D, 3) + rect(6, 9, 16, 6, R, 2) + rect(98, 65, 16, 6, B, 2) + rect(54, 1, 12, 6, M, 2),
  fan: rect(24, 4, 72, 72, D, 8) + circ(60, 40, 33, '#fff') + blades(60, 40, 31, 7, M) + circ(60, 40, 9, D),
  oilcooler: core(26, 18, 68, 44, 6, C) + rect(20, 18, 7, 44, D, 2) + rect(93, 18, 7, 44, D, 2) + rect(30, 6, 9, 13, C, 2) + rect(81, 6, 9, 13, C, 2),
  auxcooler: core(18, 24, 84, 32, 5) + rect(12, 22, 8, 36, D, 3) + rect(100, 22, 8, 36, D, 3) + rect(2, 28, 11, 6, R, 2) + rect(2, 46, 11, 6, B, 2),
  intercooler: core(32, 16, 56, 48, 7) + `<path d="M32 16v48L12 54V40z" fill="${D}"/><path d="M88 16v48l20-10V40z" fill="${D}"/>` + rect(3, 40, 12, 14, R, 3) + rect(105, 40, 12, 14, B, 3),
  condenser: core(14, 8, 88, 64, 14) + rect(10, 6, 5, 68, D, 2) + rect(101, 6, 5, 68, D, 2) + rect(108, 16, 7, 48, M, 3),
  evaporator: core(26, 14, 60, 54, 5, B) + rect(24, 8, 64, 7, D, 2) + rect(24, 67, 64, 7, D, 2) + `<path d="M88 24h16v10M88 32h8v14" fill="none" stroke="${M}" stroke-width="4"/>`,
  heater: core(38, 14, 62, 52, 7, C) + rect(28, 12, 11, 56, D, 3) + rect(99, 12, 6, 56, D, 2) + rect(6, 20, 23, 6, R, 2) + rect(6, 34, 23, 6, B, 2),
  compressor: rect(44, 14, 58, 52, M, 10) + rect(56, 8, 26, 10, D, 3) + rect(62, 14, 4, 52, L) + rect(76, 14, 4, 52, L) + circ(34, 40, 27, D) + circ(34, 40, 20, M) + circ(34, 40, 9, D),
  valve: rect(40, 12, 40, 56, M, 5) + circ(60, 28, 8, D) + circ(60, 52, 10, D) + circ(60, 28, 4, '#fff') + circ(60, 52, 5, '#fff') + rect(52, 3, 16, 10, D, 3),
  blower: circ(60, 40, 34, D) + Array.from({ length: 20 }, (_, i) => `<rect transform="rotate(${i * 18} 60 40)" x="58" y="9" width="4" height="13" fill="${L}"/>`).join('') + circ(60, 40, 15, M) + circ(60, 40, 5, '#fff'),
  drier: rect(44, 14, 32, 62, M, 9) + rect(50, 14, 6, 62, L) + rect(40, 8, 40, 11, D, 3) + rect(26, 10, 16, 6, C, 2) + rect(78, 10, 16, 6, C, 2) + rect(54, 2, 12, 8, D, 2),
  clutch: circ(60, 40, 35, D) + circ(60, 40, 29, M) + circ(60, 40, 23, D) + circ(60, 40, 18, L) + [0, 120, 240].map(a => `<circle transform="rotate(${a} 60 40)" cx="60" cy="28" r="3.5" fill="${D}"/>`).join('') + circ(60, 40, 6, D),
  transport: rect(8, 18, 66, 42, L, 3) + rect(8, 18, 66, 7, B, 3) + `<path d="M77 30h18l14 15v15H77z" fill="${D}"/><path d="M83 35h10l9 10H83z" fill="#cfe4f6"/>` + rect(60, 10, 24, 14, M, 3) + circ(28, 64, 9, D) + circ(28, 64, 4, L) + circ(92, 64, 9, D) + circ(92, 64, 4, L),
  misc: rect(20, 24, 32, 50, B, 8) + rect(28, 14, 16, 11, D, 3) + rect(62, 46, 40, 14, C, 3) + rect(56, 42, 12, 22, D, 3) + rect(96, 42, 12, 22, D, 3) + circ(82, 22, 13, D) + circ(82, 22, 7, '#fff'),
  other: rect(24, 10, 72, 60, L, 4) + rect(24, 10, 72, 13, D, 4) + [31, 43, 55].map(y => rect(32, y, 34, 5, M) + rect(74, y, 14, 5, C)).join(''),
  turbo: circ(40, 44, 29, M) + rect(38, 6, 36, 18, M, 3) + circ(40, 44, 19, D) + blades(40, 44, 17, 9, L) + circ(40, 44, 4, '#fff') + rect(68, 34, 16, 20, D) + circ(95, 44, 20, C) + rect(95, 60, 18, 13, C, 3),
};
for (const k in PICS) PICS[k] = svg(PICS[k]);
export const pic = p => p.image ? h`<img src="${p.image}" alt="" loading="lazy">` : PICS[p.category] || PICS.radiator;
export const catPic = c => PICS[c];
export const logo = h`<img src="/logo.png" width="96" height="68" alt="בשן רדיאטורים וחלפים">`;
const ic = d => new Safe(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`);
export const icons = { cart: ic('<path d="M3 4h2l2.4 11h10.2L20 7H6"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="16" cy="19.5" r="1.4"/>'), bell: ic('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4"/>'), user: ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/>'), out: ic('<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>') };
// Hot coolant enters on one side and leaves cold on the other.
export const heroArt = () => {
  let s = '<defs><linearGradient id="hc"><stop offset="0" stop-color="#ff5a3c"/><stop offset=".5" stop-color="#b58bb0"/><stop offset="1" stop-color="#4aa8ee"/></linearGradient></defs>';
  s += rect(0, 58, 74, 34, '#b32d18', 6) + rect(0, 58, 74, 11, '#ff7a5f', 6) + rect(486, 288, 74, 34, '#1a69a8', 6) + rect(486, 288, 74, 11, '#7cc3f7', 6);
  for (let i = 0; i < 8; i++) {
    const y = 48 + i * 40; let d = `M102 ${y + 34}`;
    for (let x = 102; x < 456; x += 12) d += `l6 -18l6 18`;
    s += rect(98, y, 364, 14, 'url(#hc)') + rect(98, y, 364, 4, '#ffffff55') + (i < 7 ? `<path d="${d}" fill="none" stroke="#9fb7dc" stroke-width="2.4"/>` : '');
  }
  s += rect(62, 24, 40, 340, '#d93a22', 12) + rect(62, 24, 13, 340, '#ff7a5f', 8) + rect(458, 24, 40, 340, '#1f7fc9', 12) + rect(458, 24, 13, 340, '#7cc3f7', 8) + rect(98, 30, 364, 10, '#dbe5f5') + rect(98, 350, 364, 10, '#8ea6cc');
  return new Safe(`<svg class="art" viewBox="0 0 560 390" aria-hidden="true" dir="ltr">${s}</svg>`);
};
