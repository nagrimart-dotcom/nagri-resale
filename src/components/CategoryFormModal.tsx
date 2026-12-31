import { ChangeEvent, FormEvent, memo, useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { CategoryRecord } from '../types';
import {
  createCategory,
  MAX_CATEGORY_DESCRIPTION_LENGTH,
  MAX_CATEGORY_NAME_LENGTH,
  updateCategory,
  validateCategoryInput,
} from '../utils/categories';
import { validateImageFile } from '../utils/storage';
import { SafeImage } from './SafeImage';

interface CategoryFormModalProps {
  open: boolean;
  editingCategory?: CategoryRecord | null;
  onClose: () => void;
  onSaved: (category: CategoryRecord, isEdit: boolean) => void;
}

export const CategoryFormModal = memo(function CategoryFormModal({
  open,
  editingCategory = null,
  onClose,
  onSaved,
}: CategoryFormModalProps) {
  const isEdit = Boolean(editingCategory);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const localObjectUrlRef = useRef<string | null>(null);

  const revokeLocalPreview = () => {
    if (localObjectUrlRef.current) {
      URL.revokeObjectURL(localObjectUrlRef.current);
      localObjectUrlRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      revokeLocalPreview();
      return;
    }
    setName(editingCategory?.name || '');
    setDescription(editingCategory?.description || '');
    setSelectedFile(null);
    revokeLocalPreview();
    setPreviewUrl(editingCategory?.image_url || '');
    setUploadProgress(0);
    setSaving(false);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';

    const focusTimer = window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 50);

    return () => {
      window.clearTimeout(focusTimer);
      revokeLocalPreview();
    };
  }, [open, editingCategory]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      setError(validationError);
      e.target.value = '';
      return;
    }

    revokeLocalPreview();
    const objUrl = URL.createObjectURL(file);
    localObjectUrlRef.current = objUrl;
    setSelectedFile(file);
    setPreviewUrl(objUrl);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const validated = validateCategoryInput(name, description);
    if (validated.error) {
      setError(validated.error);
      return;
    }

    if (!isEdit && !selectedFile) {
      setError('Please upload a category image.');
      return;
    }

    setSaving(true);
    setUploadProgress(selectedFile ? 1 : 0);

    try {
      if (editingCategory) {
        const updated = await updateCategory({
          existing: editingCategory,
          name: validated.name,
          description: validated.description || '',
          newImageFile: selectedFile,
          onProgress: (pct) => setUploadProgress(pct),
        });
        onSaved(updated, true);
      } else if (selectedFile) {
        const created = await createCategory({
          name: validated.name,
          description: validated.description || '',
          imageFile: selectedFile,
          onProgress: (pct) => setUploadProgress(pct),
        });
        onSaved(created, false);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save category. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'min-h-[46px] px-3 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[16px] sm:text-[14px] w-full min-w-0 focus:outline-none focus:ring-2 focus:ring-brand-orange';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-modal-title"
    >
      <button
        type="button"
        aria-label="Close modal"
        disabled={saving}
        onClick={onClose}
        className="absolute inset-0 bg-dark-navy/55 backdrop-blur-[2px] cursor-pointer disabled:cursor-not-allowed"
      />

      <div className="relative z-10 w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-5 sm:p-6 nr-fade-up">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2
              id="category-modal-title"
              className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface"
            >
              {isEdit ? 'Edit Category' : 'Add New Category'}
            </h2>
            <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              Saved directly to Firebase and shown live on the storefront.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container inline-flex items-center justify-center text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high disabled:opacity-50 cursor-pointer shrink-0"
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface">
              Category Name *
            </span>
            <input
              ref={nameInputRef}
              type="text"
              required
              disabled={saving}
              maxLength={MAX_CATEGORY_NAME_LENGTH}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Television, Furniture, Gaming Console"
              className={inputClass}
            />
          </label>

          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                Category Image {isEdit ? '(optional to replace)' : '*'}
              </span>
              <span className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Auto-optimized • Max 5 MB
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3">
              <div className="w-full sm:w-28 h-28 rounded-[10px] bg-pure-white border border-light-outline-variant flex items-center justify-center overflow-hidden shrink-0">
                {previewUrl ? (
                  <SafeImage
                    src={previewUrl}
                    alt="Category preview"
                    priority={true}
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <ImagePlus className="w-8 h-8 text-light-on-surface-variant/60" />
                )}
              </div>

              <div className="flex flex-col gap-2 min-w-0 flex-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                  disabled={saving}
                  onChange={handleFileChange}
                  className="text-[13px] w-full file:mr-2.5 file:py-2 file:px-3 file:rounded-[8px] file:border-0 file:bg-brand-navy file:text-pure-white file:text-[13px] file:font-semibold file:cursor-pointer disabled:opacity-50"
                />
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {selectedFile
                    ? `Selected: ${selectedFile.name}`
                    : isEdit
                    ? 'Leave empty to keep the current category image.'
                    : 'JPG, PNG, WebP, GIF, or AVIF. Stored in Firebase Storage.'}
                </p>
              </div>
            </div>

            {saving && selectedFile && uploadProgress > 0 && (
              <div className="flex flex-col gap-1 pt-0.5">
                <div className="h-2 w-full rounded-full bg-light-surface-container overflow-hidden">
                  <div
                    className="h-full bg-brand-orange transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <span className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant text-right tabular-nums">
                  Uploading image... {uploadProgress}%
                </span>
              </div>
            )}
          </div>

          <label className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                Category Description (optional)
              </span>
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {description.length}/{MAX_CATEGORY_DESCRIPTION_LENGTH}
              </span>
            </div>
            <textarea
              rows={3}
              disabled={saving}
              maxLength={MAX_CATEGORY_DESCRIPTION_LENGTH}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description shown on category cards (optional)"
              className="px-3 py-2.5 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[16px] sm:text-[14px] w-full min-w-0 resize-none focus:outline-none focus:ring-2 focus:ring-brand-orange"
            />
          </label>

          {error && (
            <p
              role="alert"
              className="rounded-[10px] bg-light-error-container text-light-on-error-container px-3 py-2.5 text-[13px] font-semibold break-words"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[46px] px-5 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container disabled:opacity-50 cursor-pointer nr-btn-press"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[46px] px-5 rounded-[10px] bg-brand-orange text-on-brand-orange text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 cursor-pointer nr-btn-press"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
              <span>{saving ? 'Saving...' : isEdit ? 'Update Category' : 'Save Category'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
});
