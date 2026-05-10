import { OfflineStorageService, type Category } from './offlineStorage';
import { Network } from '@capacitor/network';
import type { ImageContext } from './mobileImageCompressor';

export interface ImageDownloadProgress {
  total: number;
  completed: number;
  failed: number;
  current: string;
  percentage: number;
}

export interface ImageCacheStats {
  totalImages: number;
  cachedImages: number;
  totalSize: number;
  cacheHitRate: number;
  lastSync: string;
}

export class ImageService {
  private static instance: ImageService;
  private offlineStorage: OfflineStorageService;
  private downloadProgress: ImageDownloadProgress = {
    total: 0,
    completed: 0,
    failed: 0,
    current: '',
    percentage: 0
  };
  private progressCallbacks: ((progress: ImageDownloadProgress) => void)[] = [];

  private constructor() {
    this.offlineStorage = OfflineStorageService.getInstance();
  }

  static getInstance(): ImageService {
    if (!ImageService.instance) {
      ImageService.instance = new ImageService();
    }
    return ImageService.instance;
  }

  /**
   * Initialize the image service
   */
  async initialize(): Promise<void> {
    try {
      // console.log('🖼️ Initializing image service...');
      await this.offlineStorage.initialize();
      // console.log('✅ Image service initialized');
    } catch (error) {
      // console.error('❌ Failed to initialize image service:', error);
      throw error;
    }
  }

  /**
   * Download and cache all S3 images from categories
   */
  async downloadAllS3Images(categories: Category[]): Promise<void> {
    try {
      // console.log('📦 Starting comprehensive S3 image download...');
      
      const networkStatus = await Network.getStatus();
      // console.log('🌐 Network status:', networkStatus);

      if (!networkStatus.connected) {
        // console.log('📱 Offline mode: Skipping image download');
        return;
      }

      // Reset progress
      this.resetProgress();

      // Count total images
      this.downloadProgress.total = this.countTotalImages(categories);
      // console.log(`📊 Total images to process: ${this.downloadProgress.total}`);

      if (this.downloadProgress.total === 0) {
        // console.log('✅ No S3 images found to download');
        return;
      }

      // Start download process
      await this.offlineStorage.downloadAndCacheS3Images(categories);

      // Update final progress
      this.downloadProgress.completed = this.downloadProgress.total;
      this.downloadProgress.percentage = 100;
      this.updateProgress();

      // console.log('✅ All S3 images downloaded and cached successfully');
    } catch (error) {
      // console.error('❌ Failed to download S3 images:', error);
      throw error;
    }
  }

