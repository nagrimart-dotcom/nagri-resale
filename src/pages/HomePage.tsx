import { FormEvent, memo, useCallback, useMemo, useState } from 'react';
import {
  ArrowRight,
  BadgeCheck,
  Car,
  ChevronRight,
  Handshake,
  MapPin,
  MessageCircle,
  MonitorSmartphone,
  MousePointerClick,
  Search,
  Sparkles,
  Star,
  Wallet,
} from 'lucide-react';
import { useCategories } from '../components/CategoriesContext';
import { useHomepage } from '../components/HomepageContext';
import { ItemCard } from '../components/ItemCard';
import { SafeImage } from '../components/SafeImage';
import { buildWhatsAppUrl } from '../data/seed';
import { t } from '../i18n';
import { HomepageSectionRecord, Language, ListingItem, RouteView } from '../types';
import { resolveSectionProducts } from '../utils/homepageSections';

interface HomePageProps {
  items: ListingItem[];
  savedIds: string[];
  onToggleSave: (id: string) => void;
  navigate: (next: RouteView) => void;
  lang: Language;
}

const POPULAR_QUERIES = ['car', 'iphone', 'laptop under 20000', 'bike'];
const INITIAL_EXPLORE_COUNT = 12;

export const HomePage = memo(function HomePage({
  items,
  savedIds,
  onToggleSave,
  navigate,
  lang,
}: HomePageProps) {
  const [query, setQuery] = useState('');
  const [exploreLimit, setExploreLimit] = useState(INITIAL_EXPLORE_COUNT);
  const { categories: dynamicCategories } = useCategories();
  const { sections } = useHomepage();
  const dict = t(lang);

  const countByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < items.length; i++) {
      if (!items[i].sold && items[i].status !== 'sold') {
        const key = items[i].category.trim().toLowerCase();
        map.set(key, (map.get(key) || 0) + 1);
      }
    }
    return map;
  }, [items]);

  const { elecCount, vehCount, availableItems } = useMemo(() => {
    let e = 0;
    let v = 0;
    const avail: ListingItem[] = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.sold && it.status !== 'sold') {
        avail.push(it);
        if (it.market === 'electronics') e++;
        else if (it.market === 'vehicles') v++;
      }
    }
    return { elecCount: e, vehCount: v, availableItems: avail };
  }, [items]);

  const renderedSections = useMemo<
    Array<{ section: HomepageSectionRecord; products: ListingItem[] }>
  >(() => {
    const out: Array<{ section: HomepageSectionRecord; products: ListingItem[] }> = [];
    const featuredIdsUsed = new Set<string>();

    for (const section of sections) {
      if (!section.isActive) continue;

      if (section.sectionType === 'featured') {
        const resolved = resolveSectionProducts(section, items, {
          useFallbackWhenEmpty: true,
          fallbackMax: 8,
        });
        for (const p of resolved.products) featuredIdsUsed.add(p.id);
        if (resolved.products.length > 0) {
          out.push({ section, products: resolved.products });
        }
        continue;
      }

      if (section.sectionType === 'top_picks') {
        const resolved = resolveSectionProducts(section, items, {
          useFallbackWhenEmpty: true,
          fallbackMax: 6,
          excludeIdsForFallback: featuredIdsUsed,
        });
        if (resolved.products.length > 0) {
          out.push({ section, products: resolved.products });
        }
        continue;
      }

      const resolved = resolveSectionProducts(section, items);
      if (resolved.products.length > 0) {
        out.push({ section, products: resolved.products });
      }
    }
    return out;
  }, [sections, items]);

  const shownExploreItems = useMemo(
    () => availableItems.slice(0, exploreLimit),
    [availableItems, exploreLimit]
  );

  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

  const handleOpenItem = useCallback(
    (id: string) => navigate({ page: 'item', id }),
    [navigate]
  );

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    navigate({ page: 'search', q: query.trim() });
  };

  return (
    <main className="flex-1">
      {/* Hero Section with Layered Speed-Line Motif */}
      <section className="relative overflow-hidden bg-brand-navy dark:bg-dark-surface text-pure-white py-5 sm:py-7 md:py-9">
        <div
          aria-hidden="true"
          className="absolute -right-12 top-4 w-52 sm:w-64 h-2 bg-brand-orange/30 -skew-x-12 pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute -right-6 top-10 w-36 sm:w-48 h-1.5 bg-brand-orange/50 -skew-x-12 pointer-events-none"
        />

        <div className="nr-container nr-safe-x relative z-10 flex flex-col gap-3.5 sm:gap-4">
          <div className="max-w-2xl flex flex-col gap-2">
            <span className="inline-flex items-center self-start px-3 py-1 rounded-full bg-brand-orange text-on-brand-orange text-[12px] sm:text-[13px] font-semibold">
              {dict.heroTagline}
            </span>
            <h1 className="font-headline nr-hero-title font-extrabold text-pure-white text-balance">
              {dict.heroTitle}
            </h1>
            <p className="text-[14px] sm:text-[16px] leading-[22px] sm:leading-[24px] text-light-blue max-w-xl">
              {dict.heroSub}
            </p>
          </div>

          {/* Big Smart Search Box */}
          <form onSubmit={handleSearch} className="w-full max-w-2xl flex flex-col sm:flex-row gap-2">
            <label htmlFor="hero-search-input" className="sr-only">
              Search items
            </label>
            <div className="relative flex-1 flex items-center min-w-0">
              <Search
                className="w-5 h-5 sm:w-[22px] sm:h-[22px] absolute left-3.5 sm:left-4 text-light-on-surface-variant pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="hero-search-input"
                type="search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={dict.searchPlaceholder}
                className="w-full min-h-[48px] sm:min-h-[52px] pl-11 sm:pl-12 pr-3.5 sm:pr-4 rounded-[10px] bg-pure-white text-dark-navy placeholder:text-light-on-surface-variant border-0 text-[16px] focus:outline-none focus:ring-2 focus:ring-brand-orange"
              />
            </div>
            <button
              type="submit"
              className="min-h-[48px] sm:min-h-[52px] px-5 sm:px-6 rounded-[10px] bg-brand-orange text-on-brand-orange text-[15px] font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 nr-btn-press cursor-pointer shrink-0"
            >
              <span>{dict.searchBtn}</span>
              <ArrowRight className="w-5 h-5" />
            </button>
          </form>

          {/* Quick Search Chips */}
          <div className="flex items-center gap-2 overflow-x-auto nr-no-scrollbar sm:flex-wrap pb-0.5">
            <span className="text-[12px] font-semibold text-light-blue shrink-0">
              {dict.popularLabel}
            </span>
            {POPULAR_QUERIES.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => navigate({ page: 'search', q: chip })}
                className="min-h-[38px] sm:min-h-10 px-3.5 sm:px-4 rounded-full bg-dark-navy/60 border border-light-blue/30 text-pure-white text-[13px] font-semibold inline-flex items-center hover:bg-brand-orange hover:text-on-brand-orange hover:border-brand-orange nr-btn-press cursor-pointer whitespace-nowrap shrink-0"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Three Trust Points */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 pt-1">
            <div className="flex items-center gap-2.5 sm:gap-3 p-3 rounded-[12px] bg-dark-navy/50 border border-light-blue/20 min-w-0">
              <MapPin className="w-5 h-5 sm:w-6 sm:h-6 text-brand-orange shrink-0" />
              <span className="text-[13px] font-semibold text-pure-white min-w-0 break-words">
                {dict.trust1}
              </span>
            </div>
            <div className="flex items-center gap-2.5 sm:gap-3 p-3 rounded-[12px] bg-dark-navy/50 border border-light-blue/20 min-w-0">
              <BadgeCheck className="w-5 h-5 sm:w-6 sm:h-6 text-brand-orange shrink-0" />
              <span className="text-[13px] font-semibold text-pure-white min-w-0 break-words">
                {dict.trust2}
              </span>
            </div>
            <div className="flex items-center gap-2.5 sm:gap-3 p-3 rounded-[12px] bg-dark-navy/50 border border-light-blue/20 min-w-0">
              <Handshake className="w-5 h-5 sm:w-6 sm:h-6 text-brand-orange shrink-0" />
              <span className="text-[13px] font-semibold text-pure-white min-w-0 break-words">
                {dict.trust3}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Two Large Market Cards */}
      <section className="nr-container nr-safe-x py-6 sm:py-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
          <button
            type="button"
            onClick={() => navigate({ page: 'market', market: 'electronics' })}
            className="group relative overflow-hidden rounded-[16px] bg-brand-navy text-pure-white p-5 sm:p-6 shadow-sm nr-card-interactive flex items-center justify-between gap-3 sm:gap-4 text-left cursor-pointer min-w-0"
          >
            <div className="flex flex-col gap-1.5 sm:gap-2 min-w-0">
              <span className="inline-flex self-start px-2.5 py-0.5 sm:py-1 rounded-full bg-light-blue text-dark-navy text-[12px] font-semibold tabular-nums">
                {elecCount} {dict.items}
              </span>
              <h2 className="font-headline nr-section-title font-bold text-pure-white break-words">
                {dict.marketElecTitle}
              </h2>
              <p className="text-[13px] sm:text-[14px] leading-[20px] text-light-blue break-words">
                {dict.marketElecSub}
              </p>
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-orange pt-1">
                <span>{dict.exploreMarket}</span>
                <ArrowRight className="w-[18px] h-[18px] transition-transform duration-150 group-hover:translate-x-0.5" />
              </span>
            </div>
            <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-[14px] sm:rounded-[20px] bg-pure-white/15 flex items-center justify-center shrink-0">
              <MonitorSmartphone className="w-7 h-7 sm:w-9 sm:h-9 text-pure-white" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate({ page: 'market', market: 'vehicles' })}
            className="group relative overflow-hidden rounded-[16px] bg-brand-orange text-on-brand-orange p-5 sm:p-6 shadow-sm nr-card-interactive flex items-center justify-between gap-3 sm:gap-4 text-left cursor-pointer min-w-0"
          >
            <div className="flex flex-col gap-1.5 sm:gap-2 min-w-0">
              <span className="inline-flex self-start px-2.5 py-0.5 sm:py-1 rounded-full bg-dark-navy text-pure-white text-[12px] font-semibold tabular-nums">
                {vehCount} {dict.items}
              </span>
              <h2 className="font-headline nr-section-title font-bold text-dark-navy break-words">
                {dict.marketVehTitle}
              </h2>
              <p className="text-[13px] sm:text-[14px] leading-[20px] text-dark-navy/90 break-words">
                {dict.marketVehSub}
              </p>
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-dark-navy pt-1">
                <span>{dict.exploreVehicles}</span>
                <ArrowRight className="w-[18px] h-[18px] transition-transform duration-150 group-hover:translate-x-0.5" />
              </span>
            </div>
            <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-[14px] sm:rounded-[20px] bg-dark-navy/15 flex items-center justify-center shrink-0">
              <Car className="w-7 h-7 sm:w-9 sm:h-9 text-dark-navy" />
            </div>
          </button>
        </div>
      </section>

      {/* Dynamic Firebase Categories */}
      {dynamicCategories.length > 0 && (
        <section className="nr-container nr-safe-x pb-6 sm:pb-8">
          <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4">
            <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface min-w-0 break-words">
              {dict.browseByCategory}
            </h2>
          </div>
          <div className="grid grid-cols-2 min-[480px]:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3.5 items-stretch">
            {dynamicCategories.map((cat) => {
              const count = countByCategory.get(cat.name.trim().toLowerCase()) || 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => navigate({ page: 'search', category: cat.name })}
                  className="rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col items-center text-center gap-2 nr-card-interactive cursor-pointer min-w-0 h-full justify-between"
                >
                  <div className="flex flex-col items-center gap-2 w-full min-w-0">
                    <div className="w-full aspect-square max-h-24 rounded-[12px] bg-pure-white border border-light-outline-variant/60 flex items-center justify-center overflow-hidden p-1.5">
                      <SafeImage
                        src={cat.image_url}
                        alt={cat.name}
                        category={cat.name}
                        compact={true}
                        showRetryButton={false}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <span className="font-title text-[14px] sm:text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface break-words line-clamp-2">
                      {cat.name}
                    </span>
                    {cat.description && (
                      <span className="text-[11px] leading-[15px] text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2 break-words">
                        {cat.description}
                      </span>
                    )}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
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
      )}

      {/* Dynamic Homepage Sections (Featured, Fresh Arrivals, Top Picks, Custom Sections) */}
      {renderedSections.map(({ section, products }, sectionIdx) => {
        const isFeatured = section.sectionType === 'featured';
        const isFresh = section.sectionType === 'fresh_arrivals';
        const title = isFresh ? dict.freshTitle : section.name;

        return (
          <section key={section.id} className="nr-container nr-safe-x pb-6 sm:pb-8">
            <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4">
              <div className="flex items-center gap-2.5 min-w-0">
                {section.imageUrl ? (
                  <div className="w-9 h-9 rounded-[10px] bg-pure-white border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden shrink-0">
                    <SafeImage
                      src={section.imageUrl}
                      alt={title}
                      category="section"
                      compact={true}
                      showRetryButton={false}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : isFeatured ? (
                  <Star className="w-5 h-5 text-brand-orange fill-brand-orange shrink-0" />
                ) : isFresh ? (
                  <Sparkles className="w-5 h-5 text-brand-orange shrink-0" />
                ) : null}
                <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface min-w-0 break-words">
                  {title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigate({ page: 'search' })}
                className="min-h-[36px] text-[13px] font-semibold text-light-primary dark:text-dark-primary inline-flex items-center gap-0.5 hover:underline cursor-pointer whitespace-nowrap shrink-0 nr-btn-press"
              >
                <span>{dict.viewAll}</span>
                <ChevronRight className="w-[18px] h-[18px]" />
              </button>
            </div>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 items-stretch">
              {products.map((item, idx) => (
                <ItemCard
                  key={`${section.id}-${item.id}`}
                  item={item}
                  isSaved={savedSet.has(item.id)}
                  onToggleSave={onToggleSave}
                  onOpenItem={handleOpenItem}
                  lang={lang}
                  priority={sectionIdx === 0 && idx < 2}
                />
              ))}
            </div>
          </section>
        );
      })}

      {/* Explore All Products */}
      {availableItems.length > 0 && (
        <section className="nr-container nr-safe-x pb-6 sm:pb-8">
          <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4">
            <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface min-w-0 break-words">
              {lang === 'hi' ? 'सभी उपलब्ध सामान देखें' : 'Explore All Products'}
            </h2>
            <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">
              {availableItems.length} {dict.available}
            </span>
          </div>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 items-stretch">
            {shownExploreItems.map((item) => (
              <ItemCard
                key={`explore-${item.id}`}
                item={item}
                isSaved={savedSet.has(item.id)}
                onToggleSave={onToggleSave}
                onOpenItem={handleOpenItem}
                lang={lang}
              />
            ))}
          </div>
          {availableItems.length > exploreLimit && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={() => setExploreLimit((prev) => prev + 12)}
                className="min-h-[44px] px-6 rounded-[10px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container nr-btn-press cursor-pointer"
              >
                {lang === 'hi'
                  ? `और सामान देखें (${availableItems.length - exploreLimit} बाकी)`
                  : `Show more products (${availableItems.length - exploreLimit} more)`}
              </button>
            </div>
          )}
        </section>
      )}

      {/* 3-Step How It Works */}
      <section className="nr-cv-auto bg-light-surface-container dark:bg-dark-surface-container-low py-6 sm:py-8 border-y border-light-outline-variant dark:border-dark-outline-variant">
        <div className="nr-container nr-safe-x">
          <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface mb-4">
            {dict.howTitle}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 sm:gap-4">
            <div className="rounded-[16px] bg-light-surface dark:bg-dark-surface p-5 sm:p-6 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 min-w-0">
              <div className="w-11 h-11 rounded-full bg-brand-navy text-pure-white inline-flex items-center justify-center shrink-0">
                <MousePointerClick className="w-[22px] h-[22px]" />
              </div>
              <h3 className="font-headline text-[17px] sm:text-[18px] leading-[24px] font-bold text-light-on-surface dark:text-dark-on-surface">
                {dict.step1Title}
              </h3>
              <p className="text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {dict.step1Desc}
              </p>
            </div>

            <div className="rounded-[16px] bg-light-surface dark:bg-dark-surface p-5 sm:p-6 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 min-w-0">
              <div className="w-11 h-11 rounded-full bg-whatsapp text-on-whatsapp inline-flex items-center justify-center shrink-0">
                <MessageCircle className="w-[22px] h-[22px]" />
              </div>
              <h3 className="font-headline text-[17px] sm:text-[18px] leading-[24px] font-bold text-light-on-surface dark:text-dark-on-surface">
                {dict.step2Title}
              </h3>
              <p className="text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {dict.step2Desc}
              </p>
            </div>

            <div className="rounded-[16px] bg-light-surface dark:bg-dark-surface p-5 sm:p-6 border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 min-w-0">
              <div className="w-11 h-11 rounded-full bg-brand-orange text-on-brand-orange inline-flex items-center justify-center shrink-0">
                <Wallet className="w-[22px] h-[22px]" />
              </div>
              <h3 className="font-headline text-[17px] sm:text-[18px] leading-[24px] font-bold text-light-on-surface dark:text-dark-on-surface">
                {dict.step3Title}
              </h3>
              <p className="text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {dict.step3Desc}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Want to sell something? WhatsApp Banner */}
      <section className="nr-cv-auto nr-container nr-safe-x py-6 sm:py-8">
        <div className="rounded-[20px] bg-brand-navy dark:bg-dark-surface-container p-5 sm:p-6 md:p-8 text-pure-white flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-brand-orange/40">
          <div className="flex flex-col gap-1 max-w-xl min-w-0">
            <h2 className="font-headline nr-section-title font-bold text-pure-white break-words">
              {dict.sellTitle}
            </h2>
            <p className="text-[14px] leading-[20px] text-light-blue">{dict.sellDesc}</p>
          </div>
          <a
            href={buildWhatsAppUrl('Hi Nagri Resale, I want to sell an item in Nagri.')}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-[10px] bg-whatsapp text-on-whatsapp text-[15px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 nr-btn-press shrink-0"
          >
            <MessageCircle className="w-5 h-5 shrink-0" />
            <span>{dict.sellCta}</span>
          </a>
        </div>
      </section>
    </main>
  );
});
