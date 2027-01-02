import { FormEvent, memo, useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Heart, Loader2, MessageCircle, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../components/AuthContext';
import {
  InlineEditPencil,
  InlineFieldConfig,
  InlineFieldEditorForm,
} from '../components/InlineProductEditor';
import { PhotoCarousel } from '../components/PhotoCarousel';
import { useProducts } from '../components/ProductsContext';
import { QuickChat } from '../components/QuickChat';
import { SafeImage } from '../components/SafeImage';
import { buildWhatsAppUrl, formatINR } from '../data/seed';
import { t } from '../i18n';
import { Language, ListingItem } from '../types';
import { ProductFieldPatch } from '../utils/products';

const CONDITION_OPTIONS = [
  { value: 'Like New', label: 'Like New' },
  { value: 'Excellent', label: 'Excellent' },
  { value: 'Good', label: 'Good' },
  { value: 'Fair', label: 'Fair' },
  { value: 'Used', label: 'Used' },
  { value: 'Second Hand', label: 'Second Hand' },
];

const FUEL_OPTIONS = [
  { value: 'Petrol', label: 'Petrol' },
  { value: 'Diesel', label: 'Diesel' },
  { value: 'CNG', label: 'CNG' },
  { value: 'Electric', label: 'Electric' },
  { value: 'Hybrid', label: 'Hybrid' },
  { value: 'LPG', label: 'LPG' },
  { value: 'Manual', label: 'Manual' },
];

const OWNER_OPTIONS = [
  { value: '1st Owner', label: '1st Owner' },
  { value: '2nd Owner', label: '2nd Owner' },
  { value: '3rd Owner', label: '3rd Owner' },
  { value: '4th+ Owner', label: '4th+ Owner' },
  { value: 'Unregistered', label: 'Unregistered' },
];

const STATUS_OPTIONS = [
  { value: 'available', label: 'Available' },
  { value: 'sold', label: 'SOLD' },
];

interface DetailRowConfig {
  label: string;
  displayValue: string | number;
  editConfig: InlineFieldConfig;
}

interface ItemDetailPageProps {
  item: ListingItem;
  isSaved: boolean;
  onToggleSave: (id: string) => void;
  lang: Language;
}

export const ItemDetailPage = memo(function ItemDetailPage({
  item,
  isSaved,
  onToggleSave,
  lang,
}: ItemDetailPageProps) {
  const [offerValue, setOfferValue] = useState('');
  const [preparedOffer, setPreparedOffer] = useState<{ amount: number; url: string } | null>(null);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [editingFieldKey, setEditingFieldKey] = useState<string | null>(null);
  const [savingField, setSavingField] = useState(false);
  const dict = t(lang);
  const { user, isAdmin, adminChecking } = useAuth();
  const { toggleSold, updateProductFields, requestDeleteProduct, pendingToggleIds } = useProducts();

  const canManage = Boolean(user && isAdmin && !adminChecking);
  const isToggling = pendingToggleIds.has(item.id);

  const gallery = useMemo(() => {
    if (item.photos && item.photos.length > 0) {
      return item.photos.filter(Boolean);
    }
    return item.photo ? [item.photo] : [];
  }, [item.photo, item.photos]);

  useEffect(() => {
    setActiveImageIdx(0);
    setOfferValue('');
    setPreparedOffer(null);
    setEditingFieldKey(null);
    setSavingField(false);
  }, [item.id]);

  // Close inline editor automatically if admin logs out or loses permission
  useEffect(() => {
    if (!canManage && editingFieldKey !== null) {
      setEditingFieldKey(null);
    }
  }, [canManage, editingFieldKey]);

  // Clear prepared offer if the item switches to SOLD in real time
  useEffect(() => {
    if (item.sold && preparedOffer) {
      setPreparedOffer(null);
    }
  }, [item.sold, preparedOffer]);

  const handleSaveInlineField = useCallback(
    async (patch: ProductFieldPatch, label: string): Promise<string | null> => {
      if (!canManage) {
        return 'Only verified Super Admins can edit product details.';
      }
      setSavingField(true);
      try {
        const result = await updateProductFields(item, patch, label);
        if (result.ok) {
          setEditingFieldKey(null);
          return null;
        }
        return result.error;
      } finally {
        setSavingField(false);
      }
    },
    [canManage, item, updateProductFields]
  );

  const nameEditConfig = useMemo<InlineFieldConfig>(
    () => ({
      key: 'name',
      label: 'Product Name',
      kind: 'text',
      initialValue: item.name,
      maxLength: 160,
      required: true,
      placeholder: 'Enter product name',
      buildPatch: (val) => ({ name: val }),
    }),
    [item.name]
  );

  const priceEditConfig = useMemo<InlineFieldConfig>(
    () => ({
      key: 'price',
      label: 'Price',
      kind: 'price',
      initialValue: String(item.price),
      placeholder: 'Enter price in ₹ (0 for Price on Request)',
      buildPatch: (val) => ({ price: Number(val) }),
    }),
    [item.price]
  );

  const checkedNoteEditConfig = useMemo<InlineFieldConfig>(
    () => ({
      key: 'checkedNote',
      label: 'Checked Note',
      kind: 'textarea',
      initialValue: item.checkedNote || '',
      maxLength: 300,
      placeholder: 'Inspected by Nagri Resale team',
      buildPatch: (val) => ({ checkedNote: val }),
    }),
    [item.checkedNote]
  );

  const rows = useMemo<DetailRowConfig[]>(() => {
    const specs = item.specs || {};
    const list: DetailRowConfig[] = [
      {
        label: 'Status',
        displayValue: item.sold ? 'SOLD' : 'Available',
        editConfig: {
          key: 'status',
          label: 'Status',
          kind: 'select',
          initialValue: item.sold ? 'sold' : 'available',
          options: STATUS_OPTIONS,
          buildPatch: (val) => ({ sold: val === 'sold', status: val === 'sold' ? 'sold' : 'available' }),
        },
      },
      {
        label: 'Brand',
        displayValue: item.brand,
        editConfig: {
          key: 'brand',
          label: 'Brand',
          kind: 'text',
          initialValue: item.brand,
          maxLength: 100,
          required: true,
          buildPatch: (val) => ({ brand: val }),
        },
      },
      {
        label: 'Year',
        displayValue: item.year,
        editConfig: {
          key: 'year',
          label: 'Year',
          kind: 'year',
          initialValue: String(item.year),
          buildPatch: (val) => ({ year: Number(val) }),
        },
      },
      {
        label: 'Condition',
        displayValue: item.condition,
        editConfig: {
          key: 'condition',
          label: 'Condition',
          kind: 'select',
          initialValue: item.condition,
          options: CONDITION_OPTIONS,
          allowCustom: true,
          maxLength: 80,
          required: true,
          buildPatch: (val) => ({ condition: val }),
        },
      },
      {
        label: 'Known Problems',
        displayValue: item.problems || 'None',
        editConfig: {
          key: 'problems',
          label: 'Known Problems',
          kind: 'textarea',
          initialValue: item.problems || '',
          maxLength: 300,
          placeholder: 'e.g. None, minor scratch, Ask on WhatsApp',
          buildPatch: (val) => ({ problems: val }),
        },
      },
      {
        label: 'Why Selling',
        displayValue: item.reason || 'Upgrading',
        editConfig: {
          key: 'reason',
          label: 'Why Selling',
          kind: 'textarea',
          initialValue: item.reason || '',
          maxLength: 300,
          placeholder: 'e.g. Upgrading, Available for sale',
          buildPatch: (val) => ({ reason: val }),
        },
      },
    ];

    if (item.market === 'electronics') {
      list.push(
        {
          label: 'Model',
          displayValue: specs.model || item.name,
          editConfig: {
            key: 'specs.model',
            label: 'Model',
            kind: 'text',
            initialValue: specs.model || item.name,
            maxLength: 160,
            buildPatch: (val) => ({ specs: { model: val } }),
          },
        },
        {
          label: 'Storage / RAM',
          displayValue: specs.storageRam || 'Not specified',
          editConfig: {
            key: 'specs.storageRam',
            label: 'Storage / RAM',
            kind: 'text',
            initialValue: specs.storageRam || '',
            maxLength: 160,
            placeholder: 'e.g. 8GB / 128GB',
            buildPatch: (val) => ({ specs: { storageRam: val } }),
          },
        },
        {
          label: 'Battery Health',
          displayValue: specs.battery || 'Not specified',
          editConfig: {
            key: 'specs.battery',
            label: 'Battery Health',
            kind: 'text',
            initialValue: specs.battery || '',
            maxLength: 160,
            placeholder: 'e.g. 89%',
            buildPatch: (val) => ({ specs: { battery: val } }),
          },
        },
        {
          label: 'Warranty',
          displayValue: specs.warranty || 'No',
          editConfig: {
            key: 'specs.warranty',
            label: 'Warranty',
            kind: 'text',
            initialValue: specs.warranty || '',
            maxLength: 160,
            placeholder: 'e.g. 6 months left / No',
            buildPatch: (val) => ({ specs: { warranty: val } }),
          },
        },
        {
          label: 'Box & Bill',
          displayValue: specs.boxBill || 'Ask on WhatsApp',
          editConfig: {
            key: 'specs.boxBill',
            label: 'Box & Bill',
            kind: 'text',
            initialValue: specs.boxBill || '',
            maxLength: 160,
            placeholder: 'e.g. Original Box & Bill',
            buildPatch: (val) => ({ specs: { boxBill: val } }),
          },
        }
      );
    } else {
      list.push(
        {
          label: 'KM Driven',
          displayValue: specs.km || 'Verified',
          editConfig: {
            key: 'specs.km',
            label: 'KM Driven',
            kind: 'km',
            initialValue: specs.km || '',
            maxLength: 160,
            buildPatch: (val) => ({ specs: { km: val } }),
          },
        },
        {
          label: 'Owners',
          displayValue: specs.owners || '1st Owner',
          editConfig: {
            key: 'specs.owners',
            label: 'Owners',
            kind: 'select',
            initialValue: specs.owners || '1st Owner',
            options: OWNER_OPTIONS,
            allowCustom: true,
            maxLength: 160,
            buildPatch: (val) => ({ specs: { owners: val } }),
          },
        },
        {
          label: 'Fuel',
          displayValue: specs.fuel || 'Petrol',
          editConfig: {
            key: 'specs.fuel',
            label: 'Fuel',
            kind: 'select',
            initialValue: specs.fuel || 'Petrol',
            options: FUEL_OPTIONS,
            allowCustom: true,
            maxLength: 160,
            buildPatch: (val) => ({ specs: { fuel: val } }),
          },
        },
        {
          label: 'RC & Insurance',
          displayValue: specs.rcInsurance || 'Valid RC',
          editConfig: {
            key: 'specs.rcInsurance',
            label: 'RC & Insurance',
            kind: 'textarea',
            initialValue: specs.rcInsurance || '',
            maxLength: 160,
            placeholder: 'Registration & insurance details',
            buildPatch: (val) => ({ specs: { rcInsurance: val } }),
          },
        }
      );
    }
    return list;
  }, [item]);

  const chatUrl = useMemo(
    () =>
      buildWhatsAppUrl(
        `Hi Nagri Resale, I am interested in ${item.name} (${formatINR(
          item.price
        )}). Please arrange a meeting.`
      ),
    [item.name, item.price]
  );

  const handleOfferSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (item.sold) return;
    const numericOffer = Number(offerValue.trim());
    if (!numericOffer || numericOffer < 100) return;
    const msg = `Hi Nagri Resale, my offer for ${item.name} (listed at ${formatINR(
      item.price
    )}) is ${formatINR(numericOffer)}.`;
    setPreparedOffer({ amount: numericOffer, url: buildWhatsAppUrl(msg) });
  };

  return (
    <main className="flex-1 nr-container nr-safe-x py-5 sm:py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Left Column: Sticky Photo Panel */}
        <div className="lg:col-span-6 lg:sticky lg:top-16 flex flex-col gap-3 min-w-0">
          <div className="rounded-[20px] bg-pure-white border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center aspect-[4/3] sm:h-[380px] lg:h-[420px] max-h-[460px] relative overflow-hidden">
            <div className={`w-full h-full ${item.sold ? 'opacity-70 grayscale-[35%]' : ''}`}>
              <PhotoCarousel
                key={item.id}
                photos={gallery}
                alt={item.name}
                category={item.category}
                priority={true}
                activeIndex={activeImageIdx}
                onIndexChange={setActiveImageIdx}
                variant="detail"
                imageClassName="max-h-full w-full h-full object-contain"
                slidePaddingClassName="p-4 sm:p-6"
              />
            </div>
            {item.sold && (
              <span className="pointer-events-none absolute top-3 left-3 sm:top-4 sm:left-4 z-20 px-3.5 py-1.5 rounded-full bg-dark-navy/90 text-pure-white text-[13px] font-bold uppercase tracking-widest shadow">
                {dict.sold}
              </span>
            )}
          </div>

          {gallery.length > 1 && (
            <div
              className="flex items-center gap-2 overflow-x-auto pb-1"
              aria-label="Product photo gallery"
            >
              {gallery.map((photoUrl, idx) => {
                const isActive = idx === activeImageIdx;
                return (
                  <button
                    key={`${photoUrl}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`View photo ${idx + 1} of ${gallery.length}`}
                    aria-pressed={isActive}
                    className={`w-16 h-16 sm:w-[72px] sm:h-[72px] shrink-0 rounded-[12px] bg-pure-white p-1 border-2 overflow-hidden cursor-pointer nr-btn-press ${
                      isActive
                        ? 'border-brand-orange'
                        : 'border-light-outline-variant dark:border-dark-outline-variant hover:border-brand-navy/50'
                    }`}
                  >
                    <SafeImage
                      src={photoUrl}
                      alt={`${item.name} photo ${idx + 1}`}
                      category={item.category}
                      priority={true}
                      className="w-full h-full object-contain"
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* Checked by Nagri Resale Note */}
          {item.checked && (
            <div className="rounded-[16px] bg-success-container text-on-success-container p-4 flex items-start gap-3">
              <BadgeCheck className="w-6 h-6 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1 min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-headline text-[16px] font-bold">
                    Checked by Nagri Resale
                  </span>
                  {canManage && editingFieldKey !== 'checkedNote' && (
                    <InlineEditPencil
                      label="Checked Note"
                      subtle
                      onClick={() => setEditingFieldKey('checkedNote')}
                    />
                  )}
                </div>
                {canManage && editingFieldKey === 'checkedNote' ? (
                  <div className="rounded-[12px] bg-light-surface dark:bg-dark-surface p-2.5 text-light-on-surface dark:text-dark-on-surface">
                    <InlineFieldEditorForm
                      config={checkedNoteEditConfig}
                      saving={savingField}
                      onSave={handleSaveInlineField}
                      onCancel={() => setEditingFieldKey(null)}
                      compact
                    />
                  </div>
                ) : (
                  <p className="text-[14px] leading-[20px] break-words">
                    {item.checkedNote || 'Inspected by Nagri Resale team'}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Price, Status, Super Admin Controls, Details Table, WhatsApp & Offer */}
        <div className="lg:col-span-6 flex flex-col gap-4 min-w-0">
          <div className="flex flex-col gap-2">
            <div className="flex flex-col min-[420px]:flex-row min-[420px]:items-start justify-between gap-2 min-[420px]:gap-4">
              {canManage && editingFieldKey === 'name' ? (
                <div className="w-full min-w-0 flex-1 rounded-[12px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-3">
                  <InlineFieldEditorForm
                    config={nameEditConfig}
                    saving={savingField}
                    onSave={handleSaveInlineField}
                    onCancel={() => setEditingFieldKey(null)}
                    compact
                  />
                </div>
              ) : (
                <div className="flex items-start gap-1.5 min-w-0">
                  <h1 className="font-headline nr-page-title font-bold text-light-on-surface dark:text-dark-on-surface break-words min-w-0">
                    {item.name}
                  </h1>
                  {canManage && (
                    <InlineEditPencil
                      label="Product Name"
                      onClick={() => setEditingFieldKey('name')}
                    />
                  )}
                </div>
              )}

              {canManage && editingFieldKey === 'price' ? (
                <div className="w-full min-[420px]:w-[220px] shrink-0 rounded-[12px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-3">
                  <InlineFieldEditorForm
                    config={priceEditConfig}
                    saving={savingField}
                    onSave={handleSaveInlineField}
                    onCancel={() => setEditingFieldKey(null)}
                    compact
                  />
                </div>
              ) : (
                <div className="self-start shrink-0 flex items-center gap-1">
                  <span className="px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-[12px] bg-brand-orange text-on-brand-orange font-headline text-[20px] sm:text-[22px] leading-[26px] sm:leading-[28px] font-bold tabular-nums whitespace-nowrap">
                    {formatINR(item.price)}
                  </span>
                  {canManage && (
                    <InlineEditPencil
                      label="Price"
                      onClick={() => setEditingFieldKey('price')}
                    />
                  )}
                </div>
              )}
            </div>
            <p className="text-[14px] sm:text-[16px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {item.market === 'vehicles' ? 'Vehicles' : 'Electronics'} • {item.category} • Nagri,
              Chhattisgarh
            </p>
          </div>

          {item.sold && (
            <div
              role="status"
              className="rounded-[12px] bg-dark-navy text-pure-white px-4 py-3 flex items-center justify-between gap-3"
            >
              <span className="text-[14px] font-bold uppercase tracking-wider">
                SOLD — No Longer Available for Purchase
              </span>
            </div>
          )}

          {canManage && (
            <div className="rounded-[16px] bg-light-surface-container-low dark:bg-dark-surface-container border border-brand-navy/25 dark:border-dark-outline p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[12px] font-bold text-brand-navy dark:text-dark-primary uppercase tracking-wide">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Super Admin Controls</span>
                </div>
                <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Tap pencil icons to edit
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={isToggling}
                  onClick={() => {
                    void toggleSold(item);
                  }}
                  className={`flex-1 min-h-[44px] px-4 rounded-[10px] text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 nr-btn-press ${
                    item.sold
                      ? 'bg-success-container text-on-success-container hover:opacity-90'
                      : 'bg-brand-navy text-pure-white hover:opacity-90'
                  }`}
                >
                  {isToggling && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                  <span>{item.sold ? 'Mark as AVAILABLE' : 'Mark as SOLD'}</span>
                </button>
                <button
                  type="button"
                  disabled={isToggling}
                  onClick={() => requestDeleteProduct(item)}
                  className="min-h-[44px] px-4 rounded-[10px] bg-light-error-container text-light-on-error-container text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 disabled:opacity-50 nr-btn-press"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Delete Product</span>
                </button>
              </div>
            </div>
          )}

          {/* Details Table */}
          <div className="rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
            <div className="px-4 py-3 bg-light-surface-container-low dark:bg-dark-surface-container border-b border-light-outline-variant dark:border-dark-outline-variant">
              <h2 className="font-headline text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface">
                Item Details
              </h2>
            </div>
            <dl className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {rows.map((row) => {
                const isEditingRow = canManage && editingFieldKey === row.editConfig.key;
                return (
                  <div
                    key={row.label}
                    className={`px-4 py-3 flex gap-2 ${
                      isEditingRow
                        ? 'flex-col bg-light-surface-container-low/60 dark:bg-dark-surface-container/50'
                        : 'items-center justify-between gap-4'
                    }`}
                  >
                    <dt className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                      {row.label}
                    </dt>
                    {isEditingRow ? (
                      <dd className="w-full min-w-0">
                        <InlineFieldEditorForm
                          config={row.editConfig}
                          saving={savingField}
                          onSave={handleSaveInlineField}
                          onCancel={() => setEditingFieldKey(null)}
                        />
                      </dd>
                    ) : (
                      <dd className="flex items-center justify-end gap-1.5 min-w-0">
                        <span
                          className={`text-[13px] font-semibold text-right tabular-nums break-words min-w-0 ${
                            row.label === 'Status' && item.sold
                              ? 'text-light-error dark:text-dark-error'
                              : row.label === 'Status'
                              ? 'text-success dark:text-emerald-400'
                              : 'text-light-on-surface dark:text-dark-on-surface'
                          }`}
                        >
                          {row.displayValue}
                        </span>
                        {canManage && (
                          <InlineEditPencil
                            label={row.label}
                            onClick={() => setEditingFieldKey(row.editConfig.key)}
                          />
                        )}
                      </dd>
                    )}
                  </div>
                );
              })}
            </dl>
          </div>

          {/* Primary Actions: Save Heart + Big WhatsApp CTA (disabled when SOLD) */}
          <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onToggleSave(item.id)}
              aria-pressed={isSaved}
              className="min-h-[50px] sm:min-h-[52px] px-5 sm:px-6 rounded-[10px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[15px] font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-surface-container dark:hover:bg-dark-surface-container nr-btn-press cursor-pointer"
            >
              <Heart
                className={`w-[22px] h-[22px] text-brand-orange transition-colors ${
                  isSaved ? 'fill-brand-orange' : ''
                }`}
              />
              <span>{isSaved ? 'Saved' : 'Save for later'}</span>
            </button>

            {item.sold ? (
              <button
                type="button"
                disabled
                aria-disabled="true"
                className="flex-1 min-h-[50px] sm:min-h-[52px] px-5 sm:px-6 rounded-[10px] bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant dark:border-dark-outline-variant text-[15px] font-semibold inline-flex items-center justify-center gap-2 cursor-not-allowed opacity-75"
              >
                <MessageCircle className="w-[22px] h-[22px] shrink-0" />
                <span>Sold Out — Contact Disabled</span>
              </button>
            ) : (
              <a
                href={chatUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[50px] sm:min-h-[52px] px-5 sm:px-6 rounded-[10px] bg-whatsapp text-on-whatsapp text-[15px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 nr-btn-press"
              >
                <MessageCircle className="w-[22px] h-[22px] shrink-0" />
                <span>Chat with Nagri Resale</span>
              </a>
            )}
          </div>

          {/* Reusable Bilingual Quick Chat Section */}
          <QuickChat item={item} lang={lang} />

          {/* Make an Offer (disabled when SOLD) */}
          <form
            onSubmit={handleOfferSubmit}
            className={`rounded-[16px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-4 flex flex-col gap-2.5 ${
              item.sold ? 'opacity-65' : ''
            }`}
          >
            <label
              htmlFor="offer-input"
              className="font-headline text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface"
            >
              Make an offer
            </label>
            <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {item.sold
                ? 'This item has been sold. Offers are disabled.'
                : 'Enter your price and send directly to Nagri Resale on WhatsApp.'}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="offer-input"
                type="number"
                inputMode="numeric"
                min={100}
                step={100}
                disabled={item.sold}
                value={offerValue}
                onChange={(e) => {
                  setOfferValue(e.target.value);
                  if (preparedOffer) setPreparedOffer(null);
                }}
                placeholder="Enter your offer (₹)"
                className="flex-1 min-h-[48px] px-4 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[16px] tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-orange disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                disabled={item.sold}
                className="min-h-[48px] px-6 rounded-[10px] bg-brand-orange text-on-brand-orange text-[15px] font-semibold hover:opacity-95 nr-btn-press cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Send Offer
              </button>
            </div>

            {!item.sold && preparedOffer && (
              <div className="mt-1 p-3 rounded-[10px] bg-success-container text-on-success-container flex flex-wrap items-center justify-between gap-2 nr-fade-up">
                <span className="text-[13px] font-semibold tabular-nums">
                  Offer ready: {formatINR(preparedOffer.amount)} for {item.name}
                </span>
                <a
                  href={preparedOffer.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] bg-whatsapp text-on-whatsapp text-[13px] font-semibold hover:opacity-95 nr-btn-press"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Open WhatsApp</span>
                </a>
              </div>
            )}
          </form>
        </div>
      </div>
    </main>
  );
});
