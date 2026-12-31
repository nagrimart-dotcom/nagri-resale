import { memo, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { formatINR } from '../data/seed';
import { ListingItem, ProductDeleteResult } from '../types';
import { partitionProductImages } from '../utils/githubPath';

interface DeleteProductModalProps {
  item: ListingItem | null;
  allItems: ListingItem[];
  onCancel: () => void;
  onConfirm: (item: ListingItem) => Promise<ProductDeleteResult>;
}

export const DeleteProductModal = memo(function DeleteProductModal({
  item,
  allItems,
  onCancel,
  onConfirm,
}: DeleteProductModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [result, setResult] = useState<ProductDeleteResult | null>(null);

  useEffect(() => {
    setDeleting(false);
    setResult(null);
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, deleting, onCancel]);

  const partitioned = useMemo(() => {
    if (!item) {
      return {
        exclusiveRepoPaths: [],
        sharedRepoPaths: [],
        exclusiveExternalUrls: [],
        sharedExternalUrls: [],
      };
    }
    return partitionProductImages(item, allItems);
  }, [item, allItems]);

  if (!item) return null;

  const handleConfirm = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      const outcome = await onConfirm(item);
      if (outcome.ok) {
        onCancel();
      } else {
        setResult(outcome);
      }
    } catch (err) {
      setResult({
        ok: false,
        dbDeleted: false,
        githubStatus: 'failed',
        deletedRepoPaths: [],
        alreadyMissingRepoPaths: [],
        skippedSharedPaths: partitioned.sharedRepoPaths,
        failedRepoPaths: partitioned.exclusiveRepoPaths,
        firebaseImageErrors: [],
        error: err instanceof Error ? err.message : 'Unexpected deletion error.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const hasSharedImages =
    partitioned.sharedRepoPaths.length > 0 || partitioned.sharedExternalUrls.length > 0;
  const totalExclusiveImages =
    partitioned.exclusiveRepoPaths.length + partitioned.exclusiveExternalUrls.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-product-modal-title"
      aria-describedby="delete-product-modal-desc"
    >
      <button
        type="button"
        aria-label="Cancel deletion"
        disabled={deleting}
        onClick={onCancel}
        className="absolute inset-0 bg-dark-navy/60 backdrop-blur-[2px] cursor-pointer disabled:cursor-not-allowed"
      />

      <div className="relative z-10 w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-5 sm:p-6 flex flex-col gap-4 nr-fade-up">
        {result ? (
          <>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container inline-flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex flex-col gap-1">
                <h2
                  id="delete-product-modal-title"
                  className="font-headline text-[18px] font-bold text-light-on-surface dark:text-dark-on-surface"
                >
                  {result.dbDeleted
                    ? 'Product Removed — Image Cleanup Incomplete'
                    : 'Deletion Failed'}
                </h2>
                <p
                  id="delete-product-modal-desc"
                  className="text-[13px] leading-[19px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-words"
                >
                  {result.error || 'Could not complete the full deletion.'}
                </p>
              </div>
            </div>

            <div className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3.5 text-[13px] flex flex-col gap-1.5">
              <div className="flex items-center gap-2 font-semibold">
                {result.dbDeleted ? (
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-light-error shrink-0" />
                )}
                <span>
                  Database record:{' '}
                  {result.dbDeleted
                    ? 'Removed live across website'
                    : 'Still intact (not removed)'}
                </span>
              </div>

              {result.deletedRepoPaths.length > 0 && (
                <p className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Deleted from GitHub: {result.deletedRepoPaths.length} file(s).
                </p>
              )}

              {result.failedRepoPaths.length > 0 && (
                <p className="text-light-error dark:text-dark-error font-medium break-all">
                  Pending retry in Admin → Pending Image Deletions:{' '}
                  {result.failedRepoPaths.join(', ')}
                </p>
              )}

              {result.skippedSharedPaths.length > 0 && (
                <p className="text-success dark:text-emerald-400 font-medium break-all">
                  Kept shared image(s): {result.skippedSharedPaths.join(', ')}
                </p>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[44px] px-5 rounded-[10px] bg-brand-navy text-pure-white text-[14px] font-semibold cursor-pointer hover:opacity-95 nr-btn-press"
              >
                Close
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container inline-flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex flex-col gap-1">
                <h2
                  id="delete-product-modal-title"
                  className="font-headline text-[18px] sm:text-[19px] font-bold text-light-on-surface dark:text-dark-on-surface break-words"
                >
                  Are you sure you want to permanently delete {item.name}?
                </h2>
                <p
                  id="delete-product-modal-desc"
                  className="text-[13px] leading-[19px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  This action cannot be undone. The following information will be permanently
                  deleted:
                </p>
              </div>
            </div>

            <ul className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3.5 text-[13px] leading-[20px] text-light-on-surface dark:text-dark-on-surface list-disc pl-8 space-y-1">
              <li className="break-words">
                <strong>Product name:</strong> {item.name}
              </li>
              <li>
                <strong>Product price:</strong>{' '}
                <span className="tabular-nums">{formatINR(item.price)}</span>
              </li>
              <li>
                <strong>Product description &amp; specifications</strong>
              </li>
              <li className="break-all">
                <strong>Product database record:</strong> {item.id}
              </li>
              <li>
                <strong>Associated product image(s):</strong>{' '}
                {totalExclusiveImages > 0
                  ? `${totalExclusiveImages} exclusive image(s) will be deleted`
                  : 'No exclusive image files to delete'}
              </li>
              <li>
                <strong>Product listing, saved references &amp; other product-specific data</strong>
              </li>
            </ul>

            {hasSharedImages && (
              <div className="rounded-[12px] bg-success-container text-on-success-container p-3 text-[12px] leading-[18px] font-semibold flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Shared image protection: {partitioned.sharedRepoPaths.length + partitioned.sharedExternalUrls.length}{' '}
                  image(s) used by another active listing will be kept safe and will NOT be
                  deleted.
                </span>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={onCancel}
                className="min-h-[46px] px-5 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold tracking-wide text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-50 cursor-pointer nr-btn-press"
              >
                CANCEL
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  void handleConfirm();
                }}
                className="min-h-[46px] px-5 rounded-[10px] bg-light-error text-pure-white text-[14px] font-semibold tracking-wide inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 cursor-pointer nr-btn-press"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>{deleting ? 'DELETING...' : 'DELETE PERMANENTLY'}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
});
