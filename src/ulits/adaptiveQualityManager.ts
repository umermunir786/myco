import { Device } from '@capacitor/device';
import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';

export interface QualitySettings {
  defaultQuality: 'low' | 'medium' | 'high';
  adaptiveQuality: boolean;
  networkAware: boolean;
  storageOptimized: boolean;
  userOverride?: 'low' | 'medium' | 'high';
}

export interface DeviceProfile {
  platform: 'ios' | 'android' | 'web';
  screenWidth: number;
  screenHeight: number;
  memory: number; // Available memory in MB
  storage: number; // Available storage in MB
  networkType: 'wifi' | 'cellular' | 'none';
  connectionSpeed: 'fast' | 'medium' | 'slow';
}

export interface QualityRecommendation {
  quality: 'low' | 'medium' | 'high';
  reason: string;
  confidence: number; // 0-1
  factors: string[];
}

export class AdaptiveQualityManager {
  private static instance: AdaptiveQualityManager;
  private deviceProfile: DeviceProfile | null = null;
  private qualitySettings: QualitySettings = {
    defaultQuality: 'medium',
    adaptiveQuality: true,
    networkAware: true,
    storageOptimized: true
  };
  private readonly SETTINGS_KEY = 'image_quality_settings';

  private constructor() {}

  static getInstance(): AdaptiveQualityManager {
    if (!AdaptiveQualityManager.instance) {
      AdaptiveQualityManager.instance = new AdaptiveQualityManager();
    }
    return AdaptiveQualityManager.instance;
  }

  /**
   * Initialize the quality manager
   */
  async initialize(): Promise<void> {
    try {
      await this.loadSettings();
      await this.detectDeviceProfile();
  
    } catch (error) {
      console.error('❌ Failed to initialize adaptive quality manager:', error);
    }
  }

  /**
   * Get quality recommendation for image context
   */
  async getQualityRecommendation(context: 'category' | 'product' | 'gallery' | 'thumbnail'): Promise<QualityRecommendation> {
    if (!this.deviceProfile) {
      await this.detectDeviceProfile();
    }

    const factors: string[] = [];
    let quality: 'low' | 'medium' | 'high' = this.qualitySettings.defaultQuality;
    let confidence = 0.5;
    let reason = 'Default quality';

    // Check user override first
    if (this.qualitySettings.userOverride) {
      quality = this.qualitySettings.userOverride;
      reason = 'User preference';
      confidence = 1.0;
      factors.push('user-override');
      return { quality, reason, confidence, factors };
    }

    // Context-based quality
    const contextQuality = this.getContextQuality(context);
    quality = contextQuality;
    factors.push(`context-${context}`);

    // Network-aware adjustments
    if (this.qualitySettings.networkAware && this.deviceProfile) {
      const networkAdjustment = this.getNetworkAdjustment();
      if (networkAdjustment !== quality) {
        quality = networkAdjustment;
        factors.push(`network-${this.deviceProfile.networkType}`);
        reason = `Network optimized (${this.deviceProfile.networkType})`;
      }
    }

    // Storage-aware adjustments
    if (this.qualitySettings.storageOptimized && this.deviceProfile) {
      const storageAdjustment = this.getStorageAdjustment();
      if (storageAdjustment !== quality) {
        quality = storageAdjustment;
        factors.push(`storage-${this.deviceProfile.storage < 100 ? 'low' : 'normal'}`);
        reason = `Storage optimized (${this.deviceProfile.storage}MB available)`;
      }
    }

    // Memory-aware adjustments
    if (this.deviceProfile && this.deviceProfile.memory < 512) {
      if (quality === 'high') {
        quality = 'medium';
        factors.push('memory-low');
        reason = 'Low memory device';
      }
    }

    // Calculate confidence based on factors
    confidence = this.calculateConfidence(factors);

    return { quality, reason, confidence, factors };
  }

  /**
   * Update quality settings
   */
  async updateSettings(settings: Partial<QualitySettings>): Promise<void> {
    this.qualitySettings = { ...this.qualitySettings, ...settings };
    await this.saveSettings();

  }

  /**
   * Get current quality settings
   */
  getSettings(): QualitySettings {
    return { ...this.qualitySettings };
  }

  /**
   * Get device profile
   */
  getDeviceProfile(): DeviceProfile | null {
    return this.deviceProfile ? { ...this.deviceProfile } : null;
  }

