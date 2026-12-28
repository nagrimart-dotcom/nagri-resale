import { FormEvent, memo, useCallback, useEffect, useState } from 'react';
import { Loader2, Lock, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from './AuthContext';
import {
  authorizeSuperAdmin,
  fetchSuperAdmins,
  MASTER_SUPER_ADMIN_EMAIL,
  revokeSuperAdmin,
  SuperAdminEntry,
} from '../utils/superAdmins';

interface ManageSuperAdminsSectionProps {
  onNotify: (msg: string) => void;
}

export const ManageSuperAdminsSection = memo(function ManageSuperAdminsSection({
  onNotify,
}: ManageSuperAdminsSectionProps) {
  const { user, isMasterSuperAdmin } = useAuth();
  const [entries, setEntries] = useState<SuperAdminEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmRemoveEmail, setConfirmRemoveEmail] = useState<string | null>(null);
  const [removingEmail, setRemovingEmail] = useState<string | null>(null);

  const loadAdmins = useCallback(async () => {
    if (!user || !isMasterSuperAdmin) return;
    setLoading(true);
    setLoadError(null);
    try {
      const list = await fetchSuperAdmins();
      setEntries(list);
    } catch (err) {
      console.error('Failed to load Super Admins:', err);
      setLoadError('Could not load authorized Super Admins right now.');
    } finally {
      setLoading(false);
    }
  }, [user, isMasterSuperAdmin]);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  if (!user || !isMasterSuperAdmin) {
    return null;
  }

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      const result = await authorizeSuperAdmin(emailInput, user);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      setEntries((prev) =>
        [...prev, result.entry].sort((a, b) => a.email.localeCompare(b.email))
      );
      setEmailInput('');
      onNotify(`Authorized ${result.entry.email} as Super Admin.`);
    } catch (err) {
      console.error('Failed to authorize Super Admin:', err);
      setFormError('Permission denied or network error. Could not add Super Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (email: string) => {
    setFormError(null);
    setRemovingEmail(email);
    try {
      const result = await revokeSuperAdmin(email, user);
      if (!result.ok) {
        setFormError(result.error);
        return;
      }
      setEntries((prev) => prev.filter((item) => item.email !== email));
      setConfirmRemoveEmail(null);
      onNotify(`Removed ${email} from Super Admins.`);
    } catch (err) {
      console.error('Failed to remove Super Admin:', err);
      setFormError('Could not remove Super Admin. Please try again.');
    } finally {
      setRemovingEmail(null);
    }
  };

  const inputClass =
    'min-h-[46px] sm:min-h-12 px-3 rounded-[10px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[16px] sm:text-[14px] w-full min-w-0 focus:outline-none focus:ring-2 focus:ring-brand-orange';

  return (
    <section
      aria-labelledby="manage-super-admins-heading"
      className="rounded-[20px] bg-light-surface dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant p-4 sm:p-6 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2
            id="manage-super-admins-heading"
            className="font-headline nr-section-title font-bold text-light-on-surface dark:text-dark-on-surface"
          >
            Manage Super Admins
          </h2>
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Only Master Super Admin – Owner can authorize or remove additional Super Admin Gmail accounts.
          </p>
        </div>
        <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">
          {entries.length + 1} authorized
        </span>
      </div>

      {/* Permanently Protected Master Super Admin Card */}
      <div className="rounded-[12px] bg-success-container/60 border border-success/30 p-3.5 flex flex-wrap items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-brand-navy text-pure-white inline-flex items-center justify-center shrink-0">
            <ShieldCheck className="w-[18px] h-[18px]" />
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-on-success-container">
              Master Super Admin – Owner
            </p>
            <p className="text-[13px] text-on-success-container/90 truncate">
              {MASTER_SUPER_ADMIN_EMAIL}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[8px] bg-pure-white/80 text-on-success-container text-[12px] font-semibold shrink-0">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>Protected</span>
        </span>
      </div>

      {/* Add Super Admin Form */}
      <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="email"
          required
          value={emailInput}
          onChange={(e) => {
            setEmailInput(e.target.value);
            if (formError) setFormError(null);
          }}
          placeholder="Enter Gmail address (e.g. partner@gmail.com)"
          aria-label="New Super Admin Gmail address"
          className={inputClass}
        />
        <button
          type="submit"
          disabled={submitting}
          className="min-h-[46px] sm:min-h-12 px-5 rounded-[10px] bg-brand-navy text-pure-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 nr-btn-press cursor-pointer whitespace-nowrap shrink-0"
        >
          {submitting ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <UserPlus className="w-4 h-4 shrink-0" />
          )}
          <span>{submitting ? 'Adding...' : 'Add Super Admin'}</span>
        </button>
      </form>

      {formError && (
        <p
          role="alert"
          className="text-[13px] font-semibold text-light-error dark:text-dark-error break-words"
        >
          {formError}
        </p>
      )}

      {/* Authorized Super Admin List */}
      <div className="flex flex-col gap-2">
        {loading ? (
          <div className="py-4 flex items-center justify-center gap-2 text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>Loading authorized Super Admins...</span>
          </div>
        ) : loadError ? (
          <div className="rounded-[12px] bg-light-error-container/50 p-3 flex flex-wrap items-center justify-between gap-2 text-[13px] text-light-on-error-container">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => {
                void loadAdmins();
              }}
              className="px-3 py-1 rounded-[6px] bg-light-surface text-light-on-surface text-[12px] font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : entries.length === 0 ? (
          <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant py-2">
            No additional Super Admins have been authorized yet.
          </p>
        ) : (
          entries.map((entry) => {
            const isConfirming = confirmRemoveEmail === entry.email;
            const isRemoving = removingEmail === entry.email;
            return (
              <div
                key={entry.email}
                className="rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container p-3 flex flex-col min-[460px]:flex-row min-[460px]:items-center justify-between gap-2 border border-light-outline-variant dark:border-dark-outline-variant min-w-0"
              >
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                    {entry.email}
                  </p>
                  <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Super Admin
                  </p>
                </div>

                {isConfirming ? (
                  <div className="flex items-center gap-1.5 shrink-0 self-end min-[460px]:self-auto">
                    <button
                      type="button"
                      disabled={isRemoving}
                      onClick={() => {
                        void handleRemove(entry.email);
                      }}
                      className="min-h-[36px] px-3 rounded-[6px] bg-light-error text-light-on-error text-[12px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {isRemoving ? 'Removing...' : 'Confirm Remove'}
                    </button>
                    <button
                      type="button"
                      disabled={isRemoving}
                      onClick={() => setConfirmRemoveEmail(null)}
                      className="min-h-[36px] px-3 rounded-[6px] border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveEmail(entry.email)}
                    className="min-h-[36px] px-3 rounded-[6px] bg-light-error-container text-light-on-error-container text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 nr-btn-press shrink-0 self-end min-[460px]:self-auto whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
});
