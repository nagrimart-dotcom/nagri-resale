import { memo, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  FolderPlus,
  Loader2,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { CategoryRecord, ListingItem } from '../types';
import { deleteCategory } from '../utils/categories';
import { useCategories } from './CategoriesContext';

interface ManageCategoriesSectionProps {
  items: ListingItem[];
  onAddNew: () => void;
  onEdit: (category: CategoryRecord) => void;
  onNotify: (msg: string) => void;
}

export const ManageCategoriesSection = memo(function ManageCategoriesSection({
  items,
  onAddNew,
  onEdit,
  onNotify,
}: ManageCategoriesSectionProps) {
  const { categories, loading, error, tableMissing, refreshCategories, removeCategoryLocal } =
    useCategories();
  const [confirmTarget, setConfirmTarget] = useState<CategoryRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const countByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      const key = item.category.trim().toLowerCase();
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [items]);

  useEffect(() => {
    if (!confirmTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        setConfirmTarget(null);
        setDeleteError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmTarget, deleting]);

  const handleConfirmDelete = async () => {
    if (!confirmTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteCategory(confirmTarget);
      removeCategoryLocal(confirmTarget.id);
      onNotify(`Deleted category "${confirmTarget.name}".`);
      setConfirmTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete category.');
    } finally {
      setDeleting(false);
    }
  };

  const targetProductCount = confirmTarget
    ? countByCategory.get(confirmTarget.name.trim().toLowerCase()) || 0
    : 0;

  return (
    <div className="rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-4 sm:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface">
            Manage Categories
          </h2>
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Dynamic categories loaded from Supabase and displayed live across Nagri Resale.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              void refreshCategories();
            }}
            aria-label="Refresh categories"
            className="min-h-[40px] px-3 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-50 cursor-pointer nr-btn-press"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={onAddNew}
            className="min-h-[40px] px-3.5 rounded-[10px] bg-brand-orange text-on-brand-orange text-[13px] font-semibold inline-flex items-center gap-1.5 hover:opacity-95 cursor-pointer nr-btn-press whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4 shrink-0" />
            <span>Add New Category</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[12px] bg-light-error-container text-light-on-error-container p-3.5 text-[13px] font-semibold flex items-start gap-2.5"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="min-w-0 flex flex-col gap-1">
            <span>{error}</span>
            {tableMissing && (
              <span className="font-normal text-[12px] opacity-90">
                Run <code>supabase-categories-setup.sql</code> in Supabase Dashboard → SQL Editor,
                and make sure Firebase Third-Party Auth (<code>modern-ground-67jcg</code>) is
                enabled.
              </span>
            )}
          </div>
        </div>
      )}

      {loading && categories.length === 0 ? (
        <div className="py-8 flex items-center justify-center gap-2 text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <Loader2 className="w-5 h-5 animate-spin text-brand-orange" />
          <span>Loading categories from Supabase...</span>
        </div>
      ) : categories.length === 0 ? (
        <div className="rounded-[14px] bg-light-surface-container-low dark:bg-dark-surface-container border border-dashed border-light-outline-variant dark:border-dark-outline-variant p-6 text-center flex flex-col items-center gap-2">
          <p className="text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            No custom categories yet
          </p>
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
            Click &ldquo;Add New Category&rdquo; to publish categories like Television, Furniture,
            Washing Machine, Camera, or Gaming Console directly to Supabase.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {categories.map((cat) => {
            const productCount = countByCategory.get(cat.name.trim().toLowerCase()) || 0;
            return (
              <div
                key={cat.id}
                className="rounded-[14px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3 flex items-center justify-between gap-3 min-w-0"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-14 h-14 rounded-[10px] bg-pure-white border border-light-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                    <img
                      src={cat.image_url}
                      alt={cat.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain p-1"
                    />
                  </div>
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <p className="font-title text-[15px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                      {cat.name}
                    </p>
                    {cat.description && (
                      <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                        {cat.description}
                      </p>
                    )}
                    <span className="text-[11px] font-semibold text-light-primary dark:text-dark-primary tabular-nums">
                      {productCount} {productCount === 1 ? 'listing' : 'listings'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onEdit(cat)}
                    aria-label={`Edit ${cat.name}`}
                    title="Edit category"
                    className="w-[38px] h-[38px] rounded-[8px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high cursor-pointer nr-btn-press"
                  >
                    <Pencil className="w-[17px] h-[17px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setConfirmTarget(cat);
                    }}
                    aria-label={`Delete ${cat.name}`}
                    title="Delete category"
                    className="w-[38px] h-[38px] rounded-[8px] bg-light-error-container text-light-on-error-container inline-flex items-center justify-center hover:opacity-90 cursor-pointer nr-btn-press"
                  >
                    <Trash2 className="w-[17px] h-[17px]" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* In-page Delete Confirmation Modal */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-category-title"
        >
          <button
            type="button"
            aria-label="Cancel delete"
            disabled={deleting}
            onClick={() => {
              setConfirmTarget(null);
              setDeleteError(null);
            }}
            className="absolute inset-0 bg-dark-navy/55 backdrop-blur-[2px] cursor-pointer disabled:cursor-not-allowed"
          />

          <div className="relative z-10 w-full max-w-md rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-5 sm:p-6 flex flex-col gap-4 nr-fade-up">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-light-error-container text-light-on-error-container inline-flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex flex-col gap-1">
                <h3
                  id="delete-category-title"
                  className="font-headline text-[18px] font-bold text-light-on-surface dark:text-dark-on-surface"
                >
                  Delete &ldquo;{confirmTarget.name}&rdquo;?
                </h3>
                <p className="text-[13px] leading-[19px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  This removes the category from Supabase and deletes its category image.
                </p>
              </div>
            </div>

            {targetProductCount > 0 && (
              <div className="rounded-[12px] bg-brand-orange/15 border border-brand-orange/40 p-3 text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                Warning: {targetProductCount}{' '}
                {targetProductCount === 1 ? 'product currently uses' : 'products currently use'}{' '}
                this category. Deleting the category will NOT delete those products — they will
                remain safely in your inventory.
              </div>
            )}

            {deleteError && (
              <p
                role="alert"
                className="rounded-[10px] bg-light-error-container text-light-on-error-container px-3 py-2 text-[13px] font-semibold break-words"
              >
                {deleteError}
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setConfirmTarget(null);
                  setDeleteError(null);
                }}
                className="min-h-[44px] px-4 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-50 cursor-pointer nr-btn-press"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  void handleConfirmDelete();
                }}
                className="min-h-[44px] px-4 rounded-[10px] bg-light-error text-pure-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 cursor-pointer nr-btn-press"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>{deleting ? 'Deleting...' : 'Delete Category'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
