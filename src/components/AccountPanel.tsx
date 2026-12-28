import { ChangeEvent, FormEvent, memo, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import { isSupabasePublicImageUrl, validateImageFile } from '../utils/storage';
import { useAuth } from './AuthContext';

export function GoogleMark({ className = 'w-[18px] h-[18px] shrink-0' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export const UserAvatar = memo(function UserAvatar({
  photoURL,
  name,
  sizeClass = 'w-10 h-10',
}: {
  photoURL?: string | null;
  name?: string | null;
  sizeClass?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photoURL]);

  const initial = (name || 'U').trim().charAt(0).toUpperCase() || 'U';

  if (photoURL && !imgFailed) {
    return (
      <img
        src={photoURL}
        alt={name || 'Account avatar'}
        referrerPolicy="no-referrer"
        decoding="async"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover border border-light-outline-variant dark:border-dark-outline-variant shrink-0`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full bg-brand-navy text-pure-white dark:bg-dark-primary dark:text-dark-on-primary text-[14px] font-bold inline-flex items-center justify-center shrink-0`}
    >
      {initial}
    </span>
  );
});

interface AccountPanelProps {
  isHi?: boolean;
  onAfterAction?: () => void;
}

export const AccountPanel = memo(function AccountPanel({
  isHi = false,
  onAfterAction,
}: AccountPanelProps) {
  const {
    user,
    profile,
    authReady,
    authLoading,
    isMasterSuperAdmin,
    isAdmin,
    authError,
    authNotice,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    logout,
    updateProfilePhoto,
    removeProfilePhoto,
    clearAuthError,
    clearAuthNotice,
  } = useAuth();

  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoProgress, setPhotoProgress] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  if (!authReady) {
    return (
      <div className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center gap-2 text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
        <span>{isHi ? 'अकाउंट जाँचा जा रहा है...' : 'Checking account...'}</span>
      </div>
    );
  }

  if (!user) {
    const fieldClass =
      'min-h-[40px] px-3 rounded-[8px] bg-pure-white dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-[13px] text-light-on-surface dark:text-dark-on-surface w-full min-w-0 focus:outline-none focus:ring-2 focus:ring-brand-orange';

    const handleEmailSubmit = async (e: FormEvent) => {
      e.preventDefault();
      const result =
        authMode === 'signup'
          ? await signUpWithEmail(emailInput, passwordInput, fullName)
          : await signInWithEmail(emailInput, passwordInput);
      if (result.ok) {
        setPasswordInput('');
        if (result.needsEmailConfirm) {
          setAuthMode('login');
        }
      }
    };

    return (
      <div className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
        <div className="flex flex-col gap-0.5">
          <p className="text-[14px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            {isHi ? 'आपका अकाउंट' : 'Your Account'}
          </p>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {isHi
              ? 'सेव किए गए सामान और अकाउंट विवरण के लिए साइन इन करें।'
              : 'Sign in to manage your Nagri Resale account.'}
          </p>
        </div>

        <button
          type="button"
          disabled={authLoading}
          onClick={async () => {
            await signInWithGoogle();
          }}
          className="w-full min-h-[44px] px-3.5 rounded-[10px] bg-pure-white dark:bg-dark-surface border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold text-dark-navy dark:text-dark-on-surface inline-flex items-center justify-center gap-2.5 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high disabled:opacity-60 nr-btn-press cursor-pointer"
        >
          {authLoading ? (
            <Loader2 className="w-[18px] h-[18px] animate-spin shrink-0" />
          ) : (
            <GoogleMark />
          )}
          <span>
            {authLoading
              ? isHi
                ? 'साइन इन हो रहा है...'
                : 'Signing in...'
              : isHi
              ? 'Google से जारी रखें'
              : 'Continue with Google'}
          </span>
        </button>

        <div className="flex items-center gap-2">
          <span className="h-px flex-1 bg-light-outline-variant dark:bg-dark-outline-variant" />
          <span className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {isHi ? 'या ईमेल से' : 'or with email'}
          </span>
          <span className="h-px flex-1 bg-light-outline-variant dark:bg-dark-outline-variant" />
        </div>

        <form onSubmit={handleEmailSubmit} className="flex flex-col gap-2">
          {authMode === 'signup' && (
            <input
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={isHi ? 'पूरा नाम' : 'Full name'}
              aria-label={isHi ? 'पूरा नाम' : 'Full name'}
              className={fieldClass}
            />
          )}
          <input
            type="email"
            required
            autoComplete="email"
            value={emailInput}
            onChange={(e) => {
              setEmailInput(e.target.value);
              if (authError) clearAuthError();
            }}
            placeholder={isHi ? 'ईमेल पता' : 'Email address'}
            aria-label={isHi ? 'ईमेल पता' : 'Email address'}
            className={fieldClass}
          />
          <input
            type="password"
            required
            autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
            minLength={authMode === 'signup' ? 6 : undefined}
            value={passwordInput}
            onChange={(e) => {
              setPasswordInput(e.target.value);
              if (authError) clearAuthError();
            }}
            placeholder={isHi ? 'पासवर्ड' : 'Password'}
            aria-label={isHi ? 'पासवर्ड' : 'Password'}
            className={fieldClass}
          />
          <button
            type="submit"
            disabled={authLoading}
            className="w-full min-h-[40px] px-3 rounded-[10px] bg-brand-navy text-pure-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 nr-btn-press cursor-pointer"
          >
            {authLoading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
            <span>
              {authMode === 'signup'
                ? isHi
                  ? 'अकाउंट बनाएं'
                  : 'Create account'
                : isHi
                ? 'साइन इन करें'
                : 'Sign in'}
            </span>
          </button>
        </form>

        <button
          type="button"
          disabled={authLoading}
          onClick={() => {
            clearAuthError();
            clearAuthNotice();
            setAuthMode((prev) => (prev === 'login' ? 'signup' : 'login'));
          }}
          className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface text-center cursor-pointer"
        >
          {authMode === 'signup'
            ? isHi
              ? 'पहले से अकाउंट है? साइन इन करें'
              : 'Already have an account? Sign in'
            : isHi
            ? 'नया अकाउंट बनाएं'
            : 'New here? Create an account'}
        </button>

        {authNotice && (
          <p
            role="status"
            className="text-[12px] font-semibold text-success dark:text-emerald-400 leading-[17px] break-words"
          >
            {authNotice}
          </p>
        )}

        {authError && (
          <p
            role="alert"
            className="text-[12px] font-semibold text-light-error dark:text-dark-error leading-[17px] break-words"
          >
            {authError}
          </p>
        )}
      </div>
    );
  }

  const displayName = profile?.displayName || user.displayName || 'Nagri User';
  const email = profile?.email || user.email || '';
  const photoURL = profile?.photoURL || user.photoURL || '';
  const hasCustomPhoto = isSupabasePublicImageUrl(photoURL);

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      setPhotoError(validationError);
      return;
    }

    setPhotoError(null);
    setPhotoBusy(true);
    setPhotoProgress(1);
    try {
      const res = await updateProfilePhoto(file, setPhotoProgress);
      if (!res.ok) {
        setPhotoError(res.error);
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not update profile picture.');
    } finally {
      setPhotoBusy(false);
      setPhotoProgress(0);
    }
  };

  const handleRemovePhoto = async () => {
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const res = await removeProfilePhoto();
      if (!res.ok) {
        setPhotoError(res.error);
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not remove profile picture.');
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <div className="p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative shrink-0">
          <UserAvatar photoURL={photoURL} name={displayName} sizeClass="w-10 h-10" />
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              void handlePhotoChange(e);
            }}
            className="hidden"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
            {displayName}
          </p>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
            {email}
          </p>
          {isAdmin && (
            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-success dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isMasterSuperAdmin ? 'Master Super Admin – Owner' : 'Super Admin'}
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={photoBusy}
          onClick={() => photoInputRef.current?.click()}
          className="flex-1 min-h-[34px] px-2.5 rounded-[8px] border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center gap-1.5 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high disabled:opacity-60 cursor-pointer"
        >
          {photoBusy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <Camera className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>
            {photoBusy && photoProgress > 0
              ? `Uploading ${photoProgress}%`
              : isHi
              ? 'फोटो बदलें'
              : hasCustomPhoto
              ? 'Replace photo'
              : 'Upload photo'}
          </span>
        </button>

        {hasCustomPhoto && (
          <button
            type="button"
            disabled={photoBusy}
            onClick={() => {
              void handleRemovePhoto();
            }}
            aria-label={isHi ? 'प्रोफ़ाइल फोटो हटाएं' : 'Remove custom profile photo'}
            className="w-[34px] h-[34px] rounded-[8px] bg-light-error-container text-light-on-error-container inline-flex items-center justify-center hover:opacity-90 disabled:opacity-60 cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {photoBusy && photoProgress > 0 && (
        <div className="h-1.5 w-full rounded-full bg-light-surface-container overflow-hidden">
          <div
            className="h-full bg-brand-orange transition-all duration-150"
            style={{ width: `${photoProgress}%` }}
          />
        </div>
      )}

      {photoError && (
        <p
          role="alert"
          className="text-[12px] font-semibold text-light-error dark:text-dark-error leading-[17px] break-words"
        >
          {photoError}
        </p>
      )}

      {authError && (
        <p
          role="alert"
          className="text-[12px] font-semibold text-light-error dark:text-dark-error leading-[17px] break-words"
        >
          {authError}
        </p>
      )}

      <button
        type="button"
        disabled={authLoading}
        onClick={async () => {
          await logout();
          onAfterAction?.();
        }}
        className="w-full min-h-[40px] px-3 rounded-[10px] border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center gap-2 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high disabled:opacity-60 nr-btn-press cursor-pointer"
      >
        {authLoading ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
        ) : (
          <LogOut className="w-4 h-4 shrink-0" />
        )}
        <span>{isHi ? 'लॉग आउट' : 'Log out'}</span>
      </button>
    </div>
  );
});
