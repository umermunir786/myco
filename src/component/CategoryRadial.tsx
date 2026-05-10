"use client";
import React, { useState, useEffect, useMemo } from "react";
import WheelContainer from "./WheelContainer";
import { getDimensions } from "../ulits/staticData";
import { ApiService } from "../ulits/apiService";
import { StorageService } from "../ulits/storageService";
import { Network } from "@capacitor/network";


import type { Category } from "../ulits/staticData";
import { useSafeArea } from "../ulits/hooks";

export default function RadialProductWheel() {
  const [rotation, setRotation] = useState(0);
  const [screenSize, setScreenSize] = useState<
    "mobile" | "tablet" | "desktop" | "tv"
  >("desktop");

  const [updatedCategories, setUpdatedCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [isImageCachingComplete, setIsImageCachingComplete] = useState(false);

  const { isIOS, isAndroid, hasNotch } = useSafeArea();
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [startY, setStartY] = useState(0);
  const PULL_THRESHOLD = 80;

  const getCategories = async () => {
    try {
      setIsLoading(true);
      // console.log("🔄 Starting to fetch categories...");
      
      // Direct call without setTimeout wrapper
      let categories;
      try {
        categories = await ApiService.getCategoriesOfflineFirst();
        console.log("categories",categories)
      } catch (offlineError) {
        try {
          categories = await ApiService.getCategoriesWithOfflineStorage();
        } catch (error) {
          throw error;
        }
      }
      
      setUpdatedCategories(categories as any[]);
      
            // Check if we're online before trying to cache images
      const networkStatus = await StorageService.isOnline();
      setIsOnline(networkStatus);
      
      if (networkStatus) {
        // Immediately cache category images for offline use
        try {
          await cacheCategoryImages(categories as any[]);
        } catch (error) {
          // Silent error handling
        }
      } else {
        // Try to preload existing cached images
        await preloadCachedImages();
      }
      
      // Start background comprehensive caching
      startBackgroundCaching();
      
    } catch (error) {
      console.error("❌ Failed to load categories:", error);
      // Try to load from cache as last resort
      try {
        const cachedData = await StorageService.getCategorySettings();
        if (cachedData && cachedData.length > 0) {
          // console.log("🔄 Using emergency cache data:", cachedData.length, "categories");
          setUpdatedCategories(cachedData);
          
          // Also start background caching for cached data
          startBackgroundCaching();
        } else {
          // console.warn("⚠️ No cached data available");
        }
      } catch (cacheError) {
        // console.error("❌ Cache fallback also failed:", cacheError);
      }
    } finally {
      // Don't set isLoading to false here - wait for image caching
    }
  };

  /**
   * Start direct image caching for complete offline availability
   * Bypasses category storage issues and focuses purely on image caching
   */
  const startBackgroundCaching = async () => {
    try {
      // Check network status first
      const networkStatus = await StorageService.isOnline();
      if (!networkStatus) {
        console.log("📱 Offline mode detected, checking for cached images...");
        
        // Even in offline mode, try to preload cached images
        await preloadCachedImages();
        
        console.log("✅ SUCCESS: App ready (offline images will be cached when network is available)");
        setIsImageCachingComplete(true);
        setIsLoading(false);
        return;
      }
      
      console.log("🚀 Starting direct image caching for complete offline availability...");
      
      // Add timeout to prevent hanging
      const cachingPromise = ApiService.cacheAllImagesDirect();
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Caching timeout')), 15000) // 15 second timeout
      );
      
      // Race between caching and timeout
      const result = await Promise.race([cachingPromise, timeoutPromise]) as any;
      
      if (import.meta.env.DEV) {
        console.log("✅ Direct image caching completed:", {
          success: result.success,
          cachedImages: result.cachedImages,
          totalImages: result.totalImages,
          failedImages: result.failedImages,
          stats: result.stats
        });
      }
      
      if (result.success) {
                if (import.meta.env.DEV) {
          console.log("🎉 All images cached directly for complete offline availability!");
          console.log("📊 Direct caching stats:", {
            categories: result.stats.categories,
            products: result.stats.products,
            galleryImages: result.stats.galleryImages,
            totalSize: result.stats.totalSize
          });
        }
        
        // Log success message for user
        console.log("✅ SUCCESS: All product images are now available offline!");
        console.log("📱 You can now browse all categories and products without internet connection");
        
        // Mark image caching as complete when we see the success message
        setIsImageCachingComplete(true);
        setIsLoading(false);
      } else {
        console.warn("⚠️ Direct caching failed, trying force reset method...");
        
        // Try force reset method as fallback with timeout
        try {
          console.log("🔄 Attempting force reset and cache...");
          const resetPromise = ApiService.forceResetAndCache();
          const resetTimeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Force reset timeout')), 10000) // 10 second timeout
          );
          
          const resetResult = await Promise.race([resetPromise, resetTimeoutPromise]) as any;
          
          if (resetResult.success) {
            console.log("🎉 Force reset and cache successful!");
            console.log("✅ SUCCESS: All product images are now available offline after force reset!");
            
            // Mark image caching as complete when force reset succeeds
            setIsImageCachingComplete(true);
            setIsLoading(false);
          } else {
            console.warn("⚠️ Force reset also failed:", resetResult.errors.length, "errors");
            if (resetResult.errors.length > 0) {
              console.warn("❌ Force reset errors:", resetResult.errors.slice(0, 5));
            }
            
            // Mark image caching as complete even if force reset fails
            setIsImageCachingComplete(true);
            setIsLoading(false);
          }
        } catch (resetError) {
          console.error("❌ Force reset method failed:", resetError);
          
          // Mark image caching as complete even if force reset throws error
          setIsImageCachingComplete(true);
          setIsLoading(false);
        }
        
        // Also show original direct caching errors
        console.warn("⚠️ Some images failed to cache directly:", result.errors.length, "errors");
        if (result.errors.length > 0) {
          console.warn("❌ Direct caching errors:", result.errors.slice(0, 5)); // Show first 5 errors
        }
      }
      
    } catch (error) {
      console.error("❌ Direct image caching failed:", error);
      
      // Check if it's a timeout or network error
      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('aborted'))) {
        console.warn("⚠️ Caching timed out or network failed, proceeding without offline images");
        console.log("✅ SUCCESS: App ready (offline images will be cached when network is available)");
      } else {
        console.warn("⚠️ Caching failed with error, proceeding without offline images");
        console.log("✅ SUCCESS: App ready (offline images will be cached when network is available)");
      }
      
      // Mark image caching as complete even on error to avoid infinite loading
      setIsImageCachingComplete(true);
      setIsLoading(false);
    }
  };



  const getPassword = async () => {
    try {
      // console.log("🔐 Starting to fetch password...");
      
      // Use setTimeout to prevent blocking main thread
      const password = await new Promise((resolve, reject) => {
        setTimeout(async () => {
          try {
            const result = await ApiService.getPassword();
            resolve(result);
          } catch (error) {
            reject(error);
          }
        }, 100); // Small delay to let categories load first
      });
      
      if (password) {
        // console.log("✅ Password loaded successfully");
      } else {
        // console.warn("⚠️ No password available");
      }
    } catch (error) {
      // console.error("❌ Failed to load password:", error);
    }
  };

  /**
   * Cache category images for offline use
   */
  const cacheCategoryImages = async (categories: Category[]) => {
    try {
      // Import the offline storage service
      const { OfflineStorageService } = await import('../ulits/offlineStorage');
      const offlineStorage = OfflineStorageService.getInstance();
      
      let cachedCount = 0;
      let skippedCount = 0;
      
      // Cache each category image
      for (const category of categories) {
        if (category.image && category.enabled) {
          try {
            await offlineStorage.storeAsset(
              category.image,
              'image',
              { 
                type: 'category',
                context: 'category',
                categoryId: category.id,
                priority: 1
              }
            );
            cachedCount++;
          } catch (error) {
            // Silent error handling
          }
        } else {
          skippedCount++;
        }
      }
    } catch (error) {
      // Silent error handling
    }
  };



  /**
   * Preload cached images for offline display
   */
  const preloadCachedImages = async () => {
    try {
      // Import the offline storage service
      const { OfflineStorageService } = await import('../ulits/offlineStorage');
      const offlineStorage = OfflineStorageService.getInstance();
      
      // Get all cached assets
      const assets = await offlineStorage.getAllAssets();
      const imageAssets = assets.filter(asset => asset.type === 'image');
      
      // Preload each cached image to ensure they're available
      for (const asset of imageAssets) {
        try {
          const imageUrl = await offlineStorage.getAssetUrl(asset.id);
          if (imageUrl) {
            // Create a temporary image element to preload
            const img = new Image();
            img.src = imageUrl;
            await new Promise((resolve, reject) => {
              img.onload = resolve;
              img.onerror = reject;
              // Timeout after 2 seconds
              setTimeout(reject, 2000);
            }).catch(() => {
              // Silent error handling
            });
          }
        } catch (error) {
          // Silent error handling
        }
      }
    } catch (error) {
      // Silent error handling
    }
  };


  useEffect(() => {
    const initializeApp = async () => {
      // Get initial status as soon as possible
      const status = await Network.getStatus();
      setIsOnline(status.connected);
      
      await getPassword();
      await getCategories();
    };

    initializeApp();

    // Listen for network status changes
    let handler: any;
    const setupListener = async () => {
      handler = await Network.addListener('networkStatusChange', (status) => {
        console.log('🌐 CategoryRadial Network status changed:', status.connected ? 'Online' : 'Offline');
        setIsOnline(status.connected);
        
        if (status.connected && updatedCategories.length > 0) {
          cacheCategoryImages(updatedCategories).catch(err => console.error("Auto-sync failed:", err));
        }
      });
    };

    setupListener();

    return () => {
      if (handler) handler.remove();
    };
  }, [updatedCategories.length]); // Use length to avoid re-running if updatedCategories ref changes but content doesn't

      // Handle final loading state when both categories and image caching are complete
      useEffect(() => {
        if (updatedCategories.length > 0 && isImageCachingComplete) {
          // Add a small delay to show the success message briefly
          const timer = setTimeout(() => {
            setIsLoading(false);
          }, 1000); // Show success message for 1 second

          return () => clearTimeout(timer);
        }
      }, [updatedCategories.length, isImageCachingComplete]);

      // Fallback timeout to prevent infinite loading (20 seconds max)
      useEffect(() => {
        const fallbackTimer = setTimeout(() => {
          if (isLoading || !isImageCachingComplete) {
            setIsImageCachingComplete(true);
            setIsLoading(false);
          }
        }, 20000); // 20 seconds timeout

        return () => clearTimeout(fallbackTimer);
      }, []);

  useEffect(() => {
    const updateScreenSize = () => {
      const width = window.innerWidth;
      if (width < 640) setScreenSize("mobile");
      else if (width < 1024) setScreenSize("tablet");
      else if (width <= 1920) setScreenSize("desktop");
      else if (width > 1920) setScreenSize("tv");
      else setScreenSize("desktop");
    };
    updateScreenSize();
    window.addEventListener("resize", updateScreenSize);
    return () => window.removeEventListener("resize", updateScreenSize);
  }, []);

  /* --- Pull to Refresh Logic --- */
  const handlePullTouchStart = (e: React.TouchEvent) => {
    if (window.scrollY === 0) {
      setStartY(e.touches[0].pageY);
    }
  };

  const handlePullTouchMove = (e: React.TouchEvent) => {
    if (startY === 0 || window.scrollY > 0 || isRefreshing) return;

    const currentY = e.touches[0].pageY;
    const diff = currentY - startY;

    if (diff > 0) {
      const resistance = 0.4;
      const move = Math.min(diff * resistance, PULL_THRESHOLD + 20);
      setPullDistance(move);
      
      if (diff > 10 && e.cancelable) {
        e.preventDefault();
      }
    }
  };

  const handlePullTouchEnd = async () => {
    if (pullDistance >= PULL_THRESHOLD && !isRefreshing) {
      setIsRefreshing(true);
      setPullDistance(0);
      setStartY(0);
      
      try {
        await getCategories();
      } catch (err) {
        console.error("Refresh failed:", err);
      } finally {
        setIsRefreshing(false);
      }
    } else {
      setPullDistance(0);
      setStartY(0);
    }
  };

  const handleManualReload = async () => {
    const { connected } = await Network.getStatus();
    if (connected) {
      setIsOnline(true);
      window.location.reload();
    }
  };


  /* --- Rotation & Combined Touch Handlers --- */
  const handleTouchStart = (e: React.TouchEvent) => {
    handlePullTouchStart(e);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    // If pulling down at the top, prioritize pull-to-refresh
    if (pullDistance > 0 || (window.scrollY === 0 && startY !== 0 && e.touches[0].pageY > startY)) {
      handlePullTouchMove(e);
      return;
    }

    // Otherwise handle wheel rotation
    if (e.touches.length === 1 && pullDistance === 0) {
      const touch = e.touches[0];
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const deltaX = touch.clientX - centerX;
      const deltaY = touch.clientY - centerY;
      const angle = Math.atan2(deltaY, deltaX) * (180 / Math.PI);
      setRotation(angle);
    }
  };

  const handleTouchEnd = () => {
    handlePullTouchEnd();
  };

  const handleWheel = (e: React.WheelEvent) => {
    // Prevent default only if needed, or handle wheel specifically
    const delta = e.deltaY > 0 ? 5 : -5;
    setRotation((prev) => prev + delta);
  };

  // Filter to only show visible categories - use useMemo for performance
  const visibleCategories = useMemo(() => {
    console.log("🔍 Filtering categories...");
    console.log("Total categories:", updatedCategories?.length);
    
    // Log each category's visibility status
    updatedCategories?.forEach((cat) => {
      console.log(`Category: ${cat.name}, is_visible: ${cat.is_visible}, enabled: ${cat.enabled}`);
    });
    
    const filtered = updatedCategories?.filter((data) => data?.is_visible === true && data?.enabled === true) || [];
    
    console.log("✅ Filtered to visible categories:", filtered.length);
    console.log("Visible category names:", filtered.map(c => c.name));
    
    return filtered;
  }, [updatedCategories]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (screenSize === "tv") {
        switch (e.key) {
          case "ArrowLeft":
            e.preventDefault();
            setRotation((prev) => prev - 45);
            break;
          case "ArrowRight":
            e.preventDefault();
            setRotation((prev) => prev + 45);
            break;
          case "Enter":
          case " ":
            e.preventDefault();
            // Navigate to first visible category
            if (visibleCategories.length > 0) {
              window.location.href = `/products/${visibleCategories[0].id}`;
            }
            break;
        }
      }
    };

    if (screenSize === "tv") {
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }
  }, [screenSize, visibleCategories]);

  const dimensions = getDimensions(screenSize);
  const segmentAngle = 360 / visibleCategories?.length;

  // Show loading state - wait for both categories and image caching
  if (isLoading || !isImageCachingComplete) {
    return (
      <div className="bg-white min-h-screen flex flex-col items-center justify-center px-6 lg:px-[160px]">
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-[#005F9E] mx-auto mb-4"></div>
          <h2 className="text-xl font-semibold text-[#005F9E] mb-2">
            {!isImageCachingComplete ? "Preparing Offline Experience..." : "Loading Products..."}
          </h2>
          <p className="text-[#808080] mb-4">
            {!isImageCachingComplete 
              ? "Caching all product images for offline use" 
              : (isOnline ? "Fetching latest data" : "Loading from cache")
            }
          </p>
          
        
        </div>
      </div>
    );
  }

  return (
    <div 
      className={`bg-white min-h-screen flex flex-col px-6 lg:px-[160px] ${(isIOS || isAndroid) && hasNotch ? 'safe-area-y' : 'pt-[60px]'} transition-transform duration-200`}
      style={{ transform: `translateY(${pullDistance}px)` }}
      onTouchStart={handlePullTouchStart}
      onTouchMove={handlePullTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Pull to Refresh Indicator */}
      <div 
        className="absolute top-0 left-0 w-full flex justify-center items-center pointer-events-none"
        style={{ 
          height: '60px', 
          transform: `translateY(${-60 + pullDistance}px)`,
          opacity: pullDistance / PULL_THRESHOLD 
        }}
      >
        <div className={`w-10 h-10 rounded-full bg-white shadow-lg flex items-center justify-center text-[#005F9E] ${isRefreshing ? 'animate-spin' : ''}`}>
          {isRefreshing ? (
             <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
             </svg>
          ) : (
            <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ transform: `rotate(${pullDistance * 2}deg)` }}>
              <path d="M12 5v14M12 19l-4-4M12 19l(4-4" />
              <path d="M12 19l4-4" />
            </svg>
          )}
        </div>
      </div>

      {/* Network Status Indicator */}
      {!isOnline  && (
        <div className="bg-orange-100 border-l-4 border-orange-500 text-orange-700 p-4 mb-4 rounded flex items-center justify-between shadow-sm">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-sm">
                You're offline. Showing cached data. Connect to internet for latest updates.
              </p>
            </div>
          </div>
          <button
            onClick={handleManualReload}
            className="ml-4 bg-orange-500 text-white px-4 py-2 rounded-lg text-xs font-bold hover:bg-orange-600 active:scale-95 transition-all shadow-md"
          >
            Reload
          </button>
        </div>
      )}



 

      <div
        className="w-full rounded-[52px] py-10 md:py-[64px]"
        style={{
          background:
            "linear-gradient(180deg, rgba(0, 95, 158, 0.2) 0%, rgba(245, 127, 38, 0.2) 100%)",
        }}
      >
        {/* Header */}
        <div className="text-center mb-8 sm:mb-12 lg:mb-16">
          <h1 className="text-2xl sm:text-3xl lg:text-[32px] text-[#005F9E] px-4 md:px-0 max-w-[599px] mx-auto font-bold mb-2">
            Your Trusted Supplier for Medical Devices & Disposables
          </h1>
          <p className="text-sm sm:text-base lg:text-lg text-[#005F9E] mb-5">
            Delivering high-quality medical supplies to health systems
            nationwide for 30+ years
          </p>
        </div>

        {/* Radial Wheel */}
        <div className="flex flex-col items-center justify-center">
          <div
            className="relative cursor-pointer select-none touch-none"
            style={{
              width: dimensions.size,
              height: dimensions.size,
              filter: "drop-shadow(0 10px 25px rgba(0,0,0,0.15))",
            }}
            onWheel={handleWheel}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
          >
            {/* Wheel Container */}
            <WheelContainer
              rotation={rotation}
              categories={visibleCategories}
              segmentAngle={segmentAngle}
              dimensions={dimensions}
              screenSize={screenSize}
            />

            {/* Center Circle */}
            <div
              className="absolute bg-white rounded-full border-4 border-gray-200 flex items-center justify-center overflow-hidden"
              style={{
                width: dimensions.centerSize,
                height: dimensions.centerSize,
                left: "50%",
                top: "50%",
                marginLeft: -dimensions.centerSize / 2,
                marginTop: -dimensions.centerSize / 2,
                backgroundImage: "url('/myco-center-logo.png')",
                backgroundSize: "contain",
                backgroundRepeat: "no-repeat",
                backgroundPosition: "center",
              }}
            >
              <img
                src={"/Logo.png"}
                alt="logo"
                className="w-14 h-14 lg:w-[150px] lg:h-[100px]"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
