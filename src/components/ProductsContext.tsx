import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { DEFAULT_ITEMS } from '../data/seed';
import { DeletionJobRecord, ListingItem, ProductDeleteResult } from '../types';
import {
  createProductInFirestore,
  permanentlyDeleteProductWorkflow,
  removeDeletionJob,
  retryDeletionJob,
  setProductSoldInFirestore,
  subscribeDeletedProductIds,
  subscribeDeletionJobs,
  subscribeProducts,
  syncSeedProductsToFirestore,
  updateProductImagesInFirestore,
} from '../utils/products';
import { useAuth } from './AuthContext';

interface ToastState {
  message: string;
  tone: 'success' | 'warning' | 'error';
}

interface ProductsContextValue {
  items: ListingItem[];
  cloudIds: Set<string>;
  deletedIds: Set<string>;
  deletionJobs: DeletionJobRecord[];
  productsReady: boolean;
  productsError: string | null;
  unsyncedSeedCount: number;
  pendingToggleIds: Set<string>;
  toast: ToastState | null;
  dismissToast: () => void;
  notify: (message: string, tone?: 'success' | 'warning' | 'error') => void;
  addProduct: (item: ListingItem) => Promise<{ ok: true } | { ok: false; error: string }>;
  toggleSold: (item: ListingItem) => Promise<{ ok: true; nextSold: boolean } | { ok: false; error: string }>;
  updateImages: (item: ListingItem, photos: string[]) => Promise<{ ok: true } | { ok: false; error: string }>;
  requestDeleteProduct: (item: ListingItem) => void;
  deleteModalItem: ListingItem | null;
  closeDeleteModal: () => void;
  confirmDeleteProduct: (item: ListingItem) => Promise<ProductDeleteResult>;
  syncDefaultCatalog: () => Promise<{ ok: true; count: number } | { ok: false; error: string }>;
  retryJob: (job: DeletionJobRecord) => Promise<{ ok: boolean; error?: string }>;
  dismissJob: (jobId: string) => Promise<void>;
}

const ProductsContext = createContext<ProductsContextValue | null>(null);

