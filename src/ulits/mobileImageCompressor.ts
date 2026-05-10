import { Device } from '@capacitor/device';
import { Network } from '@capacitor/network';
import { Filesystem, Directory } from '@capacitor/filesystem';

export interface CompressionConfig {
  maxWidth: number;
  maxHeight: number;
  quality: number;
  format: 'webp' | 'jpeg' | 'heic';
  progressive: boolean;
}

export interface DeviceCapabilities {
  platform: 'ios' | 'android' | 'web';
  screenWidth: number;
  screenHeight: number;
  memory: number; // Available memory in MB
  storage: number; // Available storage in MB
  networkType: 'wifi' | 'cellular' | 'none';
  connectionSpeed: 'fast' | 'medium' | 'slow';
}

export interface CompressionResult {
  originalSize: number;
  compressedSize: number;
  compressionRatio: number;
  localPath: string;
  format: string;
  dimensions: { width: number; height: number };
  quality: number;
}

export type ImageContext = 'category' | 'product' | 'gallery' | 'thumbnail';

export class MobileImageCompressor {
  private static instance: MobileImageCompressor;
  private deviceCapabilities: DeviceCapabilities | null = null;
  private readonly COMPRESSION_CONFIGS: Record<ImageContext, CompressionConfig> = {
    category: {
      maxWidth: 800,
      maxHeight: 600,
      quality: 0.7,
      format: 'webp',
      progressive: true
    },
    product: {
      maxWidth: 1200,
      maxHeight: 900,
      quality: 0.8,
      format: 'webp',
      progressive: true
    },
    gallery: {
      maxWidth: 1600,
      maxHeight: 1200,
      quality: 0.85,
      format: 'webp',
      progressive: true
    },
    thumbnail: {
      maxWidth: 400,
      maxHeight: 300,
      quality: 0.6,
      format: 'jpeg',
      progressive: false
    }
  };

  private constructor() {}

  static getInstance(): MobileImageCompressor {
    if (!MobileImageCompressor.instance) {
      MobileImageCompressor.instance = new MobileImageCompressor();
    }
    return MobileImageCompressor.instance;
  }

  /**
   * Initialize device capabilities detection
   */
  async initialize(): Promise<void> {
    try {
      const deviceInfo = await Device.getInfo();
      const networkStatus = await Network.getStatus();
      
      // Get screen dimensions
      const screenWidth = window.screen.width || 375;
      const screenHeight = window.screen.height || 667;
      
      // Estimate available memory (conservative estimate)
      const memory = deviceInfo.platform === 'ios' ? 2048 : 1024; // MB
      
      // Get available storage
      const storage = await this.getAvailableStorage();
      
      // Determine network speed based on connection type
      const connectionSpeed = this.getConnectionSpeed(networkStatus.connectionType);
      
      this.deviceCapabilities = {
        platform: deviceInfo.platform as 'ios' | 'android' | 'web',
        screenWidth,
        screenHeight,
        memory,
        storage,
        networkType: networkStatus.connected ? 'wifi' : 'none',
        connectionSpeed
      };

  
    } catch (error) {
      console.error('❌ Failed to initialize device capabilities:', error);
      // Fallback to conservative defaults
      this.deviceCapabilities = {
        platform: 'web',
        screenWidth: 375,
        screenHeight: 667,
        memory: 512,
        storage: 100,
        networkType: 'none',
        connectionSpeed: 'slow'
      };
    }
  }

