import { ChangeEvent, memo, useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, Trash2, Upload } from 'lucide-react';
import { MarketType } from '../types';
import {
  deleteImageByUrl,
  getListingBucket,
  isFirebaseStorageUrl,
  MAX_LISTING_IMAGES,
  replaceImageInFirebase,
  uploadImageToFirebase,
  validateImageFile,
} from '../utils/storage';
import { SafeImage } from './SafeImage';

interface QueuedPreview {
  id: string;
  file: File;
  previewUrl: string;
  progress: number;
  status: 'pending' | 'uploading' | 'error';
  error?: string;
}

interface ListingImageManagerProps {
  market: MarketType;
  listingId?: string;
  images: string[];
  onChange: (nextImages: string[]) => void;
  onUploadingChange?: (isUploading: boolean) => void;
  label?: string;
}

export const ListingImageManager = memo(function ListingImageManager({
  market,
  listingId,
  images,
  onChange,
  onUploadingChange,
  label = 'Photos',
}: ListingImageManagerProps) {
  const [queue, setQueue] = useState<QueuedPreview[]>([]);
  const [uploadingQueue, setUploadingQueue] = useState(false);
  const [busyUrl, setBusyUrl] = useState<string | null>(null);
  const [replaceProgress, setReplaceProgress] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const addInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetRef = useRef<string | null>(null);
  const queueRef = useRef<QueuedPreview[]>([]);

  const bucket = getListingBucket(market);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    onUploadingChange?.(uploadingQueue || busyUrl !== null);
  }, [uploadingQueue, busyUrl, onUploadingChange]);

  // Revoke any object URLs created for local previews on unmount.
  useEffect(() => {
    return () => {
      for (const item of queueRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  const remainingSlots = Math.max(0, MAX_LISTING_IMAGES - images.length - queue.length);

  const handleSelectFiles = (e: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    if (files.length > remainingSlots) {
      setErrorMsg(
        `You can add up to ${remainingSlots} more ${remainingSlots === 1 ? 'image' : 'images'} (max ${MAX_LISTING_IMAGES} per listing).`
      );
    }

    const accepted = files.slice(0, remainingSlots);
    const newPreviews: QueuedPreview[] = [];
    const errors: string[] = [];

    for (const file of accepted) {
      const err = validateImageFile(file);
      if (err) {
        errors.push(err);
        continue;
      }
      newPreviews.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        progress: 0,
        status: 'pending',
      });
    }

    if (errors.length > 0) {
      setErrorMsg(errors[0]);
    }

    if (newPreviews.length > 0) {
      setQueue((prev) => [...prev, ...newPreviews]);
    }
  };

  const handleRemoveQueued = (id: string) => {
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.id !== id);
    });
  };

  const handleUploadQueue = async () => {
    const pendingItems = queue.filter((q) => q.status === 'pending' || q.status === 'error');
    if (pendingItems.length === 0) return;

    setErrorMsg(null);
    setUploadingQueue(true);

    const uploadedUrls: string[] = [];

    for (const item of pendingItems) {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: 'uploading', progress: 1, error: undefined } : q
        )
      );

      try {
        const result = await uploadImageToFirebase({
          file: item.file,
          bucket,
          folder: listingId,
          onProgress: (pct) => {
            setQueue((prev) =>
              prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q))
            );
          },
        });
        uploadedUrls.push(result.publicUrl);
        URL.revokeObjectURL(item.previewUrl);
        setQueue((prev) => prev.filter((q) => q.id !== item.id));
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed.';
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: 'error', progress: 0, error: message } : q
          )
        );
        setErrorMsg(message);
      }
    }

    if (uploadedUrls.length > 0) {
      onChange([...images, ...uploadedUrls]);
    }

    setUploadingQueue(false);
  };

  const handleTriggerReplace = (url: string) => {
    setErrorMsg(null);
    replaceTargetRef.current = url;
    replaceInputRef.current?.click();
  };

  const handleReplaceFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetUrl = replaceTargetRef.current;
    e.target.value = '';
    replaceTargetRef.current = null;

    if (!file || !targetUrl) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setErrorMsg(null);
    setBusyUrl(targetUrl);
    setReplaceProgress(1);

    try {
      const result = await replaceImageInFirebase({
        oldUrl: targetUrl,
        file,
        bucket,
        folder: listingId,
        onProgress: setReplaceProgress,
      });
      onChange(images.map((url) => (url === targetUrl ? result.publicUrl : url)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not replace image.');
    } finally {
      setBusyUrl(null);
      setReplaceProgress(0);
    }
  };

  const handleDeleteUploaded = async (targetUrl: string) => {
    setErrorMsg(null);
    setBusyUrl(targetUrl);

    try {
      if (isFirebaseStorageUrl(targetUrl)) {
        const res = await deleteImageByUrl(targetUrl);
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
      }
      onChange(images.filter((url) => url !== targetUrl));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete image.');
    } finally {
      setBusyUrl(null);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface">
          {label} ({images.length}/{MAX_LISTING_IMAGES})
        </span>
        <span className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Bucket: {bucket} • Max 5 MB
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={addInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleSelectFiles}
          disabled={remainingSlots === 0 || uploadingQueue}
          className="text-[13px] flex-1 min-w-0 file:mr-2 file:py-1.5 file:px-3 file:rounded-[8px] file:border-0 file:bg-light-primary file:text-light-on-primary file:text-[13px] file:font-semibold file:cursor-pointer disabled:opacity-50"
        />

        <input
          ref={replaceInputRef}
          type="file"
          accept="image/*"
          onChange={handleReplaceFile}
          className="hidden"
        />

        {queue.length > 0 && (
          <button
            type="button"
            disabled={uploadingQueue}
            onClick={() => {
              void handleUploadQueue();
            }}
            className="min-h-[38px] px-3.5 rounded-[8px] bg-brand-orange text-on-brand-orange text-[13px] font-semibold inline-flex items-center gap-1.5 hover:opacity-95 disabled:opacity-60 nr-btn-press cursor-pointer shrink-0"
          >
            {uploadingQueue ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Upload className="w-4 h-4 shrink-0" />
            )}
            <span>
              {uploadingQueue
                ? 'Uploading...'
                : `Upload ${queue.length} ${queue.length === 1 ? 'photo' : 'photos'}`}
            </span>
          </button>
        )}
      </div>

      {errorMsg && (
        <p
          role="alert"
          className="text-[12px] font-semibold text-light-error dark:text-dark-error break-words"
        >
          {errorMsg}
        </p>
      )}

      {/* Local Previews Before Upload */}
      {queue.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Preview (ready to upload)
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {queue.map((item) => (
              <div
                key={item.id}
                className="relative rounded-[10px] bg-pure-white border border-dashed border-brand-orange/70 p-1.5 flex flex-col gap-1 overflow-hidden"
              >
                <div className="relative aspect-[4/3] w-full flex items-center justify-center overflow-hidden rounded-[6px] bg-light-surface-container-low">
                  <SafeImage
                    src={item.previewUrl}
                    alt={item.file.name}
                    priority={true}
                    compact={true}
                    className="max-h-full max-w-full object-contain"
                  />
                  {item.status !== 'uploading' && (
                    <button
                      type="button"
                      onClick={() => handleRemoveQueued(item.id)}
                      aria-label={`Remove ${item.file.name}`}
                      className="absolute top-1 right-1 w-7 h-7 rounded-full bg-dark-navy/75 text-pure-white inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {item.status === 'uploading' && (
                  <div className="flex flex-col gap-0.5 px-0.5">
                    <div className="h-1.5 w-full rounded-full bg-light-surface-container overflow-hidden">
                      <div
                        className="h-full bg-brand-orange transition-all duration-150"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-semibold text-dark-navy text-right tabular-nums">
                      {item.progress}%
                    </span>
                  </div>
                )}

                {item.status === 'pending' && (
                  <span className="text-[10px] font-semibold text-light-on-surface-variant truncate px-0.5">
                    {item.file.name}
                  </span>
                )}

                {item.status === 'error' && (
                  <span className="text-[10px] font-semibold text-light-error truncate px-0.5">
                    Failed — retry
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Uploaded Images */}
      {images.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {images.map((url, idx) => {
            const isBusy = busyUrl === url;
            return (
              <div
                key={`${url}-${idx}`}
                className="relative rounded-[10px] bg-pure-white border border-light-outline-variant p-1.5 flex flex-col gap-1 overflow-hidden"
              >
                <div className="relative aspect-[4/3] w-full flex items-center justify-center overflow-hidden rounded-[6px] bg-light-surface-container-low">
                  <SafeImage
                    src={url}
                    alt={`Uploaded ${idx + 1}`}
                    priority={true}
                    compact={true}
                    className="max-h-full max-w-full object-contain"
                  />
                  {idx === 0 && (
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded-[4px] bg-brand-navy/85 text-pure-white text-[10px] font-semibold">
                      Cover
                    </span>
                  )}
                  {isBusy && (
                    <div className="absolute inset-0 bg-dark-navy/60 flex flex-col items-center justify-center gap-1 px-2">
                      <Loader2 className="w-5 h-5 text-pure-white animate-spin" />
                      {replaceProgress > 0 && (
                        <span className="text-[11px] font-semibold text-pure-white tabular-nums">
                          {replaceProgress}%
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={isBusy || uploadingQueue}
                    onClick={() => handleTriggerReplace(url)}
                    className="flex-1 min-h-[30px] px-2 rounded-[6px] bg-light-surface-container text-light-on-primary-container text-[11px] font-semibold inline-flex items-center justify-center gap-1 hover:bg-light-surface-container-high disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3 shrink-0" />
                    <span>Replace</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || uploadingQueue}
                    onClick={() => {
                      void handleDeleteUploaded(url);
                    }}
                    aria-label={`Delete photo ${idx + 1}`}
                    className="w-[30px] h-[30px] rounded-[6px] bg-light-error-container text-light-on-error-container inline-flex items-center justify-center hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});
