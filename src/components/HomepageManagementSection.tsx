import { FormEvent, memo, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Eye,
  EyeOff,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatINR } from '../data/seed';
import { HomepageSectionRecord, ListingItem } from '../types';
import {
  BUILTIN_SECTION_IDS,
  MAX_SECTION_NAME_LENGTH,
  MAX_SECTION_PRODUCTS,
  resolveSectionProducts,
} from '../utils/homepageSections';
import {
  optimizeCategoryImage,
  STORAGE_BUCKETS,
  uploadImageToFirebase,
  validateImageFile,
} from '../utils/storage';
import { useHomepage } from './HomepageContext';
import { SafeImage } from './SafeImage';

type AdminTab = 'featured' | 'fresh' | 'top_picks' | 'custom' | 'preview';

interface HomepageManagementSectionProps {
  items: ListingItem[];
  onNotify: (msg: string) => void;
}

interface ProductPickerProps {
  items: ListingItem[];
  selectedIds: string[];
  maxItems?: number;
  disabled?: boolean;
  onSaveOrder: (nextIds: string[]) => Promise<void>;
  mode?: 'star' | 'select';
  onToggleStar?: (productId: string) => Promise<void>;
}

function ProductPickerPanel({
  items,
  selectedIds,
  maxItems = MAX_SECTION_PRODUCTS,
  disabled = false,
  onSaveOrder,
  mode = 'select',
  onToggleStar,
}: ProductPickerProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const availableItems = useMemo(
    () => items.filter((it) => !it.sold && it.status !== 'sold'),
    [items]
  );

  const itemsById = useMemo(
    () => new Map(availableItems.map((it) => [it.id, it])),
    [availableItems]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const it of availableItems) {
      if (it.category.trim()) set.add(it.category.trim());
    }
    return ['ALL', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [availableItems]);

  const orderedSelectedItems = useMemo(() => {
    const list: ListingItem[] = [];
    for (const id of selectedIds) {
      const it = itemsById.get(id);
      if (it) list.push(it);
    }
    return list;
  }, [selectedIds, itemsById]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const filteredPool = useMemo(() => {
    const q = search.trim().toLowerCase();
    return availableItems.filter((it) => {
      if (categoryFilter !== 'ALL' && it.category.trim() !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.brand.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q)
      );
    });
  }, [availableItems, search, categoryFilter]);

  const moveSelected = async (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= orderedSelectedItems.length) return;
    const nextIds = orderedSelectedItems.map((it) => it.id);
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(target, 0, moved);
    await onSaveOrder(nextIds);
  };

  const removeSelected = async (id: string) => {
    if (mode === 'star' && onToggleStar) {
      await onToggleStar(id);
      return;
    }
    const nextIds = orderedSelectedItems.map((it) => it.id).filter((pid) => pid !== id);
    await onSaveOrder(nextIds);
  };

  const toggleInPool = async (id: string) => {
    if (mode === 'star' && onToggleStar) {
      await onToggleStar(id);
      return;
    }
    if (selectedSet.has(id)) {
      await removeSelected(id);
      return;
    }
    if (orderedSelectedItems.length >= maxItems) return;
    await onSaveOrder([...orderedSelectedItems.map((it) => it.id), id]);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Currently selected & ordered */}
      <div className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface">
            Selected Display Order ({orderedSelectedItems.length}/{maxItems})
          </span>
          {orderedSelectedItems.length > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => void onSaveOrder([])}
              className="text-[12px] font-semibold text-light-error dark:text-dark-error hover:underline cursor-pointer disabled:opacity-50"
            >
              Clear all
            </button>
          )}
        </div>

        {orderedSelectedItems.length === 0 ? (
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No products selected yet. Add available products below.
          </p>
        ) : (
          <div className="flex flex-col gap-2 max-h-[260px] overflow-y-auto pr-0.5">
            {orderedSelectedItems.map((item, idx) => (
              <div
                key={item.id}
                className="flex items-center gap-2.5 p-2 rounded-[10px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant min-w-0"
              >
                <span className="w-6 text-center text-[12px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">
                  {idx + 1}
                </span>
                <div className="w-10 h-10 rounded-[8px] bg-pure-white border border-light-outline-variant/60 overflow-hidden shrink-0">
                  <SafeImage
                    src={item.photo}
                    alt={item.name}
                    category={item.category}
                    compact={true}
                    showRetryButton={false}
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                    {item.name}
                  </p>
                  <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums truncate">
                    {formatINR(item.price)} • {item.category}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={disabled || idx === 0}
                    onClick={() => void moveSelected(idx, -1)}
                    aria-label={`Move ${item.name} up`}
                    className="w-8 h-8 rounded-[6px] border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || idx === orderedSelectedItems.length - 1}
                    onClick={() => void moveSelected(idx, 1)}
                    aria-label={`Move ${item.name} down`}
                    className="w-8 h-8 rounded-[6px] border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void removeSelected(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="w-8 h-8 rounded-[6px] bg-light-error-container text-light-on-error-container inline-flex items-center justify-center hover:opacity-90 cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Search + Category Filter + Product Pool */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products by name..."
              className="w-full min-h-[42px] pl-9 pr-3 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[14px] focus:outline-none focus:ring-2 focus:ring-brand-orange"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter products by category"
            className="min-h-[42px] px-3 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[14px] focus:outline-none focus:ring-2 focus:ring-brand-orange sm:w-48 shrink-0"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'ALL' ? 'All Categories' : cat}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[320px] overflow-y-auto pr-0.5">
          {filteredPool.length === 0 ? (
            <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant py-3 col-span-full text-center">
              No available products match your filter.
            </p>
          ) : (
            filteredPool.map((item) => {
              const isSelected = selectedSet.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled || (!isSelected && orderedSelectedItems.length >= maxItems)}
                  onClick={() => void toggleInPool(item.id)}
                  className={`flex items-center gap-2.5 p-2 rounded-[10px] border text-left cursor-pointer nr-btn-press transition-colors min-w-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-success-container/75 border-success text-on-success-container dark:bg-emerald-950/60 dark:border-emerald-500 dark:text-emerald-100'
                      : 'bg-light-surface dark:bg-dark-surface border-light-outline-variant dark:border-dark-outline-variant hover:border-brand-navy/45 dark:hover:border-dark-primary/50'
                  }`}
                >
                  <div className="w-10 h-10 rounded-[8px] bg-pure-white border border-light-outline-variant/60 overflow-hidden shrink-0">
                    <SafeImage
                      src={item.photo}
                      alt={item.name}
                      category={item.category}
                      compact={true}
                      showRetryButton={false}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold truncate">{item.name}</p>
                    <p className="text-[11px] opacity-80 tabular-nums truncate">
                      {formatINR(item.price)} • {item.category}
                    </p>
                  </div>
                  <span className="shrink-0">
                    {mode === 'star' ? (
                      <Star
                        className={`w-5 h-5 ${
                          isSelected
                            ? 'text-brand-orange fill-brand-orange'
                            : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      />
                    ) : isSelected ? (
                      <span className="w-6 h-6 rounded-full bg-success text-on-success inline-flex items-center justify-center">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <span className="w-6 h-6 rounded-full border border-light-outline-variant dark:border-dark-outline inline-flex items-center justify-center">
                        <Plus className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export const HomepageManagementSection = memo(function HomepageManagementSection({
  items,
  onNotify,
}: HomepageManagementSectionProps) {
  const {
    sections,
    homepageError,
    savingSectionId,
    toggleFeaturedProduct,
    saveSectionProducts,
    setFreshArrivalsMode,
    updateSectionMeta,
    createCustomSection,
    deleteSection,
    moveSectionOrder,
  } = useHomepage();

  const [tab, setTab] = useState<AdminTab>('featured');
  const [newSectionName, setNewSectionName] = useState('');
  const [newSectionImageUrl, setNewSectionImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [editNameDraft, setEditNameDraft] = useState('');
  const [editImageDraft, setEditImageDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [managingCustomProductsId, setManagingCustomProductsId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const featuredSection = useMemo(
    () => sections.find((s) => s.id === BUILTIN_SECTION_IDS.featured),
    [sections]
  );
  const freshSection = useMemo(
    () => sections.find((s) => s.id === BUILTIN_SECTION_IDS.freshArrivals),
    [sections]
  );
  const topPicksSection = useMemo(
    () => sections.find((s) => s.id === BUILTIN_SECTION_IDS.topPicks),
    [sections]
  );
  const customSections = useMemo(
    () => sections.filter((s) => s.sectionType === 'custom'),
    [sections]
  );

  const isBusy = savingSectionId !== null;

  const handleImageFileUpload = async (file: File, target: 'new' | 'edit') => {
    const err = validateImageFile(file);
    if (err) {
      setLocalError(err);
      return;
    }
    setLocalError(null);
    setUploadingImage(true);
    try {
      const optimized = await optimizeCategoryImage(file);
      const uploaded = await uploadImageToFirebase({
        file: optimized,
        bucket: STORAGE_BUCKETS.categories,
        folder: 'homepage-sections',
      });
      if (target === 'new') setNewSectionImageUrl(uploaded.publicUrl);
      else setEditImageDraft(uploaded.publicUrl);
      onNotify('Uploaded section image.');
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Failed to upload section image.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleCreateCustom = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!newSectionName.trim()) {
      setLocalError('Please enter a section name.');
      return;
    }
    const res = await createCustomSection({
      name: newSectionName.trim(),
      imageUrl: newSectionImageUrl.trim(),
      productIds: [],
    });
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    setNewSectionName('');
    setNewSectionImageUrl('');
    setManagingCustomProductsId(res.sectionId);
    onNotify(`Created homepage section "${newSectionName.trim()}".`);
  };

  const handleSaveCustomMeta = async (sec: HomepageSectionRecord) => {
    setLocalError(null);
    const res = await updateSectionMeta(sec.id, {
      name: editNameDraft.trim(),
      imageUrl: editImageDraft.trim(),
    });
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    setEditingCustomId(null);
    onNotify(`Updated section "${editNameDraft.trim()}".`);
  };

  const handleToggleActive = async (sec: HomepageSectionRecord) => {
    setLocalError(null);
    const res = await updateSectionMeta(sec.id, { isActive: !sec.isActive });
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    onNotify(
      !sec.isActive
        ? `Enabled "${sec.name}" on the public homepage.`
        : `Hidden "${sec.name}" from the public homepage.`
    );
  };

  const handleDeleteCustom = async (sec: HomepageSectionRecord) => {
    setLocalError(null);
    const res = await deleteSection(sec.id);
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    setConfirmDeleteId(null);
    if (managingCustomProductsId === sec.id) setManagingCustomProductsId(null);
    onNotify(`Deleted section "${sec.name}". Its products remain untouched.`);
  };

  const tabs: Array<{ id: AdminTab; label: string; badge?: number }> = [
    { id: 'featured', label: 'Featured ⭐', badge: featuredSection?.productIds.length },
    { id: 'fresh', label: 'Fresh Arrivals' },
    { id: 'top_picks', label: 'Top Picks', badge: topPicksSection?.productIds.length },
    { id: 'custom', label: 'Sections', badge: customSections.length },
    { id: 'preview', label: 'Live Preview' },
  ];

  const availableItems = useMemo(
    () => items.filter((it) => !it.sold && it.status !== 'sold'),
    [items]
  );

  return (
    <section
      aria-labelledby="homepage-management-heading"
      className="rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-4 sm:p-6 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <LayoutGrid className="w-5 h-5 text-brand-orange shrink-0" />
            <h2
              id="homepage-management-heading"
              className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface"
            >
              Homepage Management
            </h2>
          </div>
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            Control Featured Products, Fresh Arrivals, Top Picks, and custom homepage sections in
            real time via Firestore. SOLD or deleted items are automatically excluded.
          </p>
        </div>
        {isBusy && (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-brand-navy dark:text-dark-primary">
            <Loader2 className="w-4 h-4 animate-spin" />
            Saving live...
          </span>
        )}
      </div>

      {(homepageError || localError) && (
        <div
          role="alert"
          className="rounded-[12px] bg-light-error-container text-light-on-error-container px-3.5 py-2.5 flex items-center gap-2 text-[13px] font-semibold"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="break-words">{localError || homepageError}</span>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto nr-no-scrollbar pb-0.5">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setLocalError(null);
              }}
              aria-pressed={active}
              className={`min-h-[40px] px-3.5 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer nr-btn-press border transition-colors ${
                active
                  ? 'bg-brand-navy text-pure-white border-brand-navy dark:bg-dark-primary dark:text-dark-on-primary dark:border-dark-primary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high'
              }`}
            >
              <span>{t.label}</span>
              {typeof t.badge === 'number' && t.badge > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums ${
                    active ? 'bg-brand-orange text-on-brand-orange' : 'bg-light-blue text-brand-navy'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Featured Products */}
      {tab === 'featured' && featuredSection && (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex items-center gap-2">
              <Star className="w-5 h-5 text-brand-orange fill-brand-orange shrink-0" />
              <span className="font-headline text-[16px] font-bold">Featured Products</span>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleToggleActive(featuredSection)}
              className={`min-h-[36px] px-3 rounded-[8px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border nr-btn-press ${
                featuredSection.isActive
                  ? 'bg-success-container text-on-success-container border-success/40'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              {featuredSection.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              <span>{featuredSection.isActive ? 'Visible on Homepage' : 'Hidden'}</span>
            </button>
          </div>
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Star multiple products to highlight them at the top of the homepage. If none are
            starred yet, the homepage shows a varied selection of available products automatically.
          </p>
          <ProductPickerPanel
            items={items}
            selectedIds={featuredSection.productIds}
            disabled={isBusy}
            mode="star"
            onToggleStar={async (pid) => {
              const res = await toggleFeaturedProduct(pid);
              if (!res.ok) setLocalError(res.error);
              else onNotify(res.featured ? 'Product starred as Featured.' : 'Removed from Featured.');
            }}
            onSaveOrder={async (nextIds) => {
              const res = await saveSectionProducts(featuredSection.id, nextIds);
              if (!res.ok) setLocalError(res.error);
              else onNotify('Updated Featured Products order.');
            }}
          />
        </div>
      )}

      {/* Tab 2: Fresh Arrivals */}
      {tab === 'fresh' && freshSection && (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-brand-orange shrink-0" />
              <span className="font-headline text-[16px] font-bold">Fresh Arrivals</span>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleToggleActive(freshSection)}
              className={`min-h-[36px] px-3 rounded-[8px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border nr-btn-press ${
                freshSection.isActive
                  ? 'bg-success-container text-on-success-container border-success/40'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              {freshSection.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              <span>{freshSection.isActive ? 'Visible on Homepage' : 'Hidden'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={async () => {
                const res = await setFreshArrivalsMode('auto');
                if (!res.ok) setLocalError(res.error);
                else onNotify('Fresh Arrivals switched to Automatic Mode.');
              }}
              className={`p-3.5 rounded-[12px] border text-left cursor-pointer nr-btn-press ${
                freshSection.displayMode === 'auto'
                  ? 'bg-light-blue border-brand-navy text-brand-navy dark:bg-dark-surface-container-high dark:border-dark-primary dark:text-dark-primary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              <p className="font-headline text-[14px] font-bold">Automatic Mode</p>
              <p className="text-[12px] opacity-85 mt-0.5">
                Automatically displays the 8 newest available products first as soon as you publish them.
              </p>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={async () => {
                const res = await setFreshArrivalsMode('manual');
                if (!res.ok) setLocalError(res.error);
                else onNotify('Fresh Arrivals switched to Manual Mode.');
              }}
              className={`p-3.5 rounded-[12px] border text-left cursor-pointer nr-btn-press ${
                freshSection.displayMode === 'manual'
                  ? 'bg-light-blue border-brand-navy text-brand-navy dark:bg-dark-surface-container-high dark:border-dark-primary dark:text-dark-primary'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              <p className="font-headline text-[14px] font-bold">Manual Mode</p>
              <p className="text-[12px] opacity-85 mt-0.5">
                Choose and reorder exact products to appear in Fresh Arrivals.
              </p>
            </button>
          </div>

          {freshSection.displayMode === 'manual' && (
            <ProductPickerPanel
              items={items}
              selectedIds={freshSection.productIds}
              disabled={isBusy}
              onSaveOrder={async (nextIds) => {
                const res = await saveSectionProducts(freshSection.id, nextIds);
                if (!res.ok) setLocalError(res.error);
                else onNotify('Updated Fresh Arrivals products.');
              }}
            />
          )}
        </div>
      )}

      {/* Tab 3: Top Picks */}
      {tab === 'top_picks' && topPicksSection && (
        <div className="flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
            <span className="font-headline text-[16px] font-bold">Top Picks</span>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleToggleActive(topPicksSection)}
              className={`min-h-[36px] px-3 rounded-[8px] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border nr-btn-press ${
                topPicksSection.isActive
                  ? 'bg-success-container text-on-success-container border-success/40'
                  : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              {topPicksSection.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              <span>{topPicksSection.isActive ? 'Visible on Homepage' : 'Hidden'}</span>
            </button>
          </div>
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Curate your top picks from any category. Every card links straight to its original
            product details page.
          </p>
          <ProductPickerPanel
            items={items}
            selectedIds={topPicksSection.productIds}
            disabled={isBusy}
            onSaveOrder={async (nextIds) => {
              const res = await saveSectionProducts(topPicksSection.id, nextIds);
              if (!res.ok) setLocalError(res.error);
              else onNotify('Updated Top Picks.');
            }}
          />
        </div>
      )}

      {/* Tab 4: Custom Sections & Overall Ordering */}
      {tab === 'custom' && (
        <div className="flex flex-col gap-4">
          <form
            onSubmit={handleCreateCustom}
            className="rounded-[14px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3.5 sm:p-4 flex flex-col gap-3"
          >
            <h3 className="font-headline text-[15px] font-bold">Create New Homepage Section</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                maxLength={MAX_SECTION_NAME_LENGTH}
                value={newSectionName}
                onChange={(e) => setNewSectionName(e.target.value)}
                placeholder="e.g. Best Deals, Cars Under ₹2 Lakh"
                className="min-h-[44px] px-3 rounded-[10px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-[14px] focus:outline-none focus:ring-2 focus:ring-brand-orange"
              />
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={newSectionImageUrl}
                  onChange={(e) => setNewSectionImageUrl(e.target.value)}
                  placeholder="Optional section image URL (https://...)"
                  className="flex-1 min-w-0 min-h-[44px] px-3 rounded-[10px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-[14px] focus:outline-none focus:ring-2 focus:ring-brand-orange"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImageFileUpload(f, 'new');
                    e.currentTarget.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploadingImage}
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload section image"
                  aria-label="Upload section image"
                  className="w-[44px] h-[44px] shrink-0 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface inline-flex items-center justify-center hover:bg-light-surface-container cursor-pointer disabled:opacity-50"
                >
                  {uploadingImage ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={isBusy || uploadingImage}
              className="self-start min-h-[42px] px-4 rounded-[10px] bg-brand-orange text-on-brand-orange text-[13px] font-semibold inline-flex items-center gap-1.5 hover:opacity-95 cursor-pointer nr-btn-press disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>Create Section</span>
            </button>
          </form>

          <div className="flex flex-col gap-2.5">
            <h3 className="font-headline text-[15px] font-bold">
              All Homepage Sections & Order ({sections.length})
            </h3>
            {sections.map((sec, idx) => {
              const isCustom = sec.sectionType === 'custom';
              const isEditing = editingCustomId === sec.id;
              const isManagingProducts = managingCustomProductsId === sec.id;
              const resolved = resolveSectionProducts(sec, items);

              return (
                <div
                  key={sec.id}
                  className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {sec.imageUrl && (
                        <div className="w-10 h-10 rounded-[8px] bg-pure-white border border-light-outline-variant overflow-hidden shrink-0">
                          <SafeImage
                            src={sec.imageUrl}
                            alt={sec.name}
                            category="section"
                            compact={true}
                            showRetryButton={false}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-headline text-[15px] font-bold truncate">
                          {sec.name}
                          {!sec.isActive ? ' (Hidden)' : ''}
                        </p>
                        <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                          {isCustom ? 'Custom Section' : 'Built-in'} •{' '}
                          {sec.sectionType === 'fresh_arrivals' && sec.displayMode === 'auto'
                            ? 'Auto (newest first)'
                            : `${resolved.products.length} available product(s)`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy || idx === 0}
                        onClick={() => void moveSectionOrder(sec.id, 'up')}
                        aria-label={`Move ${sec.name} up`}
                        className="w-8 h-8 rounded-[6px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || idx === sections.length - 1}
                        onClick={() => void moveSectionOrder(sec.id, 'down')}
                        aria-label={`Move ${sec.name} down`}
                        className="w-8 h-8 rounded-[6px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleActive(sec)}
                        title={sec.isActive ? 'Hide section' : 'Show section'}
                        className={`min-h-[32px] px-2.5 rounded-[6px] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer border ${
                          sec.isActive
                            ? 'bg-success-container text-on-success-container border-success/40'
                            : 'bg-light-surface dark:bg-dark-surface border-light-outline-variant dark:border-dark-outline-variant'
                        }`}
                      >
                        {sec.isActive ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        <span>{sec.isActive ? 'On' : 'Off'}</span>
                      </button>
                      {isCustom && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setManagingCustomProductsId((prev) =>
                                prev === sec.id ? null : sec.id
                              )
                            }
                            className="min-h-[32px] px-2.5 rounded-[6px] bg-brand-navy text-pure-white text-[12px] font-semibold cursor-pointer"
                          >
                            {isManagingProducts ? 'Done' : 'Products'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCustomId(isEditing ? null : sec.id);
                              setEditNameDraft(sec.name);
                              setEditImageDraft(sec.imageUrl);
                            }}
                            aria-label={`Edit ${sec.name}`}
                            className="w-8 h-8 rounded-[6px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface inline-flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(sec.id)}
                            aria-label={`Delete ${sec.name}`}
                            className="w-8 h-8 rounded-[6px] bg-light-error-container text-light-on-error-container inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={MAX_SECTION_NAME_LENGTH}
                        value={editNameDraft}
                        onChange={(e) => setEditNameDraft(e.target.value)}
                        placeholder="Section name"
                        className="flex-1 min-h-[40px] px-3 rounded-[8px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-[14px]"
                      />
                      <input
                        type="url"
                        value={editImageDraft}
                        onChange={(e) => setEditImageDraft(e.target.value)}
                        placeholder="Image URL (optional)"
                        className="flex-1 min-h-[40px] px-3 rounded-[8px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-[14px]"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveCustomMeta(sec)}
                          className="min-h-[40px] px-3.5 rounded-[8px] bg-brand-navy text-pure-white text-[13px] font-semibold cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCustomId(null)}
                          className="min-h-[40px] px-3 rounded-[8px] border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {confirmDeleteId === sec.id && (
                    <div className="pt-2.5 border-t border-light-error/30 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                      <span>
                        Delete <strong>{sec.name}</strong>? Its products will NOT be deleted.
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteCustom(sec)}
                          className="min-h-[34px] px-3 rounded-[8px] bg-light-error text-pure-white text-[12px] font-semibold cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[34px] px-3 rounded-[8px] border border-light-outline-variant text-[12px] font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {isManagingProducts && (
                    <div className="pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant">
                      <ProductPickerPanel
                        items={items}
                        selectedIds={sec.productIds}
                        disabled={isBusy}
                        onSaveOrder={async (nextIds) => {
                          const res = await saveSectionProducts(sec.id, nextIds);
                          if (!res.ok) setLocalError(res.error);
                          else onNotify(`Updated products in "${sec.name}".`);
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 5: Live Preview */}
      {tab === 'preview' && (
        <div className="flex flex-col gap-3">
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Exact live section order shown on Nagri Resale&apos;s public homepage ({availableItems.length}{' '}
            available product(s) total):
          </p>
          {sections
            .filter((s) => s.isActive)
            .map((sec) => {
              const resolved = resolveSectionProducts(sec, items, {
                useFallbackWhenEmpty:
                  sec.sectionType === 'featured' || sec.sectionType === 'top_picks',
                fallbackMax: sec.sectionType === 'featured' ? 8 : 6,
              });
              return (
                <div
                  key={sec.id}
                  className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-headline text-[14px] font-bold">
                      {sec.name}
                      {resolved.isFallback ? ' (Auto fallback until you select items)' : ''}
                    </span>
                    <span className="text-[12px] font-semibold tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {resolved.products.length} item(s)
                    </span>
                  </div>
                  {resolved.products.length === 0 ? (
                    <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Hidden on public homepage until at least 1 available product is added.
                    </p>
                  ) : (
                    <div className="flex gap-2 overflow-x-auto nr-no-scrollbar pb-0.5">
                      {resolved.products.map((p) => (
                        <div
                          key={p.id}
                          className="w-28 shrink-0 rounded-[10px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-1.5 flex flex-col gap-1"
                        >
                          <div className="w-full h-16 rounded-[6px] bg-pure-white overflow-hidden">
                            <SafeImage
                              src={p.photo}
                              alt={p.name}
                              category={p.category}
                              compact={true}
                              showRetryButton={false}
                              className="w-full h-full object-contain"
                            />
                          </div>
                          <span className="text-[11px] font-semibold truncate">{p.name}</span>
                          <span className="text-[11px] text-brand-orange font-bold tabular-nums">
                            {formatINR(p.price)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </section>
  );
});
