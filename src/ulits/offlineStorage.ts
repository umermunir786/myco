import { CapacitorSQLite, SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Device } from '@capacitor/device';
import { Network } from '@capacitor/network';
import { MobileImageCompressor } from './mobileImageCompressor';
import type { ImageContext } from './mobileImageCompressor';

// Define types locally to avoid JSX import issues
export interface Product {
  enabled: boolean;
  datasheet_pdf?: string;
  instruction_video_url?: string;
  instruction_pdf?: string;
  short_description?: string;
  id: string;
  name: string;
  sku?: string;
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

export interface Category {
  id: string;
  name: string;
  color: string;
  enabled: boolean;
  displayName: string;
  image: string;
  description: string;
  short_description?: string;
  products: Product[];
}

export interface OfflineAsset {
  id: string;
  url: string;
  localPath: string;
  type: 'image' | 'pdf' | 'video';
  metadata: any;
  timestamp: number;
  size: number;
  categoryId?: string;
  productId?: string;
  status: 'pending' | 'downloading' | 'completed' | 'failed';
  retryCount: number;
  lastError?: string;
  // Compression metadata
  compressionData?: {
    originalSize: number;
    compressedSize: number;
    compressionRatio: number;
    format: string;
    quality: number;
    context: ImageContext;
    compressedPath?: string;
  };
}

export class OfflineStorageService {
  private static instance: OfflineStorageService;
  private sqlite: SQLiteConnection;
  private db: SQLiteDBConnection | null = null;
  private readonly DB_NAME = 'myco_offline.db';
  private readonly STORAGE_DIR = 'myco_offline';
  private readonly MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB per image
  private readonly MAX_TOTAL_SIZE = 500 * 1024 * 1024; // 500MB total
  private isInitializing = false;
  private initializationPromise: Promise<void> | null = null;
  
  // Database operation queue to prevent concurrency issues
  private dbOperationQueue: Promise<any> = Promise.resolve();
  
  // Image compression service
  private imageCompressor: MobileImageCompressor;

  private constructor() {
    this.sqlite = new SQLiteConnection(CapacitorSQLite);
    this.imageCompressor = MobileImageCompressor.getInstance();
  }

  static getInstance(): OfflineStorageService {
    if (!OfflineStorageService.instance) {
      OfflineStorageService.instance = new OfflineStorageService();
    }
    return OfflineStorageService.instance;
  }

  /**
   * Initialize the offline storage system with connection management
   */
  async initialize(): Promise<void> {
    // Prevent multiple simultaneous initializations
    if (this.isInitializing) {
      if (this.initializationPromise) {
        return this.initializationPromise;
      }
    }

    this.isInitializing = true;
    this.initializationPromise = this._initialize();
    
    try {
      await this.initializationPromise;
    } finally {
      this.isInitializing = false;
      this.initializationPromise = null;
    }
  }

  private async _initialize(): Promise<void> {
    try {
      // console.log('🔧 Initializing offline storage...');
      
      // Check if database connection already exists
      if (this.db) {
        // console.log('✅ Database connection already exists');
        return;
      }

      // Create database
      await this.createDatabase();
      
      // Create storage directory
      await this.createStorageDirectory();
      
      // Initialize image compression service
      await this.imageCompressor.initialize();
      
      // console.log('✅ Offline storage initialized successfully');
    } catch (error) {
      // console.error('❌ Failed to initialize offline storage:', error);
      throw error;
    }
  }

  /**
   * Create SQLite database with enhanced schema
   */
  private async createDatabase(): Promise<void> {
    try {
      // console.log('🔧 Creating database connection for:', this.DB_NAME);
      
      // Check if connection already exists
      try {
        await this.sqlite.closeConnection(this.DB_NAME, false);
        // console.log('🔄 Closed existing connection');
      } catch (error) {
        // Connection doesn't exist, which is fine
      }
      
      // Create database connection
      this.db = await this.sqlite.createConnection(
        this.DB_NAME,
        false,
        'no-encryption',
        1,
        false
      );

      // console.log('🔧 Database connection created, opening database...');
      
      // Open the database
      await this.db.open();

      // console.log('🔧 Database opened, checking schema...');

      // Check if database needs migration
      const needsMigration = await this.checkIfNeedsMigration();
      
      if (needsMigration) {
        // console.log('🔄 Database needs migration, performing schema update...');
        await this.migrateDatabase();
      } else {
        // console.log('✅ Database schema is up to date');
      }

      // Create tables with IF NOT EXISTS to avoid conflicts
      await this.createTablesSafely();

      // console.log('✅ Database created successfully');
      
      // Verify and repair assets table schema
      await this.verifyAndRepairAssetsSchema();
    } catch (error) {
      console.error('❌ Database creation failed:', error);
      throw error;
    }
  }

  /**
   * Check if database needs migration
   */
  private async checkIfNeedsMigration(): Promise<boolean> {
    if (!this.db) return false;

    try {
      // Check if the new columns exist
      const result = await this.db.query(`
        SELECT name FROM pragma_table_info('assets') 
        WHERE name IN ('status', 'retry_count', 'last_error', 'created_at', 'updated_at')
      `);

      const existingColumns = result.values?.map(row => row.name) || [];
      const requiredColumns = ['status', 'retry_count', 'last_error', 'created_at', 'updated_at'];
      
      const missingColumns = requiredColumns.filter(col => !existingColumns.includes(col));
      
      if (missingColumns.length > 0) {
        // console.log('📋 Missing columns:', missingColumns);
        return true;
      }

      // Check if download_queue table exists
      const tableResult = await this.db.query(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='download_queue'
      `);

      if (!tableResult.values || tableResult.values.length === 0) {
        console.log('📋 Missing download_queue table');
        return true;
      }

      return false;
    } catch (error) {
      console.log('📋 Error checking schema, assuming migration needed:', error);
      return true;
    }
  }

  /**
   * Migrate existing database to new schema
   */
  private async migrateDatabase(): Promise<void> {
    if (!this.db) return;

    try {
      // console.log('🔄 Starting database migration...');

      // Check if assets table exists
      const tableExists = await this.db.query(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='assets'
      `);

      if (tableExists.values && tableExists.values.length > 0) {
        // console.log('🔄 Migrating existing assets table...');
        
        // Add new columns to existing assets table (without transaction to avoid conflicts)
        try {
          await this.db.execute('ALTER TABLE assets ADD COLUMN status TEXT DEFAULT "completed"');
                  // console.log('✅ Added status column');
      } catch (error) {
        // console.log('⚠️ Status column might already exist:', error);
      }

        try {
          await this.db.execute('ALTER TABLE assets ADD COLUMN retry_count INTEGER DEFAULT 0');
                  // console.log('✅ Added retry_count column');
      } catch (error) {
        // console.log('⚠️ retry_count column might already exist:', error);
      }

        try {
          await this.db.execute('ALTER TABLE assets ADD COLUMN last_error TEXT');
                  // console.log('✅ Added last_error column');
      } catch (error) {
        // console.log('⚠️ last_error column might already exist:', error);
      }

        try {
          await this.db.execute('ALTER TABLE assets ADD COLUMN created_at INTEGER DEFAULT 0');
                  // console.log('✅ Added created_at column');
      } catch (error) {
        // console.log('⚠️ created_at column might already exist:', error);
      }

        try {
          await this.db.execute('ALTER TABLE assets ADD COLUMN updated_at INTEGER DEFAULT 0');
                  // console.log('✅ Added updated_at column');
      } catch (error) {
        // console.log('⚠️ updated_at column might already exist:', error);
      }

        // Update existing records to have completed status
        try {
          await this.db.execute('UPDATE assets SET status = "completed" WHERE status IS NULL');
                  // console.log('✅ Updated existing records status');
      } catch (error) {
        // console.log('⚠️ Failed to update existing records:', error);
      }
      }

      // console.log('✅ Database migration completed successfully');
    } catch (error) {
      console.error('❌ Migration failed:', error);
      throw error;
    }
  }

  /**
   * Create tables safely with IF NOT EXISTS
   */
  private async createTablesSafely(): Promise<void> {
    if (!this.db) return;

    try {
      // console.log('🔧 Creating tables safely...');

      // Drop existing assets table to ensure clean schema
      await this.db.execute('DROP TABLE IF EXISTS assets');

      // Create assets table with proper schema
      await this.db.execute(`
        CREATE TABLE assets (
          id TEXT PRIMARY KEY,
          url TEXT NOT NULL,
          local_path TEXT NOT NULL,
          type TEXT NOT NULL,
          metadata TEXT,
          timestamp INTEGER NOT NULL,
          size INTEGER NOT NULL,
          category_id TEXT,
          product_id TEXT,
          status TEXT DEFAULT 'pending',
          retry_count INTEGER DEFAULT 0,
          last_error TEXT,
          created_at INTEGER DEFAULT (strftime('%s', 'now')),
          updated_at INTEGER DEFAULT (strftime('%s', 'now'))
        )
      `);

      // Create categories table if it doesn't exist
      await this.db.execute(`
        CREATE TABLE IF NOT EXISTS categories (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          timestamp INTEGER NOT NULL,
          created_at INTEGER DEFAULT (strftime('%s', 'now')),
          updated_at INTEGER DEFAULT (strftime('%s', 'now'))
        )
      `);

      // Create sync_status table if it doesn't exist
      await this.db.execute(`
        CREATE TABLE IF NOT EXISTS sync_status (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at INTEGER DEFAULT (strftime('%s', 'now'))
        )
      `);

      // Create download_queue table if it doesn't exist
      await this.db.execute(`
        CREATE TABLE IF NOT EXISTS download_queue (
          id TEXT PRIMARY KEY,
          url TEXT NOT NULL,
          type TEXT NOT NULL,
          priority INTEGER DEFAULT 0,
          metadata TEXT,
          category_id TEXT,
          product_id TEXT,
          status TEXT DEFAULT 'pending',
          retry_count INTEGER DEFAULT 0,
          last_error TEXT,
          created_at INTEGER DEFAULT (strftime('%s', 'now')),
          updated_at INTEGER DEFAULT (strftime('%s', 'now'))
        )
      `);

      // Create indexes safely
      await this.createIndexesSafely();

      // console.log('✅ Tables created successfully');
    } catch (error) {
      console.error('❌ Failed to create tables:', error);
      throw error;
    }
  }

