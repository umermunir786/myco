# Offline Storage Implementation

## Overview

This document describes the implementation of a robust offline storage solution for the Myco Product Frontend application using Capacitor SQLite and Filesystem plugins. The solution provides seamless offline access to product data, images, and assets.

## Architecture

### Hybrid Storage Approach
- **SQLite Database**: Stores structured metadata (categories, products, sync status)
- **Filesystem**: Stores binary assets (images, PDFs, videos)
- **Memory Cache**: Caches frequently accessed data for performance

### Key Components

1. **OfflineStorageService** (`src/ulits/offlineStorage.ts`)
   - Singleton service managing SQLite and Filesystem operations
   - Handles asset storage, retrieval, and cleanup
   - Provides network status detection

2. **Enhanced ApiService** (`src/ulits/apiService.ts`)
   - Integrates offline storage with existing API calls
   - Provides methods for offline data management
   - Handles synchronization when reconnecting

3. **OfflineImage Component** (`src/component/OfflineImage.tsx`)
   - React component for displaying offline images
   - Handles loading states and error fallbacks
   - Integrates with the offline storage system

4. **useOfflineImage Hook** (`src/ulits/hooks.tsx`)
   - Custom React hook for managing offline image URLs
   - Provides loading and error states
   - Handles async image loading

## Database Schema

### Tables

#### `assets`
```sql
CREATE TABLE assets (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  local_path TEXT NOT NULL,
  type TEXT NOT NULL,
  metadata TEXT,
  timestamp INTEGER NOT NULL,
  size INTEGER NOT NULL,
  category_id TEXT,
  product_id TEXT
)
```

#### `categories`
```sql
CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  timestamp INTEGER NOT NULL
)
```

#### `sync_status`
```sql
CREATE TABLE sync_status (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER
)
```

## File Structure

```
src/
├── ulits/
│   ├── offlineStorage.ts          # Core offline storage service
│   ├── apiService.ts              # Enhanced API service with offline support
│   ├── hooks.tsx                  # Custom hooks including useOfflineImage
│   └── staticData.tsx             # Updated with async getImageSrc
├── component/
│   ├── OfflineImage.tsx           # Offline image component
│   ├── ProductListing.tsx         # Updated to use OfflineImage
│   └── WheelContainer.tsx         # Updated to use OfflineImage
└── App.tsx                        # Initializes offline storage system
```

## Setup and Installation

### Required Dependencies
```json
{
  "@capacitor-community/sqlite": "^7.0.1",
  "@capacitor/filesystem": "^7.1.2",
  "@capacitor/device": "^7.0.1",
  "@capacitor/network": "^7.0.1"
}
```

### Platform Configuration

#### iOS
- Uses `Documents` directory for file storage
- Files are excluded from iCloud backups
- SQLite WAL mode enabled for performance

#### Android
- Uses `Data` directory for file storage
- Proper permissions handling
- Optimized for Android storage limits

## Usage

### Initialization

The offline storage system is automatically initialized when the app starts:

```typescript
// In App.tsx
useEffect(() => {
  const initializeOfflineStorage = async () => {
    try {
      await ApiService.initializeOfflineStorage();
      console.log("✅ Offline storage system initialized");
    } catch (error) {
      console.error("❌ Failed to initialize offline storage:", error);
    }
  };

  initializeOfflineStorage();
}, []);
```

### Fetching Data with Offline Support

```typescript
// Use the enhanced method for offline support
const categories = await ApiService.getCategoriesWithOfflineStorage();
```

### Displaying Offline Images

```typescript
import { OfflineImage } from './component/OfflineImage';

// In your component
<OfflineImage
  src={product.image}
  alt={product.name}
  className="object-contain"
  fallbackSrc="/placeholder.svg"
/>
```

### Using the Hook

```typescript
import { useOfflineImage } from '../ulits/hooks';

// In your component
const { imageSrc, isLoading, error } = useOfflineImage(product.image);
```

## API Methods

### OfflineStorageService

#### Core Methods
- `initialize()`: Initialize database and storage directories
- `isOffline()`: Check network connectivity
- `storeCategories(categories)`: Store category data
- `getCategories()`: Retrieve stored categories
- `storeAsset(url, type, metadata, categoryId?, productId?)`: Store binary asset
- `getAsset(id)`: Retrieve asset by ID
- `getAssetUrl(id)`: Get local file URL for asset
- `clearAllData()`: Clear all offline data
- `getStorageStats()`: Get storage statistics

