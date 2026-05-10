import { Preferences } from '@capacitor/preferences';
import { Network } from '@capacitor/network';
import { Capacitor } from '@capacitor/core';

export class StorageService {
  private static readonly CATEGORY_SETTINGS_KEY = 'categorySettings';
  private static readonly PASSWORD_KEY = 'password';
  private static readonly LAST_SYNC_KEY = 'lastSyncTimestamp';

  /**
   * Check if we're running in a native environment
   */
  static isNative(): boolean {
    return Capacitor.isNativePlatform();
  }

  /**
   * Check network connectivity
   */
  static async isOnline(): Promise<boolean> {
    try {
      const status = await Network.getStatus();
      return status.connected;
    } catch (error) {
      console.warn('Network status check failed, assuming online:', error);
      return navigator.onLine;
    }
  }

  /**
   * Store data with fallback to localStorage for web
   */
  static async setItem(key: string, value: string): Promise<void> {
    try {
      if (this.isNative()) {
        await Preferences.set({ key, value });
      } else {
        localStorage.setItem(key, value);
      }
    } catch (error) {
      console.error(`Failed to store ${key}:`, error);
      // Fallback to localStorage even in native if Preferences fails
      try {
        localStorage.setItem(key, value);
      } catch (fallbackError) {
        console.error(`Fallback storage also failed for ${key}:`, fallbackError);
        throw fallbackError;
      }
    }
  }

  /**
   * Retrieve data with fallback to localStorage for web
   */
  static async getItem(key: string): Promise<string | null> {
    try {
      if (this.isNative()) {
        const result = await Preferences.get({ key });
        return result.value;
      } else {
        return localStorage.getItem(key);
      }
    } catch (error) {
      console.error(`Failed to retrieve ${key}:`, error);
      // Fallback to localStorage even in native if Preferences fails
      try {
        return localStorage.getItem(key);
      } catch (fallbackError) {
        console.error(`Fallback retrieval also failed for ${key}:`, fallbackError);
        return null;
      }
    }
  }

  /**
   * Remove data with fallback to localStorage for web
   */
  static async removeItem(key: string): Promise<void> {
    try {
      if (this.isNative()) {
        await Preferences.remove({ key });
      } else {
        localStorage.removeItem(key);
      }
    } catch (error) {
      console.error(`Failed to remove ${key}:`, error);
      // Fallback to localStorage even in native if Preferences fails
      try {
        localStorage.removeItem(key);
      } catch (fallbackError) {
        console.error(`Fallback removal also failed for ${key}:`, fallbackError);
      }
    }
  }

  /**
   * Store categories data
   */
  static async setCategorySettings(categories: any[]): Promise<void> {
    const data = JSON.stringify(categories);
    await this.setItem(this.CATEGORY_SETTINGS_KEY, data);
    
    // Update last sync timestamp
    await this.setItem(this.LAST_SYNC_KEY, Date.now().toString());
  }

  /**
   * Retrieve categories data
   */
  static async getCategorySettings(): Promise<any[] | null> {
    try {
      const data = await this.getItem(this.CATEGORY_SETTINGS_KEY);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error('Failed to parse category settings:', error);
      return null;
    }
  }

  /**
   * Store password
   */
  static async setPassword(password: string): Promise<void> {
    await this.setItem(this.PASSWORD_KEY, password);
  }

  /**
   * Retrieve password
   */
  static async getPassword(): Promise<string | null> {
    return await this.getItem(this.PASSWORD_KEY);
  }

  /**
   * Get last sync timestamp
   */
  static async getLastSyncTimestamp(): Promise<number | null> {
    const timestamp = await this.getItem(this.LAST_SYNC_KEY);
    return timestamp ? parseInt(timestamp, 10) : null;
  }

  /**
   * Check if data is stale (older than specified minutes)
   */
  static async isDataStale(maxAgeMinutes: number = 60): Promise<boolean> {
    const lastSync = await this.getLastSyncTimestamp();
    if (!lastSync) return true;
    
    const now = Date.now();
    const maxAge = maxAgeMinutes * 60 * 1000; // Convert to milliseconds
    return (now - lastSync) > maxAge;
  }

  /**
   * Clear all app data
   */
  static async clearAllData(): Promise<void> {
    await this.removeItem(this.CATEGORY_SETTINGS_KEY);
    await this.removeItem(this.PASSWORD_KEY);
    await this.removeItem(this.LAST_SYNC_KEY);
  }
}