  /**
   * Compress image with adaptive quality based on device and network
   */
  async compressImage(
    imageBlob: Blob,
    context: ImageContext,
    originalUrl: string
  ): Promise<CompressionResult> {
    try {
      if (!this.deviceCapabilities) {
        await this.initialize();
      }

      const config = this.getAdaptiveConfig(context);
  

      const originalSize = imageBlob.size;
      const compressedBlob = await this.performCompression(imageBlob, config);
      const compressedSize = compressedBlob.size;

      // Save compressed image to filesystem
      const localPath = await this.saveCompressedImage(compressedBlob, originalUrl, config.format);

      const result: CompressionResult = {
        originalSize,
        compressedSize,
        compressionRatio: (originalSize - compressedSize) / originalSize,
        localPath,
        format: config.format,
        dimensions: await this.getImageDimensions(compressedBlob),
        quality: config.quality
      };



      return result;
    } catch (error) {
      console.error('❌ Image compression failed:', error);
      throw new Error(`Compression failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Get adaptive compression config based on device capabilities and network
   */
  private getAdaptiveConfig(context: ImageContext): CompressionConfig {
    if (!this.deviceCapabilities) {
      return this.COMPRESSION_CONFIGS[context];
    }

    const baseConfig = { ...this.COMPRESSION_CONFIGS[context] };
    
    // Adjust quality based on network speed
    if (this.deviceCapabilities.connectionSpeed === 'slow') {
      baseConfig.quality *= 0.8; // Reduce quality by 20% on slow networks
    } else if (this.deviceCapabilities.connectionSpeed === 'fast') {
      baseConfig.quality = Math.min(baseConfig.quality * 1.1, 0.95); // Increase quality up to 95%
    }

    // Adjust dimensions based on screen size
    const screenRatio = this.deviceCapabilities.screenWidth / this.deviceCapabilities.screenHeight;
    if (screenRatio > 1.5) { // Wide screen
      baseConfig.maxWidth = Math.round(baseConfig.maxWidth * 1.2);
    } else if (screenRatio < 0.7) { // Tall screen
      baseConfig.maxHeight = Math.round(baseConfig.maxHeight * 1.2);
    }

    // Adjust format based on platform
    if (this.deviceCapabilities.platform === 'ios') {
      baseConfig.format = 'heic';
    } else if (this.deviceCapabilities.platform === 'android') {
      baseConfig.format = 'webp';
    } else {
      baseConfig.format = 'jpeg'; // Fallback for web
    }

    // Reduce quality if storage is low
    if (this.deviceCapabilities.storage < 50) { // Less than 50MB available
      baseConfig.quality *= 0.7;
    }

    return baseConfig;
  }

  /**
   * Perform actual image compression using Canvas API
   */
  private async performCompression(imageBlob: Blob, config: CompressionConfig): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      
      if (!ctx) {
        reject(new Error('Canvas context not available'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          // Calculate new dimensions maintaining aspect ratio
          const { width, height } = this.calculateDimensions(
            img.width,
            img.height,
            config.maxWidth,
            config.maxHeight
          );

          // Set canvas dimensions
          canvas.width = width;
          canvas.height = height;

          // Draw and compress image
          ctx.drawImage(img, 0, 0, width, height);

          // Convert to blob with specified quality
          canvas.toBlob(
            (blob) => {
              if (blob) {
                resolve(blob);
              } else {
                reject(new Error('Failed to create compressed blob'));
              }
            },
            this.getMimeType(config.format),
            config.quality
          );
        } catch (error) {
          reject(error);
        }
      };

      img.onerror = () => reject(new Error('Failed to load image for compression'));
      img.src = URL.createObjectURL(imageBlob);
    });
  }

  /**
   * Calculate optimal dimensions maintaining aspect ratio
   */
  private calculateDimensions(
    originalWidth: number,
    originalHeight: number,
    maxWidth: number,
    maxHeight: number
  ): { width: number; height: number } {
    const aspectRatio = originalWidth / originalHeight;
    
    let width = maxWidth;
    let height = maxHeight;

    if (aspectRatio > 1) {
      // Landscape image
      height = width / aspectRatio;
      if (height > maxHeight) {
        height = maxHeight;
        width = height * aspectRatio;
      }
    } else {
      // Portrait image
      width = height * aspectRatio;
      if (width > maxWidth) {
        width = maxWidth;
        height = width / aspectRatio;
      }
    }

    return {
      width: Math.round(width),
      height: Math.round(height)
    };
  }

  /**
   * Save compressed image to filesystem
   */
  private async saveCompressedImage(
    blob: Blob,
    originalUrl: string,
    format: string
  ): Promise<string> {
    try {
      // Convert blob to base64
      const base64 = await this.blobToBase64(blob);
      
      // Generate filename
      const timestamp = Date.now();
      const filename = `compressed_${timestamp}_${this.generateHash(originalUrl)}.${format}`;
      const filePath = `myco_offline/compressed_images/${filename}`;

      // Get platform-specific directory
      const deviceInfo = await Device.getInfo();
      const baseDir = deviceInfo.platform === 'ios' ? Directory.Documents : Directory.Data;

      // Ensure directory exists (ignore if already exists)
      try {
        await Filesystem.mkdir({
          path: 'myco_offline/compressed_images',
          directory: baseDir,
          recursive: true
        });
      } catch (error: any) {
        // Directory already exists, continue
        if (error.code === 'OS-PLUG-FILE-0010') {
          console.log('📁 Compressed images directory already exists, continuing...');
        } else {
          console.error('❌ Error creating compressed images directory:', error);
          throw error;
        }
      }

      // Write file
      await Filesystem.writeFile({
        path: filePath,
        data: base64,
        directory: baseDir,
        recursive: true
      });

  
      return filePath;
    } catch (error) {
      console.error('❌ Failed to save compressed image:', error);
      throw error;
    }
  }

  /**
   * Get image dimensions from blob
   */
  private async getImageDimensions(blob: Blob): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        resolve({ width: img.width, height: img.height });
      };
      img.onerror = () => reject(new Error('Failed to get image dimensions'));
      img.src = URL.createObjectURL(blob);
    });
  }

  /**
   * Convert blob to base64
   */
  private async blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        // Remove data URL prefix
        const base64 = result.split(',')[1];
        resolve(base64);
      };
      reader.onerror = () => reject(new Error('Failed to convert blob to base64'));
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Get MIME type for format
   */
  private getMimeType(format: string): string {
    switch (format) {
      case 'webp':
        return 'image/webp';
      case 'jpeg':
        return 'image/jpeg';
      case 'heic':
        return 'image/heic';
      default:
        return 'image/jpeg';
    }
  }

  /**
   * Generate hash for filename
   */
  private generateHash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(36);
  }

  /**
   * Get available storage space
   */
  private async getAvailableStorage(): Promise<number> {
    try {
      // This is a simplified estimation
      // In a real implementation, you'd use platform-specific APIs
      return 1000; // Assume 1GB available
    } catch (error) {
      console.warn('Could not determine available storage, using default');
      return 100;
    }
  }

  /**
   * Determine connection speed based on network type
   */
  private getConnectionSpeed(connectionType: string): 'fast' | 'medium' | 'slow' {
    switch (connectionType) {
      case 'wifi':
        return 'fast';
      case 'cellular':
        return 'medium';
      case 'none':
      default:
        return 'slow';
    }
  }

  /**
   * Get compression statistics
   */
  getCompressionStats(): DeviceCapabilities | null {
    return this.deviceCapabilities;
  }

  /**
   * Clean up compressed images older than specified days
   */
  async cleanupOldCompressedImages(daysOld: number = 7): Promise<void> {
    try {
      const deviceInfo = await Device.getInfo();
      const baseDir = deviceInfo.platform === 'ios' ? Directory.Documents : Directory.Data;
      const compressedDir = 'myco_offline/compressed_images';

      // Read directory contents
      const result = await Filesystem.readdir({
        path: compressedDir,
        directory: baseDir
      });

      const cutoffTime = Date.now() - (daysOld * 24 * 60 * 60 * 1000);

      for (const file of result.files) {
        if (file.name.startsWith('compressed_')) {
          const timestamp = parseInt(file.name.split('_')[1]);
          if (timestamp < cutoffTime) {
            await Filesystem.deleteFile({
              path: `${compressedDir}/${file.name}`,
              directory: baseDir
            });
        
          }
        }
      }
    } catch (error) {
      console.error('❌ Failed to cleanup old compressed images:', error);
    }
  }
} 