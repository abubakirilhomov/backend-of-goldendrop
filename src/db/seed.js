import bcrypt from 'bcryptjs';
import { db, initSchema } from './database.js';
import { inferCategory } from '../utils/cs2.js';

const DEFAULT_AVATAR = 'https://avatars.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb_full.jpg';

const RARITY_PRICE_RANGES = {
  CONSUMER: [35, 120],
  INDUSTRIAL: [90, 280],
  MILSPEC: [180, 650],
  RESTRICTED: [500, 1800],
  CLASSIFIED: [1400, 4500],
  COVERT: [3500, 12000],
  GOLD: [10000, 35000],
};

const SEED_CASES = [
  {
    id: 'gamma-case',
    name: 'Gamma Case',
    image: '/images/cases/gamma.png',
    price: 499,
    category: 'standard',
    isNew: false,
    isHot: true,
    contents: [
      { skinId: 'mac10-lapis-gator', name: 'MAC-10 | Lapis Gator', weapon: 'MAC-10', rarity: 'CONSUMER', image: '/images/skins/mac10-lapis-gator.png' },
      { skinId: 'nova-predator', name: 'Nova | Predator', weapon: 'Nova', rarity: 'CONSUMER', image: '/images/skins/nova-predator.png' },
      { skinId: 'usp-s-flashback', name: 'USP-S | Flashback', weapon: 'USP-S', rarity: 'INDUSTRIAL', image: '/images/skins/usp-flashback.png' },
      { skinId: 'mp9-bulldozer', name: 'MP9 | Bulldozer', weapon: 'MP9', rarity: 'INDUSTRIAL', image: '/images/skins/mp9-bulldozer.png' },
      { skinId: 'famas-meltdown', name: 'FAMAS | Meltdown', weapon: 'FAMAS', rarity: 'MILSPEC', image: '/images/skins/famas-meltdown.png' },
      { skinId: 'ak47-wasteland-rebel', name: 'AK-47 | Wasteland Rebel', weapon: 'AK-47', rarity: 'RESTRICTED', image: '/images/skins/ak47-wasteland.png' },
      { skinId: 'm4a1-s-cyrex', name: 'M4A1-S | Cyrex', weapon: 'M4A1-S', rarity: 'CLASSIFIED', image: '/images/skins/m4a1s-cyrex.png' },
      { skinId: 'awp-hyper-beast', name: 'AWP | Hyper Beast', weapon: 'AWP', rarity: 'COVERT', image: '/images/skins/awp-hyper-beast.png' },
      { skinId: 'karambit-gamma-doppler', name: '★ Karambit | Gamma Doppler', weapon: 'Karambit', rarity: 'GOLD', image: '/images/skins/karambit-gamma-doppler.png' },
    ],
  },
  {
    id: 'fracture-case',
    name: 'Fracture Case',
    image: '/images/cases/fracture.png',
    price: 299,
    category: 'standard',
    isNew: true,
    isHot: false,
    contents: [
      { skinId: 'p250-hat-trick', name: 'P250 | Hat Trick', weapon: 'P250', rarity: 'CONSUMER', image: '/images/skins/p250-hat-trick.png' },
      { skinId: 'nova-clear-polymer', name: 'Nova | Clear Polymer', weapon: 'Nova', rarity: 'CONSUMER', image: '/images/skins/nova-clear-polymer.png' },
      { skinId: 'ump45-exposure', name: 'UMP-45 | Exposure', weapon: 'UMP-45', rarity: 'INDUSTRIAL', image: '/images/skins/ump45-exposure.png' },
      { skinId: 'negev-mjolnir', name: 'Negev | Mjölnir', weapon: 'Negev', rarity: 'MILSPEC', image: '/images/skins/negev-mjolnir.png' },
      { skinId: 'glock-18-vogue', name: 'Glock-18 | Vogue', weapon: 'Glock-18', rarity: 'RESTRICTED', image: '/images/skins/glock-vogue.png' },
      { skinId: 'm4a4-tooth-fairy', name: 'M4A4 | Tooth Fairy', weapon: 'M4A4', rarity: 'CLASSIFIED', image: '/images/skins/m4a4-tooth-fairy.png' },
      { skinId: 'desert-eagle-printstream', name: 'Desert Eagle | Printstream', weapon: 'Desert Eagle', rarity: 'COVERT', image: '/images/skins/deagle-printstream.png' },
      { skinId: 'butterfly-knife-doppler', name: '★ Butterfly Knife | Doppler', weapon: 'Butterfly Knife', rarity: 'GOLD', image: '/images/skins/butterfly-doppler.png' },
    ],
  },
  {
    id: 'revolution-case',
    name: 'Revolution Case',
    image: '/images/cases/revolution.png',
    price: 399,
    category: 'standard',
    isNew: true,
    isHot: true,
    contents: [
      { skinId: 'p2000-harbor', name: 'P2000 | Harbor', weapon: 'P2000', rarity: 'CONSUMER', image: '/images/skins/p2000-harbor.png' },
      { skinId: 'xm1014-entombed', name: 'XM1014 | Entombed', weapon: 'XM1014', rarity: 'CONSUMER', image: '/images/skins/xm1014-entombed.png' },
      { skinId: 'mp5-sd-phosphor', name: 'MP5-SD | Phosphor', weapon: 'MP5-SD', rarity: 'INDUSTRIAL', image: '/images/skins/mp5sd-phosphor.png' },
      { skinId: 'sg553-duality', name: 'SG 553 | Duality', weapon: 'SG 553', rarity: 'MILSPEC', image: '/images/skins/sg553-duality.png' },
      { skinId: 'ak47-vulcan', name: 'AK-47 | Vulcan', weapon: 'AK-47', rarity: 'RESTRICTED', image: '/images/skins/ak47-vulcan.png' },
      { skinId: 'usp-s-printstream', name: 'USP-S | Printstream', weapon: 'USP-S', rarity: 'CLASSIFIED', image: '/images/skins/usp-printstream.png' },
      { skinId: 'awp-chromatic-aberration', name: 'AWP | Chromatic Aberration', weapon: 'AWP', rarity: 'COVERT', image: '/images/skins/awp-chromatic.png' },
      { skinId: 'm9-bayonet-fade', name: '★ M9 Bayonet | Fade', weapon: 'M9 Bayonet', rarity: 'GOLD', image: '/images/skins/m9-fade.png' },
    ],
  },
  {
    id: 'kilowatt-case',
    name: 'Kilowatt Case',
    image: '/images/cases/kilowatt.png',
    price: 449,
    category: 'standard',
    isNew: true,
    isHot: true,
    contents: [
      { skinId: 'r8-revolver-crazy-8', name: 'R8 Revolver | Crazy 8', weapon: 'R8 Revolver', rarity: 'CONSUMER', image: '/images/skins/r8-crazy8.png' },
      { skinId: 'nova-toy-soldier', name: 'Nova | Toy Soldier', weapon: 'Nova', rarity: 'CONSUMER', image: '/images/skins/nova-toy-soldier.png' },
      { skinId: 'five-seven-hybrid', name: 'Five-SeveN | Hybrid', weapon: 'Five-SeveN', rarity: 'INDUSTRIAL', image: '/images/skins/fiveseven-hybrid.png' },
      { skinId: 'famas-invisible-king', name: 'FAMAS | Invisible King', weapon: 'FAMAS', rarity: 'MILSPEC', image: '/images/skins/famas-invisible-king.png' },
      { skinId: 'm4a1-s-emphorosaur', name: 'M4A1-S | Emphorosaur-S', weapon: 'M4A1-S', rarity: 'RESTRICTED', image: '/images/skins/m4a1s-emphorosaur.png' },
      { skinId: 'glock18-rime', name: 'Glock-18 | Rime', weapon: 'Glock-18', rarity: 'CLASSIFIED', image: '/images/skins/glock-rime.png' },
      { skinId: 'ak47-inheritance', name: 'AK-47 | Inheritance', weapon: 'AK-47', rarity: 'COVERT', image: '/images/skins/ak47-inheritance.png' },
      { skinId: 'talon-knife-vanilla', name: '★ Talon Knife | Vanilla', weapon: 'Talon Knife', rarity: 'GOLD', image: '/images/skins/talon-vanilla.png' },
    ],
  },
  {
    id: 'dreams-nightmares',
    name: 'Dreams & Nightmares Case',
    image: '/images/cases/dreams.png',
    price: 599,
    category: 'standard',
    isNew: false,
    isHot: false,
    contents: [
      { skinId: 'g3sg1-dream-glade', name: 'G3SG1 | Dream Glade', weapon: 'G3SG1', rarity: 'CONSUMER', image: '/images/skins/g3sg1-dream-glade.png' },
      { skinId: 'm249-deep-relief', name: 'M249 | Deep Relief', weapon: 'M249', rarity: 'INDUSTRIAL', image: '/images/skins/m249-deep-relief.png' },
      { skinId: 'usp-s-ticket-to-hell', name: 'USP-S | Ticket to Hell', weapon: 'USP-S', rarity: 'MILSPEC', image: '/images/skins/usp-ticket-to-hell.png' },
      { skinId: 'ak47-nightwish', name: 'AK-47 | Nightwish', weapon: 'AK-47', rarity: 'RESTRICTED', image: '/images/skins/ak47-nightwish.png' },
      { skinId: 'awp-welcome-to-the-jungle', name: 'AWP | Welcome to the Jungle', weapon: 'AWP', rarity: 'CLASSIFIED', image: '/images/skins/awp-jungle.png' },
      { skinId: 'm4a4-spider-lily', name: 'M4A4 | Spider Lily', weapon: 'M4A4', rarity: 'COVERT', image: '/images/skins/m4a4-spider-lily.png' },
      { skinId: 'karambit-black-laminate', name: '★ Karambit | Black Laminate', weapon: 'Karambit', rarity: 'GOLD', image: '/images/skins/karambit-black-laminate.png' },
    ],
  },
  {
    id: 'recoil-case',
    name: 'Recoil Case',
    image: '/images/cases/recoil.png',
    price: 349,
    category: 'standard',
    isNew: false,
    isHot: false,
    contents: [
      { skinId: 'nova-clear-polymer-2', name: 'Nova | Clear Polymer', weapon: 'Nova', rarity: 'CONSUMER', image: '/images/skins/nova-clear-polymer.png' },
      { skinId: 'p250-visions', name: 'P250 | Visions', weapon: 'P250', rarity: 'INDUSTRIAL', image: '/images/skins/p250-visions.png' },
      { skinId: 'five-seven-scrawl', name: 'Five-SeveN | Scrawl', weapon: 'Five-SeveN', rarity: 'MILSPEC', image: '/images/skins/fiveseven-scrawl.png' },
      { skinId: 'm4a1-s-noise-suppressor', name: 'M4A1-S | Noise Suppressor', weapon: 'M4A1-S', rarity: 'RESTRICTED', image: '/images/skins/m4a1s-noise.png' },
      { skinId: 'glock18-winterized', name: 'Glock-18 | Winterized', weapon: 'Glock-18', rarity: 'CLASSIFIED', image: '/images/skins/glock-winterized.png' },
      { skinId: 'awp-recoil', name: 'AWP | Recoil', weapon: 'AWP', rarity: 'COVERT', image: '/images/skins/awp-recoil.png' },
      { skinId: 'stiletto-knife-fade', name: '★ Stiletto Knife | Fade', weapon: 'Stiletto Knife', rarity: 'GOLD', image: '/images/skins/stiletto-fade.png' },
    ],
  },
  {
    id: 'gold-case',
    name: 'Gold Case',
    image: '/images/cases/gold.png',
    price: 1499,
    category: 'premium',
    isNew: false,
    isHot: false,
    contents: [
      { skinId: 'awp-dragon-lore', name: 'AWP | Dragon Lore', weapon: 'AWP', rarity: 'COVERT', image: '/images/skins/awp-dragon-lore.png' },
      { skinId: 'ak47-fire-serpent', name: 'AK-47 | Fire Serpent', weapon: 'AK-47', rarity: 'COVERT', image: '/images/skins/ak47-fire-serpent.png' },
      { skinId: 'm4a4-howl', name: 'M4A4 | Howl', weapon: 'M4A4', rarity: 'COVERT', image: '/images/skins/m4a4-howl.png' },
      { skinId: 'karambit-fade', name: '★ Karambit | Fade', weapon: 'Karambit', rarity: 'GOLD', image: '/images/skins/karambit-fade.png' },
      { skinId: 'butterfly-knife-fade', name: '★ Butterfly Knife | Fade', weapon: 'Butterfly Knife', rarity: 'GOLD', image: '/images/skins/butterfly-fade.png' },
      { skinId: 'sport-gloves-pandoras-box', name: "★ Sport Gloves | Pandora's Box", weapon: 'Sport Gloves', rarity: 'GOLD', image: '/images/skins/gloves-pandora.png' },
    ],
  },
  {
    id: 'knife-case',
    name: 'Knife Case',
    image: '/images/cases/knife.png',
    price: 2499,
    category: 'special',
    isNew: false,
    isHot: true,
    contents: [
      { skinId: 'karambit-doppler', name: '★ Karambit | Doppler', weapon: 'Karambit', rarity: 'GOLD', image: '/images/skins/karambit-doppler.png' },
      { skinId: 'm9-bayonet-marble-fade', name: '★ M9 Bayonet | Marble Fade', weapon: 'M9 Bayonet', rarity: 'GOLD', image: '/images/skins/m9-marble-fade.png' },
      { skinId: 'butterfly-knife-tiger-tooth', name: '★ Butterfly Knife | Tiger Tooth', weapon: 'Butterfly Knife', rarity: 'GOLD', image: '/images/skins/butterfly-tiger-tooth.png' },
      { skinId: 'talon-knife-doppler', name: '★ Talon Knife | Doppler', weapon: 'Talon Knife', rarity: 'GOLD', image: '/images/skins/talon-doppler.png' },
      { skinId: 'stiletto-knife-marble-fade', name: '★ Stiletto Knife | Marble Fade', weapon: 'Stiletto Knife', rarity: 'GOLD', image: '/images/skins/stiletto-marble-fade.png' },
      { skinId: 'ursus-knife-fade', name: '★ Ursus Knife | Fade', weapon: 'Ursus Knife', rarity: 'GOLD', image: '/images/skins/ursus-fade.png' },
    ],
  },
];

