const fetch = require('node-fetch');
const URL_BASE = () => process.env.GOV_API || 'https://data.gov.il/api/3/action/datastore_search';
const RESOURCE = '053cea08-09bc-40ec-8f7a-156f0677aff3';

async function searchGov(params) {
  const res = await fetch(`${URL_BASE()}?resource_id=${RESOURCE}&${params}`, { headers: { 'User-Agent': 'Mozilla/5.0 BashanRadiators/2.0', Accept: 'application/json' }, timeout: 10000 });
  const data = await res.json();
  return data?.result?.records || [];
}
const c = v => { if (v == null) return null; const s = String(v).trim(); return s === '' || s === '0' || s === 'null' ? null : s; };
const d = v => v ? String(v).split('T')[0].trim() : null;

// loose: the original public endpoint's behaviour, which may fall back to a near match.
async function lookup(plate, { loose = false } = {}) {
  let records = await searchGov(`filters=${encodeURIComponent(JSON.stringify({ mispar_rechev: plate }))}&limit=1`);
  if (!records.length) {
    const near = await searchGov(`q=${plate}&limit=5`);
    records = near.filter(r => String(r.mispar_rechev || '').replace(/\D/g, '') === plate);
    if (!records.length && loose) records = near;
  }
  const r = records[0];
  return r ? {
    make: c(r.tozeret_nm) || c(r.tozeret_cd), model: c(r.kinuy_mishari) || c(r.degem_nm), model_code: c(r.degem_cd),
    year: c(r.shnat_yitzur), color: c(r.tzeva_rechev), fuel: c(r.sug_delek_nm), engine_cc: c(r.nefach_manoa),
    doors: c(r.mispar_dlatot), vin: c(r.misgeret), last_test: d(r.mivchan_acharon_dt), license_exp: d(r.tokef_dt), first_road: d(r.moed_aliya_lakvish),
  } : null;
}

// The registry adds a country and its own spelling ("טויוטה יפן"); the catalogue uses one Hebrew spelling per make.
const MAKES = {
  'מזדה': 'מאזדה', 'פולקסוואגן': 'פולקסווגן', 'אודי': 'אאודי', 'פיגו': "פיג'ו", 'ניסן': 'ניסאן', 'דאציה': "דאצ'יה", 'מרצדס': 'מרצדס', 'ב מ וו': 'ב.מ.וו', 'ב.מ.וו.': 'ב.מ.וו',
  'אלפא רומיאו': 'אלפא רומיאו', 'לנד רובר': 'לנדרובר', 'לאנד רובר': 'לנדרובר', 'סאנגיונג': 'סאנגיונג', 'סאנג יונג': 'סאנגיונג', "ג'יפ": "ג'יפ", 'גיפ': "ג'יפ", 'שברולט': 'שברולט',
};
for (const m of ['טויוטה', 'לקסוס', 'יונדאי', 'קיה', 'מאזדה', 'פולקסווגן', 'סקודה', 'סיאט', 'אאודי', 'רנו', "דאצ'יה", "פיג'ו", 'סיטרואן', 'פורד', 'ביואיק', 'קאדילק', 'אופל', 'ניסאן', 'אינפיניטי', 'מיצובישי', 'סוזוקי', 'סובארו', 'הונדה', 'ב.מ.וו', 'מיני', 'וולוו', 'פיאט', 'איסוזו', 'קרייזלר', "דודג'", 'דייהטסו', 'דאף', 'סקניה', 'מאן', 'איווקו']) MAKES[m] = m;
function normalizeMake(raw) {
  const s = String(raw || '').replace(/[׳’`]/g, "'").trim();
  const hit = Object.keys(MAKES).find(k => s === k || s.startsWith(k + ' ') || s.startsWith(k + '-'));
  return hit ? MAKES[hit] : s;
}
const squash = s => String(s || '').toUpperCase().replace(/-/g, '').replace(/[^A-Z0-9\u0590-\u06FF]+/g, ' ').trim();
// "COROLLA" fits "COROLLA HSD", but "I2" must not fit "I20": compare on whole words.
const modelFits = (fit, model) => !!fit && ` ${squash(model)} `.includes(` ${squash(fit)} `);

module.exports = { lookup, normalizeMake, modelFits };