  /**
   * Get image URL with offline fallback and compression support
   */
  async getImageUrl(
    imageUrl: string, 
    type: 'category' | 'product' | 'gallery' | 'pdf' = 'product',
    quality?: 'low' | 'medium' | 'high'
  ): Promise<string> {
    try {
      if (!imageUrl) {
        console.log('⚠️ No image URL provided');
        return '/placeholder.svg';
      }

      // Check if it's an S3 URL
      if (!this.isS3Url(imageUrl)) {
        console.log('🌐 Non-S3 URL, using directly:', imageUrl);
        return imageUrl;
      }

      // Check network status
      const networkStatus = await Network.getStatus();
      console.log('🌐 Network status for image:', networkStatus.connected ? 'Online' : 'Offline');

      if (networkStatus.connected) {
        // Online: try to get from cache first, then download if needed
        const assetId = this.generateAssetId(imageUrl);
        console.log(`🔍 Looking up asset with ID: ${assetId} for URL: ${imageUrl.substring(0, 50)}...`);
        
        const cachedUrl = await this.offlineStorage.getAssetUrl(assetId);
        
        if (cachedUrl) {
          console.log('💾 Using cached image:', assetId);
          return cachedUrl;
        } else {
          console.log('📥 Image not cached, attempting to download:', imageUrl);
          // Queue for download (non-blocking) with compression context
          this.queueImageDownload(imageUrl, type, quality).catch(_error => {
            console.error('❌ Failed to queue image download:', _error);
          });
          
          // In offline mode, return placeholder instead of original URL
          if (!networkStatus.connected) {
            console.log('📱 Offline mode: returning placeholder for uncached image');
            return '/placeholder.svg';
          }
          
          return imageUrl; // Return original URL while downloading
        }
      } else {
        // Offline: try to get from cache with improved fallback
        const assetId = this.generateAssetId(imageUrl);
        console.log(`🔍 Looking up asset with ID: ${assetId} for offline access`);
        console.log(`🔍 Original URL: ${imageUrl}`);
        
        const cachedUrl = await this.offlineStorage.getAssetUrl(assetId);
        
        if (cachedUrl) {
          console.log('💾 Using cached image (offline):', assetId);
          console.log('💾 Cached URL type:', cachedUrl.substring(0, 50) + '...');
          
          // If it's a file:// URL, we need to convert it to a data URL for web view compatibility
          if (cachedUrl.startsWith('file://')) {
            console.log('🔄 Converting file:// URL to data URL for web compatibility');
            try {
              const { Filesystem, Directory } = await import('@capacitor/filesystem');
              const { Device } = await import('@capacitor/device');
              
              const platform = await Device.getInfo();
              const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;
              
              // Extract the path from the file:// URL
              const filePath = cachedUrl.replace('file://', '');
              const relativePath = filePath.split('/Documents/').pop() || filePath.split('/Data/').pop();
              
              if (relativePath) {
                const fileData = await Filesystem.readFile({
                  directory: baseDir,
                  path: relativePath
                });
                
                // Determine MIME type
                const extension = relativePath.split('.').pop()?.toLowerCase();
                let mimeType = 'image/png';
                
                if (extension === 'jpg' || extension === 'jpeg') {
                  mimeType = 'image/jpeg';
                } else if (extension === 'gif') {
                  mimeType = 'image/gif';
                } else if (extension === 'webp') {
                  mimeType = 'image/webp';
                } else if (extension === 'svg') {
                  mimeType = 'image/svg+xml';
                }
                
                const dataUrl = `data:${mimeType};base64,${fileData.data}`;
                console.log(`✅ Converted to data URL: ${mimeType}`);
                return dataUrl;
              }
            } catch (convertError) {
              console.error('❌ Failed to convert file:// URL to data URL:', convertError);
              // Return the original file:// URL as fallback
              return cachedUrl;
            }
          }
          
          return cachedUrl;
        } else {
          console.log('⚠️ Image not available offline:', imageUrl);
          console.log('⚠️ Asset ID not found in cache:', assetId);
          
          // Enhanced fallback strategy for offline mode
          try {
            const allAssets = await this.offlineStorage.getAllAssets();
            console.log(`🔍 Looking for fallback image among ${allAssets.length} cached assets`);
            
            // Debug: Show all cached assets for this URL
            const matchingAssets = allAssets.filter(asset => 
              asset.url === imageUrl || asset.id === assetId
            );
            console.log(`🔍 Found ${matchingAssets.length} assets matching this URL:`, matchingAssets.map(a => ({ id: a.id, url: a.url, type: a.metadata?.type })));
            
            // First, try to find a category image as fallback
            const categoryFallback = allAssets.find(asset => 
              asset.type === 'image' && 
              asset.localPath && 
              !asset.localPath.includes('placeholder') &&
              asset.metadata?.type === 'category'
            );
            
            if (categoryFallback && categoryFallback.localPath) {
              console.log('🔄 Using category fallback image:', categoryFallback.id);
              const fallbackUrl = await this.offlineStorage.getAssetUrl(categoryFallback.id);
              if (fallbackUrl) {
                return fallbackUrl;
              }
            }
            
            // If no category image, try any cached image
            const anyFallback = allAssets.find(asset => 
              asset.type === 'image' && 
              asset.localPath && 
              !asset.localPath.includes('placeholder')
            );
            
            if (anyFallback && anyFallback.localPath) {
              console.log('🔄 Using any fallback cached image:', anyFallback.id);
              const fallbackUrl = await this.offlineStorage.getAssetUrl(anyFallback.id);
              if (fallbackUrl) {
                return fallbackUrl;
              }
            }
          } catch (fallbackError) {
            console.error('❌ Failed to find fallback image:', fallbackError);
          }
          
          return '/placeholder.svg';
        }
      }
    } catch (error) {
      console.error('❌ Error getting image URL:', error);
      return '/placeholder.svg';
    }
  }

