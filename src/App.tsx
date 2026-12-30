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
import { Language, ListingItem, MobileSheetType, NavigateOptions, PartnerShop, RouteView } from './types';
import {
  getDocumentTitle,
  HistoryEntryState,
  initializeHistoryState,
  isHistoryEntryState,
  normalizeRoute,
  routesEqual,
  routeToUrl,
  urlToRoute,
} from './utils/router';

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
    if (!Array.isArray(stored) || stored.length === 0) return DEFAULT_ITEMS;
    const defaultById = new Map(DEFAULT_ITEMS.map((item) => [item.id, item]));
    const hydrated = stored.map((item) => {
      const fallback = defaultById.get(item.id);
      if (fallback && item.photo?.startsWith('https://lh3.googleusercontent.com/aida/')) {
        return {
          ...item,
          photo: fallback.photo,
          photos: item.photos && item.photos.length > 0 ? item.photos : fallback.photos,
        };
      }
      if (item.id === 'maruti-ciaz-delta-2017') {
        const hasLegacyHeavyPhotos =
          item.photo?.includes('/assets/aistudio/10003555') ||
          item.photos?.some((p) => p.includes('/assets/aistudio/10003555'));
        const needsFuelUpdate = item.specs?.fuel === 'Ask on WhatsApp';
        if (hasLegacyHeavyPhotos || needsFuelUpdate) {
          return {
            ...item,
            photo: hasLegacyHeavyPhotos && fallback ? fallback.photo : item.photo,
            photos: hasLegacyHeavyPhotos && fallback ? fallback.photos : item.photos,
            specs: needsFuelUpdate
              ? {
                  ...item.specs,
                  fuel: 'Diesel',
                }
              : item.specs,
          };
        }
      }
      return item;
    });
    const ciazId = 'maruti-ciaz-delta-2017';
    const ciazSeed = defaultById.get(ciazId);
    const alreadySeeded = safeRead<boolean>('nr_seed_ciaz_2017', false);
    if (ciazSeed && !alreadySeeded && !hydrated.some((item) => item.id === ciazId)) {
      return [ciazSeed, ...hydrated];
    }
    return hydrated;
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

  const [navState, setNavState] = useState<HistoryEntryState>(() => initializeHistoryState());
  const route = navState.route;
  const openSheet = navState.sheet;
  const navStateRef = useRef<HistoryEntryState>(navState);
  const pendingBackRef = useRef<boolean>(false);
  const pendingBackTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    navStateRef.current = navState;
  }, [navState]);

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
    safeWrite('nr_seed_ciaz_2017', true);
  }, []);

  // Manage manual scroll restoration and single global popstate listener
  useEffect(() => {
    const prevScrollRestoration =
      'scrollRestoration' in window.history ? window.history.scrollRestoration : undefined;
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    const onPopState = (event: PopStateEvent) => {
      pendingBackRef.current = false;
      if (pendingBackTimerRef.current !== null) {
        window.clearTimeout(pendingBackTimerRef.current);
        pendingBackTimerRef.current = null;
      }

      const rawState: unknown = event.state;
      const prevRoute = navStateRef.current.route;

      if (isHistoryEntryState(rawState)) {
        const nextEntry: HistoryEntryState = {
          __nr: true,
          idx: rawState.idx,
          route: normalizeRoute(rawState.route),
          sheet: rawState.sheet,
          scrollY: typeof rawState.scrollY === 'number' ? rawState.scrollY : 0,
        };
        const routeChanged = !routesEqual(prevRoute, nextEntry.route);
        navStateRef.current = nextEntry;
        setNavState(nextEntry);

        if (routeChanged) {
          requestAnimationFrame(() => {
            window.scrollTo({ top: nextEntry.scrollY, behavior: 'auto' });
          });
        }
        return;
      }

      // External or untagged history entry: derive route safely from URL
      const fallbackRoute = normalizeRoute(
        urlToRoute(window.location.pathname, window.location.search)
      );
      const fallbackEntry: HistoryEntryState = {
        __nr: true,
        idx: 0,
        route: fallbackRoute,
        sheet: null,
        scrollY: 0,
      };
      const routeChanged = !routesEqual(prevRoute, fallbackRoute);
      window.history.replaceState(fallbackEntry, '', routeToUrl(fallbackRoute));
      navStateRef.current = fallbackEntry;
      setNavState(fallbackEntry);

      if (routeChanged) {
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: 'auto' });
        });
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (pendingBackTimerRef.current !== null) {
        window.clearTimeout(pendingBackTimerRef.current);
        pendingBackTimerRef.current = null;
      }
      if (prevScrollRestoration !== undefined && 'scrollRestoration' in window.history) {
        window.history.scrollRestoration = prevScrollRestoration;
      }
    };
  }, []);

  const triggerHistoryBack = useCallback(() => {
    if (pendingBackRef.current) return;
    pendingBackRef.current = true;
    if (pendingBackTimerRef.current !== null) {
      window.clearTimeout(pendingBackTimerRef.current);
    }
    pendingBackTimerRef.current = window.setTimeout(() => {
      pendingBackRef.current = false;
      pendingBackTimerRef.current = null;
    }, 300);
    window.history.back();
  }, []);

  const closeSheet = useCallback(() => {
    const current = navStateRef.current;
    if (current.sheet === null) return;

    if (current.idx > 0) {
      triggerHistoryBack();
      return;
    }

    const closed: HistoryEntryState = {
      __nr: true,
      idx: 0,
      route: current.route,
      sheet: null,
      scrollY: window.scrollY,
    };
    window.history.replaceState(closed, '', routeToUrl(current.route));
    navStateRef.current = closed;
    setNavState(closed);
  }, [triggerHistoryBack]);

  const handleOpenSheet = useCallback(
    (sheet: Exclude<MobileSheetType, null>) => {
      const current = navStateRef.current;
      if (current.sheet === sheet) {
        closeSheet();
        return;
      }

      if (current.sheet !== null) {
        // Switching between Categories and Profile sheets replaces the popup entry
        // so one Back press closes the popup cleanly.
        const switched: HistoryEntryState = {
          __nr: true,
          idx: current.idx,
          route: current.route,
          sheet,
          scrollY: current.scrollY,
        };
        window.history.replaceState(switched, '', routeToUrl(current.route));
        navStateRef.current = switched;
        setNavState(switched);
        return;
      }

      const savedScroll = window.scrollY;
      window.history.replaceState(
        { ...current, scrollY: savedScroll },
        '',
        routeToUrl(current.route)
      );

      const nextEntry: HistoryEntryState = {
        __nr: true,
        idx: current.idx + 1,
        route: current.route,
        sheet,
        scrollY: savedScroll,
      };
      window.history.pushState(nextEntry, '', routeToUrl(current.route));
      navStateRef.current = nextEntry;
      setNavState(nextEntry);
    },
    [closeSheet]
  );

  const navigate = useCallback(
    (nextRaw: RouteView, options?: NavigateOptions) => {
      const next = normalizeRoute(nextRaw);
      const current = navStateRef.current;
      const sameRoute = routesEqual(current.route, next);

      // Navigating while a bottom sheet is open:
      // - Same route: pop the sheet entry and scroll smoothly to top.
      // - Different route: replace the sheet entry so Back returns to the underlying
      //   page instead of reopening the closed sheet.
      if (current.sheet !== null) {
        if (sameRoute) {
          closeSheet();
          if (!options?.replace) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
          return;
        }
        const replaced: HistoryEntryState = {
          __nr: true,
          idx: current.idx,
          route: next,
          sheet: null,
          scrollY: 0,
        };
        window.history.replaceState(replaced, '', routeToUrl(next));
        navStateRef.current = replaced;
        setNavState(replaced);
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      // Same route with no open sheet: never push duplicate entries
      if (sameRoute) {
        if (!options?.replace) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      if (options?.replace) {
        const replaced: HistoryEntryState = {
          __nr: true,
          idx: current.idx,
          route: next,
          sheet: null,
          scrollY: window.scrollY,
        };
        window.history.replaceState(replaced, '', routeToUrl(next));
        navStateRef.current = replaced;
        setNavState(replaced);
        return;
      }

      // Save current scroll position before pushing the next page
      window.history.replaceState(
        { ...current, scrollY: window.scrollY },
        '',
        routeToUrl(current.route)
      );

      const nextEntry: HistoryEntryState = {
        __nr: true,
        idx: current.idx + 1,
        route: next,
        sheet: null,
        scrollY: 0,
      };
      window.history.pushState(nextEntry, '', routeToUrl(next));
      navStateRef.current = nextEntry;
      setNavState(nextEntry);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [closeSheet]
  );

  const goBack = useCallback(() => {
    const current = navStateRef.current;
    // Priority 1: close open modal/sheet first
    if (current.sheet !== null) {
      closeSheet();
      return;
    }
    // Priority 2: navigate back through internal browser history
    if (current.idx > 0) {
      triggerHistoryBack();
      return;
    }
    // Fallback when on a root entry with no prior internal history
    if (current.route.page !== 'home') {
      navigate({ page: 'home' }, { replace: true });
    }
  }, [closeSheet, navigate, triggerHistoryBack]);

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

  const handleUpdateItemImages = useCallback((id: string, photos: string[]) => {
    const cleanPhotos = photos.filter(Boolean);
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              photo: cleanPhotos[0] || '',
              photos: cleanPhotos.length > 0 ? cleanPhotos : undefined,
            }
          : item
      )
    );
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

  const activeShop = useMemo(
    () =>
      route.page === 'shops' && route.shopId
        ? shops.find((s) => s.id === route.shopId)
        : undefined,
    [route, shops]
  );

  useEffect(() => {
    document.title = getDocumentTitle(route, activeItem?.name, activeShop?.name);
  }, [route, activeItem?.name, activeShop?.name]);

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
            onUpdateItemImages={handleUpdateItemImages}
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
        openSheet={openSheet}
        onOpenSheet={handleOpenSheet}
        onCloseSheet={closeSheet}
        savedCount={savedIds.length}
        isDark={isDark}
        onToggleDark={handleToggleDark}
        lang={lang}
        onToggleLang={handleToggleLang}
      />
    </div>
  );
}
