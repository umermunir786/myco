import React, { useState, useEffect } from 'react';
import { ApiService } from '../ulits/apiService';

interface DownloadProgress {
  current: number;
  total: number;
  percentage: number;
  currentItem: string;
  status: 'initializing' | 'downloading' | 'compressing' | 'completed' | 'error';
}

interface LoadingScreenProps {
  onComplete: () => void;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ onComplete }) => {
  const [progress, setProgress] = useState<DownloadProgress>({
    current: 0,
    total: 0,
    percentage: 0,
    currentItem: 'Initializing...',
    status: 'initializing'
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    startDownloadProcess();
  }, []);



  const startDownloadProcess = async () => {
    try {
      setProgress(prev => ({ ...prev, status: 'initializing', currentItem: 'Preparing download...' }));
      
      // First, get the total count of items to download
      const categories = await ApiService.getCategoriesOfflineFirst();
      let totalItems = 0;
      let itemList: Array<{url: string, type: string, name: string}> = [];

      // Count all images and PDFs
      categories.forEach(category => {
        if (category.image) {
          totalItems++;
          itemList.push({ url: category.image, type: 'category', name: category.name });
        }
        
        category.products?.forEach(product => {
          if (product.image) {
            totalItems++;
            itemList.push({ url: product.image, type: 'product', name: product.name });
          }
          
          if (product.gallery_images) {
            product.gallery_images.forEach(galleryUrl => {
              totalItems++;
              itemList.push({ url: galleryUrl, type: 'gallery', name: `${product.name}` });
            });
          }
          
          if (product.datasheet_pdf) {
            totalItems++;
            itemList.push({ url: product.datasheet_pdf, type: 'pdf', name: `${product.name} (Datasheet)` });
          }

          if (product.instruction_pdf) {
            totalItems++;
            itemList.push({ url: product.instruction_pdf, type: 'pdf', name: `${product.name} (IFU)` });
          }

          if (product.product_Brochure) {
            totalItems++;
            itemList.push({ url: product.product_Brochure, type: 'pdf', name: `${product.name} (Brochure)` });
          }

          if (product.cross_reference_doc) {
            totalItems++;
            itemList.push({ url: product.cross_reference_doc, type: 'pdf', name: `${product.name} (Cross Ref)` });
          }
        });
      });

      setProgress(prev => ({ 
        ...prev, 
        total: totalItems,
        status: 'downloading',
        currentItem: 'Starting downloads...'
      }));

      // Now download each item with real progress tracking
      let completed = 0;
      let lastUpdateTime = Date.now();

      for (let i = 0; i < itemList.length; i++) {
        const item = itemList[i];
        const currentTime = Date.now();

        setProgress(prev => ({
          ...prev,
          current: i + 1,
          percentage: Math.round(((i + 1) / totalItems) * 100),
          currentItem: `${item.name} (${item.type})`,
          status: 'downloading'
        }));

        try {
          // Import and use the offline storage service
          const { OfflineStorageService } = await import('../ulits/offlineStorage');
          const offlineStorage = OfflineStorageService.getInstance();
          
          await offlineStorage.storeAsset(
            item.url,
            item.type === 'pdf' ? 'pdf' : 'image',
            { type: item.type, name: item.name }
          );
          
          completed++;
        } catch (downloadError) {
          console.error(`Failed to download ${item.name}:`, downloadError);
        }

        // Update progress every 100ms to avoid too many re-renders
        if (currentTime - lastUpdateTime > 100) {
          lastUpdateTime = currentTime;
        }
      }

      // Final update
      setProgress(prev => ({
        ...prev,
        current: totalItems,
        percentage: 100,
        status: 'completed',
        currentItem: 'Download completed!'
      }));

      // Wait a moment to show completion, then transition
      setTimeout(() => {
        onComplete();
      }, 1500);

    } catch (error) {
      console.error('Download process failed:', error);
      setError('Failed to download content. Please check your connection and try again.');
      
      setTimeout(() => {
        onComplete();
      }, 3000);
    }
  };

  if (error) {
    return (
      <div className="fixed inset-0 bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center z-50">
        <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md mx-4 text-center">
          <div className="text-red-500 text-6xl mb-4">⚠️</div>
          <h2 className="text-xl font-bold text-gray-800 mb-3">Download Failed</h2>
          <p className="text-gray-600 mb-6">{error}</p>
          <p className="text-sm text-gray-500">The app will continue with limited functionality.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-gradient-to-br from-blue-50 via-indigo-50 to-purple-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-3xl shadow-2xl p-8 max-w-lg mx-4 w-full">
        {/* Header with App Logo */}
        <div className="text-center mb-8">
          <div className="w-20 h-20 mx-auto mb-6 relative">
            {/* App Logo - No background */}
            <div className="w-full h-full flex items-center justify-center">
              <img 
                src="/Logo.png" 
                alt="Myco App Logo" 
                className="w-16 h-16 object-contain"
                onError={(e) => {
                  // Fallback to icon if logo fails to load
                  const target = e.target as HTMLImageElement;
                  target.style.display = 'none';
                  target.nextElementSibling?.classList.remove('hidden');
                }}
              />
              <div className="hidden w-16 h-16 flex items-center justify-center">
                <svg className="w-10 h-10 text-gray-600" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
                </svg>
              </div>
            </div>
            {/* Progress Ring */}
            <div className="absolute inset-0 rounded-2xl border-4 border-gray-200"></div>
            <div 
              className="absolute inset-0 rounded-2xl border-4 border-blue-500 transition-all duration-300 ease-out"
              style={{
                borderTopColor: progress.status === 'completed' ? '#10B981' : '#3B82F6',
                borderRightColor: progress.status === 'completed' ? '#10B981' : '#3B82F6',
                transform: `rotate(${progress.percentage * 3.6}deg)`
              }}
            ></div>
          </div>
          
          <h1 className="text-2xl font-bold text-gray-800 mb-2">
            {progress.status === 'completed' ? 'Ready to Use!' : 'Preparing Your App'}
          </h1>
          <p className="text-gray-600">
            {progress.status === 'completed' 
              ? 'All content is now available offline' 
              : 'Downloading content for offline use'
            }
          </p>
        </div>

        {/* Progress Section */}
        <div className="mb-6">
          {/* Progress Bar */}
          <div className="w-full bg-gray-200 rounded-full h-2 mb-4 overflow-hidden">
            <div 
              className={`h-2 rounded-full transition-all duration-500 ease-out ${
                progress.status === 'completed' ? 'bg-green-500' : 'bg-gradient-to-r from-blue-500 to-purple-500'
              }`}
              style={{ width: `${progress.percentage}%` }}
            ></div>
          </div>

          {/* Progress Text */}
          <div className="flex justify-between items-center mb-4">
            <span className="text-sm font-medium text-gray-700">
              {progress.current} of {progress.total} items
            </span>
            <span className="text-sm font-bold text-gray-800">
              {progress.percentage}%
            </span>
          </div>

          {/* Current Item */}
          <div className="bg-gray-50 rounded-xl p-3 mb-4">
            <p className="text-xs text-gray-600 mb-1">Currently downloading:</p>
            <p className="font-medium text-gray-800 truncate text-sm">{progress.currentItem}</p>
          </div>
        </div>

        {/* Status Message */}
        <div className="text-center mb-4">
          <div className={`inline-flex items-center px-3 py-2 rounded-full text-sm font-medium ${
            progress.status === 'completed' 
              ? 'bg-green-100 text-green-800' 
              : 'bg-blue-100 text-blue-800'
          }`}>
            <div className={`w-2 h-2 rounded-full mr-2 ${
              progress.status === 'completed' ? 'bg-green-500' : 'bg-blue-500'
            }`}></div>
            {progress.status === 'completed' ? 'Ready!' : 'Downloading...'}
          </div>
        </div>

        {/* Additional Info */}
        <div className="text-center text-xs text-gray-500">
          <p>This ensures fast loading and offline access</p>
          <p>Please don't close the app during this process</p>
        </div>
      </div>
    </div>
  );
}; 