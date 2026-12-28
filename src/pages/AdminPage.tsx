import { FormEvent, memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  Lock,
  LogOut,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import { GoogleMark, UserAvatar } from '../components/AccountPanel';
import { useAuth } from '../components/AuthContext';
import { BrandLogo } from '../components/BrandLogo';
import { useCategories } from '../components/CategoriesContext';
import { CategoryFormModal } from '../components/CategoryFormModal';
import { ListingImageManager } from '../components/ListingImageManager';
import { ManageCategoriesSection } from '../components/ManageCategoriesSection';
import { ManageSuperAdminsSection } from '../components/ManageSuperAdminsSection';
import { formatINR } from '../data/seed';
import { CategoryRecord, ListingItem, MarketType, PartnerShop, RouteView } from '../types';
import { mergeCategoryNames } from '../utils/categories';
import { deleteImageByUrl, isSupabasePublicImageUrl } from '../utils/storage';

interface AdminPageProps {
  items: ListingItem[];
  shops: PartnerShop[];
  onAddItem: (item: ListingItem) => void;
  onToggleSold: (id: string) => void;
  onUpdateItemImages: (id: string, photos: string[]) => void;
  onDeleteItem: (id: string) => void;
  onAddShop: (shop: PartnerShop) => void;
  navigate: (next: RouteView) => void;
  isDark: boolean;
  onToggleDark: () => void;
}

const DEFAULT_FALLBACK_PHOTO =
  'https://lh3.googleusercontent.com/aida/ALJJyrB3OPoHe5xX-JSf65HPSKCpHxX8Aq_H95ywN6zR7tN44OPCTEOcCk3usymh1-hQCIqlcAlWv3ScA31EmPihZcq7741QeRB3gLwH2HliC-AJ57WjHtmlZLhrl-QQPBy4aMi0jFl8-eeuFluLiUxsw5_lG_iote6uFyX0hZ9LwoMI3amG0f56FpxYdxYN1Q8_Hq7zkwMnbwH7wh_D-ZDLluKAJAXi-VMFMRYHbpKGe_HXbqj7_Q';

const ELEC_CATEGORIES = ['Phone', 'Laptop', 'Desktop PC', 'TV', 'Tablet'];
const VEH_CATEGORIES = ['Bike', 'Scooter', 'Car', 'Cycle'];
const LISTING_PAGE_SIZE = 15;

const AdminPage = memo(function AdminPage({
  items,
  shops,
  onAddItem,
  onToggleSold,
  onUpdateItemImages,
  onDeleteItem,
  onAddShop,
  navigate,
  isDark,
  onToggleDark,
}: AdminPageProps) {
  const {
    user,
    profile,
    authReady,
    authLoading,
    adminChecking,
    isMasterSuperAdmin,
    isAdmin,
    authError,
    signInWithGoogle,
    signInWithEmail,
    logout,
    clearAuthError,
  } = useAuth();
  const { categories: dynamicCategories, upsertCategoryLocal } = useCategories();
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [visibleListings, setVisibleListings] = useState(LISTING_PAGE_SIZE);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryRecord | null>(null);

  // Immediately lock the panel if auth is lost or user is not an authorized admin.
  useEffect(() => {
    if (!user || !isAdmin) {
      setUnlocked(false);
      setPin('');
      setPinError(false);
      setCategoryModalOpen(false);
      setEditingCategory(null);
    }
  }, [user, isAdmin]);

  const toastTimerRef = useRef<number | null>(null);

  // Add Item Form State
  const [market, setMarket] = useState<MarketType>('electronics');
  const [category, setCategory] = useState('Phone');
  const [shopId, setShopId] = useState(shops[0]?.id || 'siddhi-sales');
  const [draftListingId, setDraftListingId] = useState(() => `item-${Date.now()}`);
  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>([]);
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [editingImagesItemId, setEditingImagesItemId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [year, setYear] = useState('2022');
  const [price, setPrice] = useState('');
  const [condition, setCondition] = useState('Like New');
  const [specStorage, setSpecStorage] = useState('');
  const [specBattery, setSpecBattery] = useState('');
  const [specKm, setSpecKm] = useState('');
  const [specRc, setSpecRc] = useState('');
  const [problems, setProblems] = useState('');
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(true);
  const [checkedNote, setCheckedNote] = useState('');

  // Add Shop Form State
  const [shopName, setShopName] = useState('');
  const [shopArea, setShopArea] = useState('');
  const [shopSells, setShopSells] = useState('');
  const [shopMarket, setShopMarket] = useState<MarketType>('electronics');

  // Clean up toast timer on unmount to prevent memory leaks
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2600);
  };

  const handleUnlock = (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    if (pin.trim() === '1234') {
      setPinError(false);
      setUnlocked(true);
    } else {
      setPinError(true);
    }
  };

  const handleMarketChange = (nextMarket: MarketType) => {
    setMarket(nextMarket);
    setCategory(nextMarket === 'vehicles' ? 'Bike' : 'Phone');
  };

  const handlePublishItem = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !brand.trim() || isUploadingImages) return;
    const selectedShop = shops.find((s) => s.id === shopId) || shops[0];
    const newItem: ListingItem = {
      id: draftListingId,
      market,
      category,
      name: name.trim(),
      brand: brand.trim(),
      year: Number(year) || 2022,
      price: Number(price) || 5000,
      condition,
      shopId: selectedShop.id,
      shopName: selectedShop.name,
      checked,
      checkedNote: checkedNote.trim() || 'Checked by Nagri Resale',
      problems: problems.trim() || 'None',
      reason: reason.trim() || 'Upgrading',
      photo: uploadedPhotos[0] || DEFAULT_FALLBACK_PHOTO,
      photos: uploadedPhotos.length > 0 ? uploadedPhotos : undefined,
      sold: false,
      specs:
        market === 'electronics'
          ? {
              storageRam: specStorage.trim() || 'Standard',
              battery: specBattery.trim() || 'Tested',
            }
          : {
              km: specKm.trim() || 'Verified',
              rcInsurance: specRc.trim() || 'Valid RC',
            },
    };
    onAddItem(newItem);
    setName('');
    setBrand('');
    setYear('2022');
    setPrice('');
    setCondition('Like New');
    setSpecStorage('');
    setSpecBattery('');
    setSpecKm('');
    setSpecRc('');
    setProblems('');
    setReason('');
    setChecked(true);
    setCheckedNote('');
    setUploadedPhotos([]);
    setDraftListingId(`item-${Date.now()}`);
    showToast(`Published "${newItem.name}" to storefront.`);
  };

  const handleDeleteListing = (item: ListingItem) => {
    const urls = Array.from(new Set([...(item.photos || []), item.photo].filter(Boolean)));
    const supabaseUrls = urls.filter((url) => isSupabasePublicImageUrl(url));
    if (supabaseUrls.length > 0) {
      void Promise.allSettled(supabaseUrls.map((url) => deleteImageByUrl(url)));
    }
    if (editingImagesItemId === item.id) {
      setEditingImagesItemId(null);
    }
    onDeleteItem(item.id);
  };

  const handleAddShopSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!shopName.trim() || !shopArea.trim() || !shopSells.trim()) return;
    const id = shopName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    const newShop: PartnerShop = {
      id: shops.some((s) => s.id === id) ? `${id}-${Date.now()}` : id,
      name: shopName.trim(),
      area: shopArea.trim(),
      market: shopMarket,
      sells: shopSells.trim(),
    };
    onAddShop(newShop);
    setShopName('');
    setShopArea('');
    setShopSells('');
    showToast(`Added partner shop "${newShop.name}".`);
  };

  const categories = useMemo(
    () =>
      mergeCategoryNames(
        market === 'vehicles' ? VEH_CATEGORIES : ELEC_CATEGORIES,
        dynamicCategories
      ),
    [market, dynamicCategories]
  );
  const shownListings = useMemo(
    () => items.slice(0, visibleListings),
    [items, visibleListings]
  );

  const inputClass =
    'min-h-[46px] sm:min-h-12 px-3 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[16px] sm:text-[14px] w-full min-w-0 focus:outline-none focus:ring-2 focus:ring-brand-orange';

  return (
    <div className="min-h-dvh flex flex-col bg-light-background text-light-on-background dark:bg-dark-background dark:text-dark-on-background">
      <header className="bg-light-surface dark:bg-dark-surface border-b border-light-outline-variant dark:border-dark-outline-variant nr-safe-top">
        <div className="nr-container nr-safe-x py-2.5 sm:py-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className="min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center gap-1 sm:gap-1.5 text-[12px] sm:text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high cursor-pointer nr-btn-press shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
            <span>Storefront</span>
          </button>

          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            aria-label="Nagri Resale Home"
            title="Go to Home"
            className="inline-flex items-center gap-2 min-w-0 cursor-pointer rounded-[8px] nr-btn-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
          >
            <BrandLogo className="h-7 min-[380px]:h-9 sm:h-10 w-auto" />
            <span className="hidden sm:inline font-headline text-[14px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Admin
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Toggle dark mode"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant inline-flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high cursor-pointer nr-btn-press shrink-0"
          >
            {isDark ? (
              <Sun className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
            ) : (
              <Moon className="w-[18px] h-[18px] sm:w-5 sm:h-5" />
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 nr-container nr-safe-x py-5 sm:py-6 nr-safe-bottom">
        {!authReady || adminChecking ? (
          <section className="max-w-md mx-auto rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-6 shadow-sm flex flex-col items-center gap-3 my-6">
            <Loader2 className="w-7 h-7 animate-spin text-brand-navy dark:text-dark-primary" />
            <p className="text-[14px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Verifying admin access...
            </p>
          </section>
        ) : !user ? (
          <section className="max-w-md mx-auto rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-5 sm:p-6 shadow-sm flex flex-col gap-4 my-4 sm:my-6 nr-fade-up">
            <div className="flex flex-col items-center text-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate({ page: 'home' })}
                aria-label="Nagri Resale Home"
                className="cursor-pointer rounded-[10px] nr-btn-press"
              >
                <BrandLogo className="h-12 sm:h-14 w-auto" />
              </button>
              <div className="w-11 h-11 rounded-full bg-brand-navy text-pure-white inline-flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
                Super Admin Login
              </h1>
              <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Sign in with an authorized Nagri Resale administrator account to continue.
              </p>
            </div>

            <button
              type="button"
              disabled={authLoading}
              onClick={() => {
                void signInWithGoogle();
              }}
              className="w-full min-h-[50px] px-4 rounded-[10px] bg-pure-white dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[15px] font-semibold text-dark-navy dark:text-dark-on-surface inline-flex items-center justify-center gap-2.5 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high disabled:opacity-60 nr-btn-press cursor-pointer"
            >
              {authLoading ? (
                <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              ) : (
                <GoogleMark className="w-5 h-5 shrink-0" />
              )}
              <span>{authLoading ? 'Signing in...' : 'Continue with Google'}</span>
            </button>

            <div className="flex items-center gap-2.5">
              <span className="h-px flex-1 bg-light-outline-variant dark:bg-dark-outline-variant" />
              <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                or sign in with email
              </span>
              <span className="h-px flex-1 bg-light-outline-variant dark:bg-dark-outline-variant" />
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await signInWithEmail(adminEmail, adminPassword);
                if (res.ok) {
                  setAdminPassword('');
                }
              }}
              className="flex flex-col gap-3"
            >
              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold">Admin Email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={adminEmail}
                  onChange={(e) => {
                    setAdminEmail(e.target.value);
                    if (authError) clearAuthError();
                  }}
                  placeholder="name@gmail.com"
                  className={inputClass}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[13px] font-semibold">Password</span>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={adminPassword}
                  onChange={(e) => {
                    setAdminPassword(e.target.value);
                    if (authError) clearAuthError();
                  }}
                  placeholder="Enter password"
                  className={inputClass}
                />
              </label>

              <button
                type="submit"
                disabled={authLoading}
                className="min-h-[48px] rounded-[10px] bg-brand-navy text-pure-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 nr-btn-press cursor-pointer"
              >
                {authLoading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>Sign in with Email</span>
              </button>
            </form>

            {authError && (
              <p
                role="alert"
                className="text-[13px] font-semibold text-light-error dark:text-dark-error text-center leading-[18px] break-words"
              >
                {authError}
              </p>
            )}
          </section>
        ) : !isAdmin ? (
          <section className="max-w-md mx-auto rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-5 sm:p-6 shadow-sm flex flex-col gap-4 my-4 sm:my-6 nr-fade-up">
            <div className="flex flex-col items-center text-center gap-2.5">
              <div className="w-11 h-11 rounded-full bg-light-error-container text-light-on-error-container inline-flex items-center justify-center">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <h1 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
                Access Restricted
              </h1>
              <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                This account does not have administrator permission for Nagri Resale.
              </p>
            </div>

            <div className="p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-3 min-w-0">
              <UserAvatar
                photoURL={profile?.photoURL || user.photoURL}
                name={profile?.displayName || user.displayName}
                sizeClass="w-10 h-10"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                  {profile?.displayName || user.displayName || 'User'}
                </p>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  {user.email}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                disabled={authLoading}
                onClick={() => {
                  void logout();
                }}
                className="flex-1 min-h-[46px] px-4 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-surface-container dark:hover:bg-dark-surface-container nr-btn-press cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sign out</span>
              </button>
              <button
                type="button"
                onClick={() => navigate({ page: 'home' })}
                className="flex-1 min-h-[46px] px-4 rounded-[10px] bg-brand-navy text-pure-white text-[14px] font-semibold hover:opacity-95 nr-btn-press cursor-pointer"
              >
                Back to Storefront
              </button>
            </div>
          </section>
        ) : !unlocked ? (
          <section className="max-w-md mx-auto rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-5 sm:p-6 shadow-sm flex flex-col gap-4 my-4 sm:my-6 nr-fade-up">
            <div className="flex flex-col items-center text-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate({ page: 'home' })}
                aria-label="Nagri Resale Home"
                className="cursor-pointer rounded-[10px] nr-btn-press"
              >
                <BrandLogo className="h-12 sm:h-14 w-auto" />
              </button>
              <div className="w-11 h-11 rounded-full bg-brand-navy text-pure-white inline-flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
                Super Admin Login
              </h1>
              <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Only Nagri Resale super admin can upload items and manage partner shops.
              </p>
            </div>

            <div className="p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar
                  photoURL={profile?.photoURL || user.photoURL}
                  name={profile?.displayName || user.displayName}
                  sizeClass="w-9 h-9"
                />
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-success dark:text-emerald-400 inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isMasterSuperAdmin ? 'Master Super Admin – Owner' : 'Super Admin'}
                    </span>
                  </p>
                  <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {user.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={authLoading}
                onClick={() => {
                  void logout();
                }}
                aria-label="Sign out"
                className="min-h-[36px] px-2.5 rounded-[8px] border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high cursor-pointer shrink-0"
              >
                Sign out
              </button>
            </div>

            <form onSubmit={handleUnlock} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold">Enter 4-Digit PIN (Demo: 1234)</span>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    if (pinError) setPinError(false);
                  }}
                  placeholder="••••"
                  className="min-h-[52px] px-4 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-center font-mono text-[22px] tracking-widest focus:outline-none focus:ring-2 focus:ring-brand-orange"
                />
              </label>

              {pinError && (
                <p
                  role="alert"
                  className="text-[13px] font-semibold text-light-error dark:text-dark-error text-center nr-fade-up"
                >
                  Incorrect PIN. Try 1234.
                </p>
              )}

              <button
                type="submit"
                className="min-h-[50px] rounded-[10px] bg-brand-navy text-pure-white text-[15px] font-semibold hover:opacity-95 nr-btn-press cursor-pointer"
              >
                Unlock Admin Panel
              </button>
            </form>
          </section>
        ) : (
          <section className="flex flex-col gap-5 sm:gap-6 nr-fade-up">
            {toast && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-[12px] bg-success-container text-on-success-container px-4 py-3 flex items-center gap-2 text-[14px] font-semibold nr-fade-up"
              >
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>{toast}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-headline nr-page-title font-bold text-light-on-surface dark:text-dark-on-surface">
                    Inventory &amp; Shops
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container text-[12px] font-semibold whitespace-nowrap">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isMasterSuperAdmin ? 'Master Super Admin – Owner' : 'Super Admin'}
                    </span>
                  </span>
                </div>
                <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Add verified items, register partner shops, or mark items sold.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCategory(null);
                    setCategoryModalOpen(true);
                  }}
                  className="min-h-[44px] px-4 rounded-[10px] bg-brand-orange text-on-brand-orange text-[13px] font-semibold inline-flex items-center gap-1.5 hover:opacity-95 cursor-pointer nr-btn-press shrink-0 whitespace-nowrap"
                >
                  <FolderPlus className="w-[18px] h-[18px] shrink-0" />
                  <span>Add New Category</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPin('');
                    setUnlocked(false);
                  }}
                  className="min-h-[44px] px-4 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer nr-btn-press shrink-0"
                >
                  <Lock className="w-[18px] h-[18px]" />
                  <span>Lock</span>
                </button>
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => {
                    void logout();
                  }}
                  className="min-h-[44px] px-4 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-light-surface-container dark:hover:bg-dark-surface-container cursor-pointer nr-btn-press shrink-0"
                >
                  <LogOut className="w-[18px] h-[18px]" />
                  <span>Log out</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
              {/* Add Item Form */}
              <form
                onSubmit={handlePublishItem}
                className="lg:col-span-7 rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-4 sm:p-6 flex flex-col gap-3.5 sm:gap-4 min-w-0"
              >
                <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
                  Add New Item
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[13px] font-semibold">Market</span>
                    <select
                      value={market}
                      onChange={(e) => handleMarketChange(e.target.value as MarketType)}
                      className={inputClass}
                    >
                      <option value="electronics">Electronics</option>
                      <option value="vehicles">Vehicles</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[13px] font-semibold">Category</span>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className={inputClass}
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="flex flex-col gap-1 min-w-0">
                  <span className="text-[13px] font-semibold">Partner Shop</span>
                  <select
                    value={shopId}
                    onChange={(e) => setShopId(e.target.value)}
                    className={inputClass}
                  >
                    {shops.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3">
                  <ListingImageManager
                    market={market}
                    listingId={draftListingId}
                    images={uploadedPhotos}
                    onChange={setUploadedPhotos}
                    onUploadingChange={setIsUploadingImages}
                    label="Item Photos"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[13px] font-semibold">Item Name</span>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Redmi Note 11"
                      className={inputClass}
                    />
                  </label>
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[13px] font-semibold">Brand</span>
                    <input
                      type="text"
                      required
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      placeholder="e.g. Xiaomi"
                      className={inputClass}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-3">
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[13px] font-semibold">Year</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      required
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                      className={`${inputClass} tabular-nums`}
                    />
                  </label>
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[13px] font-semibold">Price (₹)</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      required
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      placeholder="8500"
                      className={`${inputClass} tabular-nums`}
                    />
                  </label>
                  <label className="flex flex-col gap-1 min-w-0">
                    <span className="text-[13px] font-semibold">Condition</span>
                    <select
                      value={condition}
                      onChange={(e) => setCondition(e.target.value)}
                      className={inputClass}
                    >
                      <option>Like New</option>
                      <option>Very Good</option>
                      <option>Good</option>
                      <option>Fair</option>
                    </select>
                  </label>
                </div>

                {market === 'electronics' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={specStorage}
                      onChange={(e) => setSpecStorage(e.target.value)}
                      placeholder="Storage / RAM (e.g. 128GB / 6GB)"
                      className={inputClass}
                    />
                    <input
                      type="text"
                      value={specBattery}
                      onChange={(e) => setSpecBattery(e.target.value)}
                      placeholder="Battery health (e.g. 88%)"
                      className={inputClass}
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={specKm}
                      onChange={(e) => setSpecKm(e.target.value)}
                      placeholder="KM Driven (e.g. 18,000 km)"
                      className={inputClass}
                    />
                    <input
                      type="text"
                      value={specRc}
                      onChange={(e) => setSpecRc(e.target.value)}
                      placeholder="RC & Insurance status"
                      className={inputClass}
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={problems}
                    onChange={(e) => setProblems(e.target.value)}
                    placeholder="Known problems (or None)"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason for selling"
                    className={inputClass}
                  />
                </div>

                <div className="flex flex-col gap-2 p-3 rounded-[12px] bg-success-container/50">
                  <label className="inline-flex items-center gap-2 text-[13px] font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => setChecked(e.target.checked)}
                      className="rounded text-brand-navy w-4 h-4"
                    />
                    <span>Checked by Nagri Resale</span>
                  </label>
                  <input
                    type="text"
                    value={checkedNote}
                    onChange={(e) => setCheckedNote(e.target.value)}
                    placeholder="Note on what was checked..."
                    className="min-h-[44px] px-3 rounded-[10px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-[16px] sm:text-[14px] w-full focus:outline-none focus:ring-2 focus:ring-brand-orange"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isUploadingImages}
                  className="min-h-[50px] rounded-[10px] bg-brand-navy text-pure-white text-[15px] font-semibold hover:opacity-95 disabled:opacity-60 nr-btn-press cursor-pointer"
                >
                  {isUploadingImages ? 'Uploading photos...' : 'Publish Item'}
                </button>
              </form>

              {/* Add Shop + Manage Inventory */}
              <div className="lg:col-span-5 flex flex-col gap-4 min-w-0">
                <form
                  onSubmit={handleAddShopSubmit}
                  className="rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-4 sm:p-6 flex flex-col gap-3"
                >
                  <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
                    Add Partner Shop
                  </h2>
                  <input
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="Shop Name (e.g. Verma Mobiles)"
                    className={inputClass}
                  />
                  <input
                    type="text"
                    required
                    value={shopArea}
                    onChange={(e) => setShopArea(e.target.value)}
                    placeholder="Area in Nagri"
                    className={inputClass}
                  />
                  <select
                    value={shopMarket}
                    onChange={(e) => setShopMarket(e.target.value as MarketType)}
                    className={inputClass}
                  >
                    <option value="electronics">Electronics Market</option>
                    <option value="vehicles">Vehicles Market</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={shopSells}
                    onChange={(e) => setShopSells(e.target.value)}
                    placeholder="What it sells (e.g. Phones & Chargers)"
                    className={inputClass}
                  />
                  <button
                    type="submit"
                    className="min-h-[48px] rounded-[10px] bg-brand-orange text-on-brand-orange text-[15px] font-semibold hover:opacity-95 nr-btn-press cursor-pointer"
                  >
                    Add Shop
                  </button>
                </form>

                <div className="rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-4 sm:p-6 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
                      Manage Listings
                    </h2>
                    <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">
                      {items.length} total
                    </span>
                  </div>

                  <div className="flex flex-col gap-2 max-h-[480px] overflow-y-auto pr-0.5">
                    {shownListings.map((item) => {
                      const isEditingImages = editingImagesItemId === item.id;
                      const currentImages =
                        item.photos && item.photos.length > 0
                          ? item.photos
                          : item.photo && item.photo !== DEFAULT_FALLBACK_PHOTO
                          ? [item.photo]
                          : [];

                      return (
                        <div
                          key={item.id}
                          className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container p-3 flex flex-col gap-2.5 border border-light-outline-variant dark:border-dark-outline-variant min-w-0"
                        >
                          <div className="flex flex-col min-[420px]:flex-row min-[420px]:items-center justify-between gap-2 min-w-0">
                            <div className="min-w-0">
                              <p className="font-title text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                                {item.name}
                                {item.sold ? ' (SOLD)' : ''}
                              </p>
                              <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums truncate">
                                {formatINR(item.price)} • {item.shopName}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 self-end min-[420px]:self-auto">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingImagesItemId((prev) =>
                                    prev === item.id ? null : item.id
                                  )
                                }
                                aria-label={`Manage images for ${item.name}`}
                                aria-expanded={isEditingImages}
                                title="Manage images"
                                className={`w-[38px] h-[38px] rounded-[6px] border inline-flex items-center justify-center cursor-pointer nr-btn-press ${
                                  isEditingImages
                                    ? 'bg-brand-orange text-on-brand-orange border-brand-orange'
                                    : 'bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high'
                                }`}
                              >
                                <ImageIcon className="w-[18px] h-[18px]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onToggleSold(item.id)}
                                className="min-h-[38px] px-3 rounded-[6px] bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-[12px] font-semibold cursor-pointer whitespace-nowrap nr-btn-press"
                              >
                                {item.sold ? 'Available' : 'Mark Sold'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteListing(item)}
                                aria-label={`Delete ${item.name}`}
                                className="w-[38px] h-[38px] rounded-[6px] bg-light-error-container text-light-on-error-container inline-flex items-center justify-center cursor-pointer hover:opacity-90 nr-btn-press"
                              >
                                <Trash2 className="w-[18px] h-[18px]" />
                              </button>
                            </div>
                          </div>

                          {isEditingImages && (
                            <div className="pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant">
                              <ListingImageManager
                                market={item.market}
                                listingId={item.id}
                                images={currentImages}
                                onChange={(nextImages) => {
                                  onUpdateItemImages(item.id, nextImages);
                                  showToast(`Updated images for "${item.name}".`);
                                }}
                                label="Listing Photos"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {items.length > visibleListings && (
                    <button
                      type="button"
                      onClick={() => setVisibleListings((prev) => prev + LISTING_PAGE_SIZE)}
                      className="min-h-[40px] w-full rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold hover:bg-light-surface-container dark:hover:bg-dark-surface-container nr-btn-press cursor-pointer"
                    >
                      Show more ({items.length - visibleListings} remaining)
                    </button>
                  )}
                </div>
              </div>
            </div>

            <ManageCategoriesSection
              items={items}
              onAddNew={() => {
                setEditingCategory(null);
                setCategoryModalOpen(true);
              }}
              onEdit={(cat) => {
                setEditingCategory(cat);
                setCategoryModalOpen(true);
              }}
              onNotify={showToast}
            />

            {isMasterSuperAdmin && (
              <ManageSuperAdminsSection onNotify={showToast} />
            )}

            <CategoryFormModal
              open={categoryModalOpen}
              editingCategory={editingCategory}
              onClose={() => {
                setCategoryModalOpen(false);
                setEditingCategory(null);
              }}
              onSaved={(saved, isEdit) => {
                upsertCategoryLocal(saved);
                showToast(
                  isEdit
                    ? `Updated category "${saved.name}".`
                    : `Created category "${saved.name}".`
                );
              }}
            />
          </section>
        )}
      </main>
    </div>
  );
});

export { AdminPage };
export default AdminPage;
