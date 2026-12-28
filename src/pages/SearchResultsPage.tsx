import { FormEvent, memo, useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Info, MessageCircle, Search, SearchX, X } from 'lucide-react';
import { useCategories } from '../components/CategoriesContext';
import { ItemCard } from '../components/ItemCard';
import { buildWhatsAppUrl } from '../data/seed';
import { t } from '../i18n';
import { Language, ListingItem, MarketType, NavigateOptions, RouteView } from '../types';
import { smartSearchItems } from '../utils/search';

interface SearchResultsPageProps {
  items: ListingItem[];
  savedIds: string[];
  onToggleSave: (id: string) => void;
  navigate: (next: RouteView, options?: NavigateOptions) => void;
  lang: Language;
  initialQuery?: string;
  initialMarket?: MarketType | '';
  initialCategory?: string;
}

const FILTER_CHIPS = [
  { key: 'all', label: 'All' },
  { key: 'Phone', label: 'Phones' },
  { key: 'Laptop', label: 'Laptops' },
  { key: 'TV', label: 'TVs' },
  { key: 'Bike', label: 'Bikes' },
  { key: 'Scooter', label: 'Scooters' },
  { key: 'Car', label: 'Cars' },
  { key: 'under20000', label: 'Under ₹20,000' },
];

const PAGE_SIZE = 12;

