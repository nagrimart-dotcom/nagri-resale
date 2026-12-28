import { memo, useEffect } from 'react';
import {
  Bike,
  Car,
  ChevronRight,
  Globe,
  Heart,
  Home,
  Laptop,
  LayoutGrid,
  MessageCircle,
  Monitor,
  MonitorSmartphone,
  Moon,
  Plus,
  Shield,
  Smartphone,
  Store,
  Sun,
  Tablet,
  Tv,
  User,
  X,
} from 'lucide-react';
import { buildWhatsAppUrl, CATEGORIES } from '../data/seed';
import { Language, MobileSheetType, RouteView } from '../types';
import { AccountPanel } from './AccountPanel';
import { useCategories } from './CategoriesContext';

interface MobileBottomNavProps {
  route: RouteView;
  navigate: (next: RouteView) => void;
  openSheet: MobileSheetType;
  onOpenSheet: (sheet: Exclude<MobileSheetType, null>) => void;
  onCloseSheet: () => void;
  savedCount: number;
  isDark: boolean;
  onToggleDark: () => void;
  lang: Language;
  onToggleLang: () => void;
}

function SmallCatIcon({ iconKey }: { iconKey: string }) {
  const cls = 'w-4 h-4 shrink-0';
  switch (iconKey) {
    case 'smartphone':
      return <Smartphone className={cls} />;
    case 'laptop':
      return <Laptop className={cls} />;
    case 'desktop':
      return <Monitor className={cls} />;
    case 'tv':
      return <Tv className={cls} />;
    case 'tablet':
      return <Tablet className={cls} />;
    case 'car':
      return <Car className={cls} />;
    default:
      return <Bike className={cls} />;
  }
}