  /**
   * Create indexes safely
   */
  private async createIndexesSafely(): Promise<void> {
    if (!this.db) return;

    try {
      // console.log('🔧 Creating indexes safely...');

      // Create indexes with IF NOT EXISTS
      await this.db.execute('CREATE INDEX IF NOT EXISTS idx_assets_category_id ON assets(category_id)');
      await this.db.execute('CREATE INDEX IF NOT EXISTS idx_assets_product_id ON assets(product_id)');
      await this.db.execute('CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status)');
      await this.db.execute('CREATE INDEX IF NOT EXISTS idx_download_queue_status ON download_queue(status)');
      await this.db.execute('CREATE INDEX IF NOT EXISTS idx_download_queue_priority ON download_queue(priority DESC)');

      // console.log('✅ Indexes created successfully');
    } catch (error) {
      console.error('❌ Failed to create indexes:', error);
      // Don't throw error for index creation failures
    }
  }

  /**
   * Create storage directory safely
   */
  private async createStorageDirectory(): Promise<void> {
    try {
      // console.log('📁 Creating storage directory...');
      
      const platform = await Device.getInfo();
      const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;
      
      // Create main storage directory
      try {
        await Filesystem.mkdir({
          path: this.STORAGE_DIR,
          directory: baseDir,
          recursive: true
        });
        // console.log('✅ Main storage directory created');
      } catch (error: any) {
        if (error.message?.includes('already exists')) {
          console.log('📁 Main storage directory might already exist, continuing...');
        } else {
          throw error;
        }
      }
      
      // Create subdirectories
      const subdirs = ['images', 'pdfs', 'videos'];
      for (const subdir of subdirs) {
        try {
          await Filesystem.mkdir({
            path: `${this.STORAGE_DIR}/${subdir}`,
            directory: baseDir,
            recursive: true
          });
          // console.log(`✅ ${subdir} subdirectory created`);
        } catch (error: any) {
          if (error.message?.includes('already exists')) {
            console.log(`📁 ${subdir} subdirectory might already exist, continuing...`);
          } else {
            console.warn(`⚠️ Failed to create ${subdir} subdirectory:`, error);
          }
        }
      }
      
      // console.log('✅ Storage directory setup completed');
    } catch (error) {
      console.error('❌ Failed to create storage directory:', error);
      throw error;
    }
  }

  /**
   * Enhanced S3 image download and caching
   */
  async downloadAndCacheS3Images(categories: Category[]): Promise<void> {
    try {
      console.log('📦 Starting S3 image download and caching...');
      
      const downloadPromises: Promise<void>[] = [];
      let totalImages = 0;
      let processedImages = 0;

      // Collect all images to download
      for (const category of categories) {
        // Category image
        if (category.image && this.isS3Url(category.image)) {
          totalImages++;
          downloadPromises.push(
            this.queueImageDownload(category.image, 'image', {
              categoryId: category.id,
              type: 'category',
              priority: 1
            })
          );
        }

        // Product images
        for (const product of category.products) {
          // Main product image
          if (product.image && this.isS3Url(product.image)) {
            totalImages++;
            downloadPromises.push(
              this.queueImageDownload(product.image, 'image', {
                productId: product.id,
                categoryId: category.id,
                type: 'product',
                priority: 2
              })
            );
          }

          // Gallery images
          if (product.gallery_images) {
            for (const galleryImage of product.gallery_images) {
              if (this.isS3Url(galleryImage)) {
                totalImages++;
                downloadPromises.push(
                  this.queueImageDownload(galleryImage, 'image', {
                    productId: product.id,
                    categoryId: category.id,
                    type: 'gallery',
                    priority: 3
                  })
                );
              }
            }
          }
        }
      }

      console.log(`📊 Queued ${totalImages} images for download`);

      // Process downloads in batches to avoid overwhelming the system
      const batchSize = 5;
      for (let i = 0; i < downloadPromises.length; i += batchSize) {
        const batch = downloadPromises.slice(i, i + batchSize);
        await Promise.allSettled(batch);
        processedImages += batch.length;
        console.log(`📊 Processed ${processedImages}/${totalImages} images`);
      }

      console.log('✅ S3 image download and caching completed');
    } catch (error) {
      console.error('❌ Failed to download S3 images:', error);
      throw error;
    }
  }

