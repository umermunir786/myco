export interface Product {
  enabled: boolean;
  is_visible: boolean;
  datasheet_pdf?: string;
  instruction_video_url?: string;
  instruction_pdf?: string;
  short_description?: string;
  id: string;
  name: string;
  sku?: string;
  skus?: { code: string; title: string; id: string }[];
  description?: string;
  image?: string;
  gallery_images?: string[];
  inStock?: boolean;
  specifications?: {
    volume?: string;
    material?: string;
    graduation?: string;
    sterility?: string;
    length?: string;
    gauge?: string;
    capacity?: string;
    type?: string;
  };
  technical_specs?: Record<string, any>;
  features?: string;
  cross_reference_doc?: string;
  product_Brochure?: string;
}

export interface ProductListingPageProps {
  categoryId: string;
}



export interface Category {
  id: string;
  name: string;
  color: string;
  enabled: boolean;
  is_visible: boolean;
  displayName: string;
  image: string;
  description: string;
  short_description?: string;
  products: Product[];
}

export const getDimensions = (screenSize: string) => {
  switch (screenSize) {
    case "mobile":
      return {
        size: 300,
        centerSize: 100,
        outerRadius: 150,
        innerRadius: 50,
      };
    case "tablet":
      return { size: 450, centerSize: 180, outerRadius: 225, innerRadius: 90 };
    case "desktop":
      return { size: 600, centerSize: 240, outerRadius: 300, innerRadius: 120 };
    case "tv":
      return {
        size: 1200,
        centerSize: 360,
        outerRadius: 450,
        innerRadius: 180,
      };
    default:
      return { size: 600, centerSize: 240, outerRadius: 300, innerRadius: 120 };
  }
};

import { OfflineStorageService } from './offlineStorage';

export const getImageSrc = async (imageUrl: string): Promise<string> => {
  try {
    // Check if we're in a native environment
    if (typeof window !== 'undefined' && 'Capacitor' in window) {
      const offlineStorage = OfflineStorageService.getInstance();
      const isOffline = await offlineStorage.isOffline();
      
      if (isOffline) {
        // Try to get the asset from offline storage
        const assetId = btoa(imageUrl).replace(/[^a-zA-Z0-9]/g, '').substring(0, 16);
        const assetUrl = await offlineStorage.getAssetUrl(assetId);
        
        if (assetUrl) {
          return assetUrl;
        }
      }
    }
    
    // Fallback to original logic
    return navigator.onLine
      ? imageUrl
      : `/images/products/${imageUrl?.split("/")?.pop()}`;
  } catch (error) {
    console.warn('Failed to get offline image URL, falling back to original logic:', error);
    return navigator.onLine
      ? imageUrl
      : `/images/products/${imageUrl?.split("/")?.pop()}`;
  }
};
