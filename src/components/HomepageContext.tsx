import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { HomepageDisplayMode, HomepageSectionRecord } from '../types';
import {
  BUILTIN_SECTION_IDS,
  deleteCustomHomepageSection,
  getDefaultBuiltinSections,
  makeCustomSectionId,
  MAX_SECTION_PRODUCTS,
  reorderHomepageSectionsInFirestore,
  subscribeHomepageSections,
  upsertHomepageSection,
} from '../utils/homepageSections';
import { useAuth } from './AuthContext';

interface HomepageContextValue {
  sections: HomepageSectionRecord[];
  cloudSectionIds: Set<string>;
  featuredProductIds: Set<string>;
  homepageReady: boolean;
  homepageError: string | null;
  savingSectionId: string | null;
  toggleFeaturedProduct: (productId: string) => Promise<{ ok: true; featured: boolean } | { ok: false; error: string }>;
  saveSectionProducts: (sectionId: string, productIds: string[]) => Promise<{ ok: true } | { ok: false; error: string }>;
  setFreshArrivalsMode: (mode: HomepageDisplayMode) => Promise<{ ok: true } | { ok: false; error: string }>;
  updateSectionMeta: (
    sectionId: string,
    patch: { name?: string; isActive?: boolean; imageUrl?: string; displayMode?: HomepageDisplayMode }
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  createCustomSection: (params: {
    name: string;
    imageUrl?: string;
    productIds?: string[];
  }) => Promise<{ ok: true; sectionId: string } | { ok: false; error: string }>;
  deleteSection: (sectionId: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  moveSectionOrder: (sectionId: string, direction: 'up' | 'down') => Promise<{ ok: true } | { ok: false; error: string }>;
}

const HomepageContext = createContext<HomepageContextValue | null>(null);

function friendlyError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (msg.toLowerCase().includes('permission')) {
    return 'Permission denied. Super Admin access is required.';
  }
  try {
    const parsed = JSON.parse(msg) as { error?: string };
    if (parsed?.error) return parsed.error;
  } catch {
    // not JSON
  }
  return msg.trim() || fallback;
}

export function HomepageProvider({ children }: { children: ReactNode }) {
  const { user, isAdmin } = useAuth();
  const [sections, setSections] = useState<HomepageSectionRecord[]>(() =>
    getDefaultBuiltinSections()
  );
  const [cloudSectionIds, setCloudSectionIds] = useState<Set<string>>(() => new Set());
  const [homepageReady, setHomepageReady] = useState(false);
  const [homepageError, setHomepageError] = useState<string | null>(null);
  const [savingSectionId, setSavingSectionId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeHomepageSections(
      (nextSections, nextCloudIds) => {
        setSections(nextSections);
        setCloudSectionIds(nextCloudIds);
        setHomepageError(null);
        setHomepageReady(true);
      },
      (errMsg) => {
        setHomepageError(errMsg);
        setHomepageReady(true);
      }
    );
    return unsub;
  }, []);

  const featuredProductIds = useMemo<Set<string>>(() => {
    const feat = sections.find((s) => s.id === BUILTIN_SECTION_IDS.featured);
    return new Set(feat?.productIds || []);
  }, [sections]);

  const requireAdmin = useCallback((): { ok: true } | { ok: false; error: string } => {
    if (!user || !isAdmin) {
      return { ok: false, error: 'Only verified Super Admins can manage the homepage.' };
    }
    return { ok: true };
  }, [user, isAdmin]);