  /**
   * Reset to default settings
   */
  async resetToDefaults(): Promise<void> {
    this.qualitySettings = {
      defaultQuality: 'medium',
      adaptiveQuality: true,
      networkAware: true,
      storageOptimized: true
    };
    await this.saveSettings();

  }

  /**
   * Detect device profile
   */
  private async detectDeviceProfile(): Promise<void> {
    try {
      const deviceInfo = await Device.getInfo();
      const networkStatus = await Network.getStatus();
      
      // Get screen dimensions
      const screenWidth = window.screen.width || 375;
      const screenHeight = window.screen.height || 667;
      
      // Estimate available memory (conservative estimate)
      const memory = deviceInfo.platform === 'ios' ? 2048 : 1024; // MB
      
      // Estimate available storage
      const storage = await this.getAvailableStorage();
      
      // Determine network speed
      const connectionSpeed = this.getConnectionSpeed(networkStatus.connectionType);
      
      this.deviceProfile = {
        platform: deviceInfo.platform as 'ios' | 'android' | 'web',
        screenWidth,
        screenHeight,
        memory,
        storage,
        networkType: networkStatus.connected ? 'wifi' : 'none',
        connectionSpeed
      };
    } catch (error) {
      console.error('❌ Failed to detect device profile:', error);
      // Fallback to conservative defaults
      this.deviceProfile = {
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
   * Get context-based quality
   */
  private getContextQuality(context: 'category' | 'product' | 'gallery' | 'thumbnail'): 'low' | 'medium' | 'high' {
    switch (context) {
      case 'category':
        return 'medium';
      case 'product':
        return 'high';
      case 'gallery':
        return 'high';
      case 'thumbnail':
        return 'low';
      default:
        return 'medium';
    }
  }

  /**
   * Get network-based quality adjustment
   */
  private getNetworkAdjustment(): 'low' | 'medium' | 'high' {
    if (!this.deviceProfile) return 'medium';

    switch (this.deviceProfile.connectionSpeed) {
      case 'fast':
        return 'high';
      case 'medium':
        return 'medium';
      case 'slow':
        return 'low';
      default:
        return 'medium';
    }
  }

  /**
   * Get storage-based quality adjustment
   */
  private getStorageAdjustment(): 'low' | 'medium' | 'high' {
    if (!this.deviceProfile) return 'medium';

    if (this.deviceProfile.storage < 50) {
      return 'low';
    } else if (this.deviceProfile.storage < 200) {
      return 'medium';
    } else {
      return 'high';
    }
  }

  /**
   * Calculate confidence based on factors
   */
  private calculateConfidence(factors: string[]): number {
    let confidence = 0.5; // Base confidence

    // Increase confidence for more factors
    confidence += factors.length * 0.1;

    // Specific factor bonuses
    if (factors.includes('user-override')) {
      confidence = 1.0;
    }
    if (factors.includes('network-wifi')) {
      confidence += 0.2;
    }
    if (factors.includes('storage-normal')) {
      confidence += 0.1;
    }

    return Math.min(confidence, 1.0);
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
   * Load settings from preferences
   */
  private async loadSettings(): Promise<void> {
    try {
      const result = await Preferences.get({ key: this.SETTINGS_KEY });
      if (result.value) {
        const savedSettings = JSON.parse(result.value);
        this.qualitySettings = { ...this.qualitySettings, ...savedSettings };
      }
    } catch (error) {
      console.warn('Could not load quality settings, using defaults:', error);
    }
  }

  /**
   * Save settings to preferences
   */
  private async saveSettings(): Promise<void> {
    try {
      await Preferences.set({
        key: this.SETTINGS_KEY,
        value: JSON.stringify(this.qualitySettings)
      });
    } catch (error) {
      console.error('Failed to save quality settings:', error);
    }
  }

  /**
   * Get quality statistics
   */
  async getQualityStats(): Promise<{
    deviceProfile: DeviceProfile | null;
    settings: QualitySettings;
    recommendations: Record<string, QualityRecommendation>;
  }> {
    const recommendations: Record<string, QualityRecommendation> = {};
    
    // Get recommendations for all contexts
    const contexts: ('category' | 'product' | 'gallery' | 'thumbnail')[] = ['category', 'product', 'gallery', 'thumbnail'];
    for (const context of contexts) {
      recommendations[context] = await this.getQualityRecommendation(context);
    }

    return {
      deviceProfile: this.deviceProfile,
      settings: this.qualitySettings,
      recommendations
    };
  }
} 