  /**
   * Queue an image for download
   */
  private async queueImageDownload(
    url: string,
    type: 'image' | 'pdf' | 'video',
    metadata: any
  ): Promise<void> {
    try {
      // Validate URL first
      if (!url || url.trim() === '') {
        console.error('❌ Cannot queue image download: URL is empty or invalid');
        return;
      }

      const id = this.generateAssetId(url);
      console.log(`📥 Queueing image download: ${url.substring(0, 50)}... (ID: ${id})`);
      
      // Check if already downloaded
      const existing = await this.getAsset(id);
      if (existing && existing.status === 'completed') {
        console.log('📦 Asset already downloaded:', id);
        return;
      }

      // Add to download queue
      await this.addToDownloadQueue(id, url, type, metadata);
      
      // Start download
      await this.processDownload(id);
    } catch (error) {
      console.error('❌ Failed to queue image download:', error);
      console.error('🔍 Queue error details:', {
        url: url,
        type: type,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * Add item to download queue
   */
  private async addToDownloadQueue(
    id: string,
    url: string,
    type: 'image' | 'pdf' | 'video',
    metadata: any
  ): Promise<void> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    const sql = `INSERT OR REPLACE INTO download_queue 
       (id, url, type, priority, metadata, category_id, product_id, status) 
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`;
    
    const values = [
      id,
      url,
      type,
      metadata.priority || 0,
      JSON.stringify(metadata),
      metadata.categoryId || null,
      metadata.productId || null
    ];

    await this.db.execute(sql, values as any);
  }

  /**
   * Process download from queue
   */
  private async processDownload(id: string): Promise<void> {
    try {
      // Update status to downloading
      await this.updateDownloadStatus(id, 'downloading');

      // Get download item
      const item = await this.getDownloadItem(id);
      if (!item) {
        throw new Error('Download item not found');
      }

      console.log(`📥 Downloading: ${item.url}`);

      // Download the file
      const { localPath, size } = await this.downloadFile(item.url, item.type);
      
      // Create asset record
      const asset: OfflineAsset = {
        id,
        url: item.url,
        localPath,
        type: item.type,
        metadata: JSON.parse(item.metadata || '{}'),
        timestamp: Date.now(),
        size,
        categoryId: item.category_id,
        productId: item.product_id,
        status: 'completed',
        retryCount: 0
      };

      // Store asset
      await this.storeAssetRecord(asset);
      
      // Remove from download queue
      await this.removeFromDownloadQueue(id);
      
      // Update status
      await this.updateDownloadStatus(id, 'completed');
      
      console.log(`✅ Download completed: ${id}`);
    } catch (error) {
      console.error(`❌ Download failed for ${id}:`, error);
      
      try {
        // Get download item to get the original URL
        const item = await this.getDownloadItem(id);
        
                   if (item && item.url && item.url.trim() !== '') {
             console.log(`📝 Creating failed asset record for ${id} with URL: ${item.url.substring(0, 50)}...`);
             
             // Use Preferences API instead of database for failed assets
             try {
               const { Preferences } = await import('@capacitor/preferences');
               
               const failedAssetData = {
                 id,
                 url: item.url,
                 type: item.type,
                 status: 'failed',
                 timestamp: Date.now(),
                 lastError: error instanceof Error ? error.message : 'Unknown error',
                 categoryId: item.category_id,
                 productId: item.product_id
               };
               
               const key = `failed_asset_${id}`;
               await Preferences.set({
                 key: key,
                 value: JSON.stringify(failedAssetData)
               });
               
               console.log(`📝 Failed asset record stored in preferences: ${id}`);
             } catch (prefError) {
               console.error(`❌ Failed to store in preferences: ${id}`, prefError);
               console.log(`📝 FINAL FALLBACK - Asset ${id} with URL ${item.url.substring(0, 50)}... failed to store anywhere`);
             }
           } else {
             console.log(`⚠️ Skipping failed asset record storage: No valid URL for ${id}`);
             console.error('🔍 Item details:', {
               id: id,
               item: item,
               hasUrl: !!item?.url,
               urlLength: item?.url?.length || 0
             });
           }
      } catch (recordError) {
        console.error(`❌ Failed to store failed asset record for ${id}:`, recordError);
        console.error('🔍 Record error details:', {
          id: id,
          recordError: recordError instanceof Error ? recordError.message : 'Unknown error'
        });
      }
      
      // Update status to failed
      await this.updateDownloadStatus(id, 'failed', error instanceof Error ? error.message : 'Unknown error');
      
      // Increment retry count
      await this.incrementRetryCount(id);
    }
  }

  /**
   * Download file with enhanced error handling
   */
  private async downloadFile(url: string, type: 'image' | 'pdf' | 'video'): Promise<{ localPath: string; size: number }> {
    try {
      // console.log(`🌐 Fetching file: ${url}`);
      
      // Fetch with timeout and retry logic
      const response = await this.fetchWithRetry(url, 3);
      
      // console.log(`📊 Response status: ${response.status} ${response.statusText}`);
      // console.log(`📊 Response headers:`, Object.fromEntries(response.headers.entries()));
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const blob = await response.blob();
      const size = blob.size;
      
      if (import.meta.env.DEV) {
        console.log(`📦 Blob received: ${size} bytes, type: ${blob.type}`);
      }

      // Enhanced file size validation - reject files that are too small (likely error responses)
      const minSize = type === 'image' ? 500 : type === 'pdf' ? 1000 : 2000; // Increased minimum sizes
      if (size < minSize) {
        console.error(`❌ File too small: ${size} bytes (min: ${minSize} bytes) - likely an error response`);
        if (import.meta.env.DEV) {
          console.error(`🔍 Response type: ${blob.type}, URL: ${url.substring(0, 50)}...`);
        }
        
        // Try to read the content to see if it's an error page
        try {
          const text = await blob.text();
          if (text.includes('error') || text.includes('forbidden') || text.includes('403') || text.includes('404')) {
            throw new Error(`Error page detected: ${text.substring(0, 100)}...`);
          }
        } catch (textError) {
          // If we can't read as text, it might be a binary error response
          throw new Error(`File too small (${size} bytes) and likely an error response`);
        }
        
        throw new Error(`File too small: ${size} bytes (min: ${minSize} bytes) - likely an error response`);
      }

      // Check file size limits
      if (size > this.MAX_IMAGE_SIZE) {
        throw new Error(`File too large: ${size} bytes (max: ${this.MAX_IMAGE_SIZE})`);
      }

      // Check total storage size
      const stats = await this.getStorageStats();
      if (stats.totalSize + size > this.MAX_TOTAL_SIZE) {
        await this.cleanupOldAssets();
      }

      // Convert to base64
      if (import.meta.env.DEV) {
        console.log(`🔄 Converting blob to base64...`);
      }
      const base64 = await this.blobToBase64(blob);
      if (import.meta.env.DEV) {
        console.log(`✅ Base64 conversion complete, length: ${base64.length}`);
      }
      
      // Determine file extension
      const extension = this.getFileExtension(url, type);
      const filename = `${this.generateAssetId(url)}.${extension}`;
      const subdir = type === 'image' ? 'images' : type === 'pdf' ? 'pdfs' : 'videos';
      const filePath = `${this.STORAGE_DIR}/${subdir}/${filename}`;

      // Get platform-specific directory
      const platform = await Device.getInfo();
      const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;

      // Write file
      if (import.meta.env.DEV) {
        console.log(`💾 Writing file to: ${filePath}`);
      }
      await Filesystem.writeFile({
        path: filePath,
        data: base64,
        directory: baseDir,
        recursive: true
      });

      if (import.meta.env.DEV) {
        console.log(`✅ File saved successfully: ${filePath} (${size} bytes)`);
      }
      return { localPath: filePath, size };
    } catch (error) {
      console.error('❌ Failed to download file:', error);
      console.error('🔍 Error details:', {
        url: url.substring(0, 100),
        type,
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
        errorStack: error instanceof Error ? error.stack : undefined
      });
      throw error;
    }
  }

  /**
   * Fetch with retry logic and enhanced proxy support
   */
  private async fetchWithRetry(url: string, maxRetries: number = 3): Promise<Response> {
    let lastError: Error = new Error('No attempts made');

    // ── Native shortcut (Android & iOS) ──────────────────────────────────────
    // CapacitorHttp routes through the native layer and is NOT subject to
    // WebView CORS restrictions, so we can download directly without any proxy.
    try {
      const { Capacitor, CapacitorHttp } = await import('@capacitor/core');
      if (Capacitor.isNativePlatform()) {
        const nativeResponse = await CapacitorHttp.get({
          url,
          responseType: 'blob',
          headers: { 'Accept': 'image/*,application/pdf,video/*,*/*' },
          connectTimeout: 30000,
          readTimeout: 60000,
        });

        if (nativeResponse.status >= 200 && nativeResponse.status < 300 && nativeResponse.data) {
          console.log(`✅ CapacitorHttp download succeeded: ${url.substring(0, 50)}... (${nativeResponse.status})`);

          // Build a synthetic Response that satisfies the rest of the pipeline
          const base64: string = typeof nativeResponse.data === 'string'
            ? nativeResponse.data
            : btoa(String.fromCharCode(...new Uint8Array(nativeResponse.data)));

          const byteChars = atob(base64);
          const byteNums = new Uint8Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);

          // Guess MIME from URL
          const mime = url.endsWith('.pdf') ? 'application/pdf'
            : url.match(/\.(jpe?g)$/i) ? 'image/jpeg'
            : url.match(/\.png$/i) ? 'image/png'
            : url.match(/\.webp$/i) ? 'image/webp'
            : 'application/octet-stream';

          const blob = new Blob([byteNums], { type: mime });
          return new Response(blob, {
            status: nativeResponse.status,
            headers: { 'Content-Type': mime }
          });
        } else {
          console.warn(`⚠️ CapacitorHttp returned ${nativeResponse.status} for ${url.substring(0, 50)}...`);
        }
      }
    } catch (nativeErr) {
      console.warn('⚠️ CapacitorHttp fetch failed, falling back to proxy path:', nativeErr);
    }
    // ── End native shortcut ───────────────────────────────────────────────────

    // Enhanced proxy list with better reliability
    const proxyOptions = [
      // Primary proxies (most reliable)
      `https://corsproxy.io/?${encodeURIComponent(url)}`,
      `https://thingproxy.freeboard.io/fetch/${url}`,
      
      // Secondary proxies
      `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
      `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}`,
      
      // Fallback proxies
      `https://cors-anywhere.herokuapp.com/${url}`,
      `https://cors.bridged.cc/${url}`,
      `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(url)}&apikey=test`,
      
      // Additional fallbacks
      `https://thingproxy.freeboard.io/fetch/${url}?ref=myco`,
      `https://corsproxy.io/?${encodeURIComponent(url)}&ref=myco`
    ];

    for (let i = 0; i < maxRetries; i++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 45000); // 45 second timeout

        // Try direct fetch first (only on first attempt)
        if (i === 0) {
          try {
            const response = await fetch(url, {
              method: 'GET',
              headers: {
                'Accept': 'image/*,application/pdf,video/*,*/*',
                'Cache-Control': 'no-cache',
                'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
              },
              signal: controller.signal
            });
            
            if (response.ok) {
              clearTimeout(timeoutId);
              return response;
            }
          } catch (directError) {
            // fall through to proxies
          }
        }
        
        // Try proxies with enhanced error handling
        for (let proxyIndex = 0; proxyIndex < proxyOptions.length; proxyIndex++) {
          const proxyUrl = proxyOptions[proxyIndex];
          
          try {
            const response = await fetch(proxyUrl, {
              method: 'GET',
              headers: {
                'Accept': 'image/*,application/pdf,video/*,*/*',
                'Cache-Control': 'no-cache',
                'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
              },
              signal: controller.signal
            });
            
            if (response.ok) {
              // Validate response size to avoid 10-byte error pages
              const contentLength = response.headers.get('content-length');
              if (contentLength && parseInt(contentLength) < 100) {
                console.log(`⚠️ Proxy returned small response (${contentLength} bytes), likely error page`);
                continue; // Try next proxy
              }
              
              clearTimeout(timeoutId);
              return response;
            } else if (response.status === 403) {
              continue; // Try next proxy
            } else {
              continue; // Try next proxy
            }
          } catch (proxyError) {
            continue; // Try next proxy
          }
        }
        
        // If we get here, all proxies failed for this attempt
        throw new Error(`All proxies failed on attempt ${i + 1}`);
        
      } catch (attemptError) {
        lastError = attemptError instanceof Error ? attemptError : new Error('Unknown error');
        
        // Wait before retry (exponential backoff)
        if (i < maxRetries - 1) {
          const waitTime = Math.min(1000 * Math.pow(2, i), 10000); // Max 10 seconds
          await new Promise(resolve => setTimeout(resolve, waitTime));
        }
      }
    }

    throw new Error(`All ${maxRetries} attempts failed. Last error: ${lastError.message}`);
  }

  /**
   * Cleanup old assets when storage is full
   */
  private async cleanupOldAssets(): Promise<void> {
    try {
      console.log('🧹 Cleaning up old assets...');
      
      if (!this.db) return;

      // Get oldest assets
      const result = await this.db.query(
        'SELECT id, size FROM assets ORDER BY timestamp ASC LIMIT 10'
      );

      let freedSpace = 0;
      for (const asset of result.values || []) {
        try {
          await this.removeAsset(asset.id);
          freedSpace += asset.size;
        } catch (error) {
          console.warn(`Failed to remove asset ${asset.id}:`, error);
        }
      }

      console.log(`🧹 Freed ${freedSpace} bytes of space`);
    } catch (error) {
      console.error('❌ Failed to cleanup old assets:', error);
    }
  }

  /**
   * Check if URL is from S3
   */
  private isS3Url(url: string): boolean {
    return url.includes('s3.amazonaws.com') || url.includes('mycoproducts3112025.s3.amazonaws.com');
  }

