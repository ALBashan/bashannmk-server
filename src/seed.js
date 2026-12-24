// Fills an empty catalogue from seed/catalog.json (built by tools/build_catalog.py from Bashan's published files).
const path = require('path');
const { get, insert, tx } = require('./db');
function seedCatalog() {
  if (process.env.SEED_CATALOG === '0' || get('SELECT 1 FROM products')) return;
  const items = require(path.join(__dirname, '..', 'seed', 'catalog.json'));
  tx(() => {
    for (const { fitments, ...p } of items) {
      const id = insert('products', p);
      for (const f of fitments) insert('fitments', { product_id: id, ...f });
    }
  });
  console.log(`Catalogue loaded: ${items.length} parts`);
}
module.exports = { seedCatalog };
