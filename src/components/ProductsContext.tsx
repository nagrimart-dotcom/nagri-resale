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
import { removeProductFromAllHomepageSections } from '../utils/homepageSections';
import {
  createProductInFirestore,
  permanentlyDeleteProductWorkflow,
  ProductFieldPatch,
  removeDeletionJob,
  retryDeletionJob,
  setProductSoldInFirestore,
  subscribeDeletedProductIds,
  subscribeDeletionJobs,
  subscribeProducts,
  SyncCatalogResult,
  syncSeedProductsToFirestore,
  updateProductFieldsInFirestore,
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
  cloudItemCount: number;
  deletedIds: Set<string>;
  deletionJobs: DeletionJobRecord[];
  productsReady: boolean;
  productsError: string | null;
  deletedError: string | null;
  unsyncedSeedCount: number;
  missingStatusCount: number;
  lastSyncedAt: string | null;
  lastSyncResult: SyncCatalogResult | null;
  pendingToggleIds: Set<string>;
  toast: ToastState | null;
  dismissToast: () => void;
  notify: (message: string, tone?: 'success' | 'warning' | 'error') => void;
  addProduct: (item: ListingItem) => Promise<{ ok: true } | { ok: false; error: string }>;
  toggleSold: (item: ListingItem) => Promise<{ ok: true; nextSold: boolean } | { ok: false; error: string }>;
  updateProductFields: (
    item: ListingItem,
    patch: ProductFieldPatch,
    fieldLabel?: string
  ) => Promise<{ ok: true; item: ListingItem } | { ok: false; error: string }>;
  updateImages: (item: ListingItem, photos: string[]) => Promise<{ ok: true } | { ok: false; error: string }>;
  requestDeleteProduct: (item: ListingItem) => void;
  deleteModalItem: ListingItem | null;
  closeDeleteModal: () => void;
  confirmDeleteProduct: (item: ListingItem) => Promise<ProductDeleteResult>;
  syncDefaultCatalog: () => Promise<
    { ok: true; result: SyncCatalogResult } | { ok: false; error: string; result?: SyncCatalogResult }
  >;
  retryJob: (job: DeletionJobRecord) => Promise<{ ok: boolean; error?: string }>;
  dismissJob: (jobId: string) => Promise<void>;
}

const ProductsContext = createContext<ProductsContextValue | null>(null);

export function ProductsProvider({ children }: { children: ReactNode }) {
  const { user, isAdmin, authReady, adminChecking } = useAuth();
  const [cloudItems, setCloudItems] = useState<ListingItem[]>([]);
  const [cloudIds, setCloudIds] = useState<Set<string>>(() => new Set());
  const [missingStatusIds, setMissingStatusIds] = useState<Set<string>>(() => new Set());
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [deletionJobs, setDeletionJobs] = useState<DeletionJobRecord[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [deletedLoaded, setDeletedLoaded] = useState(false);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [deletedError, setDeletedError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastSyncResult, setLastSyncResult] = useState<SyncCatalogResult | null>(null);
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
      (nextItems, nextIds, nextMissingStatusIds) => {
        setCloudItems(nextItems);
        setCloudIds(nextIds);
        setMissingStatusIds(nextMissingStatusIds);
        setProductsError(null);
        setLastSyncedAt(new Date().toISOString());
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
        setDeletedError(null);
        setDeletedLoaded(true);
      },
      (err) => {
        setDeletedError(err.message);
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

  const missingStatusCount = useMemo(() => {
    let count = 0;
    for (const id of missingStatusIds) {
      if (!deletedIds.has(id)) count++;
    }
    return count;
  }, [missingStatusIds, deletedIds]);

  const cloudItemCount = useMemo(() => {
    let count = 0;
    for (const id of cloudIds) {
      if (!deletedIds.has(id)) count++;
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
        if (nextSold) {
          void removeProductFromAllHomepageSections(item.id);
        }
        notify(
          nextSold
            ? `"${item.name}" marked as SOLD and removed from homepage highlights (live).`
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

  const updateProductFields = useCallback(
    async (
      item: ListingItem,
      patch: ProductFieldPatch,
      fieldLabel?: string
    ): Promise<{ ok: true; item: ListingItem } | { ok: false; error: string }> => {
      if (!user || !isAdmin) {
        return { ok: false, error: 'Only verified Super Admins can edit product details.' };
      }
      try {
        const updated = await updateProductFieldsInFirestore(item, patch);
        if (patch.sold === true || patch.status === 'sold') {
          void removeProductFromAllHomepageSections(item.id);
        }
        const labelText = fieldLabel ? `${fieldLabel} updated` : 'Product updated';
        notify(`${labelText} for "${updated.name}" (live for all visitors).`, 'success');
        return { ok: true, item: updated };
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : '';
        let msg = rawMsg;
        try {
          const parsed = JSON.parse(rawMsg) as { error?: string };
          if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
            msg = parsed.error.trim();
          }
        } catch {
          // plain error text
        }
        const lower = msg.toLowerCase();
        const friendly = lower.includes('permission')
          ? 'Permission denied by Firestore rules. Verified Super Admin access required.'
          : msg || `Could not save changes for "${item.name}".`;
        notify(friendly, 'error');
        return { ok: false, error: friendly };
      }
    },
    [user, isAdmin, notify]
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
      if (result.dbDeleted) {
        void removeProductFromAllHomepageSections(item.id);
      }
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
    { ok: true; result: SyncCatalogResult } | { ok: false; error: string; result?: SyncCatalogResult }
  > => {
    if (!user || !isAdmin) {
      return { ok: false, error: 'Super Admin permission required.' };
    }
    try {
      const result = await syncSeedProductsToFirestore(DEFAULT_ITEMS, deletedIds);
      setLastSyncResult(result);
      setLastSyncedAt(result.completedAt);

      if (result.failed > 0) {
        const msg = `Synced ${result.synced} new, ${result.alreadySynced} already synced, ${result.failed} failed (${result.remaining} remaining).`;
        notify(msg, 'warning');
        return { ok: false, error: msg, result };
      }

      const parts: string[] = [];
      if (result.synced > 0) parts.push(`${result.synced} added`);
      if (result.backfilledStatus > 0) parts.push(`${result.backfilledStatus} status updated`);
      if (result.alreadySynced > 0) parts.push(`${result.alreadySynced} already synced`);
      if (result.skippedDeleted > 0) parts.push(`${result.skippedDeleted} deleted skipped`);
      notify(
        parts.length > 0
          ? `Firestore sync verified: ${parts.join(', ')}.`
          : 'All products synchronized with Firestore.',
        'success'
      );
      return { ok: true, result };
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message.trim()
          : 'Could not sync catalog products to Firestore.';
      notify(msg, 'error');
      return { ok: false, error: msg };
    }
  }, [user, isAdmin, deletedIds, notify]);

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
      cloudItemCount,
      deletedIds,
      deletionJobs,
      productsReady: productsLoaded && deletedLoaded,
      productsError,
      deletedError,
      unsyncedSeedCount,
      missingStatusCount,
      lastSyncedAt,
      lastSyncResult,
      pendingToggleIds,
      toast,
      dismissToast,
      notify,
      addProduct,
      toggleSold,
      updateProductFields,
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
      cloudItemCount,
      deletedIds,
      deletionJobs,
      productsLoaded,
      deletedLoaded,
      productsError,
      deletedError,
      unsyncedSeedCount,
      missingStatusCount,
      lastSyncedAt,
      lastSyncResult,
      pendingToggleIds,
      toast,
      dismissToast,
      notify,
      addProduct,
      toggleSold,
      updateProductFields,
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