  const saveSectionProducts = useCallback(
    async (sectionId: string, productIds: string[]): Promise<{ ok: true } | { ok: false; error: string }> => {
      const check = requireAdmin();
      if (!check.ok) return check;
      const current = sections.find((s) => s.id === sectionId);
      if (!current) return { ok: false, error: 'Homepage section not found.' };

      const deduped = Array.from(new Set(productIds)).slice(0, MAX_SECTION_PRODUCTS);
      setSavingSectionId(sectionId);
      try {
        await upsertHomepageSection({
          id: current.id,
          name: current.name,
          sectionType: current.sectionType,
          displayOrder: current.displayOrder,
          isActive: current.isActive,
          displayMode: current.displayMode,
          productIds: deduped,
          imageUrl: current.imageUrl,
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: friendlyError(err, 'Could not update section products.') };
      } finally {
        setSavingSectionId(null);
      }
    },
    [requireAdmin, sections]
  );

  const toggleFeaturedProduct = useCallback(
    async (
      productId: string
    ): Promise<{ ok: true; featured: boolean } | { ok: false; error: string }> => {
      const check = requireAdmin();
      if (!check.ok) return check;
      const feat =
        sections.find((s) => s.id === BUILTIN_SECTION_IDS.featured) ||
        getDefaultBuiltinSections()[0];
      const already = feat.productIds.includes(productId);
      const nextIds = already
        ? feat.productIds.filter((id) => id !== productId)
        : [productId, ...feat.productIds].slice(0, MAX_SECTION_PRODUCTS);

      setSavingSectionId(feat.id);
      try {
        await upsertHomepageSection({
          id: feat.id,
          name: feat.name,
          sectionType: 'featured',
          displayOrder: feat.displayOrder,
          isActive: feat.isActive,
          displayMode: 'manual',
          productIds: nextIds,
          imageUrl: feat.imageUrl,
        });
        return { ok: true, featured: !already };
      } catch (err) {
        return { ok: false, error: friendlyError(err, 'Could not update featured status.') };
      } finally {
        setSavingSectionId(null);
      }
    },
    [requireAdmin, sections]
  );

  const setFreshArrivalsMode = useCallback(
    async (mode: HomepageDisplayMode): Promise<{ ok: true } | { ok: false; error: string }> => {
      const check = requireAdmin();
      if (!check.ok) return check;
      const fresh =
        sections.find((s) => s.id === BUILTIN_SECTION_IDS.freshArrivals) ||
        getDefaultBuiltinSections()[1];

      setSavingSectionId(fresh.id);
      try {
        await upsertHomepageSection({
          id: fresh.id,
          name: fresh.name,
          sectionType: 'fresh_arrivals',
          displayOrder: fresh.displayOrder,
          isActive: fresh.isActive,
          displayMode: mode,
          productIds: fresh.productIds,
          imageUrl: fresh.imageUrl,
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: friendlyError(err, 'Could not switch Fresh Arrivals mode.') };
      } finally {
        setSavingSectionId(null);
      }
    },
    [requireAdmin, sections]
  );

  const updateSectionMeta = useCallback(
    async (
      sectionId: string,
      patch: {
        name?: string;
        isActive?: boolean;
        imageUrl?: string;
        displayMode?: HomepageDisplayMode;
      }
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      const check = requireAdmin();
      if (!check.ok) return check;
      const current = sections.find((s) => s.id === sectionId);
      if (!current) return { ok: false, error: 'Homepage section not found.' };

      const nextName = patch.name !== undefined ? patch.name.trim() : current.name;
      if (!nextName) return { ok: false, error: 'Section name cannot be empty.' };

      setSavingSectionId(sectionId);
      try {
        await upsertHomepageSection({
          id: current.id,
          name: nextName,
          sectionType: current.sectionType,
          displayOrder: current.displayOrder,
          isActive: patch.isActive !== undefined ? patch.isActive : current.isActive,
          displayMode:
            current.sectionType === 'fresh_arrivals' && patch.displayMode !== undefined
              ? patch.displayMode
              : current.displayMode,
          productIds: current.productIds,
          imageUrl: patch.imageUrl !== undefined ? patch.imageUrl : current.imageUrl,
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: friendlyError(err, 'Could not update homepage section.') };
      } finally {
        setSavingSectionId(null);
      }
    },
    [requireAdmin, sections]
  );

  const createCustomSection = useCallback(
    async (params: {
      name: string;
      imageUrl?: string;
      productIds?: string[];
    }): Promise<{ ok: true; sectionId: string } | { ok: false; error: string }> => {
      const check = requireAdmin();
      if (!check.ok) return check;
      const cleanName = params.name.trim();
      if (!cleanName) return { ok: false, error: 'Please enter a section name.' };

      const sectionId = makeCustomSectionId(cleanName);
      const maxOrder = sections.reduce((m, s) => Math.max(m, s.displayOrder), 2);
      setSavingSectionId(sectionId);
      try {
        await upsertHomepageSection({
          id: sectionId,
          name: cleanName,
          sectionType: 'custom',
          displayOrder: maxOrder + 1,
          isActive: true,
          displayMode: 'manual',
          productIds: params.productIds || [],
          imageUrl: params.imageUrl || '',
        });
        return { ok: true, sectionId };
      } catch (err) {
        return { ok: false, error: friendlyError(err, 'Could not create homepage section.') };
      } finally {
        setSavingSectionId(null);
      }
    },
    [requireAdmin, sections]
  );

  const deleteSection = useCallback(
    async (sectionId: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      const check = requireAdmin();
      if (!check.ok) return check;
      setSavingSectionId(sectionId);
      try {
        await deleteCustomHomepageSection(sectionId);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: friendlyError(err, 'Could not delete homepage section.') };
      } finally {
        setSavingSectionId(null);
      }
    },
    [requireAdmin]
  );

  const moveSectionOrder = useCallback(
    async (
      sectionId: string,
      direction: 'up' | 'down'
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      const check = requireAdmin();
      if (!check.ok) return check;
      const idx = sections.findIndex((s) => s.id === sectionId);
      if (idx === -1) return { ok: false, error: 'Section not found.' };
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= sections.length) return { ok: true };

      const next = sections.slice();
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);

      setSavingSectionId(sectionId);
      try {
        await reorderHomepageSectionsInFirestore(next);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: friendlyError(err, 'Could not reorder homepage sections.') };
      } finally {
        setSavingSectionId(null);
      }
    },
    [requireAdmin, sections]
  );

  const value = useMemo<HomepageContextValue>(
    () => ({
      sections,
      cloudSectionIds,
      featuredProductIds,
      homepageReady,
      homepageError,
      savingSectionId,
      toggleFeaturedProduct,
      saveSectionProducts,
      setFreshArrivalsMode,
      updateSectionMeta,
      createCustomSection,
      deleteSection,
      moveSectionOrder,
    }),
    [
      sections,
      cloudSectionIds,
      featuredProductIds,
      homepageReady,
      homepageError,
      savingSectionId,
      toggleFeaturedProduct,
      saveSectionProducts,
      setFreshArrivalsMode,
      updateSectionMeta,
      createCustomSection,
      deleteSection,
      moveSectionOrder,
    ]
  );

  return <HomepageContext.Provider value={value}>{children}</HomepageContext.Provider>;
}

export function useHomepage(): HomepageContextValue {
  const ctx = useContext(HomepageContext);
  if (!ctx) {
    throw new Error('useHomepage must be used inside a HomepageProvider');
  }
  return ctx;
}
