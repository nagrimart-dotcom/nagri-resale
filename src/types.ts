export type MarketType = 'electronics' | 'vehicles';

export type Language = 'en' | 'hi';

export type RouteView =
  | { page: 'home' }
  | { page: 'market'; market: MarketType }
  | { page: 'search'; q?: string; market?: MarketType | ''; category?: string }
  | { page: 'item'; id: string }
  | { page: 'saved' }
  | { page: 'admin' };

export type MobileSheetType = 'categories' | 'profile' | null;

export interface NavigateOptions {
  replace?: boolean;
}

export type UserRole = 'master_super_admin' | 'super_admin' | 'user';

export interface ElectronicsSpecs {
  model?: string;
  storageRam?: string;
  battery?: string;
  warranty?: string;
  boxBill?: string;
}

export interface VehicleSpecs {
  km?: string;
  owners?: string;
  fuel?: string;
  rcInsurance?: string;
}

export type ProductStatus = 'available' | 'sold';

export interface ListingItem {
  id: string;
  market: MarketType;
  category: string;
  name: string;
  brand: string;
  year: number;
  price: number;
  condition: string;
  shopId?: string;
  shopName?: string;
  checked: boolean;
  checkedNote?: string;
  photo: string;
  photos?: string[];
  sold: boolean;
  status?: ProductStatus;
  problems?: string;
  reason?: string;
  specs?: ElectronicsSpecs & VehicleSpecs;
  createdAtMs?: number;
}

export type HomepageSectionType = 'featured' | 'fresh_arrivals' | 'top_picks' | 'custom';
export type HomepageDisplayMode = 'auto' | 'manual';

export interface HomepageSectionRecord {
  id: string;
  name: string;
  sectionType: HomepageSectionType;
  displayOrder: number;
  isActive: boolean;
  displayMode: HomepageDisplayMode;
  productIds: string[];
  imageUrl: string;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryRecord {
  id: string;
  name: string;
  description: string | null;
  image_url: string;
  created_at: string;
  updated_at: string;
  created_by: string;
}

export type DeletionJobStatus = 'pending' | 'completed' | 'partial_failed' | 'failed' | 'not_needed';

export interface DeletionJobRecord {
  id: string;
  productId: string;
  productName: string;
  imagePaths: string[];
  skippedSharedPaths: string[];
  failedPaths: string[];
  dbDeleted: boolean;
  githubStatus: DeletionJobStatus;
  lastError: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductDeleteResult {
  ok: boolean;
  dbDeleted: boolean;
  githubStatus: DeletionJobStatus;
  deletedRepoPaths: string[];
  alreadyMissingRepoPaths: string[];
  skippedSharedPaths: string[];
  failedRepoPaths: string[];
  firebaseImageErrors: string[];
  error?: string;
  jobId?: string;
  configured?: boolean;
}

