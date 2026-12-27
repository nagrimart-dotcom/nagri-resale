import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Footer } from './components/Footer';
import { HeaderNav } from './components/HeaderNav';
import { MobileBottomNav } from './components/MobileBottomNav';
import { DEFAULT_ITEMS, DEFAULT_SAVED_IDS, DEFAULT_SHOPS } from './data/seed';
import { HomePage } from './pages/HomePage';
import { ItemDetailPage } from './pages/ItemDetailPage';
import { MarketPage } from './pages/MarketPage';
import { PartnerShopsPage } from './pages/PartnerShopsPage';
import { SavedItemsPage } from './pages/SavedItemsPage';
import { SearchResultsPage } from './pages/SearchResultsPage';
import { Language, ListingItem, PartnerShop, RouteView } from './types';

// Lazy-load Admin panel so shoppers on low-RAM devices do not parse it upfront
const AdminPage = lazy(() => import('./pages/AdminPage'));

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function RouteFallback() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-light-background dark:bg-dark-background">
      <div
        className="w-8 h-8 rounded-full border-2 border-brand-navy/20 dark:border-light-blue/25 border-t-brand-orange animate-spin"
        role="status"
        aria-label="Loading"
      />
    </div>
  );
}

export default function App() {
  const [items, setItems] = useState<ListingItem[]>(() => {
    const stored = safeRead<ListingItem[] | null>('nr_items', null);
    return Array.isArray(stored) && stored.length > 0 ? stored : DEFAULT_ITEMS;
  });

  const [shops, setShops] = useState<PartnerShop[]>(() => {
    const stored = safeRead<PartnerShop[] | null>('nr_shops', null);
    return Array.isArray(stored) && stored.length > 0 ? stored : DEFAULT_SHOPS;
  });

  const [savedIds, setSavedIds] = useState<string[]>(() => {
    const stored = safeRead<string[] | null>('nr_saved', null);
    return Array.isArray(stored) ? stored : DEFAULT_SAVED_IDS;
  });

  const [isDark, setIsDark] = useState<boolean>(() => safeRead<boolean>('nr_dark', false));
  const [lang, setLang] = useState<Language>(() => {
    const stored = safeRead<string>('nr_lang', 'en');
    return stored === 'hi' ? 'hi' : 'en';
  });

  const [history, setHistory] = useState<RouteView[]>([{ page: 'home' }]);
  const route = history[history.length - 1];
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) return;
    safeWrite('nr_items', items);
  }, [items]);

  useEffect(() => {
    if (!mountedRef.current) return;
    safeWrite('nr_shops', shops);
  }, [shops]);

  useEffect(() => {
    if (!mountedRef.current) return;
    safeWrite('nr_saved', savedIds);
  }, [savedIds]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', isDark ? '#07152E' : '#0B2D6B');
    }
    if (mountedRef.current) {
      safeWrite('nr_dark', isDark);
    }
  }, [isDark]);

  useEffect(() => {
    document.documentElement.lang = lang;
    if (mountedRef.current) {
      safeWrite('nr_lang', lang);
    }
  }, [lang]);

  useEffect(() => {
    mountedRef.current = true;
  }, []);

  const navigate = useCallback((next: RouteView) => {
    setHistory((prev) => [...prev.slice(-20), next]);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const goBack = useCallback(() => {
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : [{ page: 'home' }]));
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleToggleSave = useCallback((id: string) => {
    setSavedIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  }, []);

  const handleToggleDark = useCallback(() => {
    setIsDark((d) => !d);
  }, []);

  const handleToggleLang = useCallback(() => {
    setLang((l) => (l === 'en' ? 'hi' : 'en'));
  }, []);

  const handleAddItem = useCallback((newItem: ListingItem) => {
    setItems((prev) => [newItem, ...prev]);
  }, []);

  const handleToggleSold = useCallback((id: string) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, sold: !item.sold } : item)));
  }, []);

  const handleDeleteItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setSavedIds((prev) => prev.filter((savedId) => savedId !== id));
  }, []);

  const handleAddShop = useCallback((newShop: PartnerShop) => {
    setShops((prev) => [...prev, newShop]);
  }, []);

  const activeItem = useMemo(
    () => (route.page === 'item' ? items.find((i) => i.id === route.id) || items[0] : undefined),
    [route, items]
  );

  const activeItemShop = useMemo(
    () => (activeItem ? shops.find((s) => s.id === activeItem.shopId) : undefined),
    [activeItem, shops]
  );

  const pageKey =
    route.page === 'market'
      ? `market-${route.market}`
      : route.page === 'item'
      ? `item-${route.id}`
      : route.page === 'shops'
      ? `shops-${route.shopId || 'all'}`
      : route.page;

  if (route.page === 'admin') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <div className="nr-page-enter">
          <AdminPage
            items={items}
            shops={shops}
            onAddItem={handleAddItem}
            onToggleSold={handleToggleSold}
            onDeleteItem={handleDeleteItem}
            onAddShop={handleAddShop}
            navigate={navigate}
            isDark={isDark}
            onToggleDark={handleToggleDark}
          />
        </div>
      </Suspense>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col bg-light-background text-light-on-background dark:bg-dark-background dark:text-dark-on-background transition-colors duration-150 overflow-x-clip pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
      <HeaderNav
        route={route}
        navigate={navigate}
        onBack={goBack}
        savedCount={savedIds.length}
        isDark={isDark}
        onToggleDark={handleToggleDark}
        lang={lang}
        onToggleLang={handleToggleLang}
        showBackButton={route.page === 'item'}
        showLangToggle={route.page === 'home' || route.page === 'market'}
        highlightSaved={route.page === 'saved'}
      />

      <div key={pageKey} className="flex-1 flex flex-col nr-page-enter">
        {route.page === 'home' && (
          <HomePage
            items={items}
            shops={shops}
            savedIds={savedIds}
            onToggleSave={handleToggleSave}
            navigate={navigate}
            lang={lang}
          />
        )}

        {route.page === 'market' && (
          <MarketPage
            market={route.market}
            items={items}
            shops={shops}
            savedIds={savedIds}
            onToggleSave={handleToggleSave}
            navigate={navigate}
            lang={lang}
          />
        )}

        {route.page === 'search' && (
          <SearchResultsPage
            items={items}
            savedIds={savedIds}
            onToggleSave={handleToggleSave}
            navigate={navigate}
            lang={lang}
            initialQuery={route.q}
            initialMarket={route.market}
            initialCategory={route.category}
          />
        )}

        {route.page === 'item' && activeItem && (
          <ItemDetailPage
            item={activeItem}
            shop={activeItemShop}
            isSaved={savedIds.includes(activeItem.id)}
            onToggleSave={handleToggleSave}
            navigate={navigate}
            lang={lang}
          />
        )}

        {route.page === 'saved' && (
          <SavedItemsPage
            items={items}
            savedIds={savedIds}
            onToggleSave={handleToggleSave}
            navigate={navigate}
            lang={lang}
          />
        )}

        {route.page === 'shops' && (
          <PartnerShopsPage
            shops={shops}
            items={items}
            activeShopId={route.shopId}
            navigate={navigate}
            lang={lang}
          />
        )}
      </div>

      <Footer
        navigate={navigate}
        lang={lang}
        taglineOverride={
          route.page === 'item'
            ? 'Nagri Resale — Pay only when you meet and check the item.'
            : undefined
        }
        showSavedLink={route.page !== 'item' && route.page !== 'saved' && route.page !== 'shops'}
      />

      <MobileBottomNav
        route={route}
        navigate={navigate}
        savedCount={savedIds.length}
        isDark={isDark}
        onToggleDark={handleToggleDark}
        lang={lang}
        onToggleLang={handleToggleLang}
      />
    </div>
  );
}
