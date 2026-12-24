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

// The registry gives makes in Hebrew with a country ("טויוטה יפן"); the catalogue stores English makes.
const MAKES = {
  'טויוטה': 'Toyota', 'יונדאי': 'Hyundai', 'קיה': 'Kia', 'מאזדה': 'Mazda', 'מזדה': 'Mazda', 'פולקסווגן': 'Volkswagen', 'סקודה': 'Skoda',
  'סיאט': 'Seat', 'רנו': 'Renault', "פיג'ו": 'Peugeot', 'פיגו': 'Peugeot', 'סיטרואן': 'Citroen', 'פורד': 'Ford', 'שברולט': 'Chevrolet',
  'ניסאן': 'Nissan', 'ניסן': 'Nissan', 'מיצובישי': 'Mitsubishi', 'סוזוקי': 'Suzuki', 'סובארו': 'Subaru', 'הונדה': 'Honda',
  'מרצדס': 'Mercedes-Benz', 'ב.מ.וו': 'BMW', 'ב מ וו': 'BMW', 'אאודי': 'Audi', 'אודי': 'Audi', 'פיאט': 'Fiat', 'איסוזו': 'Isuzu', "דאצ'יה": 'Dacia',
  'דאציה': 'Dacia', 'אופל': 'Opel', 'וולוו': 'Volvo', 'דאף': 'DAF', 'סקניה': 'Scania', 'מאן': 'MAN', 'איווקו': 'Iveco', "ג'יפ": 'Jeep', 'לקסוס': 'Lexus',
};
function normalizeMake(raw) {
  const s = String(raw || '').trim();
  const hit = Object.keys(MAKES).find(k => s === k || s.startsWith(k + ' ') || s.startsWith(k + '-'));
  return hit ? MAKES[hit] : s;
}
const squash = s => String(s || '').toUpperCase().replace(/[^A-Z0-9\u0590-\u06FF]+/g, ' ').trim();
// "COROLLA" fits "COROLLA HSD", but "I2" must not fit "I20": compare on whole words.
const modelFits = (fit, model) => ` ${squash(model)} `.includes(` ${squash(fit)} `);

module.exports = { lookup, normalizeMake, modelFits };