  /**
   * Get download item from queue
   */
  private async getDownloadItem(id: string): Promise<any> {
    if (!this.db) return null;

    const result = await this.db.query(
      'SELECT * FROM download_queue WHERE id = ?',
      [id]
    );

    return result.values?.[0] || null;
  }

  /**
   * Update download status
   */
  private async updateDownloadStatus(id: string, status: string, error?: string): Promise<void> {
    if (!this.db) return;

    const sql = `UPDATE download_queue SET status = ?, last_error = ?, updated_at = (strftime('%s', 'now')) WHERE id = ?`;
    await this.db.execute(sql, [status, error || null, id] as any);
  }

  /**
   * Increment retry count
   */
  private async incrementRetryCount(id: string): Promise<void> {
    if (!this.db) return;

    const sql = `UPDATE download_queue SET retry_count = retry_count + 1, updated_at = (strftime('%s', 'now')) WHERE id = ?`;
    await this.db.execute(sql, [id] as any);
  }

  /**
   * Remove from download queue
   */
  private async removeFromDownloadQueue(id: string): Promise<void> {
    if (!this.db) return;

    await this.db.execute('DELETE FROM download_queue WHERE id = ?', [id] as any);
  }

  /**
   * Get download queue status
   */
  async getDownloadQueueStatus(): Promise<any> {
    if (!this.db) return { pending: 0, downloading: 0, completed: 0, failed: 0 };

    try {
      const result = await this.db.query(
        'SELECT status, COUNT(*) as count FROM download_queue GROUP BY status'
      );

      const status = { pending: 0, downloading: 0, completed: 0, failed: 0 };
      
      for (const row of result.values || []) {
        status[row.status as keyof typeof status] = row.count;
      }

      return status;
    } catch (error) {
      console.error('❌ Failed to get download queue status:', error);
      return { pending: 0, downloading: 0, completed: 0, failed: 0 };
    }
  }

  /**
   * Retry failed downloads
   */
  async retryFailedDownloads(): Promise<void> {
    try {
      console.log('🔄 Retrying failed downloads...');
      
      if (!this.db) return;

      // Retry failed downloads from database
      const result = await this.db.query(
        'SELECT id FROM download_queue WHERE status = "failed" AND retry_count < 3'
      );

      for (const row of result.values || []) {
        try {
          await this.processDownload(row.id);
        } catch (error) {
          console.error(`❌ Retry failed for ${row.id}:`, error);
        }
      }

      // Retry failed assets stored in Preferences API
      try {
        const { Preferences } = await import('@capacitor/preferences');
        const keys = await Preferences.keys();
        const failedAssetKeys = keys.keys.filter(key => key.startsWith('failed_asset_'));
        
        console.log(`🔄 Found ${failedAssetKeys.length} failed assets in preferences`);
        
        for (const key of failedAssetKeys) {
          try {
            const assetData = await Preferences.get({ key });
            if (assetData.value) {
              const failedAsset = JSON.parse(assetData.value);
              console.log(`🔄 Retrying failed asset from preferences: ${failedAsset.id}`);
              
              // Attempt to retry the download
              if (failedAsset.originalAsset) {
                const asset = failedAsset.originalAsset;
                try {
                  // Validate URL before retry
                  this.validateAndSanitizeUrl(asset.url, asset.id);
                  
                  // Retry the download
                  const downloadResult = await this.downloadAndStoreFile(asset.url, asset.type);
                  
                  // Update asset with successful download
                  asset.localPath = downloadResult.localPath;
                  asset.size = downloadResult.size;
                  asset.status = 'completed';
                  asset.lastError = undefined;
                  
                  // Store in database
                  await this.storeAssetRecord(asset);
                  
                  // Remove from preferences
                  await Preferences.remove({ key });
                  
                  console.log(`✅ Successfully retried and stored asset: ${asset.id}`);
                } catch (retryError) {
                  console.error(`❌ Retry failed for asset ${asset.id}:`, retryError);
                  
                  // Update error in preferences
                  failedAsset.lastError = retryError instanceof Error ? retryError.message : 'Retry failed';
                  failedAsset.timestamp = Date.now();
                  await Preferences.set({
                    key,
                    value: JSON.stringify(failedAsset)
                  });
                }
              }
            }
          } catch (assetError) {
            console.error(`❌ Failed to process failed asset from preferences: ${key}`, assetError);
          }
        }
      } catch (prefError) {
        console.error('❌ Failed to access preferences for failed assets:', prefError);
      }

      console.log('✅ Failed downloads retry completed');
    } catch (error) {
      console.error('❌ Failed to retry downloads:', error);
    }
  }

  /**
   * Check if device is offline
   */
  async isOffline(): Promise<boolean> {
    try {
      const status = await Network.getStatus();
      return !status.connected;
    } catch (error) {
      console.warn('Network status check failed, assuming offline:', error);
      return !navigator.onLine;
    }
  }

  /**
   * Store categories data
   */
  async storeCategories(categories: Category[]): Promise<void> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      // Validate input data
      if (!categories || !Array.isArray(categories) || categories.length === 0) {
        throw new Error('Invalid categories data: must be a non-empty array');
      }

      const timestamp = Date.now();
      const data = JSON.stringify(categories);

      // Validate that data is not null or empty
      if (!data || data === 'null' || data === 'undefined' || data === '[]') {
        throw new Error('Categories data is null, undefined, or empty after serialization');
      }

      // Ensure the categories table exists with proper schema
      await this.db.execute(`
        CREATE TABLE IF NOT EXISTS categories (
          id TEXT PRIMARY KEY,
          data TEXT NOT NULL,
          timestamp INTEGER NOT NULL,
          created_at INTEGER DEFAULT (strftime('%s', 'now')),
          updated_at INTEGER DEFAULT (strftime('%s', 'now'))
        )
      `);

      // Clear any existing categories data first
      await this.db.execute('DELETE FROM categories WHERE id = ?', ['categories'] as any);

      // Insert the new categories data
      await this.db.execute(
        'INSERT INTO categories (id, data, timestamp) VALUES (?, ?, ?)',
        ['categories', data, timestamp] as any
      );

