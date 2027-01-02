import { ListingItem, MarketType } from '../types';

const SYNONYMS: Record<string, string> = {
  'कार': 'car',
  'गाड़ी': 'car bike scooter',
  'gaadi': 'car bike scooter',
  'gadi': 'car bike scooter',
  'फोन': 'phone',
  'मोबाइल': 'phone',
  'mobile': 'phone',
  'ipone': 'iphone',
  'ifone': 'iphone',
  'बाइक': 'bike',
  'bke': 'bike',
  'motorcycle': 'bike',
  'स्कूटर': 'scooter',
  'scooty': 'scooter',
  'लैपटॉप': 'laptop',
  'lptop': 'laptop',
  'pc': 'laptop desktop',
  'टीवी': 'tv',
  'television': 'tv',
  'साइकिल': 'cycle',
  'bicycle': 'cycle',
};

export interface SmartSearchResult {
  items: ListingItem[];
  isCloseMatch: boolean;
}

export function smartSearchItems(
  allItems: ListingItem[],
  query: string,
  market?: MarketType | '',
  filter?: string
): SmartSearchResult {
  let list = allItems.slice();

  if (market) {
    list = list.filter((i) => i.market === market);
  }

  if (filter === 'under20000') {
    list = list.filter((i) => i.price > 0 && i.price <= 20000);
  } else if (filter && filter !== 'all') {
    list = list.filter((i) => i.category.toLowerCase() === filter.toLowerCase());
  }

  if (!query.trim()) {
    return { items: list, isCloseMatch: false };
  }

  let q = query.toLowerCase().trim();
  let maxPrice: number | null = null;
  const priceMatch = q.match(/(?:under|below|less than|<=?)\s*(\d+)/);
  if (priceMatch) {
    maxPrice = parseInt(priceMatch[1], 10);
    q = q.replace(priceMatch[0], '').trim();
  }

  const tokens = q
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => SYNONYMS[t] || t);

  const exact = list.filter((item) => {
    if (maxPrice !== null && (item.price <= 0 || item.price > maxPrice)) return false;
    if (tokens.length === 0) return true;
    const hay = `${item.name} ${item.brand} ${item.category} ${item.market}`.toLowerCase();
    return tokens.every((tok) => tok.split(' ').some((sub) => hay.includes(sub)));
  });

  if (exact.length > 0) {
    return { items: exact, isCloseMatch: false };
  }

  const closeList = allItems.filter((item) => {
    if (maxPrice !== null && item.price > 0 && item.price <= maxPrice + 5000) return true;
    const hay = `${item.name} ${item.brand} ${item.category}`.toLowerCase();
    return tokens.some((tok) =>
      tok.split(' ').some((sub) => sub.length >= 3 && hay.includes(sub.slice(0, 3)))
    );
  });

  return { items: closeList, isCloseMatch: closeList.length > 0 };
}