#### Asset Management
- `getCategoryAssets(categoryId)`: Get all assets for a category
- `getProductAssets(productId)`: Get all assets for a product
- `removeAsset(id)`: Remove specific asset
- `updateSyncStatus(key, value)`: Update sync status
- `getSyncStatus(key)`: Get sync status

### ApiService (Enhanced)

#### New Methods
- `initializeOfflineStorage()`: Initialize the offline storage system
- `getCategoriesWithOfflineStorage()`: Enhanced categories fetch with offline support
- `storeCategoryAssets(categories)`: Store all assets from categories
- `getOfflineStorageStats()`: Get storage statistics
- `clearOfflineData()`: Clear all offline data
- `syncOfflineData()`: Sync data when reconnecting

## Storage Limits and Management

### Configuration
```typescript
private readonly MAX_STORAGE_SIZE = 500 * 1024 * 1024; // 500MB
private readonly MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5MB per image
```

### Eviction Policy
- LRU (Least Recently Used) based on timestamps
- Automatic cleanup when storage limits are reached
- Manual cleanup through `clearAllData()` method

## Error Handling

### Network Failures
- Graceful fallback to offline data
- Retry logic for failed requests
- User-friendly error messages

### Storage Failures
- Disk space monitoring
- Corrupted data detection
- Automatic recovery mechanisms

### Asset Loading Failures
- Fallback to placeholder images
- Error state handling in components
- Graceful degradation

## Performance Optimizations

### Database
- SQLite indexes on frequently queried columns
- Batch operations for bulk data
- Connection pooling

### Filesystem
- Efficient file organization by type
- Compression for large files
- Memory caching for frequently accessed assets

### Network
- Intelligent caching strategies
- Background sync when online
- Incremental updates

## Testing

### Manual Testing
1. **Online Mode**: Verify data fetching and storage
2. **Offline Mode**: Verify offline data access
3. **Network Transitions**: Test online/offline switching
4. **Storage Limits**: Test with large datasets
5. **Error Scenarios**: Test with network failures

### Automated Testing
```typescript
// Example test structure
describe('OfflineStorageService', () => {
  it('should store and retrieve categories', async () => {
    // Test implementation
  });

  it('should handle offline mode correctly', async () => {
    // Test implementation
  });
});
```

## Monitoring and Debugging

### Logging
- Comprehensive logging throughout the system
- Performance metrics tracking
- Error reporting and analytics

### Debug Tools
- Storage statistics display
- Network status monitoring
- Asset management interface

## Future Enhancements

### Planned Features
1. **Incremental Sync**: Only sync changed data
2. **Background Sync**: Automatic sync in background
3. **Conflict Resolution**: Handle data conflicts
4. **Compression**: Advanced compression algorithms
5. **Encryption**: Secure storage for sensitive data

### Performance Improvements
1. **Lazy Loading**: Load assets on demand
2. **Preloading**: Preload critical assets
3. **Caching Strategy**: Advanced caching algorithms
4. **Memory Management**: Optimized memory usage

## Troubleshooting

### Common Issues

#### Database Connection Errors
- Check SQLite plugin installation
- Verify database permissions
- Ensure proper initialization

#### File Storage Issues
- Check Filesystem plugin installation
- Verify directory permissions
- Monitor available disk space

#### Network Detection Issues
- Check Network plugin installation
- Verify platform-specific configurations
- Test network status detection

### Debug Commands
```typescript
// Get storage statistics
const stats = await ApiService.getOfflineStorageStats();
console.log('Storage stats:', stats);

// Check network status
const isOffline = await OfflineStorageService.getInstance().isOffline();
console.log('Network status:', isOffline ? 'Offline' : 'Online');

// Clear all data (for testing)
await ApiService.clearOfflineData();
```

## Conclusion

This offline storage implementation provides a robust, scalable solution for offline data access in the Myco Product Frontend application. The hybrid approach using SQLite and Filesystem ensures efficient storage and retrieval of both structured data and binary assets, while maintaining compatibility with the existing codebase.

The implementation follows best practices for mobile app development, including proper error handling, performance optimization, and user experience considerations. The modular design allows for easy maintenance and future enhancements. 