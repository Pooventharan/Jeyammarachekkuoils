// One-off: downloads the approved free-licence photos, resizes to WebP, writes src/data/credits.json.
// Re-run safe: skips files that already exist.
import sharp from 'sharp';
import { existsSync, writeFileSync } from 'node:fs';

const U = (id) => `https://images.unsplash.com/photo-${id}?w=1600&q=80&fm=jpg&fit=crop&auto=format`;
const UNSPLASH = 'Unsplash License (free for commercial use, no attribution required)';
const items = [
  ['hero-mortar', U('1547390318-1f1a4f5ed89c'), 'Seeds in a dark stone mortar', 'Levi T.', UNSPLASH, 'https://unsplash.com/photos/close-up-photo-of-brown-seed-inside-bowl-BB3SLw6Ii_I'],
  ['peanuts-board', U('1575399872095-9363bf262e64'), 'Peanuts on a wooden board', 'Isai Dzib', UNSPLASH, 'https://unsplash.com/photos/bunch-of-brown-peanuts-TysS85XkjgI'],
  ['peanuts-pile', U('1549978113-29eb25c8177f'), 'Pile of peanuts', 'Vladislav Nikonov', UNSPLASH, 'https://unsplash.com/photos/pile-of-peanuts-13lLAWadKwU'],
  ['sesame-seeds', U('1776669236271-5cfe72d74755'), 'Sesame seeds close-up', 'Mustafa akın', UNSPLASH, 'https://unsplash.com/photos/a-close-up-texture-of-small-light-brown-granules-pTrQDKQzJ7U'],
  ['coconut-slate', U('1588413335653-34b770bca7c1'), 'Coconut halves on dark slate', 'Tijana Drndarski', UNSPLASH, 'https://unsplash.com/photos/white-and-brown-round-ornament-dFoOWRT97_0'],
  ['castor-dropper', U('1608571423539-e951b9b3871e'), 'Amber dropper bottle', 'Kadarius Seegars', UNSPLASH, 'https://unsplash.com/photos/gold-and-black-bottle-on-white-wooden-table-0FHNXqyqgg4'],
  ['castor-leaf', U('1766803943543-0baa4e46e124'), 'Castor plant leaf', 'Kathleen Culbertson', UNSPLASH, 'https://unsplash.com/photos/close-up-of-a-large-green-serrated-leaf-on-a-plant-zxyuduazmls'],
  ['bottle-table', U('1707827914998-0d56ee13c161'), 'Bottle of oil on a table', 'Boglárka Salamon', UNSPLASH, 'https://unsplash.com/photos/a-bottle-of-liquid-with-a-lemon-on-a-table-VX5wTA89548'],
  ['bottle-golden', U('1552592074-ea7a91b851b3'), 'Golden oil bottle', 'jonathan ocampo', UNSPLASH, 'https://unsplash.com/photos/oil-dispenser-bottle-iCgfwfqgdzo'],
  ['chekku-bullock', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/37/%E0%AE%87%E0%AE%B0%E0%AF%81_%E0%AE%AE%E0%AE%BE%E0%AE%9F%E0%AF%81%E0%AE%95%E0%AE%B3%E0%AF%8D_%E0%AE%AA%E0%AF%82%E0%AE%9F%E0%AF%8D%E0%AE%9F%E0%AE%AA%E0%AF%8D%E0%AE%AA%E0%AE%9F%E0%AF%8D%E0%AE%9F_%E0%AE%95%E0%AE%B2%E0%AF%8D_%E0%AE%9A%E0%AF%86%E0%AE%95%E0%AF%8D%E0%AE%95%E0%AF%81.jpg/1920px-%E0%AE%87%E0%AE%B0%E0%AF%81_%E0%AE%AE%E0%AE%BE%E0%AE%9F%E0%AF%81%E0%AE%95%E0%AE%B3%E0%AF%8D_%E0%AE%AA%E0%AF%82%E0%AE%9F%E0%AF%8D%E0%AE%9F%E0%AE%AA%E0%AF%8D%E0%AE%AA%E0%AE%9F%E0%AF%8D%E0%AE%9F_%E0%AE%95%E0%AE%B2%E0%AF%8D_%E0%AE%9A%E0%AF%86%E0%AE%95%E0%AF%8D%E0%AE%95%E0%AF%81.jpg', 'Bullock-driven stone chekku, Tamil Nadu', 'Jegadeeswaran Natarajan', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:இரு_மாடுகள்_பூட்டப்பட்ட_கல்_செக்கு.jpg'],
  ['chekku-stone', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a5/%E0%AE%AE%E0%AE%BE%E0%AE%9F%E0%AF%81%E0%AE%95%E0%AE%B3%E0%AF%8D_%E0%AE%AA%E0%AF%82%E0%AE%9F%E0%AF%8D%E0%AE%9F%E0%AE%AA%E0%AF%8D%E0%AE%AA%E0%AE%9F%E0%AE%BE%E0%AE%A4_%E0%AE%95%E0%AE%B2%E0%AF%8D%E0%AE%9A%E0%AF%86%E0%AE%95%E0%AF%8D%E0%AE%95%E0%AF%81.jpg/1920px-%E0%AE%AE%E0%AE%BE%E0%AE%9F%E0%AF%81%E0%AE%95%E0%AE%B3%E0%AF%8D_%E0%AE%AA%E0%AF%82%E0%AE%9F%E0%AF%8D%E0%AE%9F%E0%AE%AA%E0%AF%8D%E0%AE%AA%E0%AE%9F%E0%AE%BE%E0%AE%A4_%E0%AE%95%E0%AE%B2%E0%AF%8D%E0%AE%9A%E0%AF%86%E0%AE%95%E0%AF%8D%E0%AE%95%E0%AF%81.jpg', 'Stone chekku, Tamil Nadu', 'Jegadeeswaran Natarajan', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:மாடுகள்_பூட்டப்படாத_கல்செக்கு.jpg'],
  ['chekku-mill', 'https://upload.wikimedia.org/wikipedia/commons/3/3f/Ground_peanut_Oil_mill_India_sesame_%E0%A4%A4%E0%A4%BF%E0%A4%B2_%E0%AE%8E%E0%AE%B3%E0%AF%8D_%E0%B2%8E%E0%B2%B3%E0%B3%8D%E0%B2%B3%E0%B3%81_%E0%B4%8E%E0%B4%A3%E0%B5%8D%E0%B4%A3_%E0%B4%8E%E0%B4%B3%E0%B5%8D%E0%B4%B3%E0%B5%8D_cake_tahini_tamilnadu_tamil_nadu_foreigner_desi_indian_village_feature_story_2011_-_Etan_Doronne_myindiaexperience.jpg', 'Peanut and sesame oil mill, Tamil Nadu', 'Etan Doronne', 'CC BY-SA 3.0', 'https://commons.wikimedia.org/wiki/File:Ground_peanut_Oil_mill_India_sesame_तिल_எள்_ಎಳ್ಳು_എണ്ണ_എള്ള്_cake_tahini_tamilnadu_tamil_nadu_foreigner_desi_indian_village_feature_story_2011_-_Etan_Doronne_myindiaexperience.jpg'],
  ['chekku-expeller', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/79/Cold_press_oil_expeller_Machine_%28Chekku%29_02.jpg/1920px-Cold_press_oil_expeller_Machine_%28Chekku%29_02.jpg', 'Cold-press chekku oil expeller', 'Jugraj Singh Sehri', 'CC BY-SA 4.0', 'https://commons.wikimedia.org/wiki/File:Cold_press_oil_expeller_Machine_(Chekku)_02.jpg'],
];

const credits = [];
for (const [name, url, title, author, license, source] of items) {
  const out = `public/images/${name}.webp`;
  if (!existsSync(out)) {
    const res = await fetch(url, { headers: { 'User-Agent': 'JeyamOilsSite/1.0 (image fetch script)' } });
    if (!res.ok) { console.error('FAILED', name, res.status); process.exitCode = 1; continue; }
    const info = await sharp(Buffer.from(await res.arrayBuffer())).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 78 }).toFile(out);
    console.log(name.padEnd(16), `${info.width}x${info.height}`, `${Math.round(info.size / 1024)} KB`);
  }
  credits.push({ file: `/images/${name}.webp`, title, author, license, source });
}
if (!existsSync('public/images/hero-wood.webp')) await sharp('public/images/hero-mortar.webp').modulate({ brightness: 1.9, saturation: 1.25 }).linear(1.05, 6).resize(1600, 1062).webp({ quality: 80 }).toFile('public/images/hero-wood.webp');
credits.push({ file: '/images/hero-wood.webp', title: 'Seeds in a wooden mortar (brightened, warmed copy of hero-mortar)', author: 'Levi T.', license: UNSPLASH, source: 'https://unsplash.com/photos/close-up-photo-of-brown-seed-inside-bowl-BB3SLw6Ii_I' });
writeFileSync('src/data/credits.json', JSON.stringify(credits, null, 2));
