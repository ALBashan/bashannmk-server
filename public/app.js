import { t, money, date, pname, has } from './i18n.js';
import { h, $, api, errText, toast, tag, opts, field, table, sumRows, plateFmt, csv, parseCsv, pic, catPic, logo, icons, heroArt } from './ui.js';

export const S = { me: null, car: null };
const main = $('#main');
const user = () => S.me.user, co = () => S.me.company, cfg = () => S.me.config;
const okCo = () => co()?.status === 'approved', buys = () => okCo() && user().role !== 'viewer', owner = () => user()?.role === 'owner';
export const go = to => { if (location.hash === to) render(); else location.hash = to; };
const need = () => { if (!user()) { sessionStorage.next = location.hash; go('#/login'); return true; } if (!co()) { go('#/admin'); return true; } };
const page = (title, body, side) => h`<div class="w page"><div class="row between"><h1>${title}</h1><div class="row np">${side}</div></div>${body}</div>`;
const today = (add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

// Contact details as published on bashanrad.com.
const NAT = '1-700-707-787';
const BR = { nachshonim: ['קיבוץ נחשונים (הנהלה, מפעל ומחסן ראשי)', '03-938-6555'], azor: ['הפרדס 5, אזור', '03-557-3000'], haifa: ['המסגר 13, חיפה', '04-842-8661'], ashdod: ['הבנאים 23, אשדוד', '08-865-0179'], jerusalem: ['שטנר 5, גבעת שאול', '02-543-0838'] };
const SITE = 'https://www.bashanrad.com', WARRANTY = SITE + '/wp-content/uploads/2025/06/' + encodeURIComponent('כתב-אחריות.pdf');
const tel = n => h`<a class="ltr" href="tel:${n.replace(/\D/g, '')}">${n}</a>`;
const branches = () => table([[t('branch'), b => h`<b>${t('b_' + b)}</b>`], [t('address'), b => BR[b][0]], [t('phone'), b => tel(BR[b][1])]], cfg().branches);

// ---- frame
function frame() {
  const u = user(), at = location.hash.split(/[?/]/)[1] || '';
  document.title = `${t('brand')} · ${t('brand2')}`;
  $('#demo').hidden = !cfg().demo; $('#demo').textContent = t('demo');
  const links = !u ? [['', 'home'], ['catalog', 'catalog'], ['help', 'help'], ['branches', 'branches']]
    : u.role === 'admin' ? [['admin', 'admin'], ['catalog', 'catalog']]
    : [['dashboard', 'dashboard'], ['catalog', 'catalog'], ...(buys() ? [['quick', 'quick']] : []), ['orders', 'orders'], ['tickets', 'tickets'], ['garage', 'garage'], ['account', 'account'], ...(owner() ? [['team', 'team']] : []), ['company', 'company'], ['help', 'help']];
  $('#top').innerHTML = h`<div class="w"><div class="bar">
    <a class="logo" href="${u ? '#/dashboard' : '#/'}">${logo}</a>
    <form data-form="search" role="search"><input name="q" id="q" type="search" placeholder="${t('search_ph')}" aria-label="${t('search')}"><button class="btn">${t('search')}</button></form>
    <div class="tools">
    ${u ? h`${co() ? h`<a href="#/notifications" aria-label="${t('alerts')}" title="${t('alerts')}">${icons.bell}${S.me.unseen ? h`<span class="dot">${S.me.unseen}</span>` : ''}</a>` : ''}
      ${buys() ? h`<a href="#/cart" aria-label="${t('cart')}" title="${t('cart')}">${icons.cart}${S.me.cart ? h`<span class="dot">${S.me.cart}</span>` : ''}</a>` : ''}
      <button class="ic" data-act="logout" aria-label="${t('logout')}" title="${t('logout')}">${icons.out}</button>` : h`<a class="btn" href="#/login">${t('login')}</a>`}</div></div>
    <nav class="main" aria-label="${t('home')}">${links.map(([r, k]) => h`<a href="#/${r}" ${({ product: 'catalog', order: 'orders', ticket: 'tickets', new: 'tickets' }[at] ?? at) === r ? h`aria-current="page"` : ''}>${t(k)}</a>`)}</nav></div>`;
  $('#foot').innerHTML = h`<div class="w"><div><b style="color:#fff">${t('brand')} · ${t('brand2')}</b><br>${t('hours')}</div><div>${t('national')}<br>${tel(NAT)}</div><div>WhatsApp<br><a class="ltr" href="https://wa.me/97235573000" rel="noopener" target="_blank">03-557-3000</a></div><div>${t('email')}<br><a href="mailto:service@bashanrad.com">service@bashanrad.com</a></div><div class="legal"><a href="${WARRANTY}" target="_blank" rel="noopener">${t('warranty_link')}</a><a href="${SITE}/terms/" target="_blank" rel="noopener">${t('terms_link')}</a><a href="${SITE}/privacy-policy/" target="_blank" rel="noopener">${t('privacy_link')}</a><a href="${SITE}/accessibility-statement/" target="_blank" rel="noopener">${t('access_link')}</a></div></div>`;
}

// ---- public pages
const plateForm = cls => h`<form data-form="plate" class="${cls}"><label for="plate">${t('plate')}</label><div class="plate"><i>IL</i><input id="plate" name="plate" inputmode="numeric" placeholder="123-45-678" maxlength="12" autocomplete="off" required></div><p class="err" role="alert"></p><div class="row"><button class="btn go">${t('find_part')}</button><a class="btn alt" href="#/catalog">${t('browse')}</a></div></form>`;
const cats = f => h`<div class="cats">${cfg().categories.map(c => h`<a href="${f.counts[c] ? '#/catalog?category=' + c : '#/new/quote?subject=' + encodeURIComponent(t('c_' + c))}">${catPic(c)}<span>${t('c_' + c)}<br><small>${f.counts[c] ? `${f.counts[c].toLocaleString('he')} ${t('parts_n')}` : t('group_quote')}</small></span></a>`)}</div>`;
async function home() {
  const f = await api('/facets'), to = r => user() ? r : '#/register';
  return h`<section class="hero"><div class="w"><div><h1>${t('hero_h')}</h1><p>${t('hero_p')}</p>${plateForm('')}</div>${heroArt()}</div></section>
  <section class="band"><div class="w"><h2>${t('groups')}</h2>${cats(f)}</div></section>
  <section class="band dark"><div class="w"><h2>${t('self_h')}</h2><ul class="self">${[['#/catalog'], ['#/quick'], ['#/new/quote'], ['#/new/repair'], ['#/orders'], ['#/account']].map(([r], i) => h`<li><a href="${to(r)}">${t('self' + (i + 1))}</a><p>${t(`self${i + 1}p`)}</p></li>`)}</ul>${user() ? '' : h`<p style="margin:32px 0 0"><a class="btn go" href="#/register">${t('register')}</a></p>`}</div></section>
  <section class="band"><div class="w two"><div><h2>${t('about_h')}</h2><p>${t('about_p')}</p><p>${t('hours')}</p></div><div>${branches()}<p class="hint">${t('hub')}</p></div></div></section>
  <section class="band soft"><div class="w"><h2>${t('history_h')}</h2><ol class="years">${[1951, 1976, 1999, 2017, 2023, 2024].map(y => h`<li><b>${y}</b>${t('y' + y)}</li>`)}</ol></div></section>`;
}
const auth = (title, name, fields, btn, after) => h`<div class="w page"><h1>${title}</h1><form class="form ${name === 'register' ? 'mid' : 'narrow'}" data-form="${name}">${fields}<p class="err all" role="alert"></p><div class="all row"><button class="btn">${btn}</button>${after}</div></form></div>`;
const login = () => auth(t('login'), 'login', [field('email', t('email'), { type: 'email', ltr: 1, auto: 'username' }), field('password', t('password'), { type: 'password', ltr: 1, auto: 'current-password' })], t('login'), h`<a href="#/forgot">${t('forgot')}</a><span>${t('no_account')} <a href="#/register">${t('register')}</a></span>`);
const register = () => auth(t('register'), 'register', [field('company', t('company_name'), { auto: 'organization' }), field('tax_id', t('tax_id'), { ltr: 1 }), h`<label>${t('kind')}<select name="kind" id="f-kind">${opts(['garage', 'dealer', 'fleet', 'industry', 'public'].map(k => [k, t('k_' + k)]))}</select></label>`, field('city', t('city')), field('street', t('street')), field('name', t('your_name'), { auto: 'name' }), field('phone', t('phone'), { type: 'tel', ltr: 1, auto: 'tel' }), field('email', t('email'), { type: 'email', ltr: 1, auto: 'email' }), field('password', t('password'), { type: 'password', ltr: 1, auto: 'new-password', hint: t('pass_hint') })], t('create'), h`<span>${t('have_account')} <a href="#/login">${t('login')}</a></span>`);
const forgot = () => auth(t('forgot'), 'forgot', field('email', t('email'), { type: 'email', ltr: 1 }), t('send_link'));
const reset = () => auth(t('new_password'), 'reset', field('password', t('new_password'), { type: 'password', ltr: 1, auto: 'new-password', hint: t('pass_hint') }), t('save'));
const help = () => page(t('help_h'), h`<div class="two"><section><h2>${t('diag_h')}</h2><p class="hint">${t('diag_p')}</p>${[['d1', ['radiator', 'fan']], ['d2', ['condenser', 'compressor', 'valve', 'evaporator']], ['d3', ['turbo', 'intercooler']], ['d4', ['heater']]].map(([k, cs]) => h`<details><summary>${t(k)}</summary><p>${t(k + 'p')}</p><div class="row">${cs.map(c => h`<a class="btn alt" href="#/catalog?category=${c}">${t('c_' + c)}</a>`)}</div></details>`)}</section>
  <section><h2>${t('faq')}</h2>${[1, 2, 3, 4, 5].map(i => h`<details><summary>${t('f' + i)}</summary><p>${t(`f${i}a`)}</p></details>`)}</section></div>`);

// ---- catalogue
const stockLine = p => p.stock == null ? h`<span class="hint">${t('stock_ask')}</span>` : p.stock <= 0 ? h`<span class="stock no">${t('out_stock')}</span>` : h`<span class="stock">${p.stock <= 3 ? `${t('low_stock')} ${p.stock}` : t('in_stock')}</span>`;
const priceOf = p => p.quote ? '' : p.price == null ? h`<span class="price">${money(p.list)}</span><span class="hint">${t('list_price')}. ${user() ? t('pending_price') : h`<a href="#/login">${t('login_price')}</a>`}</span>` : h`<span class="price">${money(p.price)}${p.list > p.price ? h`<s>${money(p.list)}</s>` : ''}</span>`;
const buyBox = p => p.quote ? h`<a class="btn alt" href="#/new/quote?subject=${encodeURIComponent(p.sku + ' ' + pname(p))}">${t('ask_quote')}</a>` : buys() && p.stock !== 0 ? h`<form class="row" data-form="add" data-id="${p.id}"><input class="qty" name="qty" id="qty-${p.id}" type="number" min="1" max="${p.stock ?? 9999}" value="1" aria-label="${t('qty')}"><button class="btn">${t('add')}</button></form>` : '';
async function catalog(_, q) {
  const [r, f] = await Promise.all([api('/products?' + q), api('/facets')]);
  const makes = [...new Set(f.models.map(m => m.make))], models = [...new Set(f.models.filter(m => m.make === q.get('make') && m.model).map(m => m.model))];
  if (q.get('model') && !models.includes(q.get('model'))) models.unshift(q.get('model'));
  if (q.get('make') && !makes.includes(q.get('make'))) makes.unshift(q.get('make'));
  const car = S.car && q.get('plate') === S.car.plate ? S.car : null, pg = Number(q.get('page')) || 1;
  const link = p => { const n = new URLSearchParams(q); n.set('page', p); return '#/catalog?' + n; };
  const sel = (n, l, list) => h`<label>${l}<select name="${n}" id="f-${n}">${opts([['', t('all')], ...list], q.get(n))}</select></label>`;
  return page(q.get('category') && has('c_' + q.get('category')) ? t('c_' + q.get('category')) : t('catalog'), h`
  ${car ? h`<div class="car"><span class="sku">${plateFmt(car.plate)}</span><span>${car.make_raw || car.make} ${car.model} ${car.year}</span>${car.fuel ? h`<span>${car.fuel}</span>` : ''}${car.engine_cc ? h`<span class="ltr">${car.engine_cc} cc</span>` : ''}${buys() ? h`<button class="btn alt" data-act="savecar">${t('save_vehicle')}</button>` : ''}</div>` : ''}
  <div class="cat"><form class="filters" data-form="filter" data-auto><input type="hidden" name="plate" value="${car ? car.plate : ''}"><label>${t('search')}<input name="q" id="f-q" value="${q.get('q') || ''}"></label>${sel('category', t('category'), cfg().categories.map(c => [c, t('c_' + c)]))}${sel('make', t('make'), makes.map(m => [m, m]))}${sel('model', t('model'), models.map(m => [m, m]))}<label>${t('year')}<input name="year" id="f-year" type="number" min="1950" max="2100" value="${q.get('year') || ''}"></label>${f.brands.length ? sel('brand', t('brandf'), f.brands.map(b => [b, b])) : ''}${sel('condition', t('cond'), [['new', t('new')], ['refurb', t('refurb')]])}${f.stock ? h`<label class="ck"><input type="checkbox" name="stock" value="1" ${q.get('stock') ? 'checked' : ''}>${t('in_stock_only')}</label>` : ''}<a href="#/catalog">${t('clear')}</a></form>
  <div>${q.get('make') && q.get('model') ? h`<p class="note">${t('fit_note')} <a href="#/catalog?make=${encodeURIComponent(q.get('make'))}">${t('make_all')} ${q.get('make')}</a></p>` : ''}${q.get('category') === 'other' ? h`<p class="note">${t('other_note')}</p>` : ''}<p class="hint">${r.total.toLocaleString('he')} ${t('results')}. ${t('price_note')}</p>${r.items.length ? h`<div class="grid">${r.items.map(p => h`<article class="item"><a class="pic" href="#/product/${p.id}" tabindex="-1" aria-hidden="true">${pic(p)}</a><div class="in"><h3><a href="#/product/${p.id}">${pname(p)}</a></h3><span class="hint"><span class="sku">${p.sku}</span>${p.brand ? ' · ' + p.brand : ''}${p.condition === 'refurb' ? ' · ' + t('refurb') : ''}</span>${stockLine(p)}${priceOf(p)}<div class="buy">${buyBox(p)}</div></div></article>`)}</div>` : h`<div class="empty"><p>${t('no_results')}</p><a class="btn" href="#/new/quote${car ? '?plate=' + car.plate : ''}">${t('ask_quote')}</a></div>`}
  ${r.pages > 1 ? h`<div class="row" style="margin-top:24px">${pg > 1 ? h`<a class="btn alt" href="${link(pg - 1)}">${pg - 1}</a>` : ''}<b>${pg} / ${r.pages}</b>${pg < r.pages ? h`<a class="btn alt" href="${link(pg + 1)}">${pg + 1}</a>` : ''}</div>` : ''}</div></div>`,
  okCo() ? h`<button class="btn alt" data-act="pricelist">${t('price_list')}</button>` : '');
}
async function product(id) {
  const p = await api('/products/' + id);
  return h`<div class="w page prod"><div class="pic">${pic(p)}</div><div><p class="hint"><a href="#/catalog?category=${p.category}">${t('c_' + p.category)}</a></p><h1>${pname(p)}</h1><div class="row" style="margin-bottom:14px">${priceOf(p)}${p.price != null && !p.quote ? h`<span class="hint">${t('ex_vat')}</span>` : ''}${stockLine(p)}</div>
  <div class="row" style="margin-bottom:24px">${buyBox(p)}${p.stock != null && p.stock <= 0 && co() ? h`<button class="btn alt" data-act="alert" data-id="${p.id}">${p.alert ? t('alert_off') : t('alert_on')}</button>` : ''}</div>
  <dl><dt>${t('sku')}</dt><dd><span class="sku">${p.sku}</span></dd>${p.oem ? h`<dt>${t('oem')}</dt><dd><span class="sku">${p.oem}</span></dd>` : ''}${p.brand ? h`<dt>${t('brandf')}</dt><dd>${p.brand}</dd>` : ''}<dt>${t('cond')}</dt><dd>${t(p.condition)}</dd>${p.specs ? h`<dt>${t('specs')}</dt><dd>${p.specs}</dd>` : ''}</dl>
  ${p.breaks?.length && !p.quote ? h`<h2>${t('breaks')}</h2>${table([[t('from_qty'), b => b.qty], [t('unit'), b => money(b.price), 1]], p.breaks)}` : ''}
  ${p.fitments.length ? h`<h2>${t('fits')}</h2>${table([[t('make'), f => f.make], [t('model'), f => h`<span class="ltr">${f.model}</span>`], [t('year'), f => f.year_from && f.year_to ? h`<span class="ltr">${f.year_from}–${f.year_to}</span>` : f.year_from ? `מ־${f.year_from}` : f.year_to ? `עד ${f.year_to}` : '']], p.fitments)}<p class="hint">${t('fit_note')}</p>` : ''}</div></div>`;
}

// ---- buying
const statusNote = () => co().status === 'pending' ? h`<div class="note wait"><h3>${t('pending_h')}</h3><p>${t('pending_p')}</p></div>` : co().status === 'suspended' ? h`<div class="note bad"><h3>${t('suspended_h')}</h3><p>${t('suspended_p')}</p></div>` : '';
const orderTable = rows => table([[t('number'), o => h`<a class="sku" href="#/order/${o.id}">${o.number}</a>`], [t('date'), o => date(o.created_at)], [t('status'), o => tag(o.status)], [t('by'), o => o.by_name], [t('po'), o => o.po], [t('total'), o => money(o.total), 1]], rows);
const kpis = a => h`<div class="kpi"><div><b>${money(a.balance)}</b><span>${t('balance')}</span></div><div class="${a.overdue ? 'hot' : ''}"><b>${money(a.overdue)}</b><span>${t('overdue')}</span></div><div><b>${money(a.available)}</b><span>${t('available')}</span></div><div><b>${money(a.limit)}</b><span>${t('limit')}</span></div></div>`;
async function dashboard() {
  if (need()) return;
  const [a, o, k] = await Promise.all([api('/account'), api('/orders'), api('/tickets')]);
  const wait = [...o.filter(x => x.status === 'awaiting_approval' && owner()).map(x => ['#/order/' + x.id, x]), ...k.filter(x => x.status === 'priced').map(x => ['#/ticket/' + x.id, x])];
  return page(`${t('hello')}, ${user().name}`, h`${statusNote()}${wait.length ? h`<div class="note wait">${wait.map(([l, x]) => h`<div class="row"><a class="sku" href="${l}">${x.number}</a> ${tag(x.status)}</div>`)}</div>` : ''}
  ${kpis(a)}<div class="two"><div class="home">${plateForm('')}</div><div class="act" style="align-content:start">${[...(buys() ? [['#/quick', 'quick'], ['#/new/quote', 'new_quote'], ['#/new/repair', 'new_repair'], ['#/new/return', 'new_return']] : []), ['#/account', 'statement'], ['#/help', 'diag_h']].map(([l, x]) => h`<a href="${l}">${t(x)}</a>`)}</div></div>
  <div class="row between" style="margin-top:36px"><h2>${t('recent')}</h2><a href="#/orders">${t('view_all')}</a></div>${orderTable(o.slice(0, 6))}`);
}
async function quick() {
  if (need()) return;
  if (!buys()) return page(t('quick'), statusNote());
  const l = await api('/lists');
  return page(t('quick'), h`<div class="side"><form data-form="quick"><p>${t('quick_p')}</p><label>${t('sku')} + ${t('qty')}<textarea name="text" id="f-text" dir="ltr" rows="10" placeholder="75661011497&#9;4&#10;726566035&#9;2">${S.quick || ''}</textarea></label><div class="row end" style="margin-top:14px"><label>${t('csv_file')}<input type="file" id="f-csv" accept=".csv,.txt,.tsv" data-ch="quickfile"></label><button class="btn">${t('add_lines')}</button></div><p class="err" role="alert" style="margin-top:12px"></p></form>
  <section class="sum"><h2>${t('lists')}</h2>${l.length ? l.map(x => h`<div class="row between"><span><b>${x.name}</b> · ${x.count}</span><span><button class="link" data-act="loadlist" data-id="${x.id}">${t('load')}</button> <button class="link bad" data-act="dellist" data-id="${x.id}">${t('delete')}</button></span></div>`) : h`<p>${t('lists_empty')}</p>`}</section></div>`);
}
const shipFields = async () => { const ad = await api('/addresses'); return h`<label>${t('method')}<select name="method" id="f-method" data-ch="method">${opts([...(ad.length ? [['delivery', t('delivery')]] : []), ['pickup', t('pickup')]])}</select></label><label data-m="delivery" ${ad.length ? '' : 'hidden'}>${t('address')}<select name="address" id="f-address">${opts(ad.map(a => [a.id, `${a.label}, ${a.street}, ${a.city}`]))}</select></label><label data-m="pickup" ${ad.length ? 'hidden' : ''}>${t('branch')}<select name="branch" id="f-branch">${opts(cfg().branches.map(b => [b, t('b_' + b)]))}</select></label><label>${t('payment')}<select name="payment" id="f-payment">${opts([['credit', t('credit')], ...(cfg().transfer ? [['transfer', t('transfer')]] : [])])}</select></label>`; };
async function cart() {
  if (need()) return;
  if (!buys()) return page(t('cart'), statusNote());
  const c = S.cart = await api('/cart');
  if (!c.items.length) return page(t('cart'), h`<div class="empty"><p>${t('cart_empty_h')}</p><div class="row" style="justify-content:center"><a class="btn" href="#/catalog">${t('browse')}</a><a class="btn alt" href="#/quick">${t('quick')}</a></div></div>`);
  const ship = await shipFields(), first = String(ship).includes('value="delivery"') ? 'delivery' : 'pickup';
  return page(t('cart'), h`<div class="side"><div>${table([[t('item'), i => h`<span><a href="#/product/${i.id}">${pname(i)}</a><br><span class="sku hint">${i.sku}</span>${i.stock != null && i.qty > i.stock ? h`<br><span class="stock no">${t('over_stock')} (${i.stock})</span>` : ''}</span>`], [t('qty'), i => h`<input class="qty" type="number" min="0" max="9999" value="${i.qty}" data-ch="qty" data-id="${i.id}" id="cq-${i.id}" aria-label="${t('qty')}">`], [t('unit'), i => i.unit == null ? '' : money(i.unit), 1], [t('line'), i => money(i.unit * i.qty), 1], ['', i => h`<button class="link bad" data-act="rmcart" data-id="${i.id}">${t('delete')}</button>`]], c.items)}
  <form class="row end" data-form="savelist"><label>${t('list_name')}<input name="name" id="f-list" required maxlength="80"></label><button class="btn alt">${t('save_list')}</button></form></div>
  <form class="sum" data-form="checkout" style="display:grid;gap:14px">${ship}<label>${t('po')} <small>(${t('optional')})</small><input name="po" id="f-po" maxlength="60"></label><label>${t('notes')} <small>(${t('optional')})</small><textarea name="notes" id="f-notes" style="min-height:70px"></textarea></label><div id="sum">${sumBox(first)}</div><p class="err" role="alert"></p><button class="btn go">${t('place')}</button></form></div>`);
}
const sumBox = m => { const o = S.cart[m]; return h`${sumRows(o)}<p class="hint">${t('price_note')} ${t('stock_ask')}.</p><p class="hint">${t('available')}: ${money(S.cart.account.available)}</p>${user().role === 'buyer' && user().order_limit != null && o.total > user().order_limit ? h`<p class="note wait">${t('over_limit_note')}</p>` : ''}`; };
async function orders(_, q) {
  if (need()) return;
  const all = S.orders = await api('/orders'), st = q.get('status') || '';
  return page(t('orders'), h`<form class="row end" data-form="ostatus" data-auto style="margin-bottom:18px"><label>${t('status')}<select name="status" id="f-status">${opts([['', t('all')], ...[...new Set(all.map(o => o.status))].map(s => [s, t('s_' + s)])], st)}</select></label></form>${orderTable(all.filter(o => !st || o.status === st))}`, h`<button class="btn alt" data-act="ordercsv">${t('export')}</button>`);
}
const place = d => d.branch ? h`${t('pickup')}: ${t('b_' + d.branch)}` : h`${d.label}, ${d.street}, ${d.city}${d.contact ? ` · ${d.contact}` : ''} <span class="ltr">${d.phone}</span>`;
const track = o => { const s = ['new', 'preparing', o.method === 'pickup' ? 'ready' : 'shipped', 'completed'], at = s.indexOf(o.status); return o.status === 'cancelled' ? '' : h`<ol class="steps">${s.map((x, i) => h`<li class="${i <= at ? 'on' : ''}">${t('s_' + x)}</li>`)}</ol>`; };
export const orderBody = (o, side) => h`<p class="ph">${t('not_invoice')}</p>${track(o)}${o.bank_details ? h`<div class="note wait"><h3>${t('bank_h')}: <span class="sku">${o.number}</span></h3><p class="msg">${o.bank_details}</p></div>` : ''}
  <div class="side"><div>${table([[t('item'), i => h`<span>${pname(i)}<br><span class="sku hint">${i.sku}</span></span>`], [t('qty'), i => i.qty, 1], [t('unit'), i => money(i.price), 1], [t('line'), i => money(i.price * i.qty), 1]], o.items)}
  <h2>${t('history')}</h2><ul class="log">${o.events.map(e => h`<li>${tag(e.status)} ${e.note}<small>${date(e.at, 1)} · ${e.by_name}</small></li>`)}</ul></div>
  <div><div class="sum">${sumRows(o)}<dl style="grid-template-columns:minmax(0,1fr)"><dt>${t('company')}</dt><dd style="text-align:start">${o.company.name} · <span class="ltr">${o.company.tax_id}</span></dd><dt>${t('method')}</dt><dd style="text-align:start">${place(o.destination)}</dd><dt>${t('payment')}</dt><dd style="text-align:start">${t(o.payment)}</dd>${o.po ? h`<dt>${t('po')}</dt><dd style="text-align:start">${o.po}</dd>` : ''}${o.tracking ? h`<dt>${t('tracking')}</dt><dd style="text-align:start"><span class="ltr">${o.tracking}</span></dd>` : ''}${o.notes ? h`<dt>${t('notes')}</dt><dd style="text-align:start" class="msg">${o.notes}</dd>` : ''}</dl></div>${side}</div></div>`;
async function order(id) {
  if (need()) return;
  const o = await api('/orders/' + id), mine = owner() || o.user_id === user().id;
  return page(h`${t('order')} <span class="sku">${o.number}</span> ${tag(o.status)}`, orderBody(o), h`${o.status === 'awaiting_approval' && owner() && okCo() ? h`<button class="btn go" data-act="oapprove" data-id="${id}">${t('approve')}</button>` : ''}${buys() ? h`<button class="btn" data-act="reorder" data-id="${id}">${t('reorder')}</button>` : ''}${buys() && o.status === 'completed' ? h`<a class="btn alt" href="#/new/return?order=${id}">${t('return_item')}</a>` : ''}<button class="btn alt" data-act="print">${t('print')}</button>${buys() && mine && ['awaiting_approval', 'awaiting_payment', 'new'].includes(o.status) ? h`<button class="btn bad" data-act="ocancel" data-id="${id}">${t('cancel_order')}</button>` : ''}`);
}

// ---- tickets
export const ticketTable = (rows, base = '#/ticket/', extra = []) => table([[t('number'), k => h`<a class="sku" href="${base}${k.id}">${k.number}</a>`], [t('category'), k => t('t_' + k.type)], ...extra, [t('item'), k => k.subject], [t('date'), k => date(k.created_at)], [t('status'), k => tag(k.status)], [t('price'), k => k.price ? money(k.price) : '', 1]], rows);
async function tickets() {
  if (need()) return;
  return page(t('tickets'), h`${statusNote()}${buys() ? h`<div class="act">${['quote', 'repair', 'return'].map(k => h`<a href="#/new/${k}">${t('new_' + k)}</a>`)}</div>` : ''}${ticketTable(await api('/tickets'))}`);
}
async function create(type, q) {
  if (need()) return;
  if (!buys() || !['quote', 'repair', 'return'].includes(type)) return page(t('tickets'), statusNote());
  const photos = h`<label class="all">${t('photos')} <small>(${t('optional')})</small><input type="file" name="photos" id="f-photos" accept="image/*" multiple></label>`, desc = h`<label class="all">${t('description')}<textarea name="description" id="f-description" required maxlength="3000"></textarea></label>`;
  let body;
  if (type === 'quote') body = h`${field('subject', t('subject'), { all: 1, value: q.get('subject') })}<label>${t('qkind')}<select name="kind" id="f-kind">${opts(['part', 'custom', 'bulk'].map(k => [k, t('q_' + k)]))}</select></label>${field('qty', t('qty'), { type: 'number', min: 1, max: 9999, value: 1 })}${field('plate', t('plate'), { opt: 1, ltr: 1, value: q.get('plate') })}${field('oem', t('oem'), { opt: 1, ltr: 1 })}${field('dimensions', t('dimensions'), { opt: 1, all: 1 })}${desc}${photos}`;
  if (type === 'repair') body = h`${field('part', t('part'), { all: 1 })}${field('plate', t('plate'), { opt: 1, ltr: 1 })}<label>${t('branch')}<select name="branch" id="f-branch">${opts(cfg().branches.map(b => [b, t('b_' + b)]))}</select></label>${field('date', t('date'), { type: 'date', min: today(), max: today(60), value: today([2, 1, 1, 1, 1, 1, 2][(new Date().getDay() + 1) % 7]) })}<label>${t('slot')}<select name="slot" id="f-slot">${opts(['08:00–10:00', '10:00–12:00', '12:00–14:00', '14:00–17:00'].map(s => [s, s]))}</select></label><p class="hint all">${t('slot_note')}</p>${desc}${photos}`;
  if (type === 'return') {
    const done = (await api('/orders')).filter(o => o.status === 'completed'), oid = q.get('order') || done[0]?.id;
    if (!done.length) return page(t('new_return'), h`<div class="empty"><p>${t('e_not_completed')}</p><a class="btn" href="#/orders">${t('orders')}</a></div>`);
    const o = await api('/orders/' + oid);
    body = h`<label>${t('order')}<select name="order_id" id="f-order" data-ch="retorder">${opts(done.map(x => [x.id, `${x.number} · ${date(x.created_at)}`]), oid)}</select></label><label>${t('item')}<select name="item_id" id="f-item">${opts(o.items.map(i => [i.id, `${i.sku} · ${pname(i)} (${i.qty})`]))}</select></label>${field('qty', t('qty'), { type: 'number', min: 1, value: 1 })}<label>${t('reason')}<select name="reason" id="f-reason">${opts(['unused', 'wrong', 'defect'].map(r => [r, t('r_' + r)]))}</select></label><p class="hint all">${t('return_rule', { n: cfg().return_days })}</p>${desc}${photos}`;
  }
  return page(t('new_' + type), h`<form class="form mid" data-form="ticket" data-type="${type}">${body}<p class="err all" role="alert"></p><div class="all"><button class="btn">${t('send')}</button></div></form>`);
}
const DL = { kind: ['qkind', v => t('q_' + v)], reason: ['reason', v => t('r_' + v)], branch: ['branch', v => t('b_' + v)], date: ['date', v => date(v)], refund: ['refund', money] };
export const ticketBody = (k, side) => h`<div class="side"><div><dl>${Object.entries(k.details).filter(([f, v]) => v && !['item_id', 'description', 'part'].includes(f)).map(([f, v]) => h`<dt>${t(DL[f]?.[0] || f)}</dt><dd>${(DL[f]?.[1] || String)(v)}</dd>`)}</dl><p class="msg">${k.details.description}</p>${k.photos.length ? h`<div class="photos">${k.photos.map(p => h`<a href="/api/photos/${p}" target="_blank"><img src="/api/photos/${p}" alt=""></a>`)}</div>` : ''}
  <h2>${t('messages')}</h2><ul class="log">${k.messages.map(m => h`<li class="${m.staff ? 'staff' : ''}"><div class="msg">${m.body}</div><small>${m.staff ? t('brand') : m.by_name} · ${date(m.at, 1)}</small></li>`)}</ul><form data-form="message" data-id="${k.id}" style="margin-top:14px"><label>${t('write')}<textarea name="body" id="f-body" required></textarea></label><button class="btn alt" style="margin-top:10px">${t('send')}</button></form></div><div>${side}</div></div>`;
async function ticket(id) {
  if (need()) return;
  const k = await api('/tickets/' + id), over = k.valid_until && k.valid_until < today();
  const side = h`${k.type === 'return' && k.status === 'approved' ? h`<div class="note">${t('return_approved')}</div>` : ''}${k.price ? h`<div class="sum"><dl><dt>${t('unit')}</dt><dd class="tot">${money(k.price)}</dd>${k.valid_until ? h`<dt>${t('valid_until')}</dt><dd>${date(k.valid_until)}</dd>` : ''}</dl><p class="hint">${t('ex_vat')}</p>${k.status === 'priced' && buys() && !over ? h`<form data-form="accept" data-id="${id}" style="display:grid;gap:14px">${k.type === 'quote' ? h`${await shipFields()}<label>${t('po')} <small>(${t('optional')})</small><input name="po" id="f-po"></label>` : ''}<p class="err" role="alert"></p><button class="btn go">${k.type === 'quote' ? t('accept') : t('accept_repair')}</button></form>` : ''}${over && k.status === 'priced' ? h`<p class="err">${t('e_expired')}</p>` : ''}${k.order_id && k.type === 'quote' ? h`<a href="#/order/${k.order_id}">${t('order')}</a>` : ''}</div>` : ''}
  ${buys() && ['open', 'priced', 'approved'].includes(k.status) ? h`<button class="btn bad" style="margin-top:14px" data-act="tcancel" data-id="${id}">${k.status === 'priced' ? t('decline') : t('withdraw')}</button>` : ''}`;
  return page(h`<span class="sku">${k.number}</span> ${k.subject} ${tag(k.status)}`, ticketBody(k, side), h`<button class="btn alt" data-act="print">${t('print')}</button>`);
}

// ---- company
async function account() {
  if (need()) return;
  const a = S.account = await api('/account'); let run = 0;
  const rows = a.entries.map(e => ({ ...e, run: run += e.amount })).reverse();
  return page(t('statement'), h`${kpis(a)}<div class="meter" role="img" aria-label="${t('balance')} ${money(a.balance)} / ${money(a.limit)}"><i style="width:${a.limit ? Math.min(100, Math.max(0, a.balance / a.limit * 100)) : 0}%"></i></div><p class="hint">${t('terms')}: ${a.terms_days} ${t('days')}</p>${table([[t('date'), e => date(e.created_at)], [t('item'), e => t('l_' + e.kind)], [t('ref'), e => h`<span class="sku">${e.ref}</span>`], [t('due'), e => date(e.due_at)], [t('amount'), e => h`<span class="ltr">${money(e.amount)}</span>`, 1], [t('balance'), e => h`<span class="ltr">${money(e.run)}</span>`, 1]], rows)}`, h`<button class="btn alt" data-act="ledgercsv">${t('export')}</button><button class="btn alt" data-act="print">${t('print')}</button>`);
}
async function garage() {
  if (need()) return;
  const v = await api('/vehicles');
  return page(t('garage'), h`<p>${t('garage_p')}</p>${buys() ? h`<form class="row end" data-form="vehicle" style="margin-bottom:24px"><label>${t('plate')}<input name="plate" id="f-plate" dir="ltr" inputmode="numeric" required></label><label>${t('note')} <small>(${t('optional')})</small><input name="note" id="f-note"></label><button class="btn">${t('save')}</button><p class="err" role="alert"></p></form>` : ''}
  ${table([[t('plate'), x => h`<b class="sku">${plateFmt(x.plate)}</b>`], [t('vehicle'), x => `${x.make} ${x.model} ${x.year || ''}`], [t('note'), x => x.note], ['', x => h`<span class="row"><a class="btn alt" href="#/catalog?${new URLSearchParams({ make: x.make, model: x.model, year: x.year || '' })}">${t('parts')}</a>${buys() ? h`<button class="link bad" data-act="delcar" data-id="${x.id}">${t('delete')}</button>` : ''}</span>`]], v)}`);
}
const roles = () => ['owner', 'buyer', 'viewer'].map(r => [r, t('ro_' + r)]);
async function team() {
  if (need()) return;
  const m = await api('/team');
  return page(t('team'), h`${table([[t('name'), u => h`<span>${u.name}<br><span class="hint ltr">${u.email}</span></span>`], [t('role'), u => u.id === user().id ? t('ro_' + u.role) : h`<select data-ch="role" data-id="${u.id}" id="r-${u.id}" aria-label="${t('role')}">${opts(roles(), u.role)}</select>`], [t('cap'), u => u.role !== 'buyer' ? '' : h`<input type="number" min="0" data-ch="cap" data-id="${u.id}" id="c-${u.id}" value="${u.order_limit == null ? '' : u.order_limit / 100}" placeholder="${t('cap_none')}" aria-label="${t('cap')}">`], [t('active'), u => u.id === user().id ? '✓' : h`<input type="checkbox" data-ch="active" data-id="${u.id}" id="a-${u.id}" ${u.active ? 'checked' : ''} aria-label="${t('active')}">`]], m)}
  <h2>${t('add_member')}</h2><form class="form mid" data-form="member">${field('name', t('name'))}${field('email', t('email'), { type: 'email', ltr: 1 })}<label>${t('role')}<select name="role" id="f-role">${opts(roles(), 'buyer')}</select></label>${field('order_limit', t('cap'), { type: 'number', min: 0, opt: 1 })}${field('password', t('first_password'), { ltr: 1, hint: t('pass_hint'), auto: 'off' })}<p class="err all" role="alert"></p><div class="all"><button class="btn">${t('add_member')}</button></div></form>`);
}
async function company() {
  if (need()) return;
  const [ad, keys] = await Promise.all([api('/addresses'), owner() ? api('/keys') : []]), c = co();
  return page(c.name, h`<dl><dt>${t('tax_id')}</dt><dd><span class="ltr">${c.tax_id}</span></dd><dt>${t('address')}</dt><dd>${c.street}, ${c.city}</dd><dt>${t('phone')}</dt><dd><span class="ltr">${c.phone}</span></dd><dt>${t('status')}</dt><dd>${tag(c.status)}</dd></dl>
  <h2>${t('addresses')}</h2>${table([[t('label'), a => a.label], [t('address'), a => `${a.street}, ${a.city}`], [t('contact'), a => h`${a.contact} <span class="ltr">${a.phone}</span>`], ['', a => user().role === 'viewer' ? '' : h`<button class="link bad" data-act="deladdr" data-id="${a.id}">${t('delete')}</button>`]], ad)}
  ${user().role === 'viewer' ? '' : h`<details><summary>${t('add_address')}</summary><form class="form mid" data-form="address">${field('label', t('label'))}${field('contact', t('contact'), { opt: 1 })}${field('city', t('city'))}${field('street', t('street'))}${field('phone', t('phone'), { type: 'tel', ltr: 1, opt: 1 })}<p class="err all" role="alert"></p><div class="all"><button class="btn">${t('save')}</button></div></form></details>`}
  <details><summary>${t('change_password')}</summary><form class="form mid" data-form="pass">${field('current', t('current_password'), { type: 'password', ltr: 1, auto: 'current-password' })}${field('password', t('new_password'), { type: 'password', ltr: 1, auto: 'new-password', hint: t('pass_hint') })}<p class="err all" role="alert"></p><div class="all"><button class="btn">${t('save')}</button></div></form></details>
  ${owner() ? h`<details><summary>${t('api')}</summary><p>${t('api_p')}</p><div class="tbl" dir="ltr"><code>GET ${location.origin}/api/price-list<br>GET ${location.origin}/api/orders<br>POST ${location.origin}/api/quick {"lines":[{"code":"…","qty":1}]}<br>POST ${location.origin}/api/checkout {"method":"pickup","branch":"haifa","payment":"credit"}</code></div>${keys.map(k => h`<div class="row"><b>${k.name}</b> <span class="ltr">…${k.last4}</span> ${date(k.created_at)} <button class="link bad" data-act="delkey" data-id="${k.id}">${t('delete')}</button></div>`)}${okCo() ? h`<form class="row end" data-form="key"><label>${t('name')}<input name="name" id="f-key" required></label><button class="btn alt">${t('new_key')}</button></form><p id="newkey" class="msg"></p>` : ''}</details>` : ''}`);
}
async function notifications() {
  if (need()) return;
  const n = await api('/notifications');
  if (S.me.unseen) { await api('/notifications/seen', {}); S.me.unseen = 0; frame(); }
  return page(t('alerts'), n.length ? h`<ul class="log">${n.map(x => h`<li>${x.seen ? '' : h`<b>●</b> `}<a href="${x.link}">${has('t_' + x.kind) ? t('t_' + x.kind) : x.kind === 'order' ? t('order') : x.kind === 'stock' ? t('item') : x.kind === 'payment' ? t('l_payment') : ''} <span class="sku">${x.ref}</span></a> ${tag(x.status)}<small>${date(x.at, 1)}</small></li>`)}</ul>` : h`<div class="empty"><p>${t('none')}</p></div>`);
}

const routes = { '': home, catalog, product, login, register, forgot, reset, help, branches: () => page(t('branches'), h`<p>${t('hours')}</p>${branches()}<p>${t('national')}: ${tel(NAT)}</p>`), dashboard, quick, cart, orders, order, tickets, ticket, new: create, account, garage, team, company, notifications, admin: async (a, q) => user()?.role === 'admin' ? (await import('./admin.js')).view(a, q) : (go('#/login'), undefined) };
let seq = 0;
export async function render(keep) {
  const n = ++seq, [path, qs] = location.hash.slice(2).split('?'), [name, ...rest] = path.split('/');
  let out;
  try { if (!S.me) S.me = await api('/me'); frame(); out = await (routes[name] || home)(rest.join('/'), new URLSearchParams(qs)); }
  catch (e) { out = h`<div class="w page"><div class="empty"><p>${errText(e)}</p><a class="btn" href="#/">${t('home')}</a></div></div>`; }
  if (n !== seq || out === undefined) return;
  main.innerHTML = out;
  if (keep !== true) { scrollTo(0, 0); }
}
export const refresh = async keep => { S.me = await api('/me'); await render(keep); };
const cartN = n => { S.me.cart = n; frame(); };

// ---- actions
const shrink = file => new Promise((ok, no) => { const i = new Image(); i.onload = () => { const k = Math.min(1, 1600 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(i.src); ok(c.toDataURL('image/jpeg', .8)); }; i.onerror = () => no({ error: 'invalid', field: 'photos' }); i.src = URL.createObjectURL(file); });
const del = path => async d => { if (!confirm(t('confirm_delete'))) return; await api(path + d.id, undefined, 'DELETE'); await refresh(true); };
const filled = r => { toast(`${t('added')} (${r.added})`); go('#/cart'); };
export const acts = {
  logout: async () => { await api('/logout', {}); S.me = null; S.car = null; go('#/'); await render(); },
  print: () => print(),
  savecar: async () => { await api('/vehicles', S.car); toast(t('saved')); },
  alert: async d => { await api(`/products/${d.id}/alert`, {}); await render(true); },
  pricelist: async () => { const p = await api('/price-list'); csv('bashan-prices.csv', [['sku', 'oem', 'name', 'brand', 'category', 'price_ils_ex_vat', 'stock'], ...p.map(x => [x.sku, x.oem, pname(x), x.brand, t('c_' + x.category), x.price == null ? '' : x.price / 100, x.stock])]); },
  loadlist: async d => filled(await api(`/lists/${d.id}/load`, {})), dellist: del('/lists/'), deladdr: del('/addresses/'), delcar: del('/vehicles/'), delkey: del('/keys/'),
  rmcart: async d => { await api('/cart/' + d.id, { qty: 0 }, 'PUT'); await refresh(true); },
  reorder: async d => filled(await api(`/orders/${d.id}/reorder`, {})),
  oapprove: async d => { await api(`/orders/${d.id}/approve`, {}); await refresh(true); },
  ocancel: async d => { if (confirm(t('confirm_cancel'))) { await api(`/orders/${d.id}/cancel`, {}); await refresh(true); } },
  tcancel: async d => { if (confirm(t('confirm_cancel'))) { await api(`/tickets/${d.id}/cancel`, {}); await refresh(true); } },
  ordercsv: () => csv('orders.csv', [[t('number'), t('date'), t('status'), t('po'), t('total')], ...S.orders.map(o => [o.number, o.created_at.slice(0, 10), t('s_' + o.status), o.po, o.total / 100])]),
  ledgercsv: () => csv('statement.csv', [[t('date'), t('item'), t('ref'), t('due'), t('amount')], ...S.account.entries.map(e => [e.created_at.slice(0, 10), t('l_' + e.kind), e.ref, (e.due_at || '').slice(0, 10), e.amount / 100])]),
};
const signedIn = async () => { S.me = await api('/me'); const n = sessionStorage.next; delete sessionStorage.next; go(user().role === 'admin' ? '#/admin' : n || '#/dashboard'); };
const query = b => new URLSearchParams(Object.entries(b).filter(([, v]) => v));
const lookup = async p => S.car = await api('/plate/' + (String(p).replace(/\D/g, '') || '0'));
export const forms = {
  search: b => go('#/catalog?' + query(b)), filter: b => go('#/catalog?' + query(b)), ostatus: b => go('#/orders?' + query(b)),
  plate: async b => { const c = await lookup(b.plate); go('#/catalog?' + query({ plate: c.plate, make: c.make, model: c.model, year: c.year })); },
  login: async b => { await api('/login', b); await signedIn(); },
  register: async b => { await api('/register', b); await signedIn(); },
  forgot: async (b, f) => { const r = await api('/forgot', b); f.innerHTML = h`<div class="note">${r.mail ? t('link_sent') : h`${t('no_mail')} ${tel(NAT)}`}</div>`; },
  reset: async b => { await api('/reset', { ...b, token: location.hash.split('/')[2] }); await signedIn(); },
  add: async (b, f) => { const r = await api('/cart', { id: Number(f.dataset.id), qty: Number(b.qty) }); toast(t('added')); cartN(r.cart); },
  quick: async (b, f) => {
    const lines = parseCsv(b.text).map(r => ({ code: r[0], qty: Number(r[1] || 1) })).filter(l => l.code && !(/^(sku|code|מק|رقم)/i.test(l.code) && isNaN(l.qty)));
    const r = await api('/quick', { lines }); S.me = await api('/me'); frame(); S.quick = '';
    if (!r.missing.length) return filled({ added: r.added.length });
    toast(`${t('added')} (${r.added.length})`); f.text.value = r.missing.join('\n'); $('.err', f).textContent = `${t('not_found_codes')}: ${r.missing.join(', ')}`;
  },
  savelist: async (b, f) => { await api('/lists', b); toast(t('saved')); f.reset(); },
  checkout: async b => { const r = await api('/checkout', { ...b, address: Number(b.address) }); toast(`${t('placed')} ${r.number}`); S.me = await api('/me'); go('#/order/' + r.id); },
  ticket: async (b, f) => {
    const photos = await Promise.all([...(f.photos?.files || [])].slice(0, 4).map(shrink));
    for (const k of ['order_id', 'item_id', 'qty']) if (b[k]) b[k] = Number(b[k]);
    const r = await api('/tickets', { ...b, type: f.dataset.type, photos }); toast(`${t('sent')} ${r.number}`); go('#/ticket/' + r.id);
  },
  message: async (b, f) => { await api(`${user().role === 'admin' ? '/admin' : ''}/tickets/${f.dataset.id}/message`, b); await render(true); },
  accept: async (b, f) => { const r = await api(`/tickets/${f.dataset.id}/accept`, { ...b, address: Number(b.address) }); if (r.order) go('#/order/' + r.order); else await render(true); },
  vehicle: async b => { const c = await lookup(b.plate); await api('/vehicles', { ...c, note: b.note }); await render(true); },
  member: async b => { await api('/team', { ...b, order_limit: b.order_limit === '' ? null : Math.round(b.order_limit * 100) }); toast(t('saved')); await render(true); },
  address: async b => { await api('/addresses', b); await render(true); },
  pass: async (b, f) => { await api('/me', b, 'PATCH'); f.reset(); toast(t('saved')); },
  key: async (b, f) => { const r = await api('/keys', b); f.reset(); $('#newkey').innerHTML = h`${t('key_once')} <b class="ltr">${r.key}</b>`; },
};
export const changes = {
  qty: async el => { await api('/cart/' + el.dataset.id, { qty: Number(el.value) }, 'PUT'); await refresh(true); },
  method: el => { for (const l of el.form.querySelectorAll('[data-m]')) l.hidden = l.dataset.m !== el.value; if ($('#sum')) $('#sum').innerHTML = sumBox(el.value); },
  quickfile: async el => { const text = await el.files[0].text(); el.form.text.value = parseCsv(text).map(r => r.slice(0, 2).join('\t')).join('\n'); },
  retorder: el => go('#/new/return?order=' + el.value),
  role: async el => { await api('/team/' + el.dataset.id, { role: el.value }, 'PATCH'); toast(t('saved')); await render(true); },
  cap: async el => { await api('/team/' + el.dataset.id, { order_limit: el.value === '' ? null : Math.round(el.value * 100) }, 'PATCH'); toast(t('saved')); },
  active: async el => { await api('/team/' + el.dataset.id, { active: el.checked }, 'PATCH'); toast(t('saved')); },
};
const guard = async (fn, onErr) => { try { await fn(); } catch (e) { if (e?.error === 'login' && user()) { S.me = null; await render(); } onErr(errText(e)); } };
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) guard(() => acts[b.dataset.act](b.dataset, b), m => toast(m, true)); });
document.addEventListener('submit', async e => {
  const f = e.target; if (!f.dataset.form) return; e.preventDefault();
  const btn = $('button:not([type=button])', f), err = $('.err', f); if (btn?.disabled) return;
  if (btn) btn.disabled = true; if (err) err.textContent = '';
  await guard(() => forms[f.dataset.form](Object.fromEntries([...new FormData(f)].filter(([, v]) => typeof v === 'string')), f), m => err ? err.textContent = m : toast(m, true));
  if (btn) btn.disabled = false;
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.ch) guard(() => changes[el.dataset.ch](el), m => { toast(m, true); render(true); });
  else if (el.form?.dataset.auto !== undefined) { if (el.name === 'make' && el.form.model) el.form.model.value = ''; el.form.requestSubmit(); }
});
addEventListener('hashchange', () => render());
render();
