// src/hooks/usePWAInstall.ts
import { useState, useEffect } from "react";
import { ImageService } from './imageService';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstallable, setIsInstallable] = useState(false);

  useEffect(() => {
    const handler = (e: any) => {
      console.log("✅ beforeinstallprompt fired"); // ✅ must show in console
      e.preventDefault();
      setDeferredPrompt(e);
      setIsInstallable(true);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const installApp = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    console.log("🛠️ User choice:", outcome);
    setDeferredPrompt(null);
    setIsInstallable(false);
  };

  return { isInstallable, installApp };
}

export const useSafeArea = () => {
  const [safeAreaInsets, setSafeAreaInsets] = useState({
    top: 0,
    bottom: 0,
    left: 0,
    right: 0
  });
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [hasNotch, setHasNotch] = useState(false);
  const [platform, setPlatform] = useState<'ios' | 'android' | 'web'>('web');

  useEffect(() => {
    // Detect platform
    const detectPlatform = () => {
      const userAgent = navigator.userAgent || navigator.vendor || (window as any).opera;
      const isIOSDevice = /iPad|iPhone|iPod/.test(userAgent) && !(window as any).MSStream;
      const isAndroidDevice = /Android/.test(userAgent);
      
      setIsIOS(isIOSDevice);
      setIsAndroid(isAndroidDevice);
      
      if (isIOSDevice) {
        setPlatform('ios');
      } else if (isAndroidDevice) {
        setPlatform('android');
      } else {
        setPlatform('web');
      }
      
      return { isIOS: isIOSDevice, isAndroid: isAndroidDevice };
    };

    // Detect notch devices (iOS and Android)
    const detectNotch = () => {
      const { isIOS: isIOSDevice, isAndroid: isAndroidDevice } = detectPlatform();
      
      if (!isIOSDevice && !isAndroidDevice) return false;
      
      // iOS notch detection
      if (isIOSDevice) {
        const hasIOSNotch = 
          (window.screen.height >= 812 && window.screen.width >= 375) || // iPhone X and newer
          (window.screen.height >= 896 && window.screen.width >= 414) || // iPhone XR/XS Max and newer
          (window.screen.height >= 926 && window.screen.width >= 428);   // iPhone 12 Pro Max and newer
        
        setHasNotch(hasIOSNotch);
        return hasIOSNotch;
      }
      
      // Android notch/punch-hole detection
      if (isAndroidDevice) {
        // Check for Android devices with notches, punch-holes, or curved displays
        const hasAndroidNotch = 
          // Samsung Galaxy S series (S10 and newer)
          (window.screen.height >= 3040 && window.screen.width >= 1440) ||
          // Samsung Galaxy Note series (Note 10 and newer)
          (window.screen.height >= 3088 && window.screen.width >= 1440) ||
          // Google Pixel series (Pixel 3 and newer)
          (window.screen.height >= 2960 && window.screen.width >= 1440) ||
          // OnePlus series (6T and newer)
          (window.screen.height >= 2340 && window.screen.width >= 1080) ||
          // Generic Android devices with high aspect ratios (likely to have notches)
          (window.screen.height / window.screen.width > 2.0) ||
          // Check for safe area insets (if available)
          (window.screen.availHeight < window.screen.height);
        
        setHasNotch(hasAndroidNotch);
        return hasAndroidNotch;
      }
      
      return false;
    };

    // Get safe area insets
    const getSafeAreaInsets = () => {
      const style = getComputedStyle(document.documentElement);
      
      const top = parseInt(style.getPropertyValue('--sat').replace('px', '') || '0');
      const bottom = parseInt(style.getPropertyValue('--sab').replace('px', '') || '0');
      const left = parseInt(style.getPropertyValue('--sal').replace('px', '') || '0');
      const right = parseInt(style.getPropertyValue('--sar').replace('px', '') || '0');

      return { top, bottom, left, right };
    };

    // Update safe area values
    const updateSafeAreaValues = () => {
      const insets = getSafeAreaInsets();
      setSafeAreaInsets(insets);

      // Update CSS custom properties
      document.documentElement.style.setProperty('--safe-area-top', `${Math.max(insets.top, 20)}px`);
      document.documentElement.style.setProperty('--safe-area-bottom', `${Math.max(insets.bottom, 20)}px`);
      document.documentElement.style.setProperty('--safe-area-left', `${Math.max(insets.left, 16)}px`);
      document.documentElement.style.setProperty('--safe-area-right', `${Math.max(insets.right, 16)}px`);
    };

    // Initialize
    detectPlatform();
    detectNotch();
    updateSafeAreaValues();

    // Handle orientation changes
    const handleOrientationChange = () => {
      setTimeout(() => {
        updateSafeAreaValues();
        detectNotch();
      }, 100);
    };

    // Handle resize events
    const handleResize = () => {
      updateSafeAreaValues();
      detectNotch();
    };

    // Add event listeners
    window.addEventListener('orientationchange', handleOrientationChange);
    window.addEventListener('resize', handleResize);

    // Cleanup
    return () => {
      window.removeEventListener('orientationchange', handleOrientationChange);
      window.removeEventListener('resize', handleResize);
    };
  }, [isIOS]);

  return {
    safeAreaInsets,
    isIOS,
    isAndroid,
    platform,
    hasNotch,
    safeAreaTop: Math.max(safeAreaInsets.top, 20),
    safeAreaBottom: Math.max(safeAreaInsets.bottom, 20),
    safeAreaLeft: Math.max(safeAreaInsets.left, 16),
    safeAreaRight: Math.max(safeAreaInsets.right, 16)
  };
};

export const useOfflineImage = (
  imageUrl: string | undefined, 
  type: 'category' | 'product' | 'gallery' = 'product',
  quality?: 'low' | 'medium' | 'high'
) => {
  const [imageSrc, setImageSrc] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cacheStatus, setCacheStatus] = useState<'cached' | 'downloading' | 'online' | 'offline'>('online');
  const [compressionInfo] = useState<{
    originalSize?: number;
    compressedSize?: number;
    compressionRatio?: number;
    format?: string;
    quality?: number;
  } | null>(null);

  useEffect(() => {
    if (!imageUrl) {
      setImageSrc('/placeholder.svg');
      setIsLoading(false);
      setCacheStatus('offline');
      return;
    }

    const loadImage = async () => {
      try {
        setIsLoading(true);
        setError(null);
        
    
        
        // Initialize image service if needed
        const imageService = ImageService.getInstance();
        
        // Get image URL with offline fallback and compression
        const src = await imageService.getImageUrl(imageUrl, type, quality);
        
        // Log the result for debugging
        console.log(`🖼️ Image loading result:`, {
          originalUrl: imageUrl,
          finalSrc: src,
          type,
          quality,
          isCached: src !== imageUrl && (src.includes('file://') || src.includes('capacitor://')),
          isOffline: src === '/placeholder.svg'
        });
        
        
        
        // Determine cache status
        if (src === imageUrl) {
          setCacheStatus('online');
        } else if (src.includes('file://') || src.includes('capacitor://')) {
          setCacheStatus('cached');
        } else if (src === '/placeholder.svg') {
          setCacheStatus('offline');
        } else {
          setCacheStatus('downloading');
        }
        
        setImageSrc(src);
        // console.log(`✅ Image loaded: ${src} (status: ${cacheStatus})`);
      } catch (err) {
                  // console.error('❌ Failed to load image:', err);
        setError(err instanceof Error ? err.message : 'Failed to load image');
        setImageSrc('/placeholder.svg');
        setCacheStatus('offline');
      } finally {
        setIsLoading(false);
      }
    };

    loadImage();
  }, [imageUrl, type]);

  return { 
    imageSrc, 
    isLoading, 
    error, 
    cacheStatus,
    compressionInfo,
    isCached: cacheStatus === 'cached',
    isOffline: cacheStatus === 'offline'
  };
};

export const useImageDownloadProgress = () => {
  const [progress, setProgress] = useState({
    total: 0,
    completed: 0,
    failed: 0,
    current: '',
    percentage: 0
  });

  useEffect(() => {
    const imageService = ImageService.getInstance();
    const unsubscribe = imageService.onProgressUpdate(setProgress);
    
    return unsubscribe;
  }, []);

  return progress;
};

export const useImageCacheStats = () => {
  const [stats, setStats] = useState({
    totalImages: 0,
    cachedImages: 0,
    totalSize: 0,
    cacheHitRate: 0,
    lastSync: 'Never'
  });

  useEffect(() => {
    const loadStats = async () => {
      try {
        const imageService = ImageService.getInstance();
        const cacheStats = await imageService.getCacheStats();
        setStats(cacheStats);
      } catch (error) {
        console.error('❌ Failed to load cache stats:', error);
      }
    };

    loadStats();
    
    // Refresh stats every 30 seconds
    const interval = setInterval(loadStats, 30000);
    
    return () => clearInterval(interval);
  }, []);

  return stats;
};
