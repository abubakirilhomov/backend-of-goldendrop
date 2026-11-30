import crypto from 'node:crypto';

export const RARITY_WEIGHTS = {
  CONSUMER: 79.92,
  INDUSTRIAL: 15.98,
  MILSPEC: 3.2,
  RESTRICTED: 0.64,
  CLASSIFIED: 0.128,
  COVERT: 0.026,
  GOLD: 0.0026,
};

export const RARITY_ORDER = {
  CONSUMER: 1,
  INDUSTRIAL: 2,
  MILSPEC: 3,
  RESTRICTED: 4,
  CLASSIFIED: 5,
  COVERT: 6,
  GOLD: 7,
};

export const CONDITIONS = [
  { code: 'FN', full: 'Factory New', min: 0.0, max: 0.07, weight: 10, priceMultiplier: 1.45 },
  { code: 'MW', full: 'Minimal Wear', min: 0.07, max: 0.15, weight: 20, priceMultiplier: 1.15 },
  { code: 'FT', full: 'Field-Tested', min: 0.15, max: 0.38, weight: 40, priceMultiplier: 0.9 },
  { code: 'WW', full: 'Well-Worn', min: 0.38, max: 0.45, weight: 15, priceMultiplier: 0.72 },
  { code: 'BS', full: 'Battle-Scarred', min: 0.45, max: 1.0, weight: 15, priceMultiplier: 0.55 },
];

export const WEAPON_TO_CATEGORY = {
  'AK-47': 'rifle',
  'M4A4': 'rifle',
  'M4A1-S': 'rifle',
  'AWP': 'rifle',
  'SSG 08': 'rifle',
  'SG 553': 'rifle',
  'AUG': 'rifle',
  'FAMAS': 'rifle',
  'Galil AR': 'rifle',
  'SCAR-20': 'rifle',
  'G3SG1': 'rifle',
  'Glock-18': 'pistol',
  'USP-S': 'pistol',
  'P2000': 'pistol',
  'P250': 'pistol',
  'Five-SeveN': 'pistol',
  'Tec-9': 'pistol',
  'CZ75-Auto': 'pistol',
  'Desert Eagle': 'pistol',
  'R8 Revolver': 'pistol',
  'Dual Berettas': 'pistol',
  'MAC-10': 'smg',
  'MP9': 'smg',
  'MP7': 'smg',
  'MP5-SD': 'smg',
  'UMP-45': 'smg',
  'P90': 'smg',
  'PP-Bizon': 'smg',
  'Nova': 'shotgun',
  'XM1014': 'shotgun',
  'MAG-7': 'shotgun',
  'Sawed-Off': 'shotgun',
  'M249': 'machinegun',
  'Negev': 'machinegun',
  'Karambit': 'knife',
  'M9 Bayonet': 'knife',
  'Bayonet': 'knife',
  'Butterfly Knife': 'knife',
  'Flip Knife': 'knife',
  'Gut Knife': 'knife',
  'Huntsman Knife': 'knife',
  'Falchion Knife': 'knife',
  'Shadow Daggers': 'knife',
  'Bowie Knife': 'knife',
  'Navaja Knife': 'knife',
  'Stiletto Knife': 'knife',
  'Talon Knife': 'knife',
  'Ursus Knife': 'knife',
  'Classic Knife': 'knife',
  'Paracord Knife': 'knife',
  'Survival Knife': 'knife',
  'Nomad Knife': 'knife',
  'Skeleton Knife': 'knife',
  'Kukri Knife': 'knife',
  'Sport Gloves': 'gloves',
  'Specialist Gloves': 'gloves',
  'Driver Gloves': 'gloves',
  'Hand Wraps': 'gloves',
  'Moto Gloves': 'gloves',
  'Hydra Gloves': 'gloves',
  'Broken Fang Gloves': 'gloves',
};

export function inferCategory(weapon) {
  return WEAPON_TO_CATEGORY[weapon] || 'rifle';
}

export function generateId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export const NEXT_RARITY = {
  CONSUMER: 'INDUSTRIAL',
  INDUSTRIAL: 'MILSPEC',
  MILSPEC: 'RESTRICTED',
  RESTRICTED: 'CLASSIFIED',
  CLASSIFIED: 'COVERT',
};

export function rollSkinAttributes(chosenSkin) {
  const totalCondWeight = CONDITIONS.reduce((acc, c) => acc + c.weight, 0);
  let condRoll = Math.random() * totalCondWeight;
  let condition = CONDITIONS[2]; // default FT
  for (const c of CONDITIONS) {
    condRoll -= c.weight;
    if (condRoll <= 0) {
      condition = c;
      break;
    }
  }

  const floatVal = Number(
    (condition.min + Math.random() * (condition.max - condition.min)).toFixed(4)
  );
  const pattern = Math.floor(Math.random() * 1000);
  const statTrak = chosenSkin.rarity !== 'GOLD' ? Math.random() < 0.1 : Math.random() < 0.08;

  const basePrice =
    chosenSkin.min_price +
    Math.random() * Math.max(0, chosenSkin.max_price - chosenSkin.min_price);
  const statTrakMult = statTrak ? 1.4 : 1;
  const price = Math.max(10, Math.round(basePrice * condition.priceMultiplier * statTrakMult));

  return {
    skin: chosenSkin,
    condition: condition.code,
    conditionFull: condition.full,
    float: floatVal,
    pattern,
    statTrak,
    price,
  };
}

/**
 * Picks a random item from case contents weighted by CS2 rarity probabilities.
 */
export function rollCaseItem(contents) {
  const byRarity = new Map();
  for (const item of contents) {
    if (!byRarity.has(item.rarity)) {
      byRarity.set(item.rarity, []);
    }
    byRarity.get(item.rarity).push(item);
  }

  let totalWeight = 0;
  const weightedBuckets = [];
  for (const [rarity, items] of byRarity.entries()) {
    const weight = RARITY_WEIGHTS[rarity] ?? 1;
    totalWeight += weight;
    weightedBuckets.push({ rarity, items, weight });
  }

  let roll = Math.random() * totalWeight;
  let chosenBucket = weightedBuckets[0];
  for (const bucket of weightedBuckets) {
    roll -= bucket.weight;
    if (roll <= 0) {
      chosenBucket = bucket;
      break;
    }
  }

  const chosenSkin = chosenBucket.items[Math.floor(Math.random() * chosenBucket.items.length)];
  return rollSkinAttributes(chosenSkin);
}
