import { FormEvent, memo, useCallback, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bike,
  Car,
  ChevronRight,
  Laptop,
  Monitor,
  Search,
  Smartphone,
  Tablet,
  Tv,
} from 'lucide-react';
import { useCategories } from '../components/CategoriesContext';
import { ItemCard } from '../components/ItemCard';
import { CATEGORIES } from '../data/seed';
import { t } from '../i18n';
import { Language, ListingItem, MarketType, PartnerShop, RouteView } from '../types';

interface MarketPageProps {
  market: MarketType;
  items: ListingItem[];
  shops: PartnerShop[];
  savedIds: string[];
  onToggleSave: (id: string) => void;
  navigate: (next: RouteView) => void;
  lang: Language;
}

function CategoryIcon({ iconKey }: { iconKey: string }) {
  const cls = 'w-6 h-6';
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
    case 'bike':
    case 'scooter':
    case 'cycle':
      return <Bike className={cls} />;
    case 'car':
      return <Car className={cls} />;
    default:
      return <Smartphone className={cls} />;
  }
}

export const MarketPage = memo(function MarketPage({
  market,
  items,
  shops,
  savedIds,
  onToggleSave,
  navigate,
  lang,
}: MarketPageProps) {
  const [query, setQuery] = useState('');
  const { categories: dynamicCategories } = useCategories();
  const dict = t(lang);
  const isVeh = market === 'vehicles';

  const marketItems = useMemo(() => items.filter((i) => i.market === market), [items, market]);
  const marketShops = useMemo(() => shops.filter((s) => s.market === market), [shops, market]);
  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);
  const cats = CATEGORIES[market];

  const extraDynamicCats = useMemo(() => {
    const existing = new Set([
      ...CATEGORIES.electronics.map((c) => c.name.toLowerCase()),
      ...CATEGORIES.vehicles.map((c) => c.name.toLowerCase()),
    ]);
    return dynamicCategories.filter((c) => !existing.has(c.name.trim().toLowerCase()));
  }, [dynamicCategories]);

  const handleOpenItem = useCallback(
    (id: string) => navigate({ page: 'item', id }),
    [navigate]
  );

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    navigate({ page: 'search', market, q: query.trim() });
  };

  return (
    <main className="flex-1">
      {/* Colored Market Banner */}
      <section
        className={`py-5 sm:py-7 md:py-8 transition-colors duration-200 ${
          isVeh ? 'bg-brand-orange text-dark-navy' : 'bg-brand-navy text-pure-white'
        }`}
      >
        <div className="nr-container nr-safe-x flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[12px] sm:text-[13px] font-semibold tracking-wide opacity-90">
                {dict.marketEyebrow}
              </span>
              <h1 className="font-headline nr-hero-title font-extrabold text-balance">
                {isVeh ? dict.marketVehTitle : dict.marketElecTitle}
              </h1>
              <p className="text-[14px] sm:text-[16px] leading-[22px] sm:leading-[24px] opacity-90 max-w-2xl">
                {isVeh ? dict.vehBannerDesc : dict.elecBannerDesc}
              </p>
            </div>
          </div>

          {/* Market-Only Search */}
          <form onSubmit={handleSearch} className="max-w-xl flex flex-col min-[380px]:flex-row gap-2">
            <div className="relative flex-1 flex items-center min-w-0">
              <Search className="w-5 h-5 absolute left-3.5 sm:left-4 text-light-on-surface-variant pointer-events-none" />
              <input
                type="search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  isVeh ? 'Search bikes, Activa, Swift...' : 'Search phones, laptops, TV...'
                }
                className="w-full min-h-[48px] pl-11 sm:pl-12 pr-3.5 sm:pr-4 rounded-[10px] bg-pure-white text-dark-navy placeholder:text-light-on-surface-variant border-0 text-[16px] focus:outline-none focus:ring-2 focus:ring-dark-navy"
              />
            </div>
            <button
              type="submit"
              className="min-h-[48px] px-6 rounded-[10px] bg-dark-navy text-pure-white text-[15px] font-semibold hover:opacity-95 nr-btn-press cursor-pointer shrink-0"
            >
              {dict.find}
            </button>
          </form>
        </div>
      </section>

      {/* Category Tiles */}
      <section className="nr-container nr-safe-x py-6 sm:py-8">
        <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface mb-4">
          {dict.browseByCategory}
        </h2>
        <div
          className={`grid grid-cols-2 min-[520px]:grid-cols-3 ${
            cats.length === 5 ? 'md:grid-cols-5' : 'md:grid-cols-4'
          } gap-2.5 sm:gap-3`}
        >
          {cats.map((c) => {
            const count = marketItems.filter((i) => i.category === c.name && !i.sold).length;
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => navigate({ page: 'search', market, category: c.name })}
                className="rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-3.5 sm:p-4 flex flex-col items-center text-center gap-2 nr-card-interactive cursor-pointer min-w-0 h-full justify-between"
              >
                <div className="flex flex-col items-center gap-2 min-w-0">
                  <div
                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full inline-flex items-center justify-center shrink-0 ${
                      isVeh
                        ? 'bg-brand-orange/20 text-brand-navy dark:text-brand-orange'
                        : 'bg-light-blue text-brand-navy'
                    }`}
                  >
                    <CategoryIcon iconKey={c.iconKey} />
                  </div>
                  <span className="font-title text-[15px] sm:text-[16px] font-semibold text-light-on-surface dark:text-dark-on-surface break-words">
                    {c.name}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] sm:text-[12px] font-semibold whitespace-nowrap ${
                    count > 0
                      ? 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-primary-container dark:text-dark-on-primary-container tabular-nums'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {count > 0 ? `${count} ${dict.available}` : dict.comingSoon}
                </span>
              </button>
            );
          })}

          {extraDynamicCats.map((c) => {
            const count = items.filter(
              (i) => i.category.toLowerCase() === c.name.trim().toLowerCase() && !i.sold
            ).length;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => navigate({ page: 'search', category: c.name })}
                className="rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-3.5 sm:p-4 flex flex-col items-center text-center gap-2 nr-card-interactive cursor-pointer min-w-0 h-full justify-between"
              >
                <div className="flex flex-col items-center gap-2 min-w-0">
                  <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-pure-white border border-light-outline-variant inline-flex items-center justify-center shrink-0 overflow-hidden p-1">
                    <img
                      src={c.image_url}
                      alt={c.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <span className="font-title text-[15px] sm:text-[16px] font-semibold text-light-on-surface dark:text-dark-on-surface break-words">
                    {c.name}
                  </span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] sm:text-[12px] font-semibold whitespace-nowrap ${
                    count > 0
                      ? 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-primary-container dark:text-dark-on-primary-container tabular-nums'
                      : 'bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {count > 0 ? `${count} ${dict.available}` : dict.comingSoon}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Fresh Items in This Market */}
      <section className="nr-container nr-safe-x pb-6 sm:pb-8">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface min-w-0 break-words">
            {isVeh ? dict.freshInVeh : dict.freshInElec}
          </h2>
          <button
            type="button"
            onClick={() => navigate({ page: 'search', market })}
            className="min-h-[36px] text-[13px] font-semibold text-light-primary dark:text-dark-primary inline-flex items-center gap-0.5 hover:underline cursor-pointer whitespace-nowrap shrink-0 nr-btn-press"
          >
            <span>{dict.seeAll}</span>
            <ChevronRight className="w-[18px] h-[18px]" />
          </button>
        </div>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 items-stretch">
          {marketItems.map((item, idx) => (
            <ItemCard
              key={item.id}
              item={item}
              isSaved={savedSet.has(item.id)}
              onToggleSave={onToggleSave}
              onOpenItem={handleOpenItem}
              lang={lang}
              showCheckedBadge={false}
              priority={idx < 2}
            />
          ))}
        </div>
      </section>

      {/* Market Partner Shops */}
      <section className="nr-cv-auto nr-container nr-safe-x pb-6 sm:pb-8">
        <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface mb-4">
          {isVeh ? dict.vehShopsTitle : dict.elecShopsTitle}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
          {marketShops.map((shop) => (
            <button
              key={shop.id}
              type="button"
              onClick={() => navigate({ page: 'shops', shopId: shop.id })}
              className="rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-5 sm:p-6 flex items-center justify-between gap-4 nr-card-interactive cursor-pointer text-left min-w-0"
            >
              <div className="flex flex-col gap-1 min-w-0">
                <h3 className="font-headline text-[17px] sm:text-[18px] font-bold text-light-on-surface dark:text-dark-on-surface break-words">
                  {shop.name}
                </h3>
                <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                  {shop.area}
                </p>
                <span className="text-[12px] font-semibold text-light-primary dark:text-dark-primary break-words">
                  {shop.sells}
                </span>
              </div>
              <ArrowRight className="w-5 h-5 sm:w-6 sm:h-6 text-brand-orange shrink-0" />
            </button>
          ))}
        </div>
      </section>
    </main>
  );
});
