import { MarketType, MobileSheetType, RouteView } from '../types';

export interface HistoryEntryState {
  __nr: true;
  idx: number;
  route: RouteView;
  sheet: MobileSheetType;
  scrollY: number;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isValidMarket(value: string | null | undefined): value is MarketType {
  return value === 'electronics' || value === 'vehicles';
}

export function normalizeRoute(route: RouteView): RouteView {
  switch (route.page) {
    case 'home':
      return { page: 'home' };
    case 'market':
      return { page: 'market', market: route.market === 'vehicles' ? 'vehicles' : 'electronics' };
    case 'search': {
      const q = route.q?.trim() || undefined;
      const market = isValidMarket(route.market) ? route.market : undefined;
      const rawCat = route.category?.trim();
      const category = rawCat && rawCat.toLowerCase() !== 'all' ? rawCat : undefined;
      return {
        page: 'search',
        ...(q ? { q } : {}),
        ...(market ? { market } : {}),
        ...(category ? { category } : {}),
      };
    }
    case 'item':
      return { page: 'item', id: route.id.trim() };
    case 'saved':
      return { page: 'saved' };
    case 'shops': {
      const shopId = route.shopId?.trim() || undefined;
      return shopId ? { page: 'shops', shopId } : { page: 'shops' };
    }
    case 'admin':
      return { page: 'admin' };
  }
}

export function routesEqual(a: RouteView, b: RouteView): boolean {
  const na = normalizeRoute(a);
  const nb = normalizeRoute(b);
  if (na.page !== nb.page) return false;
  switch (na.page) {
    case 'home':
    case 'saved':
    case 'admin':
      return true;
    case 'market':
      return nb.page === 'market' && na.market === nb.market;
    case 'search':
      return (
        nb.page === 'search' &&
        (na.q || '') === (nb.q || '') &&
        (na.market || '') === (nb.market || '') &&
        (na.category || '') === (nb.category || '')
      );
    case 'item':
      return nb.page === 'item' && na.id === nb.id;
    case 'shops':
      return nb.page === 'shops' && (na.shopId || '') === (nb.shopId || '');
  }
}

export function routeToUrl(route: RouteView): string {
  const normalized = normalizeRoute(route);
  switch (normalized.page) {
    case 'home':
      return '/';
    case 'market':
      return `/market/${normalized.market}`;
    case 'search': {
      const params = new URLSearchParams();
      if (normalized.q) params.set('q', normalized.q);
      if (normalized.market) params.set('market', normalized.market);
      if (normalized.category) params.set('category', normalized.category);
      const qs = params.toString();
      return qs ? `/search?${qs}` : '/search';
    }
    case 'item':
      return `/item/${encodeURIComponent(normalized.id)}`;
    case 'saved':
      return '/saved';
    case 'shops':
      return normalized.shopId ? `/shops/${encodeURIComponent(normalized.shopId)}` : '/shops';
    case 'admin':
      return '/admin';
  }
}

export function urlToRoute(pathname: string, search: string): RouteView {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';

  if (cleanPath === '/') {
    return { page: 'home' };
  }

  if (cleanPath === '/saved') {
    return { page: 'saved' };
  }

  if (cleanPath === '/admin') {
    return { page: 'admin' };
  }

  if (cleanPath === '/shops') {
    return { page: 'shops' };
  }

  if (cleanPath.startsWith('/shops/')) {
    const shopId = safeDecode(cleanPath.slice('/shops/'.length));
    return shopId ? { page: 'shops', shopId } : { page: 'shops' };
  }

  if (cleanPath.startsWith('/market/')) {
    const market = safeDecode(cleanPath.slice('/market/'.length));
    if (isValidMarket(market)) {
      return { page: 'market', market };
    }
    return { page: 'home' };
  }

  if (cleanPath.startsWith('/item/')) {
    const id = safeDecode(cleanPath.slice('/item/'.length));
    return id ? { page: 'item', id } : { page: 'home' };
  }

  if (cleanPath === '/search') {
    const params = new URLSearchParams(search);
    const q = params.get('q')?.trim() || undefined;
    const marketParam = params.get('market');
    const market = isValidMarket(marketParam) ? marketParam : undefined;
    const rawCat = params.get('category')?.trim();
    const category = rawCat && rawCat.toLowerCase() !== 'all' ? rawCat : undefined;
    return normalizeRoute({
      page: 'search',
      q,
      market,
      category,
    });
  }

  return { page: 'home' };
}

export function isHistoryEntryState(value: unknown): value is HistoryEntryState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<HistoryEntryState>;
  return (
    candidate.__nr === true &&
    typeof candidate.idx === 'number' &&
    Number.isInteger(candidate.idx) &&
    candidate.idx >= 0 &&
    candidate.route !== undefined &&
    typeof candidate.route === 'object' &&
    candidate.route !== null &&
    'page' in candidate.route &&
    (candidate.sheet === null ||
      candidate.sheet === 'categories' ||
      candidate.sheet === 'profile')
  );
}

