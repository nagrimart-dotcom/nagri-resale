export type MarketType = 'electronics' | 'vehicles';

export type Language = 'en' | 'hi';

export type RouteView =
  | { page: 'home' }
  | { page: 'market'; market: MarketType }
  | { page: 'search'; q?: string; market?: MarketType | ''; category?: string }
  | { page: 'item'; id: string }
  | { page: 'saved' }
  | { page: 'shops'; shopId?: string }
  | { page: 'admin' };

export type MobileSheetType = 'categories' | 'profile' | null;

export interface NavigateOptions {
  replace?: boolean;
}

export type UserRole = 'master_super_admin' | 'super_admin' | 'user';

export interface PartnerShop {
  id: string;
  name: string;
  area: string;
  market: MarketType;
  sells: string;
}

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

export interface ListingItem {
  id: string;
  market: MarketType;
  category: string;
  name: string;
  brand: string;
  year: number;
  price: number;
  condition: string;
  shopId: string;
  shopName: string;
  checked: boolean;
  checkedNote?: string;
  photo: string;
  photos?: string[];
  sold: boolean;
  problems?: string;
  reason?: string;
  specs?: ElectronicsSpecs & VehicleSpecs;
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