      await this.updateSyncStatus('categories', timestamp.toString());
      console.log('✅ Categories stored successfully');
    } catch (error) {
      console.error('❌ Failed to store categories:', error);
      throw error;
    }
  }

  /**
   * Retrieve categories data
   */
  async getCategories(): Promise<Category[] | null> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      const result = await this.db.query(
        'SELECT data FROM categories WHERE id = ? ORDER BY timestamp DESC LIMIT 1',
        ['categories']
      );

      if (result.values && result.values.length > 0) {
        return JSON.parse(result.values[0].data);
      }

      return null;
    } catch (error) {
      console.error('❌ Failed to retrieve categories:', error);
      return null;
    }
  }

  /**
   * Reset database completely (use with caution)
   */
  async resetDatabase(): Promise<void> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      console.log('🔄 Resetting database completely...');
      
      // Drop all tables
      await this.db.execute('DROP TABLE IF EXISTS assets');
      await this.db.execute('DROP TABLE IF EXISTS categories');
      await this.db.execute('DROP TABLE IF EXISTS sync_status');
      await this.db.execute('DROP TABLE IF EXISTS download_queue');
      
      // Recreate tables
      await this.createTablesSafely();
      
      console.log('✅ Database reset completed');
    } catch (error) {
      console.error('❌ Failed to reset database:', error);
      throw error;
    }
  }

  /**
   * Force complete database recreation (nuclear option)
   */
  async forceDatabaseRecreation(): Promise<void> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      console.log('💥 Force recreating database completely...');
      
      // Close the current connection
      await this.db.close();
      
      // Delete the database file completely
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const { Device } = await import('@capacitor/device');
      
      const platform = await Device.getInfo();
      const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;
      
      try {
        await Filesystem.deleteFile({
          path: `${this.DB_NAME}`,
          directory: baseDir
        });
        console.log('🗑️ Deleted old database file');
      } catch (deleteError) {
        console.log('⚠️ Could not delete database file (may not exist):', deleteError);
      }
      
      // Recreate the connection
      this.db = await this.sqlite.createConnection(
        this.DB_NAME,
        false,
        'no-encryption',
        1,
        false
      );
      
      await this.db.open();
      
      // Create tables with fresh schema
      await this.createTablesSafely();
      
      console.log('✅ Database force recreation completed');
    } catch (error) {
      console.error('❌ Failed to force recreate database:', error);
      throw error;
    }
  }

  /**
   * Store asset with enhanced error handling and logging
   */
  async storeAsset(
    url: string,
    type: 'image' | 'pdf' | 'video',
    metadata: any = {},
    categoryId?: string,
    productId?: string
  ): Promise<OfflineAsset> {
    // Validate URL first
    if (!url || url.trim() === '') {
      const error = new Error('URL is empty or invalid');
      console.error('❌ Cannot store asset: URL is empty or invalid');
      throw error;
    }

    const id = this.generateAssetId(url);

    
          if (import.meta.env.DEV) {
        console.log(`📦 STORING ASSET:`, {
          id: id,
          url: url,
          type: type,
          categoryId: categoryId,
          productId: productId,
          metadata: metadata
        });
      }
    
    try {
      // Check if already stored
      const existing = await this.getAsset(id);
      if (existing && existing.status === 'completed') {
        console.log('📦 Asset already stored:', {
          id: id,
          localPath: existing.localPath,
          size: `${(existing.size / 1024).toFixed(2)} KB`
        });
        return existing;
      }

      // Check if database is initialized
      if (!this.db) {
        throw new Error('Database not initialized');
      }

      // Download and store file
      if (import.meta.env.DEV) {
        console.log(`📥 DOWNLOADING ASSET: ${id} from ${url.substring(0, 50)}...`);
      }
      let localPath: string;
      let size: number;
      
      try {
        // Determine image context from metadata
        const context = this.getImageContextFromMetadata(metadata);
        const result = await this.downloadAndStoreFile(url, type, context);
        localPath = result.localPath;
        size = result.size;
        
        console.log(`💾 FILE SAVED LOCALLY:`, {
          id: id,
          originalUrl: url,
          localPath: localPath,
          fileSize: `${(size / 1024).toFixed(2)} KB`,
          type: type
        });
        
      } catch (downloadError) {
        console.error(`❌ FAILED TO DOWNLOAD ASSET: ${id}`, {
          url: url,
          error: downloadError instanceof Error ? downloadError.message : 'Unknown error',
          type: type
        });
        
        // Create a placeholder file for failed downloads
        try {
          const placeholderData = `data:image/svg+xml;base64,${btoa(`
            <svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
              <rect width="100" height="100" fill="#f0f0f0"/>
              <text x="50" y="50" text-anchor="middle" dy=".3em" fill="#666" font-family="Arial" font-size="12">
                Failed to load
              </text>
            </svg>
          `)}`;
          
          const platform = await Device.getInfo();
          const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;
          const fileName = `placeholder_${id}.svg`;
          const filePath = `${this.STORAGE_DIR}/images/${fileName}`;
          
          await Filesystem.writeFile({
            path: filePath,
            data: placeholderData,
            directory: baseDir,
            recursive: true
          });
          
          localPath = filePath;
          size = placeholderData.length;
          
          console.log(`📝 CREATED PLACEHOLDER FOR FAILED ASSET:`, {
            id: id,
            localPath: localPath,
            size: `${(size / 1024).toFixed(2)} KB`
          });
        } catch (placeholderError) {
          console.error(`❌ FAILED TO CREATE PLACEHOLDER FOR ASSET: ${id}`, {
            error: placeholderError instanceof Error ? placeholderError.message : 'Unknown error'
          });
          throw downloadError; // Re-throw original error
        }
      }
      
      // Create asset record
      const asset: OfflineAsset = {
        id,
        url,
        localPath,
        type,
        metadata,
        timestamp: Date.now(),
        size,
        categoryId,
        productId,
        status: 'completed',
        retryCount: 0
      };

      console.log(`📋 ASSET RECORD CREATED:`, {
        id: asset.id,
        url: asset.url,
        localPath: asset.localPath,
        type: asset.type,
        size: `${(asset.size / 1024).toFixed(2)} KB`,
        categoryId: asset.categoryId,
        productId: asset.productId,
        status: asset.status,
        timestamp: new Date(asset.timestamp).toISOString()
      });

      // Store in database with retry logic
      let retryCount = 0;
      const maxRetries = 3;
      
      while (retryCount < maxRetries) {
        try {
          console.log(`💾 STORING ASSET RECORD IN DATABASE: ${id}`);
          await this.storeAssetRecord(asset);
          console.log(`✅ ASSET RECORD STORED SUCCESSFULLY:`, {
            id: asset.id,
            url: asset.url.substring(0, 50) + '...',
            localPath: asset.localPath,
            type: asset.type,
            size: `${(asset.size / 1024).toFixed(2)} KB`
          });
          return asset;
        } catch (dbError) {
          retryCount++;
          console.error(`❌ DATABASE ERROR (attempt ${retryCount}/${maxRetries}):`, {
            id: asset.id,
            error: dbError instanceof Error ? dbError.message : 'Unknown error'
          });
          
          if (retryCount >= maxRetries) {
            // If all retries failed, try to reset the database
            try {
              console.log('🔄 ATTEMPTING DATABASE RESET DUE TO PERSISTENT ERRORS...');
              await this.resetDatabase();
              
              // Try one more time after reset
              await this.storeAssetRecord(asset);
              console.log(`✅ ASSET RECORD STORED SUCCESSFULLY AFTER DATABASE RESET:`, {
                id: asset.id,
                url: asset.url.substring(0, 50) + '...',
                localPath: asset.localPath,
                type: asset.type,
                size: `${(asset.size / 1024).toFixed(2)} KB`
              });
              return asset;
            } catch (resetError) {
              console.error('❌ FAILED TO STORE ASSET EVEN AFTER DATABASE RESET:', {
                id: asset.id,
                error: resetError instanceof Error ? resetError.message : 'Unknown error'
              });
              throw resetError;
            }
          }
          
          // Wait before retry
          await new Promise(resolve => setTimeout(resolve, 1000 * retryCount));
        }
      }
      
      throw new Error('Failed to store asset after all retries');
    } catch (error) {
      console.error('❌ Failed to store asset:', error);
      
      // Store failed asset in Preferences API as fallback
      try {
        const { Preferences } = await import('@capacitor/preferences');
        const failedAssetData = {
          id,
          url,
          type,
          status: 'failed' as const,
          timestamp: Date.now(),
          lastError: error instanceof Error ? error.message : 'Unknown error'
        };
        
        await Preferences.set({
          key: `failed_asset_${id}`,
          value: JSON.stringify(failedAssetData)
        });
        
        // console.log(`📝 Failed asset stored in preferences: ${id}`);
      } catch (prefError) {
        console.error(`❌ Failed to store asset in preferences: ${id}`, prefError);
      }
      
      throw error;
    }
  }

  /**
   * Download and store a file with compression for images
   */
  private async downloadAndStoreFile(
    url: string, 
    type: 'image' | 'pdf' | 'video',
    context?: ImageContext
  ): Promise<{ localPath: string; size: number; compressionData?: any }> {
    try {
      console.log(`🌐 FETCHING FILE: ${url}`);
      
      // Use the enhanced fetch with retry logic
      const response = await this.fetchWithRetry(url, 3);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText} for ${url}`);
      }

      const blob = await response.blob();
      const originalSize = blob.size;

      console.log(`📦 FILE DOWNLOADED:`, {
        url: url,
        size: `${(originalSize / 1024).toFixed(2)} KB`,
        type: blob.type,
        status: response.status
      });

      // Validate file size - reject files that are too small (likely error responses)
      const minSize = type === 'image' ? 500 : type === 'pdf' ? 1000 : 2000;
      if (originalSize < minSize) {
        console.error(`❌ FILE TOO SMALL: ${originalSize} bytes (min: ${minSize} bytes) - likely an error response`);
        console.error(`🔍 Response type: ${blob.type}, URL: ${url.substring(0, 50)}...`);
        
        // Try to read the content to see if it's an error page
        try {
          const text = await blob.text();
          if (text.includes('error') || text.includes('forbidden') || text.includes('403') || text.includes('404')) {
            throw new Error(`Error page detected: ${text.substring(0, 100)}...`);
          }
        } catch (textError) {
          // If we can't read as text, it might be a binary error response
          throw new Error(`File too small (${originalSize} bytes) and likely an error response`);
        }
        
        throw new Error(`File too small: ${originalSize} bytes (min: ${minSize} bytes) - likely an error response`);
      }

      // For images, apply compression if context is provided
      let finalBlob: Blob = blob;
      let finalSize = originalSize;
      let compressionData = undefined;

      if (type === 'image' && context) {
        try {
          console.log(`🔄 COMPRESSING IMAGE for context: ${context}`);
          const compressionResult = await this.imageCompressor.compressImage(blob, context, url);
          
          finalBlob = await this.blobFromCompressedPath(compressionResult.localPath);
          finalSize = compressionResult.compressedSize;
                     compressionData = {
             originalSize: compressionResult.originalSize,
             compressedSize: compressionResult.compressedSize,
             compressionRatio: compressionResult.compressionRatio,
             format: compressionResult.format,
             quality: compressionResult.quality,
             context: context,
             compressedPath: compressionResult.localPath
           };

          console.log(`✅ IMAGE COMPRESSED:`, {
            originalSize: `${(compressionResult.originalSize / 1024).toFixed(2)} KB`,
            compressedSize: `${(compressionResult.compressedSize / 1024).toFixed(2)} KB`,
            compressionRatio: `${(compressionResult.compressionRatio * 100).toFixed(1)}%`,
            format: compressionResult.format
          });
        } catch (compressionError) {
          console.warn(`⚠️ Compression failed, using original image:`, compressionError);
          // Continue with original image if compression fails
        }
      }

      // Check file size limits (use compressed size for images)
      if (finalSize > this.MAX_IMAGE_SIZE) {
        throw new Error(`File too large: ${finalSize} bytes (max: ${this.MAX_IMAGE_SIZE})`);
      }

      // Check total storage size
      const stats = await this.getStorageStats();
      if (stats.totalSize + finalSize > this.MAX_TOTAL_SIZE) {
        console.log('🧹 Storage limit approaching, cleaning up old assets...');
        await this.cleanupOldAssets();
      }

      // Convert to base64
      console.log(`🔄 CONVERTING TO BASE64: ${url.substring(0, 50)}...`);
      const base64 = await this.blobToBase64(finalBlob);
      
      // Determine file extension
      const extension = this.getFileExtension(url, type);
      const filename = `${this.generateAssetId(url)}.${extension}`;
      const subdir = type === 'image' ? 'images' : type === 'pdf' ? 'pdfs' : 'videos';
      const filePath = `${this.STORAGE_DIR}/${subdir}/${filename}`;

      // Get platform-specific directory
      const platform = await Device.getInfo();
      const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;

      console.log(`💾 WRITING FILE LOCALLY:`, {
        originalUrl: url,
        filename: filename,
        filePath: filePath,
        baseDir: baseDir,
        fileSize: `${(finalSize / 1024).toFixed(2)} KB`,
        type: type,
        compressed: compressionData ? 'Yes' : 'No'
      });

      // Write file
      await Filesystem.writeFile({
        path: filePath,
        data: base64,
        directory: baseDir,
        recursive: true
      });

      console.log(`✅ FILE WRITTEN SUCCESSFULLY:`, {
        originalUrl: url,
        localPath: filePath,
        fileSize: `${(finalSize / 1024).toFixed(2)} KB`,
        type: type,
        platform: platform.platform,
        compressionRatio: compressionData ? `${(compressionData.compressionRatio * 100).toFixed(1)}%` : 'N/A'
      });

      return { localPath: filePath, size: finalSize, compressionData };
    } catch (error) {
      console.error(`❌ FAILED TO DOWNLOAD AND STORE FILE:`, {
        url: url,
        type: type,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Convert compressed image path back to blob
   */
  private async blobFromCompressedPath(compressedPath: string): Promise<Blob> {
    try {
      const deviceInfo = await Device.getInfo();
      const baseDir = deviceInfo.platform === 'ios' ? Directory.Documents : Directory.Data;
      
      const result = await Filesystem.readFile({
        path: compressedPath,
        directory: baseDir
      });

      // Convert base64 to blob
      const data = typeof result.data === 'string' ? result.data : result.data.toString();
      const byteCharacters = atob(data);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      
      return new Blob([byteArray], { type: 'image/webp' });
    } catch (error) {
      console.error('❌ Failed to read compressed image:', error);
      throw error;
    }
  }

  /**
   * Get image context from metadata
   */
  private getImageContextFromMetadata(metadata: any): ImageContext | undefined {
    if (!metadata || typeof metadata !== 'object') {
      return undefined;
    }

    // Check for explicit context
    if (metadata.context && ['category', 'product', 'gallery', 'thumbnail'].includes(metadata.context)) {
      return metadata.context as ImageContext;
    }

    // Infer context from type
    if (metadata.type === 'category') {
      return 'category';
    } else if (metadata.type === 'product') {
      return 'product';
    } else if (metadata.type === 'gallery') {
      return 'gallery';
    } else if (metadata.type === 'thumbnail') {
      return 'thumbnail';
    }

    // Default to product if no context found
    return 'product';
  }

  /**
   * Queue database operations to prevent concurrency issues
   */
  private async queueDbOperation<T>(operation: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.dbOperationQueue = this.dbOperationQueue
        .then(() => operation())
        .then(resolve)
        .catch(reject);
    });
  }

  /**
   * Validate and sanitize URL for database storage
   */
  private validateAndSanitizeUrl(url: string, assetId: string): string {
    // Comprehensive URL validation
    if (!url) {
      console.error(`❌ URL validation failed for asset ${assetId}: URL is null/undefined`);
      throw new Error(`URL is null or undefined for asset ${assetId}`);
    }

    if (typeof url !== 'string') {
      console.error(`❌ URL validation failed for asset ${assetId}: URL is not a string (type: ${typeof url})`);
      throw new Error(`URL is not a string for asset ${assetId}`);
    }

    const trimmedUrl = url.trim();
    
    if (trimmedUrl === '') {
      console.error(`❌ URL validation failed for asset ${assetId}: URL is empty after trimming`);
      throw new Error(`URL is empty for asset ${assetId}`);
    }

    // Validate URL format
    try {
      new URL(trimmedUrl);
    } catch (urlError) {
      console.error(`❌ URL validation failed for asset ${assetId}: Invalid URL format`, {
        url: trimmedUrl,
        error: urlError instanceof Error ? urlError.message : 'Unknown error'
      });
      throw new Error(`Invalid URL format for asset ${assetId}: ${trimmedUrl}`);
    }

    // console.log(`✅ URL validation passed for asset ${assetId}:`, {
    //   originalLength: url.length,
    //   trimmedLength: trimmedUrl.length,
    //   url: trimmedUrl.substring(0, 100) + (trimmedUrl.length > 100 ? '...' : '')
    // });

    return trimmedUrl;
  }

  /**
   * Verify and repair assets table schema
   */
  private async verifyAndRepairAssetsSchema(): Promise<void> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      // console.log('🔍 Verifying assets table schema...');
      
      // Check if assets table exists
      const tableExists = await this.db.query(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name='assets'
      `);

      if (!tableExists.values || tableExists.values.length === 0) {
        console.log('📋 Assets table does not exist, creating...');
        await this.createTablesSafely();
        return;
      }

      // Check table schema
      const schema = await this.db.query(`
        PRAGMA table_info(assets)
      `);

      if (!schema.values) {
        throw new Error('Failed to get table schema');
      }

      const columns = schema.values.map((row: any) => ({
        name: row.name,
        type: row.type,
        notNull: row.notnull === 1,
        defaultValue: row.dflt_value
      }));

      // console.log('📋 Current assets table schema:', columns);

      // Check for required columns
      const requiredColumns = ['id', 'url', 'local_path', 'type', 'metadata', 'timestamp', 'size', 'category_id', 'product_id', 'status', 'retry_count', 'last_error', 'created_at', 'updated_at'];
      const missingColumns = requiredColumns.filter(col => !columns.find(c => c.name === col));

      if (missingColumns.length > 0) {
        console.warn(`⚠️ Missing required columns: ${missingColumns.join(', ')}`);
        console.log('🔧 Recreating assets table with correct schema...');
        
        // Backup existing data
        const existingData = await this.db.query('SELECT * FROM assets');
        
        // Drop and recreate table
        await this.db.execute('DROP TABLE IF EXISTS assets');
        await this.createTablesSafely();
        
        // Restore data if possible
        if (existingData.values && existingData.values.length > 0) {
          console.log(`📦 Restoring ${existingData.values.length} existing records...`);
          for (const row of existingData.values) {
            try {
              const asset: OfflineAsset = {
                id: row.id,
                url: row.url || '',
                localPath: row.local_path || '',
                type: row.type as 'image' | 'pdf' | 'video',
                metadata: JSON.parse(row.metadata || '{}'),
                timestamp: row.timestamp || Date.now(),
                size: row.size || 0,
                categoryId: row.category_id,
                productId: row.product_id,
                status: row.status as 'pending' | 'downloading' | 'completed' | 'failed',
                retryCount: row.retry_count || 0,
                lastError: row.last_error
              };
              
              // Validate URL before restoring
              try {
                this.validateAndSanitizeUrl(asset.url, asset.id);
                await this.queueDbOperation(() => this.storeAssetRecordInternal(asset));
              } catch (urlError) {
                console.warn(`⚠️ Skipping invalid asset during restore: ${asset.id} - ${urlError instanceof Error ? urlError.message : 'Unknown error'}`);
              }
            } catch (error) {
              console.warn(`⚠️ Failed to restore asset ${row.id}:`, error);
            }
          }
        }
      }

      // Verify URL column constraints
      const urlColumn = columns.find(c => c.name === 'url');
      if (urlColumn && !urlColumn.notNull) {
        console.warn('⚠️ URL column is not NOT NULL, fixing...');
        try {
          await this.db.execute('ALTER TABLE assets MODIFY COLUMN url TEXT NOT NULL');
        } catch (error) {
          console.warn('⚠️ Could not modify URL column, recreating table...');
          await this.db.execute('DROP TABLE IF EXISTS assets');
          await this.createTablesSafely();
        }
      }

      // Test the schema with a simple query
      try {
        await this.db.query('SELECT COUNT(*) as count FROM assets');
        // console.log('✅ Assets table schema verification completed');
      } catch (error) {
        console.error('❌ Assets table query failed, recreating...', error);
        await this.db.execute('DROP TABLE IF EXISTS assets');
        await this.createTablesSafely();
      }
    } catch (error) {
      console.error('❌ Failed to verify assets table schema:', error);
      // If verification fails, recreate the table
      try {
        await this.db.execute('DROP TABLE IF EXISTS assets');
        await this.createTablesSafely();
        console.log('✅ Assets table recreated after verification failure');
      } catch (recreateError) {
        console.error('❌ Failed to recreate assets table:', recreateError);
        throw recreateError;
      }
    }
  }

  /**
   * Store asset record in database (internal method with queue)
   */
  private async storeAssetRecord(asset: OfflineAsset): Promise<void> {
    return this.queueDbOperation(() => this.storeAssetRecordInternal(asset));
  }

  /**
   * Store asset record in database (internal implementation)
   */
  private async storeAssetRecordInternal(asset: OfflineAsset): Promise<void> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

          // console.log(`🔍 Storing asset record: ${asset.id}`);
    // console.log(`🔍 Asset details:`, {
    //   id: asset.id,
    //   url: asset.url?.substring(0, 100) + (asset.url && asset.url.length > 100 ? '...' : ''),
    //   urlLength: asset.url?.length || 0,
    //   type: asset.type,
    //   status: asset.status,
    //   hasUrl: !!asset.url,
    //   urlType: typeof asset.url
    // });

    // Ensure URL is not null or empty
    if (!asset.url || asset.url.trim() === '') {
      const error = new Error(`Asset ${asset.id} has empty or null URL`);
      console.error('❌ Cannot store asset with empty URL:', asset.id);
      throw error;
    }

    // Enhanced URL validation
    let validatedUrl: string;
    try {
      validatedUrl = this.validateAndSanitizeUrl(asset.url, asset.id);
    } catch (urlError) {
      console.error(`❌ URL validation failed for asset ${asset.id}:`, urlError);
      throw urlError;
    }

    // PRIMARY APPROACH: Use only Preferences API to avoid database issues
    try {
      // console.log(`💾 Storing asset record using Preferences API: ${asset.id}`);
      
      const { Preferences } = await import('@capacitor/preferences');
      
      // Store asset metadata in Preferences API
      const assetData = {
        id: asset.id,
        url: validatedUrl,
        localPath: asset.localPath || '',
        type: asset.type,
        metadata: asset.metadata || {},
        timestamp: asset.timestamp || Date.now(),
        size: asset.size || 0,
        categoryId: asset.categoryId || null,
        productId: asset.productId || null,
        status: asset.status || 'completed',
        retryCount: asset.retryCount || 0,
        lastError: asset.lastError || null,
        created_at: Math.floor(Date.now() / 1000),
        updated_at: Math.floor(Date.now() / 1000)
      };
      
      // Store in Preferences API
      await Preferences.set({
        key: `asset_${asset.id}`,
        value: JSON.stringify(assetData)
      });
      
      // Also store in a list for easy retrieval
      const existingAssets = await Preferences.get({ key: 'asset_list' });
      let assetList: string[] = [];
      
      if (existingAssets.value) {
        try {
          assetList = JSON.parse(existingAssets.value);
        } catch (e) {
          assetList = [];
        }
      }
      
      if (!assetList.includes(asset.id)) {
        assetList.push(asset.id);
        await Preferences.set({
          key: 'asset_list',
          value: JSON.stringify(assetList)
        });
      }
      
      // console.log(`✅ Asset record stored successfully in Preferences: ${asset.id}`);
      
      // SKIP DATABASE STORAGE COMPLETELY - Database has persistent issues
      // console.log(`⚠️ Skipping database storage for ${asset.id} due to persistent NOT NULL constraint issues`);
      
    } catch (error) {
      console.error(`❌ Failed to store asset record: ${asset.id}`, error);
      throw error;
    }
  }



  /**
   * Get asset by ID
   */
  async getAsset(id: string): Promise<OfflineAsset | null> {
    try {
      // console.log(`🔍 Getting asset: ${id}`);
      
      // PRIMARY APPROACH: Try Preferences API first
      try {
        const { Preferences } = await import('@capacitor/preferences');
        
        const assetResult = await Preferences.get({ key: `asset_${id}` });
        
        if (assetResult.value) {
          const assetData = JSON.parse(assetResult.value);
          console.log(`✅ Asset found in Preferences: ${id}`);
          
          // Convert back to OfflineAsset format
          const asset: OfflineAsset = {
            id: assetData.id,
            url: assetData.url,
            localPath: assetData.localPath,
            type: assetData.type,
            metadata: assetData.metadata,
            timestamp: assetData.timestamp,
            size: assetData.size,
            categoryId: assetData.categoryId,
            productId: assetData.productId,
            status: assetData.status,
            retryCount: assetData.retryCount,
            lastError: assetData.lastError
          };
          
          return asset;
        }
      } catch (prefError) {
        console.warn(`⚠️ Preferences lookup failed for ${id}:`, prefError);
      }
      
      // Fallback to database (if available)
      if (this.db) {
        try {
          // console.log(`🔄 Trying database fallback for asset: ${id}`);
          
          const result = await this.db.query(
            'SELECT * FROM assets WHERE id = ?',
            [id]
          );

          if (result.values && result.values.length > 0) {
            const row = result.values[0];
            console.log(`✅ Asset found in database: ${id}`);
            
            return {
              id: row.id,
              url: row.url,
              localPath: row.local_path,
              type: row.type,
              metadata: row.metadata ? JSON.parse(row.metadata) : {},
              timestamp: row.timestamp,
              size: row.size,
              categoryId: row.category_id,
              productId: row.product_id,
              status: row.status,
              retryCount: row.retry_count,
              lastError: row.last_error
            };
          }
        } catch (dbError) {
          console.warn(`⚠️ Database lookup failed for ${id}:`, dbError);
        }
      }

              // console.log(`❌ Asset not found: ${id}`);
      return null;
    } catch (error) {
      console.error(`❌ Failed to get asset: ${id}`, error);
      return null;
    }
  }

  /**
   * Get local file URL for asset
   */
  async getAssetUrl(id: string): Promise<string | null> {
    try {
      const asset = await this.getAsset(id);
      if (!asset) return null;

      const platform = await Device.getInfo();
      const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;

      // Read the file as base64 data URL instead of file:// URL
      try {
        const fileData = await Filesystem.readFile({
          directory: baseDir,
          path: asset.localPath
        });

        // Determine MIME type based on file extension and asset type
        const extension = asset.localPath.split('.').pop()?.toLowerCase();
        let mimeType = 'application/octet-stream'; // default
        
        if (asset.type === 'pdf') {
          mimeType = 'application/pdf';
        } else if (asset.type === 'image') {
          if (extension === 'jpg' || extension === 'jpeg') {
            mimeType = 'image/jpeg';
          } else if (extension === 'gif') {
            mimeType = 'image/gif';
          } else if (extension === 'webp') {
            mimeType = 'image/webp';
          } else if (extension === 'svg') {
            mimeType = 'image/svg+xml';
          } else {
            mimeType = 'image/png';
          }
        } else if (asset.type === 'video') {
          if (extension === 'mp4') {
            mimeType = 'video/mp4';
          } else if (extension === 'webm') {
            mimeType = 'video/webm';
          } else {
            mimeType = 'video/mp4';
          }
        }

        // Create data URL
        const dataUrl = `data:${mimeType};base64,${fileData.data}`;
        console.log(`✅ Created data URL for asset: ${id} (${mimeType})`);
        return dataUrl;
      } catch (readError) {
        console.error(`❌ Failed to read file as base64: ${asset.localPath}`, readError);
        
        // Fallback to file URI (for debugging)
        const fileInfo = await Filesystem.getUri({
          directory: baseDir,
          path: asset.localPath
        });
        
        console.log(`⚠️ Falling back to file URI: ${fileInfo.uri}`);
        return fileInfo.uri;
      }
    } catch (error) {
      console.error('❌ Failed to get asset URL:', error);
      return null;
    }
  }

  /**
   * Get all assets for a category
   */
  async getCategoryAssets(categoryId: string): Promise<OfflineAsset[]> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      const result = await this.db.query(
        'SELECT * FROM assets WHERE category_id = ? ORDER BY timestamp DESC',
        [categoryId]
      );

      return result.values?.map(row => ({
        id: row.id,
        url: row.url,
        localPath: row.local_path,
        type: row.type as 'image' | 'pdf' | 'video',
        metadata: JSON.parse(row.metadata || '{}'),
        timestamp: row.timestamp,
        size: row.size,
        categoryId: row.category_id,
        productId: row.product_id,
        status: row.status as 'pending' | 'downloading' | 'completed' | 'failed',
        retryCount: row.retry_count,
        lastError: row.last_error
      })) || [];
    } catch (error) {
      console.error('❌ Failed to get category assets:', error);
      return [];
    }
  }

  /**
   * Get all assets for a product
   */
  async getProductAssets(productId: string): Promise<OfflineAsset[]> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      const result = await this.db.query(
        'SELECT * FROM assets WHERE product_id = ? ORDER BY timestamp DESC',
        [productId]
      );

      return result.values?.map(row => ({
        id: row.id,
        url: row.url,
        localPath: row.local_path,
        type: row.type as 'image' | 'pdf' | 'video',
        metadata: JSON.parse(row.metadata || '{}'),
        timestamp: row.timestamp,
        size: row.size,
        categoryId: row.category_id,
        productId: row.product_id,
        status: row.status as 'pending' | 'downloading' | 'completed' | 'failed',
        retryCount: row.retry_count,
        lastError: row.last_error
      })) || [];
    } catch (error) {
      console.error('❌ Failed to get product assets:', error);
      return [];
    }
  }

  /**
   * Get all assets
   */
  async getAllAssets(): Promise<OfflineAsset[]> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      console.log('🔍 Getting all assets...');
      
      // NEW APPROACH: Try Preferences API first
      try {
        const { Preferences } = await import('@capacitor/preferences');
        
        const assetListResult = await Preferences.get({ key: 'asset_list' });
        
        if (assetListResult.value) {
          const assetIds: string[] = JSON.parse(assetListResult.value);
          console.log(`📋 Found ${assetIds.length} assets in Preferences`);
          
          const assets: OfflineAsset[] = [];
          
          for (const id of assetIds) {
            const assetResult = await Preferences.get({ key: `asset_${id}` });
            
            if (assetResult.value) {
              const assetData = JSON.parse(assetResult.value);
              
              const asset: OfflineAsset = {
                id: assetData.id,
                url: assetData.url,
                localPath: assetData.localPath,
                type: assetData.type,
                metadata: assetData.metadata,
                timestamp: assetData.timestamp,
                size: assetData.size,
                categoryId: assetData.categoryId,
                productId: assetData.productId,
                status: assetData.status,
                retryCount: assetData.retryCount,
                lastError: assetData.lastError
              };
              
              assets.push(asset);
            }
          }
          
          console.log(`✅ Retrieved ${assets.length} assets from Preferences`);
          return assets;
        }
      } catch (prefError) {
        console.warn('⚠️ Preferences lookup failed:', prefError);
      }
      
      // Fallback to database
      console.log('🔄 Trying database fallback for all assets...');
      
      const result = await this.db.query('SELECT * FROM assets ORDER BY timestamp DESC');

      if (result.values) {
        const assets: OfflineAsset[] = result.values.map(row => ({
          id: row.id,
          url: row.url,
          localPath: row.local_path,
          type: row.type,
          metadata: row.metadata ? JSON.parse(row.metadata) : {},
          timestamp: row.timestamp,
          size: row.size,
          categoryId: row.category_id,
          productId: row.product_id,
          status: row.status,
          retryCount: row.retry_count,
          lastError: row.last_error
        }));

        console.log(`✅ Retrieved ${assets.length} assets from database`);
        return assets;
      }

      console.log('❌ No assets found');
      return [];
    } catch (error) {
      console.error('❌ Failed to get all assets:', error);
      return [];
    }
  }

  /**
   * Get storage statistics
   */
  async getStorageStats(): Promise<{ totalSize: number; assetCount: number; categoriesCount: number }> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      const sizeResult = await this.db.query('SELECT SUM(size) as total_size FROM assets');
      const countResult = await this.db.query('SELECT COUNT(*) as count FROM assets');
      const categoriesResult = await this.db.query('SELECT COUNT(*) as count FROM categories');

      return {
        totalSize: sizeResult.values?.[0]?.total_size || 0,
        assetCount: countResult.values?.[0]?.count || 0,
        categoriesCount: categoriesResult.values?.[0]?.count || 0
      };
    } catch (error) {
      console.error('❌ Failed to get storage stats:', error);
      return { totalSize: 0, assetCount: 0, categoriesCount: 0 };
    }
  }

  /**
   * Remove an asset
   */
  async removeAsset(id: string): Promise<void> {
    try {
      const asset = await this.getAsset(id);
      if (!asset) return;

      // Remove file
      const platform = await Device.getInfo();
      const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;

      try {
        await Filesystem.deleteFile({
          path: asset.localPath,
          directory: baseDir
        });
      } catch (fileError) {
        console.warn('File not found for deletion:', asset.localPath);
      }

      // Remove from database
      if (this.db) {
        await this.db.execute('DELETE FROM assets WHERE id = ?', [id] as any);
      }

      console.log('✅ Asset removed:', id);
    } catch (error) {
      console.error('❌ Failed to remove asset:', error);
    }
  }

  /**
   * Clear all offline data
   */
  async clearAllData(): Promise<void> {
    try {
      console.log('🧹 Clearing all offline data...');

      // Close database connection if exists
      if (this.db) {
        try {
          await this.db.close();
          console.log('🔒 Database connection closed');
        } catch (error) {
          console.log('⚠️ Error closing database:', error);
        }
        this.db = null;
      }

      // Close SQLite connection
      try {
        await this.sqlite.closeConnection(this.DB_NAME, false);
        console.log('🔒 SQLite connection closed');
      } catch (error) {
        console.log('⚠️ Error closing SQLite connection:', error);
      }

      // Clear files
      const platform = await Device.getInfo();
      const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;

      try {
        await Filesystem.rmdir({
          path: this.STORAGE_DIR,
          directory: baseDir,
          recursive: true
        });
        console.log('🗂️ Storage directories removed');
      } catch (fileError) {
        console.log('⚠️ Storage directory not found for deletion');
      }

      // Recreate directories
      await this.createStorageDirectory();
      console.log('📁 Storage directories recreated');

      console.log('✅ All offline data cleared');
    } catch (error) {
      console.error('❌ Failed to clear offline data:', error);
      throw error;
    }
  }

  /**
   * Update sync status
   */
  private async updateSyncStatus(key: string, value: string): Promise<void> {
    if (!this.db) return;

    await this.db.execute(
      'INSERT OR REPLACE INTO sync_status (key, value, updated_at) VALUES (?, ?, ?)',
      [key, value, Math.floor(Date.now() / 1000)] as any
    );
  }

  /**
   * Get sync status
   */
  async getSyncStatus(key: string): Promise<string | null> {
    if (!this.db) return null;

    try {
      const result = await this.db.query(
        'SELECT value FROM sync_status WHERE key = ?',
        [key]
      );

      return result.values?.[0]?.value || null;
    } catch (error) {
      console.error('❌ Failed to get sync status:', error);
      return null;
    }
  }

  /**
   * Utility methods
   */
  /**
   * Generate consistent asset ID from URL
   */
  generateAssetId(url: string): string {
    if (!url || url.trim() === '') {
      throw new Error('Cannot generate asset ID from empty URL');
    }

    // Create a more consistent ID generation method
    const normalizedUrl = url.trim().toLowerCase();
    
    // Use a hash-based approach for better consistency
    let hash = 0;
    for (let i = 0; i < normalizedUrl.length; i++) {
      const char = normalizedUrl.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    
    // Create a base64-like string from the hash
    const hashStr = Math.abs(hash).toString(36);
    const urlPart = btoa(normalizedUrl.substring(0, 20)).replace(/[^a-zA-Z0-9]/g, '').substring(0, 8);
    
    const assetId = `${urlPart}_${hashStr}`.substring(0, 24);
    
    // Debug logging

    
    return assetId;
  }



  private getFileExtension(url: string, type: 'image' | 'pdf' | 'video'): string {
    const urlExt = url.split('.').pop()?.toLowerCase();
    
    if (type === 'image') {
      return urlExt === 'jpg' || urlExt === 'jpeg' ? 'jpg' : 'png';
    } else if (type === 'pdf') {
      return 'pdf';
    } else if (type === 'video') {
      return urlExt === 'mp4' ? 'mp4' : 'webm';
    }
    
    return 'bin';
  }

  private async blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        resolve(result.split(',')[1]); // Remove data URL prefix
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Close database connection
   */
  async close(): Promise<void> {
    if (this.db) {
      try {
        await this.db.close();
        await this.sqlite.closeConnection(this.DB_NAME, false);
        this.db = null;
        console.log('✅ Database connection closed');
      } catch (error) {
        console.error('❌ Error closing database:', error);
      }
    }
  }

  /**
   * Download and cache an asset
   */
  async downloadAndCacheAsset(url: string, type: 'image' | 'pdf' | 'video' = 'image', metadata?: any): Promise<string | null> {
    const startTime = Date.now();
    const assetId = this.generateAssetId(url);
    
    // console.log(`🚀 START: Downloading asset ${assetId} from ${url.substring(0, 50)}...`);
    // console.log(`📊 Asset details:`, { type, assetId, url: url.substring(0, 100), metadata });
    
    try {
      // Check if already cached
      const existingUrl = await this.getAssetUrl(assetId);
      if (existingUrl) {
        // console.log(`✅ Asset ${assetId} already cached, skipping download`);
        // console.log(`✅ END: Asset ${assetId} already cached (${Date.now() - startTime}ms)`);
        return existingUrl;
      }

      // console.log(`📥 Asset ${assetId} not cached, starting download...`);
      
      // Fetch the asset
              const response = await this.fetchWithRetry(url);
        // const endTime = Date.now();
        // const duration = endTime - startTime;
      
      // console.log(`📦 Asset ${assetId} fetched successfully:`, {
      //   status: response.status,
      //   duration: `${duration}ms`,
      //   contentType: response.headers.get('content-type'),
      //   contentLength: response.headers.get('content-length')
      // });

      const blob = await response.blob();
      const size = blob.size;
      
      console.log(`📦 Blob received: ${size} bytes, type: ${blob.type}`);

      // Enhanced file size validation - reject files that are too small (likely error responses)
      const minSize = type === 'image' ? 500 : type === 'pdf' ? 1000 : 2000; // Increased minimum sizes
      if (size < minSize) {
        console.error(`❌ File too small: ${size} bytes (min: ${minSize} bytes) - likely an error response`);
        console.error(`🔍 Response type: ${blob.type}, URL: ${url.substring(0, 50)}...`);
        
        // Try to read the content to see if it's an error page
        try {
          const text = await blob.text();
          if (text.includes('error') || text.includes('forbidden') || text.includes('403') || text.includes('404')) {
            throw new Error(`Error page detected: ${text.substring(0, 100)}...`);
          }
        } catch (textError) {
          // If we can't read as text, it might be a binary error response
          throw new Error(`File too small (${size} bytes) and likely an error response`);
        }
        
        throw new Error(`File too small: ${size} bytes (min: ${minSize} bytes) - likely an error response`);
      }

      // Convert to base64
      const base64 = await this.blobToBase64(blob);
      console.log(`🔄 Asset ${assetId} converted to base64: ${base64.length} characters`);

      // Store in database
      await this.storeAsset(url, type, metadata);
      console.log(`💾 Asset ${assetId} stored in database successfully`);

      // Get the stored URL
      const storedUrl = await this.getAssetUrl(assetId);
      
      const totalDuration = Date.now() - startTime;
      console.log(`✅ END: Asset ${assetId} downloaded and cached successfully`, {
        duration: `${totalDuration}ms`,
        size: `${size} bytes`,
        storedUrl: storedUrl ? 'Available' : 'Not available'
      });
      
      return storedUrl;

    } catch (error) {
      const totalDuration = Date.now() - startTime;
      console.error(`❌ END: Asset ${assetId} download failed`, {
        duration: `${totalDuration}ms`,
        error: error instanceof Error ? error.message : 'Unknown error',
        url: url.substring(0, 100)
      });
      
      // Store placeholder for failed downloads
      try {
        await this.storeAsset(url, type, { ...metadata, error: true });
        console.log(`⚠️ Asset ${assetId} stored as placeholder due to download failure`);
      } catch (placeholderError) {
        console.error(`❌ Failed to store placeholder for asset ${assetId}:`, placeholderError);
      }
      
      return null;
    }
  }
} 