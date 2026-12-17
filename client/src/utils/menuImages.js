import { resolveAssetUrl } from '../services/api';

const DISH_ASSET_MAP = {
  'smoked paneer tikka': '/assets/menu/smoked-paneer-tikka.jpg',
  'crispy pepper corn': '/assets/menu/crispy-pepper-corn.jpg',
  'old delhi butter chicken': '/assets/menu/old-delhi-butter-chicken.jpg',
  '24-hour dal makhani': '/assets/menu/dal-makhani.jpg',
  'lehsuni palak paneer': '/assets/menu/lehsuni-palak-paneer.jpg',
  'hyderabadi subz dum biryani': '/assets/menu/hyderabadi-subz-dum-biryani.jpg',
  'butter garlic naan': '/assets/menu/butter-garlic-naan.jpg',
  'warm gulab jamun': '/assets/menu/warm-gulab-jamun.jpg',
  'espresso tiramisu': '/assets/menu/espresso-tiramisu.jpg',
  'alphonso mango lassi': '/assets/menu/alphonso-mango-lassi.jpg',
  'spiced masala chai': '/assets/menu/spiced-masala-chai.jpg',
  'citrus espresso cold brew': '/assets/menu/citrus-espresso-cold-brew.jpg',
};

const LEGACY_SEED_ASSET_MAP = {
  '/uploads/seed-paneer-tikka.svg': '/assets/menu/smoked-paneer-tikka.jpg',
  '/uploads/seed-crispy-corn.svg': '/assets/menu/crispy-pepper-corn.jpg',
  '/uploads/seed-butter-chicken.svg': '/assets/menu/old-delhi-butter-chicken.jpg',
  '/uploads/seed-dal-makhani.svg': '/assets/menu/dal-makhani.jpg',
  '/uploads/seed-palak-paneer.svg': '/assets/menu/lehsuni-palak-paneer.jpg',
  '/uploads/seed-veg-biryani.svg': '/assets/menu/hyderabadi-subz-dum-biryani.jpg',
  '/uploads/seed-garlic-naan.svg': '/assets/menu/butter-garlic-naan.jpg',
  '/uploads/seed-gulab-jamun.svg': '/assets/menu/warm-gulab-jamun.jpg',
  '/uploads/seed-tiramisu.svg': '/assets/menu/espresso-tiramisu.jpg',
  '/uploads/seed-mango-lassi.svg': '/assets/menu/alphonso-mango-lassi.jpg',
  '/uploads/seed-masala-chai.svg': '/assets/menu/spiced-masala-chai.jpg',
  '/uploads/seed-cold-brew.svg': '/assets/menu/citrus-espresso-cold-brew.jpg',
};

export const FOOD_FALLBACK_IMAGE = '/assets/menu/food-fallback.jpg';

export function getMenuFallbackUrl(item) {
  const nameKey = String(item?.name || '').trim().toLowerCase();
  if (DISH_ASSET_MAP[nameKey]) {
    return DISH_ASSET_MAP[nameKey];
  }
  return FOOD_FALLBACK_IMAGE;
}

export function getMenuImageUrl(item) {
  const raw = String(item?.imageUrl || '').trim();
  if (!raw) {
    return getMenuFallbackUrl(item);
  }
  if (LEGACY_SEED_ASSET_MAP[raw]) {
    return LEGACY_SEED_ASSET_MAP[raw];
  }
  return resolveAssetUrl(raw);
}

export function handleMenuImageError(e, item) {
  const img = e.currentTarget;
  const fallback = getMenuFallbackUrl(item);
  const step = Number(img.dataset.fallbackStep || '0');

  if (step === 0 && img.getAttribute('src') !== fallback) {
    img.dataset.fallbackStep = '1';
    img.src = fallback;
    return;
  }
  if (step <= 1 && img.getAttribute('src') !== FOOD_FALLBACK_IMAGE) {
    img.dataset.fallbackStep = '2';
    img.src = FOOD_FALLBACK_IMAGE;
  }
}