export function ProductsProvider({ children }: { children: ReactNode }) {
  const { user, isAdmin, authReady, adminChecking } = useAuth();
  const [cloudItems, setCloudItems] = useState<ListingItem[]>([]);
  const [cloudIds, setCloudIds] = useState<Set<string>>(() => new Set());
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [deletionJobs, setDeletionJobs] = useState<DeletionJobRecord[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [deletedLoaded, setDeletedLoaded] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [pendingToggleIds, setPendingToggleIds] = useState<Set<string>>(() => new Set());
  const [deleteModalItem, setDeleteModalItem] = useState<ListingItem | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const dismissToast = useCallback(() => setToast(null), []);

  const notify = useCallback(
    (message: string, tone: 'success' | 'warning' | 'error' = 'success') => {
      setToast({ message, tone });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const ms = toast.tone === 'error' ? 6000 : toast.tone === 'warning' ? 5000 : 3200;
    const timer = window.setTimeout(() => setToast(null), ms);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Real-time Firestore listener for live product updates (SOLD/AVAILABLE, new items, edits)
  useEffect(() => {
    const unsubProducts = subscribeProducts(
      (nextItems, nextIds) => {
        setCloudItems(nextItems);
        setCloudIds(nextIds);
        setProductsError(null);
        setProductsLoaded(true);
      },
      (err) => {
        setProductsError(err.message);
        setProductsLoaded(true);
      }
    );

    const unsubDeleted = subscribeDeletedProductIds(
      (nextDeleted) => {
        setDeletedIds(nextDeleted);
        setDeletedLoaded(true);
      },
      () => {
        setDeletedLoaded(true);
      }
    );

    return () => {
      unsubProducts();
      unsubDeleted();
    };
  }, []);

  // Admin-only real-time listener for pending/failed GitHub image deletion jobs
  useEffect(() => {
    if (!authReady || adminChecking || !user || !isAdmin) {
      setDeletionJobs([]);
      return;
    }
    const unsub = subscribeDeletionJobs(
      (jobs) => setDeletionJobs(jobs),
      () => setDeletionJobs([])
    );
    return unsub;
  }, [authReady, adminChecking, user, isAdmin]);

  // Merge live Firestore products with non-deleted default seed items so existing listings
  // keep working seamlessly while any cloud edit, SOLD toggle, or deletion overrides immediately.
  const items = useMemo<ListingItem[]>(() => {
    const cloudById = new Map(cloudItems.map((it) => [it.id, it]));
    const defaultIdSet = new Set(DEFAULT_ITEMS.map((it) => it.id));
    const merged: ListingItem[] = [];

    // Custom admin-added cloud listings appear first
    for (const cloudItem of cloudItems) {
      if (!deletedIds.has(cloudItem.id) && !defaultIdSet.has(cloudItem.id)) {
        merged.push(cloudItem);
      }
    }

    // Default catalog order preserved, overlaid by live Firestore state, filtered by tombstones
    for (const seedItem of DEFAULT_ITEMS) {
      if (deletedIds.has(seedItem.id)) continue;
      const override = cloudById.get(seedItem.id);
      merged.push(override || seedItem);
    }

    return merged;
  }, [cloudItems, deletedIds]);

  const unsyncedSeedCount = useMemo(() => {
    let count = 0;
    for (const seed of DEFAULT_ITEMS) {
      if (!cloudIds.has(seed.id) && !deletedIds.has(seed.id)) count++;
    }
    return count;
  }, [cloudIds, deletedIds]);

  const addProduct = useCallback(
    async (item: ListingItem): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!user || !isAdmin) {
        return { ok: false, error: 'Only verified Super Admins can add products.' };
      }
      try {
        await createProductInFirestore(item);
        notify(`Published "${item.name}" live across Nagri Resale.`, 'success');
        return { ok: true };
      } catch (err) {
        const msg =
          err instanceof Error && err.message.toLowerCase().includes('permission')
            ? 'Permission denied. Super Admin access required.'
            : 'Could not publish product to the live database.';
        notify(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [user, isAdmin, notify]
  );

  const toggleSold = useCallback(
    async (
      item: ListingItem
    ): Promise<{ ok: true; nextSold: boolean } | { ok: false; error: string }> => {
      if (!user || !isAdmin) {
        return { ok: false, error: 'Only verified Super Admins can change product status.' };
      }
      if (pendingToggleIds.has(item.id)) {
        return { ok: false, error: 'Update already in progress.' };
      }

      const nextSold = !item.sold;
      setPendingToggleIds((prev) => new Set(prev).add(item.id));
      try {
        await setProductSoldInFirestore(item, nextSold);
        notify(
          nextSold
            ? `"${item.name}" marked as SOLD (live for all visitors).`
            : `"${item.name}" marked as AVAILABLE (live for all visitors).`,
          'success'
        );
        return { ok: true, nextSold };
      } catch (err) {
        const msg =
          err instanceof Error && err.message.toLowerCase().includes('permission')
            ? 'Permission denied by backend rules. Super Admin access required.'
            : `Could not update status for "${item.name}". Please try again.`;
        notify(msg, 'error');
        return { ok: false, error: msg };
      } finally {
        setPendingToggleIds((prev) => {
          const next = new Set(prev);
          next.delete(item.id);
          return next;
        });
      }
    },
    [user, isAdmin, pendingToggleIds, notify]
  );

  const updateImages = useCallback(
    async (item: ListingItem, photos: string[]): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (!user || !isAdmin) {
        return { ok: false, error: 'Only verified Super Admins can edit product images.' };
      }
      try {
        await updateProductImagesInFirestore(item, photos);
        notify(`Updated images for "${item.name}".`, 'success');
        return { ok: true };
      } catch {
        const msg = `Could not update images for "${item.name}".`;
        notify(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [user, isAdmin, notify]
  );

  const requestDeleteProduct = useCallback(
    (item: ListingItem) => {
      if (!user || !isAdmin) return;
      setDeleteModalItem(item);
    },
    [user, isAdmin]
  );

  const closeDeleteModal = useCallback(() => {
    setDeleteModalItem(null);
  }, []);

  const confirmDeleteProduct = useCallback(
    async (item: ListingItem): Promise<ProductDeleteResult> => {
      const result = await permanentlyDeleteProductWorkflow(item, items);
      if (result.ok) {
        const sharedNote =
          result.skippedSharedPaths.length > 0
            ? ` Kept ${result.skippedSharedPaths.length} shared image(s) used by other listings.`
            : '';
        notify(`Permanently deleted "${item.name}".${sharedNote}`, 'success');
      } else if (result.dbDeleted) {
        notify(
          result.error ||
            `Removed "${item.name}" from the storefront, but GitHub image deletion needs attention in Admin.`,
          'warning'
        );
      } else {
        notify(result.error || `Could not delete "${item.name}".`, 'error');
      }
      return result;
    },
    [items, notify]
  );

  const syncDefaultCatalog = useCallback(async (): Promise<
    { ok: true; count: number } | { ok: false; error: string }
  > => {
    if (!user || !isAdmin) {
      return { ok: false, error: 'Super Admin permission required.' };
    }
    try {
      const count = await syncSeedProductsToFirestore(DEFAULT_ITEMS, cloudIds, deletedIds);
      notify(
        count > 0
          ? `Synced ${count} catalog product(s) to the live database.`
          : 'All catalog products are already synced live.',
        'success'
      );
      return { ok: true, count };
    } catch {
      const msg = 'Could not sync catalog products to Firestore.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    }
  }, [user, isAdmin, cloudIds, deletedIds, notify]);

  const retryJob = useCallback(
    async (job: DeletionJobRecord) => {
      const result = await retryDeletionJob(job);
      if (result.ok) {
        notify(`Finished GitHub image deletion for "${job.productName}".`, 'success');
      } else {
        notify(result.error || 'GitHub image deletion retry failed.', 'error');
      }
      return result;
    },
    [notify]
  );

  const dismissJob = useCallback(
    async (jobId: string) => {
      await removeDeletionJob(jobId);
      notify('Removed deletion job log entry.', 'success');
    },
    [notify]
  );

  const value = useMemo<ProductsContextValue>(
    () => ({
      items,
      cloudIds,
      deletedIds,
      deletionJobs,
      productsReady: productsLoaded && deletedLoaded,
      productsError,
      unsyncedSeedCount,
      pendingToggleIds,
      toast,
      dismissToast,
      notify,
      addProduct,
      toggleSold,
      updateImages,
      requestDeleteProduct,
      deleteModalItem,
      closeDeleteModal,
      confirmDeleteProduct,
      syncDefaultCatalog,
      retryJob,
      dismissJob,
    }),
    [
      items,
      cloudIds,
      deletedIds,
      deletionJobs,
      productsLoaded,
      deletedLoaded,
      productsError,
      unsyncedSeedCount,
      pendingToggleIds,
      toast,
      dismissToast,
      notify,
      addProduct,
      toggleSold,
      updateImages,
      requestDeleteProduct,
      deleteModalItem,
      closeDeleteModal,
      confirmDeleteProduct,
      syncDefaultCatalog,
      retryJob,
      dismissJob,
    ]
  );

  return <ProductsContext.Provider value={value}>{children}</ProductsContext.Provider>;
}

export function useProducts(): ProductsContextValue {
  const ctx = useContext(ProductsContext);
  if (!ctx) {
    throw new Error('useProducts must be used inside a ProductsProvider');
  }
  return ctx;
}