export const SearchResultsPage = memo(function SearchResultsPage({
  items,
  savedIds,
  onToggleSave,
  navigate,
  lang,
  initialQuery = '',
  initialMarket = '',
  initialCategory = 'all',
}: SearchResultsPageProps) {
  const [inputQuery, setInputQuery] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [activeMarket, setActiveMarket] = useState<MarketType | ''>(initialMarket);
  const [activeFilter, setActiveFilter] = useState(initialCategory || 'all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    setInputQuery(initialQuery);
    setActiveQuery(initialQuery);
    setActiveMarket(initialMarket);
    setActiveFilter(initialCategory || 'all');
    setVisibleCount(PAGE_SIZE);
  }, [initialQuery, initialMarket, initialCategory]);

  const deferredQuery = useDeferredValue(activeQuery);
  const { categories: dynamicCategories } = useCategories();
  const dict = t(lang);

  const filterChips = useMemo(() => {
    const seen = new Set(FILTER_CHIPS.map((c) => c.key.toLowerCase()));
    const dynamicChips: Array<{ key: string; label: string }> = [];
    for (const cat of dynamicCategories) {
      const key = cat.name.trim();
      if (key && !seen.has(key.toLowerCase())) {
        seen.add(key.toLowerCase());
        dynamicChips.push({ key, label: key });
      }
    }
    if (dynamicChips.length === 0) return FILTER_CHIPS;
    // Place dynamic categories right before "Under ₹20,000"
    const underIdx = FILTER_CHIPS.findIndex((c) => c.key === 'under20000');
    if (underIdx === -1) return [...FILTER_CHIPS, ...dynamicChips];
    return [
      ...FILTER_CHIPS.slice(0, underIdx),
      ...dynamicChips,
      ...FILTER_CHIPS.slice(underIdx),
    ];
  }, [dynamicCategories]);

  const { items: matchedItems, isCloseMatch } = useMemo(
    () => smartSearchItems(items, deferredQuery, activeMarket, activeFilter),
    [items, deferredQuery, activeMarket, activeFilter]
  );

  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);
  const visibleItems = useMemo(
    () => matchedItems.slice(0, visibleCount),
    [matchedItems, visibleCount]
  );

  const handleOpenItem = useCallback(
    (id: string) => navigate({ page: 'item', id }),
    [navigate]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = inputQuery.trim();
    setActiveQuery(trimmed);
    setActiveMarket('');
    setVisibleCount(PAGE_SIZE);
    navigate({
      page: 'search',
      q: trimmed,
      market: '',
      category: activeFilter,
    });
  };

  const handleClear = () => {
    setInputQuery('');
    setActiveQuery('');
    setVisibleCount(PAGE_SIZE);
    navigate(
      {
        page: 'search',
        q: '',
        market: activeMarket,
        category: activeFilter,
      },
      { replace: true }
    );
  };

  const title = activeQuery.trim()
    ? `Results for "${activeQuery.trim()}"`
    : activeFilter !== 'all'
    ? activeFilter === 'under20000'
      ? 'Items under ₹20,000 in Nagri'
      : `${activeFilter} in Nagri`
    : activeMarket
    ? activeMarket === 'vehicles'
      ? 'All Vehicles in Nagri'
      : 'All Electronics in Nagri'
    : 'All Verified Items';

  return (
    <main className="flex-1 nr-container nr-safe-x py-5 sm:py-6 flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 flex items-center min-w-0">
            <Search className="w-5 h-5 sm:w-[22px] sm:h-[22px] absolute left-3.5 sm:left-4 text-light-on-surface-variant pointer-events-none" />
            <input
              type="search"
              enterKeyHint="search"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Try 'iphone', 'कार', 'gaadi', or 'laptop under 20000'"
              className="w-full min-h-[48px] sm:min-h-[50px] pl-11 sm:pl-12 pr-10 rounded-[10px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[16px] focus:outline-none focus:ring-2 focus:ring-brand-orange"
            />
            {inputQuery && (
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear search"
                className="absolute right-2 w-8 h-8 rounded-full inline-flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="min-h-[48px] sm:min-h-[50px] px-6 rounded-[10px] bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-[15px] font-semibold hover:opacity-95 nr-btn-press cursor-pointer shrink-0"
          >
            {dict.searchBtn}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface break-words min-w-0">
            {title}
          </h1>
          <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">
            {matchedItems.length} {matchedItems.length === 1 ? dict.item : dict.items}
          </span>
        </div>

        {/* Interactive Filter Chips (scrollable single row on phones, wraps on sm+) */}
        <div className="flex items-center gap-2 overflow-x-auto nr-no-scrollbar sm:flex-wrap pb-0.5">
          {filterChips.map((chip) => {
            const isActive = activeFilter.toLowerCase() === chip.key.toLowerCase();
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => {
                  setActiveFilter(chip.key);
                  setActiveMarket('');
                  setVisibleCount(PAGE_SIZE);
                  navigate(
                    {
                      page: 'search',
                      q: activeQuery.trim(),
                      market: '',
                      category: chip.key,
                    },
                    { replace: true }
                  );
                }}
                className={`min-h-[40px] sm:min-h-[38px] px-3.5 sm:px-4 rounded-full text-[13px] font-semibold border nr-btn-press cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-brand-navy text-pure-white border-brand-navy dark:bg-dark-primary dark:text-dark-on-primary dark:border-dark-primary'
                    : 'bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Close Match Notice Banner */}
      {isCloseMatch && (
        <div className="rounded-[12px] bg-light-surface-container dark:bg-dark-surface-container border border-brand-orange p-3 flex items-center gap-2 text-light-on-primary-container dark:text-dark-on-primary-container nr-fade-up">
          <Info className="w-[22px] h-[22px] text-brand-orange shrink-0" />
          <span className="text-[13px] font-semibold">No exact match, showing close results</span>
        </div>
      )}

      {/* Results Grid or Empty State */}
      {visibleItems.length > 0 ? (
        <>
          <div className="grid grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4 items-stretch">
            {visibleItems.map((item, idx) => (
              <ItemCard
                key={item.id}
                item={item}
                isSaved={savedSet.has(item.id)}
                onToggleSave={onToggleSave}
                onOpenItem={handleOpenItem}
                lang={lang}
                priority={idx < 4}
              />
            ))}
          </div>

          {matchedItems.length > visibleCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="min-h-[44px] px-6 rounded-[10px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container nr-btn-press cursor-pointer"
              >
                Show more ({matchedItems.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-6 sm:p-8 text-center flex flex-col items-center gap-3 max-w-lg mx-auto my-6 nr-fade-up">
          <div className="w-14 h-14 rounded-full bg-light-surface-container dark:bg-dark-surface-container inline-flex items-center justify-center text-light-primary dark:text-dark-primary">
            <SearchX className="w-7 h-7" />
          </div>
          <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
            Not listed in Nagri right now
          </h2>
          <p className="text-[14px] leading-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Tell Nagri Resale what you are looking for. We will check with our local partner shops
            for you.
          </p>
          <a
            href={buildWhatsAppUrl(
              `Hi Nagri Resale, I searched for "${
                activeQuery || activeFilter
              }" and did not find an exact match. Please let me know if available.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto min-h-[48px] px-6 rounded-[10px] bg-whatsapp text-on-whatsapp text-[15px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 nr-btn-press"
          >
            <MessageCircle className="w-5 h-5" />
            <span>Ask Nagri Resale</span>
          </a>
        </div>
      )}
    </main>
  );
});
