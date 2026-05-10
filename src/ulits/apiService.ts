import { StorageService } from './storageService';
import { OfflineStorageService, type Category } from './offlineStorage';
import { ImageService } from './imageService';
import { Capacitor,CapacitorHttp } from '@capacitor/core';


export class ApiService {
  private static readonly BASE_URL = 'https://api-dev.myco-medical.com/api';
  private static readonly CATEGORIES_ENDPOINT = '/categories_with_products/';
  private static readonly USER_LIST_ENDPOINT = '/user-list/';
  private static readonly SEND_DOCUMENTS_ENDPOINT = '/email/send-documents/';

  /**
   * Enhanced logging for debugging
   */
  private static log(message: string, data?: any) {
    // Production logging - only log errors and critical info
    if (import.meta.env.DEV) {
      const timestamp = new Date().toISOString();
      console.log(`[${timestamp}] 🔗 API: ${message}`, data || '');
    }
  }

  private static logError(message: string, error: any) {
    const timestamp = new Date().toISOString();
    console.error(`[${timestamp}] ❌ API: ${message}`, error);
  }

  /**
   * Configure request options for native HTTP
   */
  private static getRequestConfig() {
    return {
      timeout: 30000, // 30 seconds timeout for mobile
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/plain, */*',
        'Cache-Control': 'no-cache',
        'User-Agent': 'MycoApp/1.0 (Mobile)',
      },
    };
  }

  /**
   * Enhanced retry logic with native HTTP
   */
  private static async retryRequest<T>(
    requestFn: () => Promise<T>,
    maxRetries: number = 3,
    baseDelay: number = 1000
  ): Promise<T> {
    let lastError: any;

    for (let i = 0; i < maxRetries; i++) {
      try {
        this.log(`🔄 Attempt ${i + 1}/${maxRetries} starting...`);
        const result = await requestFn();
        this.log(`✅ Attempt ${i + 1} successful`);
        return result;
      } catch (error: any) {
        lastError = error;
        this.logError(`Attempt ${i + 1} failed`, error);
        
        if (i < maxRetries - 1) {
          const delay = baseDelay * Math.pow(2, i); // Exponential backoff
          this.log(`⏳ Waiting ${delay}ms before retry...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }

    this.logError(`All ${maxRetries} attempts failed`, lastError);
    throw lastError;
  }

  /**
   * Test network connectivity using multiple reliable endpoints
   */
    public static async testConnectivity(): Promise<boolean> {
    try {
      // Try multiple endpoints for better reliability
      const endpoints = [
        'https://jsonplaceholder.typicode.com/posts/1',
        'https://api.github.com/zen',
        'https://httpbin.org/get'
      ];
      
      for (const endpoint of endpoints) {
        try {
          if (Capacitor.isNativePlatform()) {
            const response = await CapacitorHttp.get({
              url: endpoint,
              headers: { 'Accept': 'application/json' },
              connectTimeout: 3000,
              readTimeout: 3000
            });
            
            if (response.status >= 200 && response.status < 300) {
              return true;
            }
          } else {
            const response = await fetch(endpoint, { 
              method: 'GET',
              signal: AbortSignal.timeout(3000)
            });
            if (response.ok) {
              return true;
            }
          }
        } catch (error) {
          // Continue to next endpoint
          continue;
        }
      }
      
      return false;
    } catch (error) {
      return false;
    }
  }

  /**
   * Fetch categories using native HTTP plugin
   */
  static async getCategories(): Promise<Category[]> {
    this.log('🚀 START: Fetching categories from API using native HTTP...');
    const startTime = Date.now();
    
    try {
      // Get cached categories first
      const cachedCategories = await StorageService.getCategorySettings();
      this.log('📦 Cached categories found:', cachedCategories?.length || 0);

      // Test connectivity
      const isOnline = await this.testConnectivity();
      this.log('🌐 Network connectivity test:', isOnline ? 'Online' : 'Offline');

      if (!isOnline) {
        this.log('📱 Offline mode: Returning cached categories');
        this.log('✅ END: Returning cached categories (offline mode)');
        return cachedCategories || [];
      }

      this.log('🔄 Fetching fresh data from API using native HTTP...');
      
      // Use native HTTP plugin for mobile platforms
      const response = await this.retryRequest(() => {
        if (Capacitor.isNativePlatform()) {
          this.log('📱 Using CapacitorHttp for mobile');
          return CapacitorHttp.get({
            url: `${this.BASE_URL}${this.CATEGORIES_ENDPOINT}`,
            headers: this.getRequestConfig().headers
          });
        } else {
          // For web, use Vite proxy path to avoid CORS
          this.log('🌐 Using fetch via Vite proxy for web');
          return fetch(`/api${this.CATEGORIES_ENDPOINT}`, {
            method: 'GET',
            headers: this.getRequestConfig().headers
          }).then(async res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
            const json = await res.json();
            return { data: json, status: res.status };
          });
        }
      });

      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.log('📊 API response received:', {
        status: response.status || 200,
        duration: `${duration}ms`,
        dataKeys: response.data ? Object.keys(response.data) : [],
        hasData: !!response.data,
        dataSize: response.data ? JSON.stringify(response.data).length : 0,
        responseData: response.data ? JSON.stringify(response.data, null, 2) : null
      });

      if (response?.data?.status === 'success') {
        const apiCategories = response.data.data;
        this.log('✅ API data fetched successfully, categories count:', apiCategories?.length || 0);

        // Merge with local enabled/disabled states
        const mergedCategories = this.mergeWithLocalSettings(apiCategories, cachedCategories);

        // Store the merged data
        await StorageService.setCategorySettings(mergedCategories);
        this.log('💾 Data cached successfully');

        this.log('✅ END: Categories fetched successfully', {
          totalCategories: mergedCategories.length,
          duration: `${duration}ms`,
          cached: true
        });

        return mergedCategories;
      } else {
        throw new Error(`Invalid API response structure: ${JSON.stringify(response.data)}`);
      }
    } catch (error: any) {
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.logError('❌ API request failed', error);
      this.log('❌ END: Categories fetch failed', {
        duration: `${duration}ms`,
        error: error.message
      });

      // Return cached data if available, otherwise empty array
      const cachedCategories = await StorageService.getCategorySettings();
      if (cachedCategories) {
        this.log('🔄 Falling back to cached data');
        return cachedCategories;
      } else {
        this.log('⚠️ No cached data available');
        return [];
      }
    }
  }

  /**
   * Get categories with offline-first approach
   */
  static async getCategoriesOfflineFirst(): Promise<Category[]> {
    this.log('🚀 START: Getting categories with offline-first approach...');
    
    try {
      // Always check cached data first
      const cachedCategories = await StorageService.getCategorySettings();
      this.log('📦 Cached categories found:', cachedCategories?.length || 0);
      
      if (cachedCategories && cachedCategories.length > 0) {
        this.log('✅ Using cached data first');
        
        // Check if we're online for background refresh (with timeout)
        try {
          const isOnline = await Promise.race([
            this.testConnectivity(),
            new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000)) // 3 second timeout
          ]);
          if (isOnline) {
            this.log('🔄 Online detected, will refresh in background');
            // Start background refresh without blocking
            this.refreshDataInBackground();
          }
        } catch (connectivityError) {
          this.log('⚠️ Connectivity test failed, continuing with cached data');
        }
        
        return cachedCategories;
      }
      
      // No cached data - check if online (with timeout)
      let isOnline = false;
      try {
        isOnline = await Promise.race([
          this.testConnectivity(),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000)) // 3 second timeout
        ]);
      } catch (connectivityError) {
        this.log('⚠️ Connectivity test failed, assuming offline');
        isOnline = false;
      }
      
      this.log('🌐 Network connectivity test:', isOnline ? 'Online' : 'Offline');
      
      if (!isOnline) {
        this.log('📱 Offline mode with no cached data');
        return [];
      }
      
      // Online with no cached data - fetch fresh data
      this.log('🌐 Online mode, fetching fresh data...');
      return await this.getCategories();
      
    } catch (error: any) {
      this.logError('❌ Offline-first approach failed', error);
      
      // Return cached data as fallback
      const cachedCategories = await StorageService.getCategorySettings();
      return cachedCategories || [];
    }
  }

  /**
   * Refresh data in background without blocking UI
   */
  private static async refreshDataInBackground(): Promise<void> {
    try {
      this.log('🔄 Background refresh started...');
      const result = await this.getCategories();
      
      if (result && result.length > 0) {
        this.log('✅ Background refresh successful:', { count: result.length, type: 'categories' });
      } else {
        this.log('⚠️ Background refresh returned no data');
      }
    } catch (error) {
      this.logError('⚠️ Background refresh failed, keeping cached data', error);
      // Keep existing cached data, don't update UI
    }
  }

  /**
   * Merge API data with local enabled/disabled settings
   */
  private static mergeWithLocalSettings(
    apiCategories: Category[],
    localCategories: Category[] | null
  ): Category[] {
    if (!localCategories) {
      return apiCategories;
    }

    return apiCategories.map((apiCategory: Category) => {
      const localCategory = localCategories.find(
        (lc: Category) => lc.name === apiCategory.name
      );

      // Merge category.enabled
      const mergedCategory = {
        ...apiCategory,
        enabled:
          localCategory?.enabled !== undefined
            ? localCategory.enabled
            : apiCategory.enabled,
      };

      // Merge product.enabled
      if (apiCategory.products && localCategory?.products) {
        mergedCategory.products = apiCategory.products.map((apiProduct) => {
          const localProduct = localCategory.products.find(
            (lp: any) => lp.name === apiProduct.name
          );

          return {
            ...apiProduct,
            enabled:
              localProduct?.enabled !== undefined
                ? localProduct.enabled
                : apiProduct.enabled,
          };
        });
      }

      return mergedCategory;
    });
  }

  /**
   * Fetch password using native HTTP
   */
  static async getPassword(): Promise<string | null> {
    const isOnline = await StorageService.isOnline();
    const cachedPassword = await StorageService.getPassword();

    this.log('🔐 Fetching password', { online: isOnline, cached: !!cachedPassword });

    // If offline, return cached password
    if (!isOnline) {
      this.log('📱 Offline mode: Using cached password');
      return cachedPassword;
    }

    // Test connectivity before making API calls
    const isConnected = await this.testConnectivity();
    if (!isConnected) {
      this.log('🔌 No internet connectivity detected, using cached password');
      return cachedPassword;
    }

    // Try to fetch fresh password from API
    try {
      this.log('🔄 Fetching fresh password from API using native HTTP...');
      
      const response = await this.retryRequest(() => {
        if (Capacitor.isNativePlatform()) {
          return CapacitorHttp.get({
            url: `${this.BASE_URL}${this.USER_LIST_ENDPOINT}`,
            headers: this.getRequestConfig().headers
          });
        } else {
          return fetch(`/api${this.USER_LIST_ENDPOINT}`, {
            method: 'GET',
            headers: this.getRequestConfig().headers
          }).then(async res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            return { data: json, status: res.status };
          });
        }
      });

      this.log('📊 Password API response received:', {
        status: response.status || 200,
        hasData: !!response.data,
        dataKeys: response.data ? Object.keys(response.data) : [],
        responseData: response.data ? JSON.stringify(response.data, null, 2) : null
      });

      if (response?.data?.status === 'success' && response.data.users?.[0]?.password) {
        const password = response.data.users[0].password;
        await StorageService.setPassword(password);
        this.log('✅ Password fetched and cached successfully');
        return password;
      } else {
        throw new Error(`Invalid password response structure: ${JSON.stringify(response.data)}`);
      }
    } catch (error: any) {
      this.logError('Password fetch failed', error);
      
      // Return cached password if available
      if (cachedPassword) {
        this.log('🔄 Using cached password');
        return cachedPassword;
      } else {
        this.log('⚠️ No cached password available');
        return null;
      }
    }
  }

  /**
   * Send documents via email using native HTTP
   */
  static async sendDocuments(email: string, productId: string): Promise<{ success: boolean; message: string }> {
    const isOnline = await StorageService.isOnline();

    if (!isOnline) {
      return {
        success: false,
        message: 'You are offline. Please connect to the internet to send documents.'
      };
    }

    // Test connectivity before making API calls
    const isConnected = await this.testConnectivity();
    if (!isConnected) {
      return {
        success: false,
        message: 'No internet connectivity detected. Please check your connection.'
      };
    }

    try {
      this.log('📧 Sending documents using native HTTP...', { email, productId });
      
      const response = await this.retryRequest(() => {
        if (Capacitor.isNativePlatform()) {
          return CapacitorHttp.post({
            url: `${this.BASE_URL}${this.SEND_DOCUMENTS_ENDPOINT}`,
            data: { email, product_id: productId },
            headers: this.getRequestConfig().headers
          });
        } else {
          return fetch(`/api${this.SEND_DOCUMENTS_ENDPOINT}`, {
            method: 'POST',
            headers: this.getRequestConfig().headers,
            body: JSON.stringify({ email, product_id: productId })
          }).then(async res => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            return { data: json, status: res.status };
          });
        }
      });

      this.log('📊 Send documents response:', {
        status: response.status || 200,
        success: (response.status || 200) === 200,
        responseData: response.data ? JSON.stringify(response.data, null, 2) : null
      });

      return {
        success: (response.status || 200) === 200,
        message: response.data?.message || 'Documents sent successfully'
      };
    } catch (error: any) {
      this.logError('Send documents failed', error);
      
      return {
        success: false,
        message: error.message || 'Failed to send documents. Please try again.'
      };
    }
  }

  /**
   * Force refresh data from API
   */
  static async forceRefresh(): Promise<Category[]> {
    this.log('🔄 Force refreshing data...');
    
    // Clear cached timestamp to force fresh fetch
    await StorageService.removeItem('lastSyncTimestamp');
    
    return await this.getCategories();
  }

  /**
   * Get detailed network diagnostics
   */
  static async getNetworkDiagnostics(): Promise<any> {
    const diagnostics = {
      timestamp: new Date().toISOString(),
      platform: Capacitor.getPlatform(),
      networkStatus: await StorageService.isOnline(),
      connectivity: await this.testConnectivity(),
      cachedData: {
        categories: await StorageService.getCategorySettings(),
        password: await StorageService.getPassword(),
        lastSync: await StorageService.getItem('lastSyncTimestamp')
      }
    };

    this.log('🔍 Network diagnostics:', diagnostics);
    return diagnostics;
  }

  /**
   * Test API endpoint with native HTTP
   */
  static async testApiEndpoint(): Promise<any> {
    this.log('🧪 Testing API endpoint with native HTTP...');
    
    const testResults: {
      timestamp: string;
      tests: Array<{
        name: string;
        success: boolean;
        status?: number;
        dataSize?: number;
        error?: any;
        details?: any;
      }>;
    } = {
      timestamp: new Date().toISOString(),
      tests: []
    };

    // Test 1: Native HTTP GET
    try {
      this.log('🧪 Test 1: Native HTTP GET...');
      const response = await CapacitorHttp.get({
        url: `${this.BASE_URL}${this.CATEGORIES_ENDPOINT}`,
        headers: {
          'Accept': 'application/json'
        }
      });
      testResults.tests.push({
        name: 'Native HTTP GET',
        success: true,
        status: response.status,
        dataSize: JSON.stringify(response.data).length
      });
      this.log('✅ Test 1: Native HTTP GET successful');
    } catch (error: any) {
      testResults.tests.push({
        name: 'Native HTTP GET',
        success: false,
        error: error.message
      });
      this.log('❌ Test 1: Native HTTP GET failed');
    }

    // Test 2: Connectivity test
    try {
      this.log('🧪 Test 2: Connectivity test...');
      const isConnected = await this.testConnectivity();
      testResults.tests.push({
        name: 'Connectivity test',
        success: isConnected,
        details: { connected: isConnected }
      });
      this.log(`✅ Test 2: Connectivity test ${isConnected ? 'successful' : 'failed'}`);
    } catch (error: any) {
      testResults.tests.push({
        name: 'Connectivity test',
        success: false,
        error: error.message
      });
      this.log('❌ Test 2: Connectivity test failed');
    }

    this.log('🧪 API endpoint test results:', testResults);
    return testResults;
  }





  /**
   * Get static fallback data when all network methods fail
   */
  private static getStaticFallbackData(): Category[] {
    this.log('📦 Loading static fallback data...');
    
    return [
      {
        id: '1',
        name: 'Lab Equipment',
        color: '#3B82F6',
        enabled: true,
        displayName: 'Lab Equipment',
        image: '/dummy-1.png',
        description: 'High-quality laboratory equipment for research and testing',
        products: [
          {
            id: '1',
            name: 'Test Tube Rack',
            enabled: true,
            image: '/dummy-1.png',
            description: 'Professional test tube rack for laboratory use',
            short_description: 'Professional test tube rack',
            inStock: true
          }
        ]
      },
      {
        id: '2',
        name: 'Medical Devices',
        color: '#10B981',
        enabled: true,
        displayName: 'Medical Devices',
        image: '/dummy-2.png',
        description: 'Advanced medical devices for healthcare professionals',
        products: [
          {
            id: '2',
            name: 'Stethoscope',
            enabled: true,
            image: '/dummy-2.png',
            description: 'Professional stethoscope for medical examinations',
            short_description: 'Professional stethoscope',
            inStock: true
          }
        ]
      }
    ];
  }



  // ===== OFFLINE STORAGE INTEGRATION =====

  /**
   * Initialize offline storage system
   */
  static async initializeOfflineStorage(): Promise<void> {
    try {
      this.log('🔧 Initializing offline storage system...');
      const offlineStorage = OfflineStorageService.getInstance();
      await offlineStorage.initialize();
      this.log('✅ Offline storage initialized successfully');
      
      // Initialize image service
      this.log('🖼️ Initializing image service...');
      const imageService = ImageService.getInstance();
      await imageService.initialize();
      this.log('✅ Image service initialized successfully');
    } catch (error) {
      this.logError('Failed to initialize offline storage', error);
      
      // Try to recover by clearing data and retrying
      try {
        this.log('🔄 Attempting recovery by clearing data...');
        const offlineStorage = OfflineStorageService.getInstance();
        await offlineStorage.clearAllData();
        await offlineStorage.initialize();
        this.log('✅ Recovery successful');
        
        // Re-initialize image service after recovery
        this.log('🖼️ Re-initializing image service...');
        const imageService = ImageService.getInstance();
        await imageService.initialize();
        this.log('✅ Image service re-initialized successfully');
      } catch (recoveryError) {
        this.logError('Recovery failed', recoveryError);
        throw error; // Throw original error if recovery fails
      }
    }
  }

  /**
   * Enhanced getCategories with offline storage support
   */
  static async getCategoriesWithOfflineStorage(): Promise<Category[]> {
    this.log('🚀 START: Getting categories with offline storage...');
    const startTime = Date.now();
    
    const offlineStorage = OfflineStorageService.getInstance();
    const isOffline = await offlineStorage.isOffline();

    this.log('🌐 Network status:', isOffline ? 'Offline' : 'Online');

    // If offline, try to get data from offline storage
    if (isOffline) {
      this.log('📱 Offline mode: Retrieving from offline storage...');
      const offlineCategories = await offlineStorage.getCategories();
      
      if (offlineCategories && offlineCategories.length > 0) {
        this.log('✅ Offline data found:', { count: offlineCategories.length, type: 'categories' });
        this.log('✅ END: Categories retrieved from offline storage', {
          totalCategories: offlineCategories.length,
          duration: `${Date.now() - startTime}ms`,
          method: 'offline'
        });
        return offlineCategories;
      } else {
        this.log('⚠️ No offline data available');
        this.log('❌ END: No offline data available', {
          duration: `${Date.now() - startTime}ms`,
          method: 'offline'
        });
        return [];
      }
    }

    // If online, fetch fresh data and store it offline
    try {
      this.log('🔄 Online mode: Fetching fresh data...');
      const categories = await this.getCategories();
      
      if (categories && categories.length > 0) {
        this.log('💾 Storing data for offline use...');
        await offlineStorage.storeCategories(categories);
        
        // Store assets for offline use
        await this.storeCategoryAssets(categories);
        
        this.log('✅ Data stored for offline use');
      }
      
      this.log('✅ END: Categories fetched with offline storage', {
        totalCategories: categories.length,
        duration: `${Date.now() - startTime}ms`,
        method: 'online'
      });
      
      return categories;
    } catch (error) {
      this.logError('Failed to fetch online data', error);
      
      // Fallback to offline data if available
      const offlineCategories = await offlineStorage.getCategories();
      if (offlineCategories && offlineCategories.length > 0) {
        this.log('🔄 Falling back to offline data');
        this.log('✅ END: Categories retrieved from offline fallback', {
          totalCategories: offlineCategories.length,
          duration: `${Date.now() - startTime}ms`,
          method: 'fallback'
        });
        return offlineCategories;
      }
      
      this.log('❌ END: No data available', {
        duration: `${Date.now() - startTime}ms`,
        method: 'none'
      });
      return [];
    }
  }

  /**
   * Store all assets from categories for offline use
   */
  private static async storeCategoryAssets(categories: Category[]): Promise<void> {
    const imageService = ImageService.getInstance();
    
    try {
      this.log('📦 Storing category assets for offline use...');
      
      // Use the enhanced image service for S3 image downloading
      await imageService.downloadAllS3Images(categories);
      
      this.log('✅ All category assets stored successfully');
    } catch (error) {
      this.logError('Failed to store category assets', error);
    }
  }

  /**
   * Get offline storage statistics
   */
  static async getOfflineStorageStats(): Promise<any> {
    try {
      const offlineStorage = OfflineStorageService.getInstance();
      const stats = await offlineStorage.getStorageStats();
      
      this.log('📊 Offline storage stats:', stats);
      return stats;
    } catch (error) {
      this.logError('Failed to get offline storage stats', error);
      return { totalSize: 0, assetCount: 0, categoriesCount: 0 };
    }
  }

  /**
   * Clear all offline data
   */
  static async clearOfflineData(): Promise<void> {
    try {
      this.log('🗑️ Clearing all offline data...');
      const offlineStorage = OfflineStorageService.getInstance();
      await offlineStorage.clearAllData();
      this.log('✅ Offline data cleared successfully');
    } catch (error) {
      this.logError('Failed to clear offline data', error);
      throw error;
    }
  }

  /**
   * Sync offline data when reconnecting
   */
  static async syncOfflineData(): Promise<void> {
    try {
      this.log('🔄 Syncing offline data...');
      
      // Get current offline data timestamp
      const offlineStorage = OfflineStorageService.getInstance();
      const lastSync = await offlineStorage.getSyncStatus('categories');
      
      if (lastSync) {
        this.log('📅 Last sync timestamp:', new Date(parseInt(lastSync)).toISOString());
      }
      
      // Fetch fresh data and update offline storage
      const categories = await this.getCategories();
      if (categories && categories.length > 0) {
        await offlineStorage.storeCategories(categories);
        await this.storeCategoryAssets(categories);
        this.log('✅ Offline data synced successfully');
      }
    } catch (error) {
      this.logError('Failed to sync offline data', error);
      throw error;
    }
  }

  /**
   * Comprehensive caching method that downloads ALL images in one go
   * This includes: category images, all product images, gallery images, and documents
   */
  static async cacheAllImagesComprehensive(): Promise<{
    success: boolean;
    totalImages: number;
    cachedImages: number;
    failedImages: number;
    errors: string[];
    stats: {
      categories: number;
      products: number;
      galleryImages: number;
      documents: number;
      totalSize: number;
    };
  }> {
    this.log('🚀 START: Comprehensive image caching for all content...');
    const startTime = Date.now();
    
    try {
      const offlineStorage = OfflineStorageService.getInstance();
      const imageService = ImageService.getInstance();
      
      // Check network status
      const isOffline = await offlineStorage.isOffline();
      if (isOffline) {
        this.log('📱 Offline mode: Skipping comprehensive caching');
        return {
          success: false,
          totalImages: 0,
          cachedImages: 0,
          failedImages: 0,
          errors: ['Offline mode detected'],
          stats: { categories: 0, products: 0, galleryImages: 0, documents: 0, totalSize: 0 }
        };
      }
      
      // Get all categories with products
      this.log('📦 Fetching all categories and products...');
      const categories = await this.getCategoriesWithOfflineStorage();
      
      if (!categories || categories.length === 0) {
        throw new Error('No categories available for caching');
      }
      
      this.log(`📊 Found ${categories.length} categories to process`);
      
      const results = {
        success: true,
        totalImages: 0,
        cachedImages: 0,
        failedImages: 0,
        errors: [] as string[],
        stats: {
          categories: 0,
          products: 0,
          galleryImages: 0,
          documents: 0,
          totalSize: 0
        }
      };
      
      // Process each category
      for (const category of categories) {
        if (!category.enabled) {
          this.log(`⏭️ Skipping disabled category: ${category.name}`);
          continue;
        }
        
        try {
          this.log(`📥 Processing category: ${category.name}`);
          
          // Cache category image
          if (category.image) {
            try {
              this.log(`🖼️ Caching category image: ${category.name}`);
              await imageService.getImageUrl(category.image, 'category');
              results.stats.categories++;
              results.cachedImages++;
            } catch (error) {
              const errorMsg = `Failed to cache category image for ${category.name}: ${error instanceof Error ? error.message : 'Unknown error'}`;
              results.errors.push(errorMsg);
              results.failedImages++;
              this.logError(errorMsg, error);
            }
          }
          
          // Process all products in this category (regardless of pagination)
          if (category.products && category.products.length > 0) {
            this.log(`📦 Processing ${category.products.length} products in category: ${category.name}`);
            
            for (const product of category.products) {
              if (!product.enabled) {
                this.log(`⏭️ Skipping disabled product: ${product.name}`);
                continue;
              }
              
              try {
                this.log(`📥 Processing product: ${product.name}`);
                
                // Cache main product image
                if (product.image) {
                  try {
                    this.log(`🖼️ Caching product image: ${product.name}`);
                    await imageService.getImageUrl(product.image, 'product');
                    results.stats.products++;
                    results.cachedImages++;
                  } catch (error) {
                    const errorMsg = `Failed to cache product image for ${product.name}: ${error instanceof Error ? error.message : 'Unknown error'}`;
                    results.errors.push(errorMsg);
                    results.failedImages++;
                    this.logError(errorMsg, error);
                  }
                }
                
                // Cache gallery images
                if (product.gallery_images && product.gallery_images.length > 0) {
                  this.log(`🖼️ Caching ${product.gallery_images.length} gallery images for: ${product.name}`);
                  
                  for (const galleryImage of product.gallery_images) {
                    try {
                      await imageService.getImageUrl(galleryImage, 'gallery');
                      results.stats.galleryImages++;
                      results.cachedImages++;
                    } catch (error) {
                      const errorMsg = `Failed to cache gallery image for ${product.name}: ${error instanceof Error ? error.message : 'Unknown error'}`;
                      results.errors.push(errorMsg);
                      results.failedImages++;
                      this.logError(errorMsg, error);
                    }
                  }
                }
                
                // Cache documents (PDFs, videos)
                const documents = [
                  product.datasheet_pdf,
                  product.instruction_pdf,
                  product.instruction_video_url
                ].filter(Boolean);
                
                if (documents.length > 0) {
                  this.log(`📄 Caching ${documents.length} documents for: ${product.name}`);
                  
                  for (const document of documents) {
                    if (!document) continue;
                    
                    try {
                      const documentType = document.includes('.pdf') ? 'pdf' : 'video';
                      await offlineStorage.storeAsset(
                        document,
                        documentType,
                        { productId: product.id, categoryId: category.id },
                        category.id,
                        product.id
                      );
                      results.stats.documents++;
                      results.cachedImages++;
                    } catch (error) {
                      const errorMsg = `Failed to cache document for ${product.name}: ${error instanceof Error ? error.message : 'Unknown error'}`;
                      results.errors.push(errorMsg);
                      results.failedImages++;
                      this.logError(errorMsg, error);
                    }
                  }
                }
                
              } catch (error) {
                const errorMsg = `Failed to process product ${product.name}: ${error instanceof Error ? error.message : 'Unknown error'}`;
                results.errors.push(errorMsg);
                this.logError(errorMsg, error);
              }
            }
          }
          
        } catch (error) {
          const errorMsg = `Failed to process category ${category.name}: ${error instanceof Error ? error.message : 'Unknown error'}`;
          results.errors.push(errorMsg);
          this.logError(errorMsg, error);
        }
      }
      
      // Get final stats
      const storageStats = await offlineStorage.getStorageStats();
      results.stats.totalSize = storageStats.totalSize;
      results.totalImages = results.cachedImages + results.failedImages;
      
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.log('✅ END: Comprehensive image caching completed', {
        duration: `${duration}ms`,
        totalImages: results.totalImages,
        cachedImages: results.cachedImages,
        failedImages: results.failedImages,
        errors: results.errors.length,
        stats: results.stats
      });
      
      return results;
      
    } catch (error) {
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.logError('❌ Comprehensive image caching failed', error);
      this.log('❌ END: Comprehensive image caching failed', {
        duration: `${duration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      
      return {
        success: false,
        totalImages: 0,
        cachedImages: 0,
        failedImages: 0,
        errors: [error instanceof Error ? error.message : 'Unknown error'],
        stats: { categories: 0, products: 0, galleryImages: 0, documents: 0, totalSize: 0 }
      };
    }
  }

  /**
   * Cache all images with progress tracking
   */
  static async cacheAllImagesWithProgress(
    onProgress?: (progress: {
      current: string;
      completed: number;
      total: number;
      percentage: number;
      currentCategory?: string;
      currentProduct?: string;
    }) => void
  ): Promise<{
    success: boolean;
    totalImages: number;
    cachedImages: number;
    failedImages: number;
    errors: string[];
  }> {
    this.log('🚀 START: Comprehensive image caching with progress tracking...');
    
    try {
      const offlineStorage = OfflineStorageService.getInstance();
      const imageService = ImageService.getInstance();
      
      // Check network status
      const isOffline = await offlineStorage.isOffline();
      if (isOffline) {
        this.log('📱 Offline mode: Skipping comprehensive caching');
        return {
          success: false,
          totalImages: 0,
          cachedImages: 0,
          failedImages: 0,
          errors: ['Offline mode detected']
        };
      }
      
      // Get all categories
      const categories = await this.getCategoriesWithOfflineStorage();
      if (!categories || categories.length === 0) {
        throw new Error('No categories available for caching');
      }
      
      // Count total images first
      let totalImages = 0;
      for (const category of categories) {
        if (category.enabled && category.image) totalImages++;
        if (category.products) {
          for (const product of category.products) {
            if (product.enabled) {
              if (product.image) totalImages++;
              if (product.gallery_images) totalImages += product.gallery_images.length;
              if (product.datasheet_pdf) totalImages++;
              if (product.instruction_pdf) totalImages++;
              if (product.instruction_video_url) totalImages++;
            }
          }
        }
      }
      
      this.log(`📊 Total images to cache: ${totalImages}`);
      
      const results = {
        success: true,
        totalImages,
        cachedImages: 0,
        failedImages: 0,
        errors: [] as string[]
      };
      
      let completed = 0;
      
      // Process each category
      for (const category of categories) {
        if (!category.enabled) continue;
        
        onProgress?.({
          current: `Processing category: ${category.name}`,
          completed,
          total: totalImages,
          percentage: Math.round((completed / totalImages) * 100),
          currentCategory: category.name
        });
        
        // Cache category image
        if (category.image) {
          try {
            await imageService.getImageUrl(category.image, 'category');
            results.cachedImages++;
            completed++;
          } catch (error) {
            results.failedImages++;
            completed++;
            results.errors.push(`Category image failed: ${category.name}`);
          }
        }
        
        // Process products
        if (category.products) {
          for (const product of category.products) {
            if (!product.enabled) continue;
            
            onProgress?.({
              current: `Processing product: ${product.name}`,
              completed,
              total: totalImages,
              percentage: Math.round((completed / totalImages) * 100),
              currentCategory: category.name,
              currentProduct: product.name
            });
            
            // Cache product image
            if (product.image) {
              try {
                await imageService.getImageUrl(product.image, 'product');
                results.cachedImages++;
                completed++;
              } catch (error) {
                results.failedImages++;
                completed++;
                results.errors.push(`Product image failed: ${product.name}`);
              }
            }
            
            // Cache gallery images
            if (product.gallery_images) {
              for (const galleryImage of product.gallery_images) {
                try {
                  await imageService.getImageUrl(galleryImage, 'gallery');
                  results.cachedImages++;
                  completed++;
                } catch (error) {
                  results.failedImages++;
                  completed++;
                  results.errors.push(`Gallery image failed: ${product.name}`);
                }
              }
            }
            
            // Cache documents
            const documents = [
              product.datasheet_pdf,
              product.instruction_pdf,
              product.instruction_video_url
            ].filter(Boolean);
            
            for (const document of documents) {
              if (!document) continue;
              
              try {
                const documentType = document.includes('.pdf') ? 'pdf' : 'video';
                await offlineStorage.storeAsset(
                  document,
                  documentType,
                  { productId: product.id, categoryId: category.id },
                  category.id,
                  product.id
                );
                results.cachedImages++;
                completed++;
              } catch (error) {
                results.failedImages++;
                completed++;
                results.errors.push(`Document failed: ${product.name}`);
              }
            }
          }
        }
      }
      
      onProgress?.({
        current: 'Caching completed',
        completed: totalImages,
        total: totalImages,
        percentage: 100
      });
      
      this.log('✅ END: Comprehensive image caching with progress completed', {
        totalImages: results.totalImages,
        cachedImages: results.cachedImages,
        failedImages: results.failedImages,
        errors: results.errors.length
      });
      
      return results;
      
    } catch (error) {
      this.logError('❌ Comprehensive image caching with progress failed', error);
      return {
        success: false,
        totalImages: 0,
        cachedImages: 0,
        failedImages: 0,
        errors: [error instanceof Error ? error.message : 'Unknown error']
      };
    }
  }

  /**
   * Background caching method - runs silently without UI updates
   * Optimized for automatic background operation when home screen loads
   */
  static async cacheAllImagesBackground(): Promise<{
    success: boolean;
    totalImages: number;
    cachedImages: number;
    failedImages: number;
    errors: string[];
  }> {
    this.log('🚀 START: Background image caching (silent mode)...');
    const startTime = Date.now();
    
    try {
      const offlineStorage = OfflineStorageService.getInstance();
      const imageService = ImageService.getInstance();
      
      // Check network status
      const isOffline = await offlineStorage.isOffline();
      if (isOffline) {
        this.log('📱 Offline mode: Skipping background caching');
        return {
          success: false,
          totalImages: 0,
          cachedImages: 0,
          failedImages: 0,
          errors: ['Offline mode detected']
        };
      }
      
      // Get all categories
      const categories = await this.getCategoriesWithOfflineStorage();
      if (!categories || categories.length === 0) {
        throw new Error('No categories available for caching');
      }
      
      this.log(`📊 Background caching: Found ${categories.length} categories`);
      
      const results = {
        success: true,
        totalImages: 0,
        cachedImages: 0,
        failedImages: 0,
        errors: [] as string[]
      };
      
      // Count total images first
      let totalImages = 0;
      for (const category of categories) {
        if (category.enabled && category.image) totalImages++;
        if (category.products) {
          for (const product of category.products) {
            if (product.enabled) {
              if (product.image) totalImages++;
              if (product.gallery_images) totalImages += product.gallery_images.length;
              if (product.datasheet_pdf) totalImages++;
              if (product.instruction_pdf) totalImages++;
              if (product.instruction_video_url) totalImages++;
            }
          }
        }
      }
      
      results.totalImages = totalImages;
      this.log(`📊 Background caching: Total images to cache: ${totalImages}`);
      
      let completed = 0;
      
      // Process each category silently
      for (const category of categories) {
        if (!category.enabled) continue;
        
        // Cache category image
        if (category.image) {
          try {
            await imageService.getImageUrl(category.image, 'category');
            results.cachedImages++;
            completed++;
          } catch (error) {
            results.failedImages++;
            completed++;
            results.errors.push(`Category image failed: ${category.name}`);
          }
        }
        
        // Process products silently
        if (category.products) {
          for (const product of category.products) {
            if (!product.enabled) continue;
            
            // Cache product image
            if (product.image) {
              try {
                await imageService.getImageUrl(product.image, 'product');
                results.cachedImages++;
                completed++;
              } catch (error) {
                results.failedImages++;
                completed++;
                results.errors.push(`Product image failed: ${product.name}`);
              }
            }
            
            // Cache gallery images
            if (product.gallery_images) {
              for (const galleryImage of product.gallery_images) {
                try {
                  await imageService.getImageUrl(galleryImage, 'gallery');
                  results.cachedImages++;
                  completed++;
                } catch (error) {
                  results.failedImages++;
                  completed++;
                  results.errors.push(`Gallery image failed: ${product.name}`);
                }
              }
            }
            
            // Cache documents
            const documents = [
              product.datasheet_pdf,
              product.instruction_pdf,
              product.instruction_video_url
            ].filter(Boolean);
            
            for (const document of documents) {
              if (!document) continue;
              
              try {
                const documentType = document.includes('.pdf') ? 'pdf' : 'video';
                await offlineStorage.storeAsset(
                  document,
                  documentType,
                  { productId: product.id, categoryId: category.id },
                  category.id,
                  product.id
                );
                results.cachedImages++;
                completed++;
              } catch (error) {
                results.failedImages++;
                completed++;
                results.errors.push(`Document failed: ${product.name}`);
              }
            }
          }
        }
      }
      
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.log('✅ END: Background caching completed (silent mode)', {
        duration: `${duration}ms`,
        totalImages: results.totalImages,
        cachedImages: results.cachedImages,
        failedImages: results.failedImages,
        errors: results.errors.length
      });
      
      return results;
      
    } catch (error) {
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.logError('❌ Background caching failed (silent mode)', error);
      this.log('❌ END: Background caching failed', {
        duration: `${duration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      
      return {
        success: false,
        totalImages: 0,
        cachedImages: 0,
        failedImages: 0,
        errors: [error instanceof Error ? error.message : 'Unknown error']
      };
    }
  }

  /**
   * Proactive comprehensive background caching method
   * Downloads ALL images immediately when home page loads, ensuring complete offline availability
   */
  static async cacheAllImagesProactive(): Promise<{
    success: boolean;
    totalImages: number;
    cachedImages: number;
    failedImages: number;
    errors: string[];
    stats: {
      categories: number;
      products: number;
      galleryImages: number;
      documents: number;
      totalSize: number;
    };
  }> {
    this.log('🚀 START: Proactive comprehensive image caching for complete offline availability...');
    const startTime = Date.now();
    
    try {
      const offlineStorage = OfflineStorageService.getInstance();
      
      // Check network status
      const isOffline = await offlineStorage.isOffline();
      if (isOffline) {
        this.log('📱 Offline mode: Skipping proactive caching');
        return {
          success: false,
          totalImages: 0,
          cachedImages: 0,
          failedImages: 0,
          errors: ['Offline mode detected'],
          stats: { categories: 0, products: 0, galleryImages: 0, documents: 0, totalSize: 0 }
        };
      }
      
      // Get all categories with products - try multiple methods
      this.log('📦 Fetching all categories and products for proactive caching...');
      let categories: Category[] = [];
      
      try {
        // First try to get from API
        categories = await this.getCategoriesWithOfflineStorage();
      } catch (apiError) {
        this.logError('❌ Failed to get categories from API, trying cached data', apiError);
        
        // Try to get from cached storage
        try {
          const cachedCategories = await StorageService.getCategorySettings();
          if (cachedCategories && cachedCategories.length > 0) {
            categories = cachedCategories;
            this.log('✅ Using cached categories for proactive caching');
          }
        } catch (cacheError) {
          this.logError('❌ Failed to get cached categories', cacheError);
        }
      }
      
      if (!categories || categories.length === 0) {
        this.log('⚠️ No categories available for proactive caching');
        return {
          success: false,
          totalImages: 0,
          cachedImages: 0,
          failedImages: 0,
          errors: ['No categories available for proactive caching'],
          stats: { categories: 0, products: 0, galleryImages: 0, documents: 0, totalSize: 0 }
        };
      }
      
      this.log(`📊 Found ${categories.length} categories to process for proactive caching`);
      
      const results = {
        success: true,
        totalImages: 0,
        cachedImages: 0,
        failedImages: 0,
        errors: [] as string[],
        stats: {
          categories: 0,
          products: 0,
          galleryImages: 0,
          documents: 0,
          totalSize: 0
        }
      };
      
      // Try to store categories in offline storage (but don't fail if it doesn't work)
      try {
        await offlineStorage.storeCategories(categories);
        this.log('✅ Categories stored in offline storage successfully');
      } catch (storeError) {
        this.logError('⚠️ Failed to store categories in offline storage, continuing with image caching', storeError);
        results.errors.push(`Category storage failed: ${storeError instanceof Error ? storeError.message : 'Unknown error'}`);
      }
      
      // Collect ALL image URLs first
      const allImageUrls: Array<{
        url: string;
        type: 'category' | 'product' | 'gallery';
        categoryName: string;
        productName?: string;
        metadata: any;
      }> = [];
      
      // Process each category to collect all image URLs
      for (const category of categories) {
        if (!category.enabled) {
          this.log(`⏭️ Skipping disabled category: ${category.name}`);
          continue;
        }
        
        // Category image
        if (category.image && this.isS3Url(category.image)) {
          allImageUrls.push({
            url: category.image,
            type: 'category',
            categoryName: category.name,
            metadata: { categoryId: category.id }
          });
        }
        
        // Product images
        if (category.products && category.products.length > 0) {
          for (const product of category.products) {
            if (!product.enabled) continue;
            
            // Main product image
            if (product.image && this.isS3Url(product.image)) {
              allImageUrls.push({
                url: product.image,
                type: 'product',
                categoryName: category.name,
                productName: product.name,
                metadata: { productId: product.id, categoryId: category.id }
              });
            }
            
            // Gallery images - handle both string and object formats
            if (product.gallery_images && product.gallery_images.length > 0) {
              for (const galleryImage of product.gallery_images) {
                // Handle both string and object formats
                const imageUrl = typeof galleryImage === 'string' ? galleryImage : (galleryImage as any).image;
                if (imageUrl && this.isS3Url(imageUrl)) {
                  allImageUrls.push({
                    url: imageUrl,
                    type: 'gallery',
                    categoryName: category.name,
                    productName: product.name,
                    metadata: { 
                      productId: product.id, 
                      categoryId: category.id,
                      galleryImageId: typeof galleryImage === 'object' ? (galleryImage as any).id : undefined
                    }
                  });
                }
              }
            }
          }
        }
      }
      
      results.totalImages = allImageUrls.length;
      this.log(`📊 Total images to cache proactively: ${allImageUrls.length}`);
      
      if (allImageUrls.length === 0) {
        this.log('✅ No images to cache proactively');
        return results;
      }
      
      // Download all images proactively using offline storage
      this.log('🔄 Starting proactive download of all images...');
      
      const downloadPromises = allImageUrls.map(async (imageInfo, index) => {
        try {
          this.log(`📥 Proactively downloading image ${index + 1}/${allImageUrls.length}: ${imageInfo.url.substring(0, 50)}...`);
          
          // Use offline storage to download and cache the image
          await offlineStorage.storeAsset(
            imageInfo.url,
            'image',
            imageInfo.metadata,
            imageInfo.metadata.categoryId,
            imageInfo.metadata.productId
          );
          
          // Update stats based on type
          if (imageInfo.type === 'category') {
            results.stats.categories++;
          } else if (imageInfo.type === 'product') {
            results.stats.products++;
          } else if (imageInfo.type === 'gallery') {
            results.stats.galleryImages++;
          }
          
          results.cachedImages++;
          this.log(`✅ Successfully cached ${imageInfo.type} image: ${imageInfo.categoryName}${imageInfo.productName ? ` - ${imageInfo.productName}` : ''}`);
          
        } catch (error) {
          results.failedImages++;
          const errorMsg = `Failed to cache ${imageInfo.type} image for ${imageInfo.categoryName}${imageInfo.productName ? ` - ${imageInfo.productName}` : ''}: ${error instanceof Error ? error.message : 'Unknown error'}`;
          results.errors.push(errorMsg);
          this.logError(errorMsg, error);
        }
      });
      
      // Process downloads in batches to avoid overwhelming the system
      const batchSize = 3; // Smaller batch size for better reliability
      for (let i = 0; i < downloadPromises.length; i += batchSize) {
        const batch = downloadPromises.slice(i, i + batchSize);
        await Promise.allSettled(batch);
        this.log(`📊 Processed batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(downloadPromises.length / batchSize)}`);
      }
      
      // Get final stats
      try {
        const storageStats = await offlineStorage.getStorageStats();
        results.stats.totalSize = storageStats.totalSize;
      } catch (statsError) {
        this.logError('⚠️ Failed to get storage stats', statsError);
        results.stats.totalSize = 0;
      }
      
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.log('✅ END: Proactive comprehensive image caching completed', {
        duration: `${duration}ms`,
        totalImages: results.totalImages,
        cachedImages: results.cachedImages,
        failedImages: results.failedImages,
        errors: results.errors.length,
        stats: results.stats
      });
      
      return results;
      
    } catch (error) {
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.logError('❌ Proactive comprehensive image caching failed', error);
      this.log('❌ END: Proactive comprehensive image caching failed', {
        duration: `${duration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      
      return {
        success: false,
        totalImages: 0,
        cachedImages: 0,
        failedImages: 0,
        errors: [error instanceof Error ? error.message : 'Unknown error'],
        stats: { categories: 0, products: 0, galleryImages: 0, documents: 0, totalSize: 0 }
      };
    }
  }

  /**
   * Direct image caching method - bypasses category storage issues
   * Focuses purely on downloading and caching all images for offline use
   */
  static async cacheAllImagesDirect(): Promise<{
    success: boolean;
    totalImages: number;
    cachedImages: number;
    failedImages: number;
    errors: string[];
    stats: {
      categories: number;
      products: number;
      galleryImages: number;
      documents: number;
      totalSize: number;
    };
  }> {
    this.log('🚀 START: Direct image caching (bypassing category storage)...');
    const startTime = Date.now();
    
    try {
      const offlineStorage = OfflineStorageService.getInstance();
      
      // Check network status
      const isOffline = await offlineStorage.isOffline();
      if (isOffline) {
        this.log('📱 Offline mode: Skipping direct image caching');
        return {
          success: false,
          totalImages: 0,
          cachedImages: 0,
          failedImages: 0,
          errors: ['Offline mode detected'],
          stats: { categories: 0, products: 0, galleryImages: 0, documents: 0, totalSize: 0 }
        };
      }
      
      // Get categories from multiple sources
      this.log('📦 Fetching categories for direct image caching...');
      let categories: Category[] = [];
      
      // Try API first
      try {
        categories = await this.getCategories();
        this.log('✅ Got categories from API');
      } catch (apiError) {
        this.logError('❌ API failed, trying cached data', apiError);
        
        // Try cached data
        try {
          const cachedCategories = await StorageService.getCategorySettings();
          if (cachedCategories && cachedCategories.length > 0) {
            categories = cachedCategories;
            this.log('✅ Got categories from cache');
          }
        } catch (cacheError) {
          this.logError('❌ Cache failed, trying static data', cacheError);
          
          // Try static fallback
          try {
            categories = this.getStaticFallbackData();
            this.log('✅ Got categories from static fallback');
          } catch (staticError) {
            this.logError('❌ All category sources failed', staticError);
          }
        }
      }
      
      if (!categories || categories.length === 0) {
        this.log('⚠️ No categories available for direct image caching');
        return {
          success: false,
          totalImages: 0,
          cachedImages: 0,
          failedImages: 0,
          errors: ['No categories available for direct image caching'],
          stats: { categories: 0, products: 0, galleryImages: 0, documents: 0, totalSize: 0 }
        };
      }
      
      this.log(`📊 Found ${categories.length} categories for direct image caching`);
      
      const results = {
        success: true,
        totalImages: 0,
        cachedImages: 0,
        failedImages: 0,
        errors: [] as string[],
        stats: {
          categories: 0,
          products: 0,
          galleryImages: 0,
          documents: 0,
          totalSize: 0
        }
      };
      
      // Collect ALL image URLs
      const allImageUrls: Array<{
        url: string;
        type: 'category' | 'product' | 'gallery';
        categoryName: string;
        productName?: string;
        metadata: any;
      }> = [];
      
      // Process each category to collect all image URLs
      for (const category of categories) {
        if (!category.enabled) {
          this.log(`⏭️ Skipping disabled category: ${category.name}`);
          continue;
        }
        
        // Category image
        if (category.image && this.isS3Url(category.image)) {
          allImageUrls.push({
            url: category.image,
            type: 'category',
            categoryName: category.name,
            metadata: { categoryId: category.id }
          });
        }
        
        // Product images
        if (category.products && category.products.length > 0) {
          for (const product of category.products) {
            if (!product.enabled) continue;
            
            // Main product image
            if (product.image && this.isS3Url(product.image)) {
              allImageUrls.push({
                url: product.image,
                type: 'product',
                categoryName: category.name,
                productName: product.name,
                metadata: { productId: product.id, categoryId: category.id }
              });
            }
            
            // Gallery images - handle both string and object formats
            if (product.gallery_images && product.gallery_images.length > 0) {
              for (const galleryImage of product.gallery_images) {
                // Handle both string and object formats
                const imageUrl = typeof galleryImage === 'string' ? galleryImage : (galleryImage as any).image;
                if (imageUrl && this.isS3Url(imageUrl)) {
                  allImageUrls.push({
                    url: imageUrl,
                    type: 'gallery',
                    categoryName: category.name,
                    productName: product.name,
                    metadata: { 
                      productId: product.id, 
                      categoryId: category.id,
                      galleryImageId: typeof galleryImage === 'object' ? (galleryImage as any).id : undefined
                    }
                  });
                }
              }
            }
          }
        }
      }
      
      results.totalImages = allImageUrls.length;
      this.log(`📊 Total images to cache directly: ${allImageUrls.length}`);
      
      if (allImageUrls.length === 0) {
        this.log('✅ No images to cache directly');
        return results;
      }
      
      // Download all images directly
      this.log('🔄 Starting direct download of all images...');
      
      const downloadPromises = allImageUrls.map(async (imageInfo, index) => {
        try {
          this.log(`📥 Directly downloading image ${index + 1}/${allImageUrls.length}: ${imageInfo.url.substring(0, 50)}...`);
          this.log(`📋 Image details:`, {
            type: imageInfo.type,
            category: imageInfo.categoryName,
            product: imageInfo.productName || 'N/A',
            url: imageInfo.url,
            metadata: imageInfo.metadata
          });
          
          // Use offline storage to download and cache the image
          const asset = await offlineStorage.storeAsset(
            imageInfo.url,
            'image',
            imageInfo.metadata,
            imageInfo.metadata.categoryId,
            imageInfo.metadata.productId
          );
          
          this.log(`💾 Successfully saved image locally:`, {
            type: imageInfo.type,
            category: imageInfo.categoryName,
            product: imageInfo.productName || 'N/A',
            originalUrl: imageInfo.url,
            localPath: asset.localPath,
            fileSize: `${(asset.size / 1024).toFixed(2)} KB`,
            assetId: asset.id
          });
          
          // Update stats based on type
          if (imageInfo.type === 'category') {
            results.stats.categories++;
          } else if (imageInfo.type === 'product') {
            results.stats.products++;
          } else if (imageInfo.type === 'gallery') {
            results.stats.galleryImages++;
          }
          
          results.cachedImages++;
          this.log(`✅ Successfully cached ${imageInfo.type} image: ${imageInfo.categoryName}${imageInfo.productName ? ` - ${imageInfo.productName}` : ''}`);
          
        } catch (error) {
          results.failedImages++;
          const errorMsg = `Failed to cache ${imageInfo.type} image for ${imageInfo.categoryName}${imageInfo.productName ? ` - ${imageInfo.productName}` : ''}: ${error instanceof Error ? error.message : 'Unknown error'}`;
          results.errors.push(errorMsg);
          this.logError(errorMsg, error);
          this.log(`❌ Failed to save image locally:`, {
            type: imageInfo.type,
            category: imageInfo.categoryName,
            product: imageInfo.productName || 'N/A',
            url: imageInfo.url,
            error: error instanceof Error ? error.message : 'Unknown error'
          });
        }
      });
      
      // Process downloads in batches
      const batchSize = 3;
      for (let i = 0; i < downloadPromises.length; i += batchSize) {
        const batch = downloadPromises.slice(i, i + batchSize);
        await Promise.allSettled(batch);
        this.log(`📊 Processed batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(downloadPromises.length / batchSize)}`);
      }
      
      // Get final stats
      try {
        const storageStats = await offlineStorage.getStorageStats();
        results.stats.totalSize = storageStats.totalSize;
      } catch (statsError) {
        this.logError('⚠️ Failed to get storage stats', statsError);
        results.stats.totalSize = 0;
      }
      
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      // Log comprehensive summary
      this.log('📊 DIRECT CACHING COMPREHENSIVE SUMMARY:', {
        duration: `${duration}ms`,
        totalImages: results.totalImages,
        cachedImages: results.cachedImages,
        failedImages: results.failedImages,
        successRate: `${((results.cachedImages / results.totalImages) * 100).toFixed(1)}%`,
        errors: results.errors.length,
        stats: results.stats,
        totalSize: `${(results.stats.totalSize / 1024 / 1024).toFixed(2)} MB`
      });
      
      // Log all processed URLs for debugging
      this.log('🔍 ALL PROCESSED IMAGE URLS:', allImageUrls.map((img, index) => ({
        index: index + 1,
        type: img.type,
        category: img.categoryName,
        product: img.productName || 'N/A',
        url: img.url,
        status: index < results.cachedImages ? '✅ CACHED' : '❌ FAILED'
      })));
      
      this.log('✅ END: Direct image caching completed', {
        duration: `${duration}ms`,
        totalImages: results.totalImages,
        cachedImages: results.cachedImages,
        failedImages: results.failedImages,
        errors: results.errors.length,
        stats: results.stats
      });
      
      return results;
      
    } catch (error) {
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.logError('❌ Direct image caching failed', error);
      this.log('❌ END: Direct image caching failed', {
        duration: `${duration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      
      return {
        success: false,
        totalImages: 0,
        cachedImages: 0,
        failedImages: 0,
        errors: [error instanceof Error ? error.message : 'Unknown error'],
        stats: { categories: 0, products: 0, galleryImages: 0, documents: 0, totalSize: 0 }
      };
    }
  }

  /**
   * Force reset database and restart caching process
   * Use this when there are persistent SQLite constraint errors
   */
  static async forceResetAndCache(): Promise<{
    success: boolean;
    totalImages: number;
    cachedImages: number;
    failedImages: number;
    errors: string[];
    stats: {
      categories: number;
      products: number;
      galleryImages: number;
      documents: number;
      totalSize: number;
    };
  }> {
    this.log('🚀 START: Force reset and cache (nuclear option)...');
    const startTime = Date.now();
    
    try {
      const offlineStorage = OfflineStorageService.getInstance();
      
      // Check network status
      const isOffline = await offlineStorage.isOffline();
      if (isOffline) {
        this.log('📱 Offline mode: Skipping force reset and cache');
        return {
          success: false,
          totalImages: 0,
          cachedImages: 0,
          failedImages: 0,
          errors: ['Offline mode detected'],
          stats: { categories: 0, products: 0, galleryImages: 0, documents: 0, totalSize: 0 }
        };
      }
      
      // Force reset the database completely
      this.log('💥 Force resetting database...');
      const errors: string[] = [];
      
      try {
        await offlineStorage.forceDatabaseRecreation();
        this.log('✅ Database reset successful');
      } catch (resetError) {
        this.logError('❌ Database reset failed, trying alternative method', resetError);
        
        // Try alternative reset method
        try {
          await offlineStorage.resetDatabase();
          this.log('✅ Alternative database reset successful');
        } catch (altResetError) {
          this.logError('❌ Alternative reset also failed', altResetError);
          errors.push(`Database reset failed: ${altResetError instanceof Error ? altResetError.message : 'Unknown error'}`);
        }
      }
      
      // Re-initialize offline storage
      this.log('🔧 Re-initializing offline storage...');
      try {
        await offlineStorage.initialize();
        this.log('✅ Offline storage re-initialized');
      } catch (initError) {
        this.logError('❌ Offline storage re-initialization failed', initError);
        errors.push(`Storage re-initialization failed: ${initError instanceof Error ? initError.message : 'Unknown error'}`);
      }
      
      // Now try direct caching
      this.log('🔄 Starting direct caching after reset...');
      const cacheResult = await this.cacheAllImagesDirect();
      
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.log('✅ END: Force reset and cache completed', {
        duration: `${duration}ms`,
        cacheSuccess: cacheResult.success,
        totalImages: cacheResult.totalImages,
        cachedImages: cacheResult.cachedImages,
        failedImages: cacheResult.failedImages,
        errors: cacheResult.errors.length
      });
      
      return cacheResult;
      
    } catch (error) {
      const endTime = Date.now();
      const duration = endTime - startTime;
      
      this.logError('❌ Force reset and cache failed', error);
      this.log('❌ END: Force reset and cache failed', {
        duration: `${duration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      
      return {
        success: false,
        totalImages: 0,
        cachedImages: 0,
        failedImages: 0,
        errors: [error instanceof Error ? error.message : 'Unknown error'],
        stats: { categories: 0, products: 0, galleryImages: 0, documents: 0, totalSize: 0 }
      };
    }
  }

  /**
   * Check if URL is from S3
   */
  private static isS3Url(url: string): boolean {
    return url.includes('s3.amazonaws.com') || url.includes('mycoproducts3112025.s3.amazonaws.com');
  }

  /**
   * Global method for console debugging - manually trigger force reset and cache
   * Usage: window.mycoForceResetAndCache()
   */
  static async debugForceResetAndCache(): Promise<void> {
    console.log('🔧 DEBUG: Manually triggering force reset and cache...');
    try {
      const result = await this.forceResetAndCache();
      console.log('🔧 DEBUG: Force reset and cache result:', result);
    } catch (error) {
      console.error('🔧 DEBUG: Force reset and cache failed:', error);
    }
  }


}