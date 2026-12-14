import { openDb } from './init-db.mjs';

// Placeholder catalogue. Prices are in paise (₹1 = 100) and are SAMPLE values
// to be replaced by the owner in the admin panel (Phase 4).
const rupees = (n) => n * 100;
const products = [
  { slug: 'groundnut-oil', image: '/images/peanuts-board.webp', name: 'Groundnut Oil', name_ta: 'கடலை எண்ணெய்', description: 'Wood-pressed from sun-dried groundnuts. Rich aroma, ideal for everyday frying and tempering.', description_ta: 'வெயிலில் காயவைத்த கடலையிலிருந்து மரச்செக்கில் ஆட்டியது. செறிவான மணம்; தினசரி வறுவலுக்கும் தாளிப்புக்கும் ஏற்றது.', packs: [['500 ml', 165], ['1 L', 320], ['5 L', 1550], ['15 L tin', 4500]] },
  { slug: 'sesame-oil', image: '/images/hero-mortar.webp', name: 'Sesame (Gingelly) Oil', name_ta: 'நல்லெண்ணெய்', description: 'Golden gingelly oil pressed slowly in wooden chekku. For cooking, pickles and oil bath.', description_ta: 'மரச்செக்கில் மெதுவாக ஆட்டிய பொன்னிற நல்லெண்ணெய். சமையல், ஊறுகாய், எண்ணெய்க் குளியலுக்கு ஏற்றது.', packs: [['500 ml', 290], ['1 L', 570], ['5 L', 2800], ['15 L tin', 8200]] },
  { slug: 'coconut-oil', image: '/images/coconut-slate.webp', name: 'Coconut Oil', name_ta: 'தேங்காய் எண்ணெய்', description: 'Pressed from dried coconut copra. Pure, fragrant, and free of additives.', description_ta: 'உலர்ந்த கொப்பரைத் தேங்காயிலிருந்து ஆட்டியது. தூய்மையானது, மணம் மிக்கது, எதுவும் கலக்கப்படாதது.', packs: [['500 ml', 220], ['1 L', 430], ['5 L', 2100], ['15 L tin', 6200]] },
  { slug: 'castor-oil', image: '/images/castor-dropper.webp', name: 'Castor Oil', name_ta: 'விளக்கெண்ணெய்', description: 'Traditional cold-pressed castor oil for home remedies and hair care.', description_ta: 'வீட்டு மருத்துவத்துக்கும் தலைமுடி பராமரிப்புக்கும் ஏற்ற பாரம்பரிய குளிர் அழுத்த விளக்கெண்ணெய்.', packs: [['500 ml', 180], ['1 L', 350]] },
];

const db = openDb();
const insProduct = db.prepare(`INSERT INTO products (slug,name,name_ta,description,description_ta,image_path,sort_order) VALUES (@slug,@name,@name_ta,@description,@description_ta,@image,@sort)
  ON CONFLICT(slug) DO UPDATE SET name=excluded.name, name_ta=excluded.name_ta, description=excluded.description, description_ta=COALESCE(products.description_ta, excluded.description_ta), image_path=COALESCE(products.image_path, excluded.image_path), sort_order=excluded.sort_order`);
const insPack = db.prepare(`INSERT INTO pack_sizes (product_id,label,price_paise,sort_order) VALUES (?,?,?,?)
  ON CONFLICT(product_id,label) DO NOTHING`);
const idOf = db.prepare('SELECT id FROM products WHERE slug = ?');

db.transaction(() => {
  products.forEach((p, i) => {
    insProduct.run({ slug: p.slug, name: p.name, name_ta: p.name_ta, description: p.description, description_ta: p.description_ta, image: p.image, sort: i });
    const { id } = idOf.get(p.slug);
    p.packs.forEach(([label, price], j) => insPack.run(id, label, rupees(price), j));
  });
})();

const c = (t) => db.prepare(`select count(*) n from ${t}`).get().n;
console.log(`Seeded: ${c('products')} products, ${c('pack_sizes')} pack sizes.`);
