import { t, money, date, pname } from './i18n.js';
import { h, $, api, tag, opts, field, table, toast, csv, parseCsv } from './ui.js';
import { S, acts, forms, changes, render, orderBody, ticketBody, ticketTable } from './app.js';

const ils = v => v === '' || v == null ? null : Math.round(Number(v) * 100);
const tabs = [['', 'dashboard'], ['orders', 'orders'], ['tickets', 'tickets'], ['companies', 'a_customers'], ['products', 'a_products'], ['settings', 'a_settings']];
const shell = (at, title, body, side) => h`<div class="w page"><nav class="tabs np" aria-label="${t('admin')}">${tabs.map(([r, k]) => h`<a href="#/admin/${r}" ${at === r ? h`aria-current="page"` : ''}>${t(k)}</a>`)}</nav><div class="row between"><h1>${title}</h1><div class="row np">${side}</div></div>${body}</div>`;

async function home() {
  const s = await api('/admin/summary');
  return shell('', t('dashboard'), h`<div class="kpi">${[['a_pending', s.pending, 'companies'], ['open_orders', s.open_orders, 'orders'], ['a_tickets', s.open_tickets, 'tickets'], ['a_sales', money(s.sales30)], ['a_receivable', money(s.receivable), 'companies']].map(([k, v, l]) => h`<div><b>${v}</b><span>${l ? h`<a href="#/admin/${l}">${t(k)}</a>` : t(k)}</span></div>`)}</div><h2>${t('a_low')}</h2>${table([[t('sku'), p => h`<span class="sku">${p.sku}</span>`], [t('item'), pname], [t('stock'), p => p.stock, 1]], s.low)}`);
}
async function orders() {
  return shell('orders', t('orders'), table([[t('number'), o => h`<a class="sku" href="#/admin/order/${o.id}">${o.number}</a>`], [t('a_customers'), o => o.company], [t('date'), o => date(o.created_at, 1)], [t('method'), o => t(o.method)], [t('status'), o => tag(o.status)], [t('total'), o => money(o.total), 1]], await api('/admin/orders')));
}
async function order(id) {
  const o = await api('/admin/orders/' + id);
  return shell('orders', h`${t('order')} <span class="sku">${o.number}</span> ${tag(o.status)}`, orderBody(o, h`<div class="np">${o.status === 'awaiting_payment' ? h`<form data-form="a_paid" data-id="${id}" style="margin-top:20px;display:grid;gap:12px">${field('ref', t('ref'))}<button class="btn go">${t('a_paid')}</button></form>` : ''}${o.next.length ? h`<form data-form="a_status" data-id="${id}" style="margin-top:20px;display:grid;gap:12px"><label>${t('status')}<select name="status" id="f-status">${opts(o.next.map(s => [s, t('s_' + s)]))}</select></label>${o.next.includes('shipped') ? field('tracking', t('tracking'), { opt: 1, ltr: 1 }) : ''}${field('note', t('note'), { opt: 1 })}<p class="err" role="alert"></p><button class="btn">${t('a_update')}</button></form>` : ''}</div>`), h`<button class="btn alt" data-act="print">${t('print')}</button>`);
}
async function tickets() { return shell('tickets', t('tickets'), ticketTable(await api('/admin/tickets'), '#/admin/ticket/', [[t('a_customers'), k => k.company]])); }
async function ticket(id) {
  const k = await api('/admin/tickets/' + id);
  return shell('tickets', h`<span class="sku">${k.number}</span> ${k.subject} ${tag(k.status)}`, ticketBody(k, h`<div class="sum"><p><b>${k.company.name}</b><br><span class="ltr">${k.company.phone}</span></p>${k.price ? h`<p class="price">${money(k.price)}</p>` : ''}${k.can_price ? h`<form data-form="a_price" data-id="${id}" style="display:grid;gap:12px">${field('price', t('a_setprice'), { type: 'number', min: 0.01, step: '0.01' })}${field('valid_until', t('valid_until'), { type: 'date', opt: 1 })}<p class="err" role="alert"></p><button class="btn go">${t('send')}</button></form>` : ''}${k.next.length ? h`<div class="row" style="margin-top:14px">${k.next.map(s => h`<button class="btn ${s === 'rejected' ? 'bad' : 'alt'}" data-act="a_tstatus" data-id="${id}" data-s="${s}">${t('s_' + s)}</button>`)}</div>` : ''}</div>`));
}
async function companies() {
  const c = await api('/admin/companies');
  return shell('companies', t('a_customers'), c.length ? c.map(x => h`<details ${x.status === 'pending' ? 'open' : ''}><summary>${x.name} ${tag(x.status)} <span class="hint">${t('balance')} <span class="ltr">${money(x.balance)}</span>${x.overdue ? ` · ${t('overdue')} ${money(x.overdue)}` : ''}</span></summary>
    <dl><dt>${t('tax_id')}</dt><dd><span class="ltr">${x.tax_id}</span></dd><dt>${t('kind')}</dt><dd>${x.kind ? t('k_' + x.kind) : ''}</dd><dt>${t('address')}</dt><dd>${x.street}, ${x.city}</dd>${x.users.map(u => h`<dt>${t('ro_' + u.role)}</dt><dd>${u.name} · <span class="ltr">${u.email} ${u.phone}</span> <button class="link" data-act="a_reset" data-id="${u.id}">${t('a_reset')}</button></dd>`)}</dl>
    <form class="row end" data-form="a_company" data-id="${x.id}"><label>${t('status')}<select name="status" id="st-${x.id}">${opts(['approved', 'pending', 'suspended'].map(s => [s, t('s_' + s)]), x.status === 'pending' ? 'approved' : x.status)}</select></label><label>${t('a_discount')}<input name="discount" id="di-${x.id}" type="number" min="0" max="90" step="0.5" value="${x.discount}"></label><label>${t('limit')} ₪<input name="credit_limit" id="cl-${x.id}" type="number" min="0" value="${x.credit_limit / 100}"></label><label>${t('a_terms')}<input name="terms_days" id="td-${x.id}" type="number" min="0" max="365" value="${x.terms_days}"></label><button class="btn">${t('save')}</button></form>
    <form class="row end" data-form="a_payment" data-id="${x.id}" style="margin-top:14px"><label>${t('amount')} ₪<input name="amount" id="am-${x.id}" type="number" min="0.01" step="0.01" required></label><label>${t('ref')}<input name="ref" id="rf-${x.id}" required></label><button class="btn alt">${t('a_record')}</button></form></details>`) : h`<div class="empty"><p>${t('none')}</p></div>`);
}
const fitText = f => f.map(x => [x.make, x.model, x.year_from || '', x.year_to || ''].join('/')).join('; '), brText = b => b.map(x => `${x.qty}:${x.pct}`).join('; ');
const parseFit = s => s.split(';').map(x => x.trim()).filter(Boolean).map(x => { const [make, model, a, b] = x.split('/').map(y => y.trim()); return { make, model, year_from: Number(a) || null, year_to: Number(b) || null }; });
const parseBr = s => s.split(';').map(x => x.trim()).filter(Boolean).map(x => { const [q, p] = x.split(':'); return { qty: Number(q), pct: Number(p) }; });
const toProduct = b => { const o = { ...b }; if ('price' in o) o.price = ils(o.price); if ('stock' in o) o.stock = o.stock === '' ? null : Number(o.stock); if ('fitments' in o) o.fitments = parseFit(o.fitments); if ('breaks' in o) o.breaks = parseBr(o.breaks); return o; };
async function products(_, q) {
  const all = await api('/admin/products?' + q), rows = all.items, pg = Number(q.get('page')) || 1, to = p => '#/admin/products?' + new URLSearchParams({ q: q.get('q') || '', page: p });
  return shell('products', t('a_products'), h`<form class="row end" data-form="a_search" style="margin-bottom:16px"><label>${t('search')}<input name="q" id="f-aq" value="${q.get('q') || ''}"></label><button class="btn alt">${t('search')}</button></form>
  <details><summary>${t('a_import')}</summary><p>${t('a_import_p')}</p><div class="row"><input type="file" id="f-import" accept=".csv,.tsv" data-ch="a_import" aria-label="${t('csv_file')}" style="max-width:340px"><button class="btn alt" data-act="a_template">${t('a_template')}</button></div></details>
  ${table([[t('sku'), p => h`<span class="sku">${p.sku}</span>`], [t('item'), pname], [t('category'), p => t('c_' + p.category)], [t('price'), p => p.price == null ? t('t_quote') : money(p.price), 1], [t('stock'), p => p.stock ?? '', 1], [t('active'), p => p.active ? '✓' : '–'], ['', p => h`<a href="#/admin/product/${p.id}">${t('a_edit')}</a>`]], rows)}${all.pages > 1 ? h`<div class="row">${pg > 1 ? h`<a class="btn alt" href="${to(pg - 1)}">${pg - 1}</a>` : ''}<b>${pg} / ${all.pages}</b>${pg < all.pages ? h`<a class="btn alt" href="${to(pg + 1)}">${pg + 1}</a>` : ''}</div>` : ''}`, h`<a class="btn" href="#/admin/product/new">${t('a_new_product')}</a>`);
}
async function product(id) {
  const p = id === 'new' ? { active: 1, breaks: [], fitments: [], stock: '' } : await api('/admin/products/' + id);
  return shell('products', id === 'new' ? t('a_new_product') : p.sku, h`<form class="form mid" data-form="a_product" data-id="${id}">${field('sku', t('sku'), { value: p.sku, ltr: 1 })}<label>${t('category')}<select name="category" id="f-category">${opts(S.me.config.categories.map(c => [c, t('c_' + c)]), p.category)}</select></label>${field('name_he', t('name'), { value: p.name_he, all: 1 })}${field('brand', t('brandf'), { value: p.brand, opt: 1 })}${field('oem', t('oem'), { value: p.oem, opt: 1, ltr: 1 })}<label>${t('cond')}<select name="condition" id="f-condition">${opts([['new', t('new')], ['refurb', t('refurb')]], p.condition)}</select></label>${field('price', t('a_price'), { type: 'number', min: 0, step: '0.01', opt: 1, value: p.price == null ? '' : p.price / 100 })}${field('stock', t('a_stock'), { type: 'number', min: 0, opt: 1, value: p.stock })}${field('breaks', t('a_breaks'), { opt: 1, ltr: 1, value: brText(p.breaks) })}${field('image', t('image'), { opt: 1, ltr: 1, value: p.image })}${field('fitments', t('a_fit'), { opt: 1, ltr: 1, all: 1, value: fitText(p.fitments) })}${field('specs', t('specs'), { opt: 1, all: 1, value: p.specs })}<label class="ck all"><input type="checkbox" name="active" value="1" ${p.active ? 'checked' : ''}>${t('active')}</label><p class="err all" role="alert"></p><div class="all"><button class="btn">${t('save')}</button></div></form>`);
}
async function settings() {
  const s = await api('/admin/settings'), n = (k, l, m) => field(k, t(l), { type: 'number', min: 0, step: '0.01', value: m ? s[k] / 100 : s[k] });
  return shell('settings', t('a_settings'), h`<form class="form mid" data-form="a_settings">${n('vat', 'a_vat')}${n('return_days', 'a_rdays')}${n('shipping', 'a_ship', 1)}${n('free_shipping_from', 'a_free', 1)}${n('min_order', 'a_min', 1)}<label class="all">${t('a_bank')}<textarea name="bank_details" id="f-bank">${s.bank_details}</textarea></label><p class="err all" role="alert"></p><div class="all"><button class="btn">${t('save')}</button></div></form>`);
}
Object.assign(acts, {
  a_tstatus: async d => { await api(`/admin/tickets/${d.id}/status`, { status: d.s }); await render(true); },
  a_reset: async d => { const r = await api(`/admin/users/${d.id}/reset-link`, {}); prompt(t('a_reset_p'), r.link.startsWith('http') ? r.link : location.origin + r.link); },
  a_template: async () => csv('products.csv', [['sku', 'category', 'name_ar', 'name_he', 'name_en', 'brand', 'oem', 'condition', 'price', 'stock', 'specs', 'image', 'breaks', 'fitments'], ...(await api('/admin/products?all=1')).map(p => [p.sku, p.category, p.name_ar, p.name_he, p.name_en, p.brand, p.oem, p.condition, p.price == null ? '' : p.price / 100, p.stock, p.specs, p.image, brText(p.breaks), fitText(p.fitments)])]),
});
const saved = async () => { toast(t('saved')); await render(true); };
Object.assign(forms, {
  a_search: b => { location.hash = '#/admin/products?q=' + encodeURIComponent(b.q); },
  a_paid: async (b, f) => { await api(`/admin/orders/${f.dataset.id}/paid`, b); await saved(); },
  a_status: async (b, f) => { if (b.status === 'cancelled' && !confirm(t('confirm_cancel'))) return; await api(`/admin/orders/${f.dataset.id}/status`, b); await saved(); },
  a_price: async (b, f) => { await api(`/admin/tickets/${f.dataset.id}/price`, { ...b, price: ils(b.price) }); await saved(); },
  a_company: async (b, f) => { await api('/admin/companies/' + f.dataset.id, { status: b.status, discount: Number(b.discount), credit_limit: ils(b.credit_limit) || 0, terms_days: Number(b.terms_days) }, 'PATCH'); await saved(); },
  a_payment: async (b, f) => { await api(`/admin/companies/${f.dataset.id}/payment`, { ref: b.ref, amount: ils(b.amount) }); await saved(); },
  a_product: async (b, f) => { const id = f.dataset.id, body = { ...toProduct(b), active: !!b.active }; if (id === 'new') await api('/admin/products', body); else await api('/admin/products/' + id, body, 'PATCH'); toast(t('saved')); location.hash = '#/admin/products'; },
  a_settings: async b => { await api('/admin/settings', { vat: Number(b.vat), return_days: Number(b.return_days), shipping: ils(b.shipping), free_shipping_from: ils(b.free_shipping_from), min_order: ils(b.min_order), bank_details: b.bank_details }, 'PUT'); S.me = await api('/me'); await saved(); },
});
changes.a_import = async el => {
  const [head, ...rows] = parseCsv(await el.files[0].text()), keys = head.map(x => x.toLowerCase());
  const r = await api('/admin/import', { rows: rows.map(x => toProduct(Object.fromEntries(keys.map((k, i) => [k, x[i] ?? ''])))) });
  toast(t('a_imported', { a: r.created, b: r.updated })); await render(true);
};
export function view(path, q) { const [a, id] = path.split('/'); return ({ '': home, orders, order, tickets, ticket, companies, products, product, settings }[a] || home)(id, q); }
