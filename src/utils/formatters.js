export function formatUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    avatar: row.avatar,
    balance: row.balance,
    role: row.role || 'user',
    registeredAt: row.registered_at,
    stats: {
      casesOpened: row.cases_opened,
      totalDropValue: row.total_drop_value,
      bestDrop: row.best_drop_json ? JSON.parse(row.best_drop_json) : null,
    },
  };
}

export function formatCase(row, contents = []) {
  return {
    id: row.id,
    name: row.name,
    image: row.image,
    price: row.price,
    category: row.category,
    isNew: Boolean(row.is_new),
    isHot: Boolean(row.is_hot),
    discount: row.discount_json ? JSON.parse(row.discount_json) : null,
    contents: contents.map((c) => ({
      skinId: c.skin_id,
      name: c.name,
      weapon: c.weapon,
      category: c.category,
      rarity: c.rarity,
      image: c.image,
      collection: c.collection,
      minPrice: c.min_price,
      maxPrice: c.max_price,
    })),
  };
}

export function formatInventoryItem(row) {
  return {
    id: row.id,
    skin: {
      id: row.skin_id,
      name: row.skin_name,
      weapon: row.weapon,
      category: row.category,
      image: row.image,
      rarity: row.rarity,
      collection: row.collection,
    },
    condition: row.condition,
    conditionFull: row.condition_full,
    float: row.float_val,
    pattern: row.pattern,
    statTrak: Boolean(row.stat_trak),
    price: row.price,
    obtainedAt: row.obtained_at,
    source: row.source,
    isListed: Boolean(row.is_listed),
    listingId: row.listing_id || null,
  };
}

export function formatMarketListing(row) {
  return {
    id: row.id,
    seller: {
      id: row.seller_id,
      username: row.seller_username,
      avatar: row.seller_avatar,
    },
    skin: {
      id: row.skin_id,
      name: row.skin_name,
      weapon: row.weapon,
      category: row.category,
      image: row.image,
      rarity: row.rarity,
      condition: row.condition,
      conditionFull: row.condition_full,
      float: row.float_val,
      statTrak: Boolean(row.stat_trak),
      pattern: row.pattern,
    },
    price: row.price,
    status: row.status,
    listedAt: row.listed_at,
    views: row.views,
  };
}

export function formatTransaction(row) {
  return {
    id: row.id,
    type: row.type,
    amount: row.amount,
    balanceAfter: row.balance_after,
    description: row.description,
    metadata: row.metadata_json ? JSON.parse(row.metadata_json) : {},
    createdAt: row.created_at,
  };
}

export function formatLiveDrop(row) {
  return {
    id: row.id,
    user: {
      username: row.username,
      avatar: row.avatar,
    },
    skin: {
      id: row.skin_id,
      name: row.skin_name,
      image: row.skin_image,
      rarity: row.rarity,
      condition: row.condition,
    },
    caseName: row.case_name,
    price: row.price,
    droppedAt: row.dropped_at,
  };
}
