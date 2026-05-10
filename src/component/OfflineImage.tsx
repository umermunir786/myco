import React from 'react';
import { useOfflineImage } from '../ulits/hooks';
import { CheckCircle, Wifi, WifiOff, Download } from 'lucide-react';

interface OfflineImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackSrc?: string;
  loadingComponent?: React.ReactNode;
  errorComponent?: React.ReactNode;
  type?: 'category' | 'product' | 'gallery';
  quality?: 'low' | 'medium' | 'high';
  showCacheStatus?: boolean;
  showCompressionInfo?: boolean;
}

export const OfflineImage: React.FC<OfflineImageProps> = ({
  src,
  alt,
  className = '',
  fallbackSrc = '/placeholder.svg',
  loadingComponent,
  errorComponent,
  type = 'product',
  quality = 'medium',
  showCacheStatus = false,
  showCompressionInfo = false
}) => {
  

  
  const { imageSrc, isLoading, error, cacheStatus, compressionInfo, isCached, isOffline } = useOfflineImage(src, type, quality);



  const getCacheStatusIcon = () => {
    if (isCached) return <CheckCircle className="w-3 h-3 text-green-500" />;
    if (isOffline) return <WifiOff className="w-3 h-3 text-red-500" />;
    if (cacheStatus === 'downloading') return <Download className="w-3 h-3 text-blue-500 animate-pulse" />;
    return <Wifi className="w-3 h-3 text-gray-500" />;
  };

  const getCacheStatusText = () => {
    if (isCached) return 'Cached';
    if (isOffline) return 'Offline';
    if (cacheStatus === 'downloading') return 'Downloading';
    return 'Online';
  };

  if (isLoading) {
    return loadingComponent ? (
      <>{loadingComponent}</>
    ) : (
      <div className={`animate-pulse bg-gray-200 ${className} relative`}>
        <div className="w-full h-full bg-gray-300 rounded"></div>
        {showCacheStatus && (
          <div className="absolute top-1 right-1 flex items-center space-x-1 bg-white bg-opacity-80 rounded px-1 py-0.5">
            <Download className="w-2 h-2 text-blue-500 animate-spin" />
            <span className="text-xs text-gray-600">Loading</span>
          </div>
        )}
      </div>
    );
  }

  if (error) {
    return errorComponent ? (
      <>{errorComponent}</>
    ) : (
      <div className={`relative ${className}`}>
        <img
          src={fallbackSrc}
          alt={`${alt} (fallback)`}
          className="w-full h-full object-cover"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            target.src = fallbackSrc;
          }}
        />
        {showCacheStatus && (
          <div className="absolute top-1 right-1 flex items-center space-x-1 bg-white bg-opacity-80 rounded px-1 py-0.5">
            <WifiOff className="w-2 h-2 text-red-500" />
            <span className="text-xs text-gray-600">Error</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`relative ${className}`}>
      <img
        src={imageSrc}
        alt={alt}
        className="w-full h-full object-cover"
        onError={(e) => {
          const target = e.target as HTMLImageElement;
  
          target.src = fallbackSrc;
        }}
        onLoad={() => {
  
        }}
      />
      {showCacheStatus && (
        <div className="absolute top-1 right-1 flex items-center space-x-1 bg-white bg-opacity-80 rounded px-1 py-0.5">
          {getCacheStatusIcon()}
          <span className="text-xs text-gray-600">{getCacheStatusText()}</span>
        </div>
      )}
      {showCompressionInfo && compressionInfo && (
        <div className="absolute bottom-1 left-1 bg-black bg-opacity-70 text-white text-xs px-2 py-1 rounded">
          <div>Quality: {compressionInfo.quality ? Math.round(compressionInfo.quality * 100) : 'N/A'}%</div>
          {compressionInfo.compressionRatio && (
            <div>Saved: {Math.round(compressionInfo.compressionRatio * 100)}%</div>
          )}
          {compressionInfo.format && (
            <div>Format: {compressionInfo.format.toUpperCase()}</div>
          )}
        </div>
      )}
    </div>
  );
}; 