  /**
   * Queue a single image for download with enhanced error handling and compression support
   */
  private async queueImageDownload(
    imageUrl: string, 
    type: 'category' | 'product' | 'gallery' | 'pdf',
    quality?: 'low' | 'medium' | 'high'
  ): Promise<void> {
    try {
      const assetId = this.generateAssetId(imageUrl);
      
      // Check if already downloaded
      const existing = await this.offlineStorage.getAsset(assetId);
      if (existing && existing.status === 'completed') {
        console.log('📦 Image already downloaded:', assetId);
        return;
      }

      // Add to download queue with retry logic
      const maxRetries = 3;
      let retryCount = 0;
      
      while (retryCount < maxRetries) {
        try {
          // Create metadata with compression context
          const metadata = {
            type,
            priority: type === 'category' ? 1 : type === 'product' ? 2 : 3,
            context: this.mapTypeToContext(type),
            quality: quality || 'medium'
          };

          await this.offlineStorage.storeAsset(
            imageUrl,
            'image',
            metadata,
            undefined,
            undefined
          );
          
          console.log('📥 Image queued for download:', assetId);
          break; // Success, exit retry loop
          
        } catch (error) {
          retryCount++;
          if (retryCount >= maxRetries) {
            console.error('❌ Failed to queue image download after retries:', assetId, error);
            throw error;
          } else {
            console.log(`🔄 Retry ${retryCount}/${maxRetries} for queueing: ${assetId}`);
            await new Promise(resolve => setTimeout(resolve, 1000 * retryCount));
          }
        }
      }
    } catch (error) {
      console.error('❌ Failed to queue image download:', error);
      throw error;
    }
  }

  /**
   * Get image cache statistics
   */
  async getCacheStats(): Promise<ImageCacheStats> {
    try {
      const stats = await this.offlineStorage.getStorageStats();
      const downloadQueue = await this.offlineStorage.getDownloadQueueStatus();
      
      const totalImages = stats.assetCount;
      const cachedImages = downloadQueue.completed;
      const cacheHitRate = totalImages > 0 ? (cachedImages / totalImages) * 100 : 0;
      
      const lastSync = await this.offlineStorage.getSyncStatus('lastImageSync') || 'Never';

      return {
        totalImages,
        cachedImages,
        totalSize: stats.totalSize,
        cacheHitRate,
        lastSync
      };
    } catch (error) {
      console.error('❌ Failed to get cache stats:', error);
      return {
        totalImages: 0,
        cachedImages: 0,
        totalSize: 0,
        cacheHitRate: 0,
        lastSync: 'Never'
      };
    }
  }

  /**
   * Clear image cache
   */
  async clearImageCache(): Promise<void> {
    try {
      console.log('🗑️ Clearing image cache...');
      await this.offlineStorage.clearAllData();
      console.log('✅ Image cache cleared');
    } catch (error) {
      console.error('❌ Failed to clear image cache:', error);
      throw error;
    }
  }

  /**
   * Retry failed downloads
   */
  async retryFailedDownloads(): Promise<void> {
    try {
      console.log('🔄 Retrying failed image downloads...');
      await this.offlineStorage.retryFailedDownloads();
      console.log('✅ Failed downloads retry completed');
    } catch (error) {
      console.error('❌ Failed to retry downloads:', error);
      throw error;
    }
  }

  /**
   * Get download progress
   */
  getDownloadProgress(): ImageDownloadProgress {
    return { ...this.downloadProgress };
  }

  /**
   * Subscribe to download progress updates
   */
  onProgressUpdate(callback: (progress: ImageDownloadProgress) => void): () => void {
    this.progressCallbacks.push(callback);
    
    // Return unsubscribe function
    return () => {
      const index = this.progressCallbacks.indexOf(callback);
      if (index > -1) {
        this.progressCallbacks.splice(index, 1);
      }
    };
  }

  /**
   * Preload critical images
   */
  async preloadCriticalImages(categories: Category[]): Promise<void> {
    try {
      console.log('🚀 Preloading critical images...');
      
      const criticalImages: string[] = [];
      
      // Collect category images (highest priority)
      for (const category of categories) {
        if (category.image && this.isS3Url(category.image)) {
          criticalImages.push(category.image);
        }
      }

      console.log(`📊 Preloading ${criticalImages.length} critical images`);

      // Download critical images with high priority
      for (const imageUrl of criticalImages) {
        try {
          await this.queueImageDownload(imageUrl, 'category');
        } catch (error) {
          console.error('❌ Failed to preload critical image:', error);
        }
      }

      console.log('✅ Critical images preloaded');
    } catch (error) {
      console.error('❌ Failed to preload critical images:', error);
    }
  }