export function seedIfEmpty() {
  initSchema();
  seedPromoCodesIfEmpty();
  seedAchievementsIfEmpty();

  const existingCases = db.prepare('SELECT COUNT(*) AS count FROM cases').get();
  if (existingCases.count > 0) {
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = bcrypt.hashSync('password123', 10);

  // Seed users (demo player + market bots/traders)
  const insertUser = db.prepare(`
    INSERT INTO users (id, username, email, password_hash, avatar, balance, cases_opened, total_drop_value, best_drop_json, registered_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const demoBestDrop = JSON.stringify({
    skinId: 'karambit-fade',
    name: '★ Karambit | Fade',
    value: 15000,
    rarity: 'GOLD',
  });

  insertUser.run('user-001', 'PlayerOne', 'player@goldendrop.io', passwordHash, DEFAULT_AVATAR, 15450, 14, 21400, demoBestDrop, now);
  insertUser.run('usr-042', 'CS_Trader', 'trader42@goldendrop.io', passwordHash, DEFAULT_AVATAR, 25000, 45, 42000, null, now);
  insertUser.run('usr-018', 'SkinKing', 'skinking@goldendrop.io', passwordHash, DEFAULT_AVATAR, 18000, 32, 31000, null, now);
  insertUser.run('usr-007', 'PremiumDrops', 'premium@goldendrop.io', passwordHash, DEFAULT_AVATAR, 50000, 88, 95000, null, now);
  insertUser.run('usr-055', 'BudgetSkins', 'budget@goldendrop.io', passwordHash, DEFAULT_AVATAR, 5000, 10, 4000, null, now);

  // Seed cases and contents
  const insertCase = db.prepare(`
    INSERT INTO cases (id, name, image, price, category, is_new, is_hot, discount_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertContent = db.prepare(`
    INSERT INTO case_contents (case_id, skin_id, name, weapon, category, rarity, image, collection, min_price, max_price)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const c of SEED_CASES) {
    insertCase.run(c.id, c.name, c.image, c.price, c.category, c.isNew ? 1 : 0, c.isHot ? 1 : 0, null);
    for (const item of c.contents) {
      const [minPrice, maxPrice] = RARITY_PRICE_RANGES[item.rarity] || [100, 500];
      insertContent.run(
        c.id,
        item.skinId,
        item.name,
        item.weapon,
        inferCategory(item.weapon),
        item.rarity,
        item.image,
        `${c.name} Collection`,
        minPrice,
        maxPrice
      );
    }
  }

  // Seed demo inventory for user-001
  const insertInv = db.prepare(`
    INSERT INTO inventory_items (
      id, user_id, skin_id, skin_name, weapon, category, image, rarity, collection,
      condition, condition_full, float_val, pattern, stat_trak, price, obtained_at, source, is_listed, listing_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertInv.run('inv-001', 'user-001', 'ak47-vulcan', 'AK-47 | Vulcan', 'AK-47', 'rifle', '/images/skins/ak47-vulcan.png', 'RESTRICTED', 'The Operation Vanguard Collection', 'MW', 'Minimal Wear', 0.0834, 245, 0, 1200, '2026-11-15T10:30:00Z', 'Revolution Case', 0, null);
  insertInv.run('inv-002', 'user-001', 'desert-eagle-printstream', 'Desert Eagle | Printstream', 'Desert Eagle', 'pistol', '/images/skins/deagle-printstream.png', 'COVERT', 'The Fracture Collection', 'FN', 'Factory New', 0.004, 388, 0, 7200, '2026-11-13T22:00:00Z', 'Fracture Case', 0, null);
  insertInv.run('inv-003', 'user-001', 'usp-s-printstream', 'USP-S | Printstream', 'USP-S', 'pistol', '/images/skins/usp-printstream.png', 'CLASSIFIED', 'The Revolution Collection', 'FN', 'Factory New', 0.021, 500, 1, 3200, '2026-11-10T17:30:00Z', 'Revolution Case', 0, null);

  // Seed market listings
  const insertListing = db.prepare(`
    INSERT INTO market_listings (
      id, seller_id, inventory_item_id, skin_id, skin_name, weapon, category, image, rarity,
      condition, condition_full, float_val, stat_trak, pattern, price, status, listed_at, views
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
  `);

  insertListing.run('listing-001', 'usr-042', null, 'ak47-vulcan', 'AK-47 | Vulcan', 'AK-47', 'rifle', '/images/skins/ak47-vulcan.png', 'RESTRICTED', 'MW', 'Minimal Wear', 0.0834, 0, 245, 1150, '2026-11-14T15:00:00Z', 42);
  insertListing.run('listing-002', 'usr-018', null, 'awp-hyper-beast', 'AWP | Hyper Beast', 'AWP', 'rifle', '/images/skins/awp-hyper-beast.png', 'COVERT', 'FT', 'Field-Tested', 0.221, 1, 71, 4600, '2026-11-15T09:00:00Z', 118);
  insertListing.run('listing-003', 'usr-007', null, 'desert-eagle-printstream', 'Desert Eagle | Printstream', 'Desert Eagle', 'pistol', '/images/skins/deagle-printstream.png', 'COVERT', 'FN', 'Factory New', 0.004, 0, 388, 6900, '2026-11-16T12:30:00Z', 231);
  insertListing.run('listing-004', 'usr-055', null, 'famas-meltdown', 'FAMAS | Meltdown', 'FAMAS', 'rifle', '/images/skins/famas-meltdown.png', 'MILSPEC', 'FN', 'Factory New', 0.032, 0, 112, 180, '2026-11-13T08:00:00Z', 15);
  insertListing.run('listing-005', 'usr-042', null, 'm4a1-s-cyrex', 'M4A1-S | Cyrex', 'M4A1-S', 'rifle', '/images/skins/m4a1s-cyrex.png', 'CLASSIFIED', 'FT', 'Field-Tested', 0.24, 0, 0, 650, '2026-11-14T17:00:00Z', 34);
  insertListing.run('listing-006', 'usr-018', null, 'glock-18-vogue', 'Glock-18 | Vogue', 'Glock-18', 'pistol', '/images/skins/glock-vogue.png', 'RESTRICTED', 'FN', 'Factory New', 0.015, 0, 33, 490, '2026-11-16T10:00:00Z', 61);
  insertListing.run('listing-007', 'usr-007', null, 'awp-chromatic-aberration', 'AWP | Chromatic Aberration', 'AWP', 'rifle', '/images/skins/awp-chromatic.png', 'COVERT', 'MW', 'Minimal Wear', 0.075, 0, 199, 5800, '2026-11-17T07:30:00Z', 143);

  // Seed price history
  const insertPrice = db.prepare('INSERT INTO price_history (skin_id, price, recorded_at) VALUES (?, ?, ?)');
  const baseSkins = [
    ['ak47-vulcan', 1150],
    ['awp-hyper-beast', 4600],
    ['desert-eagle-printstream', 6900],
    ['famas-meltdown', 180],
    ['m4a1-s-cyrex', 650],
    ['glock-18-vogue', 490],
    ['awp-chromatic-aberration', 5800],
  ];
  for (const [skinId, basePrice] of baseSkins) {
    for (let i = 14; i >= 0; i--) {
      const date = new Date(Date.now() - i * 86400000).toISOString();
      const jitter = Math.round(basePrice * (0.9 + Math.random() * 0.2));
      insertPrice.run(skinId, jitter, date);
    }
  }

  // Seed transactions for user-001
  const insertTxn = db.prepare(`
    INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTxn.run('txn-001', 'user-001', 'deposit', 16000, 16000, 'Пополнение баланса', JSON.stringify({ method: 'card' }), '2026-11-18T14:30:00Z');
  insertTxn.run('txn-002', 'user-001', 'case_open', -499, 15501, 'Открытие Gamma Case', JSON.stringify({ caseId: 'gamma-case', caseName: 'Gamma Case' }), '2026-11-18T14:35:00Z');
  insertTxn.run('txn-003', 'user-001', 'case_drop', 0, 15501, 'Дроп: AK-47 | Vulcan (MW)', JSON.stringify({ skinId: 'ak47-vulcan', skinName: 'AK-47 | Vulcan', rarity: 'RESTRICTED' }), '2026-11-18T14:35:00Z');

  // Seed live drops
  const insertDrop = db.prepare(`
    INSERT INTO live_drops (id, user_id, username, avatar, skin_id, skin_name, skin_image, rarity, condition, case_name, price, dropped_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertDrop.run('drop-001', 'usr-007', 'PremiumDrops', DEFAULT_AVATAR, 'awp-dragon-lore', 'AWP | Dragon Lore', '/images/skins/awp-dragon-lore.png', 'COVERT', 'FN', 'Gold Case', 25000, '2026-11-18T14:35:00Z');
  insertDrop.run('drop-002', 'usr-042', 'CS_Trader', DEFAULT_AVATAR, 'ak47-vulcan', 'AK-47 | Vulcan', '/images/skins/ak47-vulcan.png', 'RESTRICTED', 'MW', 'Revolution Case', 1200, '2026-11-18T14:30:00Z');
  insertDrop.run('drop-003', 'usr-018', 'SkinKing', DEFAULT_AVATAR, 'karambit-fade', '★ Karambit | Fade', '/images/skins/karambit-fade.png', 'GOLD', 'FN', 'Gold Case', 18500, '2026-11-18T14:25:00Z');
}

export function seedPromoCodesIfEmpty() {
  const existingPromo = db.prepare('SELECT COUNT(*) AS count FROM promo_codes').get();
  if (existingPromo.count > 0) return;

  const now = new Date().toISOString();
  const nextYear = new Date(Date.now() + 365 * 86400000).toISOString();
  const insertPromo = db.prepare(`
    INSERT INTO promo_codes (id, code, reward, max_uses, used_count, expires_at, is_active, created_at)
    VALUES (?, ?, ?, ?, 0, ?, 1, ?)
  `);

  insertPromo.run('promo-welcome', 'WELCOME500', 500, 1000, nextYear, now);
  insertPromo.run('promo-goldendrop', 'GOLDENDROP', 1000, 500, nextYear, now);
  insertPromo.run('promo-launch', 'CS2LAUNCH', 250, 2000, nextYear, now);
}

export function seedAchievementsIfEmpty() {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM achievements').get();
  if (existing.count > 0) return;

  const insertAch = db.prepare(`
    INSERT INTO achievements (id, code, title, description, reward, target, metric)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertAch.run('ach-first-case', 'first_case', 'Первый кейс', 'Откройте свой первый кейс', 100, 1, 'cases_opened');
  insertAch.run('ach-ten-cases', 'ten_cases', 'Коллекционер', 'Откройте 10 кейсов', 500, 10, 'cases_opened');
  insertAch.run('ach-first-market', 'first_market_buy', 'Покупатель', 'Купите первый скин на маркетплейсе', 150, 1, 'market_buy');
  insertAch.run('ach-battle-win', 'first_battle_win', 'Победитель баттла', 'Одержите победу в кейс-баттле', 300, 1, 'battle_win');
  insertAch.run('ach-first-upgrade', 'first_upgrade', 'Мастер апгрейда', 'Выполните свой первый апгрейд скина', 200, 1, 'upgrade');
}

// Allow running directly via `npm run seed`
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  seedIfEmpty();
  seedPromoCodesIfEmpty();
  seedAchievementsIfEmpty();
  console.log('Database seeded successfully.');
}