export const MobileBottomNav = memo(function MobileBottomNav({
  route,
  navigate,
  openSheet,
  onOpenSheet,
  onCloseSheet,
  savedCount,
  isDark,
  onToggleDark,
  lang,
  onToggleLang,
}: MobileBottomNavProps) {
  const isHi = lang === 'hi';
  const { categories: dynamicCategories } = useCategories();
  const labels = {
    home: isHi ? 'होम' : 'Home',
    categories: isHi ? 'श्रेणी' : 'Categories',
    sell: isHi ? 'बेचें' : 'Sell',
    favorites: isHi ? 'पसंद' : 'Favorites',
    profile: isHi ? 'प्रोफ़ाइल' : 'Profile',
  };

  // Close sheet on Escape key
  useEffect(() => {
    if (!openSheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseSheet();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openSheet, onCloseSheet]);

  const activeTab: 'home' | 'categories' | 'favorites' | 'profile' | null =
    openSheet === 'categories'
      ? 'categories'
      : openSheet === 'profile'
      ? 'profile'
      : route.page === 'home'
      ? 'home'
      : route.page === 'market' || route.page === 'search'
      ? 'categories'
      : route.page === 'saved'
      ? 'favorites'
      : route.page === 'shops'
      ? 'profile'
      : null;

  const goSafe = (next: RouteView) => {
    navigate(next);
  };

  const sellUrl = buildWhatsAppUrl('Hi Nagri Resale, I want to sell an item in Nagri.');

  return (
    <div className="md:hidden">
      {/* Slide-up Backdrop & Contextual Sheet */}
      {openSheet && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={openSheet === 'categories' ? 'Browse Categories' : 'Account and Settings'}
        >
          <button
            type="button"
            aria-label="Close menu"
            onClick={onCloseSheet}
            className="absolute inset-0 bg-dark-navy/45 backdrop-blur-[2px] nr-backdrop-in cursor-pointer"
          />

          <div className="relative z-10 mx-2.5 mb-[calc(4.75rem+env(safe-area-inset-bottom))] rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant shadow-xl p-4 nr-sheet-up max-h-[68dvh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
              <h2 className="font-headline text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface">
                {openSheet === 'categories'
                  ? isHi
                    ? 'कैटेगरी चुनें'
                    : 'Browse Categories'
                  : isHi
                  ? 'प्रोफ़ाइल और सेटिंग्स'
                  : 'Profile & Settings'}
              </h2>
              <button
                type="button"
                onClick={onCloseSheet}
                aria-label="Close"
                className="w-9 h-9 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container inline-flex items-center justify-center text-light-on-surface dark:text-dark-on-surface nr-btn-press cursor-pointer"
              >
                <X className="w-[18px] h-[18px]" />
              </button>
            </div>

            {openSheet === 'categories' ? (
              <div className="flex flex-col gap-3.5">
                {/* Electronics Market */}
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => goSafe({ page: 'market', market: 'electronics' })}
                    className="w-full rounded-[12px] bg-brand-navy text-pure-white px-3.5 py-2.5 flex items-center justify-between gap-2 nr-btn-press cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-[14px] font-semibold">
                      <MonitorSmartphone className="w-[18px] h-[18px]" />
                      {isHi ? 'इलेक्ट्रॉनिक्स मार्केट' : 'Electronics Market'}
                    </span>
                    <ChevronRight className="w-4 h-4 text-brand-orange" />
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    {CATEGORIES.electronics.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() =>
                          goSafe({ page: 'search', market: 'electronics', category: c.name })
                        }
                        className="min-h-[42px] px-3 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center gap-2 text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface nr-btn-press cursor-pointer"
                      >
                        <SmallCatIcon iconKey={c.iconKey} />
                        <span className="truncate">{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Vehicles Market */}
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => goSafe({ page: 'market', market: 'vehicles' })}
                    className="w-full rounded-[12px] bg-brand-orange text-dark-navy px-3.5 py-2.5 flex items-center justify-between gap-2 nr-btn-press cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-[14px] font-semibold">
                      <Car className="w-[18px] h-[18px]" />
                      {isHi ? 'वाहन मार्केट' : 'Vehicles Market'}
                    </span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    {CATEGORIES.vehicles.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() =>
                          goSafe({ page: 'search', market: 'vehicles', category: c.name })
                        }
                        className="min-h-[42px] px-3 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center gap-2 text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface nr-btn-press cursor-pointer"
                      >
                        <SmallCatIcon iconKey={c.iconKey} />
                        <span className="truncate">{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dynamic Supabase Categories */}
                {dynamicCategories.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant px-0.5">
                      {isHi ? 'अन्य श्रेणियाँ' : 'More Categories'}
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {dynamicCategories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => goSafe({ page: 'search', category: cat.name })}
                          className="min-h-[42px] px-2.5 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center gap-2 text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface nr-btn-press cursor-pointer min-w-0"
                        >
                          <img
                            src={cat.image_url}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 rounded-[6px] object-contain bg-pure-white shrink-0"
                          />
                          <span className="truncate">{cat.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <AccountPanel isHi={isHi} />

                <button
                  type="button"
                  onClick={onToggleLang}
                  className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3 text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface nr-btn-press cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Globe className="w-[18px] h-[18px] text-brand-navy dark:text-dark-primary" />
                    <span>{isHi ? 'भाषा' : 'Language'}</span>
                  </span>
                  <span className="text-[13px] text-light-primary dark:text-dark-primary">
                    {isHi ? 'हिंदी → English' : 'English → हिंदी'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onToggleDark}
                  className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3 text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface nr-btn-press cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    {isDark ? (
                      <Sun className="w-[18px] h-[18px] text-brand-orange" />
                    ) : (
                      <Moon className="w-[18px] h-[18px] text-brand-navy" />
                    )}
                    <span>{isHi ? 'थीम' : 'Appearance'}</span>
                  </span>
                  <span className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {isDark ? (isHi ? 'डार्क' : 'Dark') : isHi ? 'लाइट' : 'Light'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => goSafe({ page: 'shops' })}
                  className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3 text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface nr-btn-press cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Store className="w-[18px] h-[18px] text-brand-orange" />
                    <span>{isHi ? 'पार्टनर दुकानें' : 'Partner Shops'}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant" />
                </button>

                <a
                  href={sellUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onCloseSheet}
                  className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3 text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface nr-btn-press"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <MessageCircle className="w-[18px] h-[18px] text-whatsapp dark:text-emerald-400" />
                    <span>{isHi ? 'व्हाट्सएप पर बेचें' : 'Sell on WhatsApp'}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant" />
                </a>

                <button
                  type="button"
                  onClick={() => goSafe({ page: 'admin' })}
                  className="w-full min-h-[48px] px-3.5 rounded-[12px] bg-brand-navy text-pure-white flex items-center justify-between gap-3 text-[14px] font-semibold nr-btn-press cursor-pointer mt-1"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Shield className="w-[18px] h-[18px] text-brand-orange" />
                    <span>{isHi ? 'एडमिन पैनल' : 'Admin Panel'}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-light-blue" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed z-40 bottom-[max(8px,env(safe-area-inset-bottom))] left-[max(10px,env(safe-area-inset-left))] right-[max(10px,env(safe-area-inset-right))] h-[58px] rounded-[20px] bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur-md border border-light-outline-variant/80 dark:border-dark-outline-variant shadow-[0_8px_28px_-6px_rgba(7,21,46,0.22)] px-1 flex items-center justify-between gap-0.5"
      >
        {/* 1. Home */}
        <button
          type="button"
          onClick={() => goSafe({ page: 'home' })}
          aria-current={activeTab === 'home' ? 'page' : undefined}
          className={`flex-1 min-w-0 h-[48px] rounded-[14px] flex flex-col items-center justify-center gap-0.5 nr-btn-press cursor-pointer transition-colors duration-150 ${
            activeTab === 'home'
              ? 'bg-brand-navy/10 dark:bg-dark-primary/15 text-brand-navy dark:text-dark-primary'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          <Home
            className={`w-[19px] h-[19px] shrink-0 ${activeTab === 'home' ? 'nr-tab-pop' : ''}`}
            strokeWidth={activeTab === 'home' ? 2.4 : 2}
          />
          <span className="text-[10px] min-[375px]:text-[11px] leading-none font-semibold truncate max-w-full px-0.5">
            {labels.home}
          </span>
        </button>

        {/* 2. Categories */}
        <button
          type="button"
          onClick={() =>
            openSheet === 'categories' ? onCloseSheet() : onOpenSheet('categories')
          }
          aria-expanded={openSheet === 'categories'}
          className={`flex-1 min-w-0 h-[48px] rounded-[14px] flex flex-col items-center justify-center gap-0.5 nr-btn-press cursor-pointer transition-colors duration-150 ${
            activeTab === 'categories'
              ? 'bg-brand-navy/10 dark:bg-dark-primary/15 text-brand-navy dark:text-dark-primary'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          <LayoutGrid
            className={`w-[19px] h-[19px] shrink-0 ${
              activeTab === 'categories' ? 'nr-tab-pop' : ''
            }`}
            strokeWidth={activeTab === 'categories' ? 2.4 : 2}
          />
          <span className="text-[10px] min-[375px]:text-[11px] leading-none font-semibold truncate max-w-full px-0.5">
            {labels.categories}
          </span>
        </button>

        {/* 3. Sell (Primary Brand Orange Action) */}
        <a
          href={sellUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Sell an item on WhatsApp"
          onClick={onCloseSheet}
          className="flex-1 min-w-0 h-[48px] rounded-[14px] flex flex-col items-center justify-center gap-0.5 nr-btn-press text-dark-navy"
        >
          <span className="w-7 h-7 rounded-full bg-brand-orange text-dark-navy inline-flex items-center justify-center shadow-sm">
            <Plus className="w-[18px] h-[18px]" strokeWidth={2.6} />
          </span>
          <span className="text-[10px] min-[375px]:text-[11px] leading-none font-semibold text-brand-navy dark:text-pure-white truncate max-w-full px-0.5">
            {labels.sell}
          </span>
        </a>

        {/* 4. Favorites */}
        <button
          type="button"
          onClick={() => goSafe({ page: 'saved' })}
          aria-current={activeTab === 'favorites' ? 'page' : undefined}
          className={`relative flex-1 min-w-0 h-[48px] rounded-[14px] flex flex-col items-center justify-center gap-0.5 nr-btn-press cursor-pointer transition-colors duration-150 ${
            activeTab === 'favorites'
              ? 'bg-brand-navy/10 dark:bg-dark-primary/15 text-brand-navy dark:text-dark-primary'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          <span className="relative inline-flex items-center justify-center">
            <Heart
              className={`w-[19px] h-[19px] shrink-0 ${
                activeTab === 'favorites'
                  ? 'fill-brand-orange text-brand-orange nr-tab-pop'
                  : ''
              }`}
              strokeWidth={activeTab === 'favorites' ? 2.4 : 2}
            />
            {savedCount > 0 && activeTab !== 'favorites' && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full bg-brand-orange text-dark-navy text-[9px] font-bold leading-none inline-flex items-center justify-center tabular-nums"
              >
                {savedCount > 9 ? '9+' : savedCount}
              </span>
            )}
          </span>
          <span className="text-[10px] min-[375px]:text-[11px] leading-none font-semibold truncate max-w-full px-0.5">
            {labels.favorites}
          </span>
        </button>

        {/* 5. Profile */}
        <button
          type="button"
          onClick={() =>
            openSheet === 'profile' ? onCloseSheet() : onOpenSheet('profile')
          }
          aria-expanded={openSheet === 'profile'}
          className={`flex-1 min-w-0 h-[48px] rounded-[14px] flex flex-col items-center justify-center gap-0.5 nr-btn-press cursor-pointer transition-colors duration-150 ${
            activeTab === 'profile'
              ? 'bg-brand-navy/10 dark:bg-dark-primary/15 text-brand-navy dark:text-dark-primary'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          <User
            className={`w-[19px] h-[19px] shrink-0 ${activeTab === 'profile' ? 'nr-tab-pop' : ''}`}
            strokeWidth={activeTab === 'profile' ? 2.4 : 2}
          />
          <span className="text-[10px] min-[375px]:text-[11px] leading-none font-semibold truncate max-w-full px-0.5">
            {labels.profile}
          </span>
        </button>
      </nav>
    </div>
  );
});
