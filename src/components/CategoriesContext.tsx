import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { CategoryRecord } from '../types';
import { fetchCategories, subscribeCategories } from '../utils/categories';

interface CategoriesContextValue {
  categories: CategoryRecord[];
  loading: boolean;
  error: string | null;
  tableMissing: boolean;
  refreshCategories: () => Promise<void>;
  upsertCategoryLocal: (category: CategoryRecord) => void;
  removeCategoryLocal: (id: string) => void;
}

const CategoriesContext = createContext<CategoriesContextValue | null>(null);

export function CategoriesProvider({ children }: { children: ReactNode }) {
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState(false);

  const refreshCategories = useCallback(async () => {
    setLoading(true);
    const result = await fetchCategories();
    setCategories(result.categories);
    setError(result.error);
    setTableMissing(Boolean(result.tableMissing));
    setLoading(false);
  }, []);

  useEffect(() => {
    const unsub = subscribeCategories(
      (next) => {
        setCategories(next);
        setError(null);
        setTableMissing(false);
        setLoading(false);
      },
      (errMsg) => {
        setError(errMsg);
        setLoading(false);
      }
    );
    return unsub;
  }, []);

  const upsertCategoryLocal = useCallback((category: CategoryRecord) => {
    setCategories((prev) => {
      const idx = prev.findIndex((c) => c.id === category.id);
      if (idx === -1) return [...prev, category];
      const next = prev.slice();
      next[idx] = category;
      return next;
    });
    setError(null);
    setTableMissing(false);
  }, []);

  const removeCategoryLocal = useCallback((id: string) => {
    setCategories((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const value = useMemo<CategoriesContextValue>(
    () => ({
      categories,
      loading,
      error,
      tableMissing,
      refreshCategories,
      upsertCategoryLocal,
      removeCategoryLocal,
    }),
    [
      categories,
      loading,
      error,
      tableMissing,
      refreshCategories,
      upsertCategoryLocal,
      removeCategoryLocal,
    ]
  );

  return <CategoriesContext.Provider value={value}>{children}</CategoriesContext.Provider>;
}

export function useCategories(): CategoriesContextValue {
  const ctx = useContext(CategoriesContext);
  if (!ctx) {
    throw new Error('useCategories must be used within a CategoriesProvider');
  }
  return ctx;
}