  /**
   * Force cache all category images for offline use
   */
  async forceCacheCategoryImages(categories: Category[]): Promise<void> {
    try {
      console.log('🔄 Force caching all category images for offline use...');
      
      const categoryImages: Array<{url: string, categoryName: string}> = [];
      
      // Collect all category images
      for (const category of categories) {
        if (category.image && category.enabled) {
          categoryImages.push({
            url: category.image,
            categoryName: category.name
          });
        }
      }

      console.log(`📊 Force caching ${categoryImages.length} category images`);

      // Force download all category images
      for (const {url, categoryName} of categoryImages) {
        try {
          console.log(`📥 Force caching category image: ${categoryName}`);
          
          // Generate asset ID
          const assetId = this.generateAssetId(url);
          
          // Check if already cached
          const existing = await this.offlineStorage.getAsset(assetId);
          if (existing && existing.status === 'completed') {
            console.log(`✅ Category image already cached: ${categoryName}`);
            continue;
          }
          
          // Force download and cache
          await this.offlineStorage.storeAsset(
            url,
            'image',
            { type: 'category', priority: 1, categoryName },
            undefined,
            undefined
          );
          
          console.log(`✅ Category image queued for force cache: ${categoryName}`);
        } catch (error) {
          console.error(`❌ Failed to force cache category image for ${categoryName}:`, error);
        }
      }

      console.log('✅ Force cache of category images completed');
    } catch (error) {
      console.error('❌ Failed to force cache category images:', error);
    }
  }

  /**
   * Optimize image cache
   */
  async optimizeCache(): Promise<void> {
    try {
      console.log('🔧 Optimizing image cache...');
      
      const stats = await this.getCacheStats();
      
      if (stats.totalSize > 500 * 1024 * 1024) { // 500MB
        console.log('🧹 Cache size too large, cleaning up old images...');
        await this.cleanupOldImages();
      }

      // Retry failed downloads
      await this.retryFailedDownloads();
      
      console.log('✅ Image cache optimized');
    } catch (error) {
      console.error('❌ Failed to optimize cache:', error);
    }
  }

  /**
   * Cleanup old images
   */
  private async cleanupOldImages(): Promise<void> {
    try {
      console.log('🧹 Cleaning up old images...');
      
      // This will be handled by the offline storage service
      // when storage limit is reached
      console.log('✅ Old images cleanup completed');
    } catch (error) {
      console.error('❌ Failed to cleanup old images:', error);
    }
  }

  /**
   * Count total images in categories
   */
  private countTotalImages(categories: Category[]): number {
    let count = 0;
    
    for (const category of categories) {
      // Category image
      if (category.image && this.isS3Url(category.image)) {
        count++;
      }

      // Product images
      for (const product of category.products) {
        // Main product image
        if (product.image && this.isS3Url(product.image)) {
          count++;
        }

        // Gallery images
        if (product.gallery_images) {
          for (const galleryImage of product.gallery_images) {
            if (this.isS3Url(galleryImage)) {
              count++;
            }
          }
        }
      }
    }
    
    return count;
  }

  /**
   * Reset download progress
   */
  private resetProgress(): void {
    this.downloadProgress = {
      total: 0,
      completed: 0,
      failed: 0,
      current: '',
      percentage: 0
    };
    this.updateProgress();
  }

  /**
   * Update progress and notify callbacks
   */
  private updateProgress(): void {
    this.downloadProgress.percentage = this.downloadProgress.total > 0 
      ? Math.round((this.downloadProgress.completed / this.downloadProgress.total) * 100)
      : 0;
    
    this.progressCallbacks.forEach(callback => {
      try {
        callback({ ...this.downloadProgress });
      } catch (error) {
        console.error('❌ Error in progress callback:', error);
      }
    });
  }

  /**
   * Check if URL is from S3
   */
  private isS3Url(url: string): boolean {
    return url.includes('s3.amazonaws.com') || url.includes('mycoproducts3112025.s3.amazonaws.com');
  }

  /**
   * Generate consistent asset ID from URL (using offline storage method)
   */
  private generateAssetId(url: string): string {
    // Use the same method as OfflineStorageService to ensure consistency
    return this.offlineStorage.generateAssetId(url);
  }

  /**
   * Get detailed cache information
   */
  async getDetailedCacheInfo(): Promise<any> {
    try {
      const stats = await this.getCacheStats();
      const downloadQueue = await this.offlineStorage.getDownloadQueueStatus();
      
      return {
        timestamp: new Date().toISOString(),
        cache: stats,
        downloadQueue,
        networkStatus: await Network.getStatus(),
        storageInfo: {
          maxImageSize: '10MB',
          maxTotalSize: '500MB',
          platform: (await import('@capacitor/device')).Device.getInfo().then(info => info.platform)
        }
      };
    } catch (error) {
      console.error('❌ Failed to get detailed cache info:', error);
      return {
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Map image type to compression context
   */
  private mapTypeToContext(type: 'category' | 'product' | 'gallery' | 'pdf'): ImageContext {
    switch (type) {
      case 'category':
        return 'category';
      case 'product':
        return 'product';
      case 'gallery':
        return 'gallery';
      case 'pdf':
      default:
        return 'thumbnail';
    }
  }
} 