/**
 * Reads or initializes browser history state for Nagri Resale.
 *
 * When a user lands directly on a deep link (e.g. /item/123) in a fresh tab,
 * we seed Home at idx=0 via replaceState and push the deep link at idx=1 so
 * pressing Android/Browser Back returns safely to Home instead of exiting.
 * On reload (when history.state is already ours and matches the URL), no
 * extra history entry is pushed.
 */
export function initializeHistoryState(): HistoryEntryState {
  const currentUrl = `${window.location.pathname}${window.location.search}`;
  const urlRoute = normalizeRoute(urlToRoute(window.location.pathname, window.location.search));
  const rawState: unknown = window.history.state;

  if (isHistoryEntryState(rawState)) {
    const normalizedStateRoute = normalizeRoute(rawState.route);
    if (routesEqual(normalizedStateRoute, urlRoute)) {
      return {
        __nr: true,
        idx: rawState.idx,
        route: normalizedStateRoute,
        sheet: rawState.sheet,
        scrollY: typeof rawState.scrollY === 'number' ? rawState.scrollY : 0,
      };
    }

    // URL changed externally (e.g. typed in address bar) — replace state to stay in sync.
    const synced: HistoryEntryState = {
      __nr: true,
      idx: rawState.idx,
      route: urlRoute,
      sheet: null,
      scrollY: 0,
    };
    window.history.replaceState(synced, '', routeToUrl(urlRoute));
    return synced;
  }

  // Fresh entry on Home (or unknown path normalized to Home)
  if (urlRoute.page === 'home') {
    const homeEntry: HistoryEntryState = {
      __nr: true,
      idx: 0,
      route: { page: 'home' },
      sheet: null,
      scrollY: 0,
    };
    if (currentUrl !== '/') {
      window.history.replaceState(homeEntry, '', '/');
    } else {
      window.history.replaceState(homeEntry, '', currentUrl);
    }
    return homeEntry;
  }

  // Fresh entry on a deep link: place Home underneath so Back stays inside the app.
  const homeBase: HistoryEntryState = {
    __nr: true,
    idx: 0,
    route: { page: 'home' },
    sheet: null,
    scrollY: 0,
  };
  const deepEntry: HistoryEntryState = {
    __nr: true,
    idx: 1,
    route: urlRoute,
    sheet: null,
    scrollY: 0,
  };
  window.history.replaceState(homeBase, '', '/');
  window.history.pushState(deepEntry, '', routeToUrl(urlRoute));
  return deepEntry;
}

export function getDocumentTitle(route: RouteView, itemName?: string, shopName?: string): string {
  const base = 'Nagri Resale';
  switch (route.page) {
    case 'home':
      return `${base} — Buy, Sell, Resale`;
    case 'market':
      return route.market === 'vehicles'
        ? `Vehicles Market — ${base}`
        : `Electronics Market — ${base}`;
    case 'search':
      if (route.q) return `Search "${route.q}" — ${base}`;
      if (route.category) return `${route.category} — ${base}`;
      return `Search — ${base}`;
    case 'item':
      return itemName ? `${itemName} — ${base}` : `Item Details — ${base}`;
    case 'saved':
      return `Saved Items — ${base}`;
    case 'shops':
      return shopName ? `${shopName} — ${base}` : `Partner Shops — ${base}`;
    case 'admin':
      return `Admin Panel — ${base}`;
  }
}
