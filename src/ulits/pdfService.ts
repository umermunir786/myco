import { Browser } from '@capacitor/browser';
import { Device } from '@capacitor/device';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { OfflineStorageService } from './offlineStorage';
export interface PDFOpenResult {
  success: boolean;
  method: 'cached' | 'network' | 'fallback' | 'html_viewer' | 'download' | 'file_url' | 'data_url' | 'share' | 'react_pdf';
  message: string;
  url?: string;
}

export class PDFService {
  private static instance: PDFService;
  private offlineStorage: OfflineStorageService;

  private constructor() {
    this.offlineStorage = OfflineStorageService.getInstance();
  }

  static getInstance(): PDFService {
    if (!PDFService.instance) {
      PDFService.instance = new PDFService();
    }
    return PDFService.instance;
  }

  /**
   * Enhanced PDF opening with comprehensive fallback mechanisms
   */
  async openPDF(pdfUrl: string, documentName: string): Promise<PDFOpenResult> {
    console.log(`🔍 PDFService: Opening PDF - ${documentName}`);
    console.log(`📄 PDF URL: ${pdfUrl}`);

    try {
      // Check network status
      const isOnline = navigator.onLine;
      console.log(`🌐 Network Status: ${isOnline ? 'Online' : 'Offline'}`);

      // First, check if we have the PDF cached
      const assetId = this.offlineStorage.generateAssetId(pdfUrl);
      const asset = await this.offlineStorage.getAsset(assetId);
      
      if (asset && asset.status === 'completed') {
        console.log(`✅ PDFService: Found cached PDF - ${documentName}`);
        const localUrl = await this.offlineStorage.getAssetUrl(assetId);
        if (localUrl) {
          return await this.openCachedPDF(localUrl, documentName, assetId);
        }
      }

      // If not cached and offline, show error
      if (!isOnline) {
        console.log(`❌ PDFService: PDF not cached and offline - ${documentName}`);
        return {
          success: false,
          method: 'fallback',
          message: `${documentName} is not available offline. Please connect to the internet to download it first.`
        };
      }

      // If online, try to open from network and cache it
      console.log(`🌐 PDFService: Opening PDF from network and caching - ${documentName}`);
      return await this.openNetworkPDF(pdfUrl, documentName);

    } catch (error) {
      console.error(`❌ PDFService: Error opening PDF ${documentName}:`, error);
      
      if (!navigator.onLine) {
        return {
          success: false,
          method: 'fallback',
          message: `${documentName} is not available offline. Please connect to the internet to download it first.`
        };
      } else {
        return {
          success: false,
          method: 'fallback',
          message: `Failed to open ${documentName}. Please try again.`
        };
      }
    }
  }

  /**
   * Open cached PDF using multiple methods
   */
  private async openCachedPDF(localUrl: string, documentName: string, assetId: string): Promise<PDFOpenResult> {
    console.log(`📄 PDFService: Opening cached PDF - ${localUrl.substring(0, 50)}...`);

    try {
      const platform = await Device.getInfo();
      console.log(`📱 Platform: ${platform.platform}, isVirtual: ${platform.isVirtual}`);
      
      // For real iOS devices, try direct download approach first
      if (platform.platform === 'ios' && !platform.isVirtual) {
        console.log(`📱 Real iOS device detected, trying direct download approach`);
        return await this.openPDFOnRealIOS(localUrl, documentName, assetId);
      }
      
      // For iOS Simulator, create HTML viewer
      if (platform.platform === 'ios' && platform.isVirtual) {
        console.log(`📱 iOS Simulator detected, creating HTML viewer for PDF`);
        return await this.createHTMLViewerForPDF(localUrl, documentName, assetId);
      }

      // For Android devices, try Capacitor Browser first
      if (platform.platform === 'android') {
        const browserResult = await this.openWithCapacitorBrowser(localUrl, documentName, 'cached');
        if (browserResult.success) {
          return browserResult;
        }
        
        // If Capacitor Browser fails, try HTML viewer
        console.log(`🔄 Capacitor Browser failed, trying HTML viewer`);
        return await this.createHTMLViewerForPDF(localUrl, documentName, assetId);
      }

      // For web, use window.open
      return await this.openWithWindowOpen(localUrl, documentName, 'cached');

    } catch (error) {
      console.error(`❌ PDFService: Error opening cached PDF:`, error);
      
      // Final fallback: try to create HTML viewer
      try {
        return await this.createHTMLViewerForPDF(localUrl, documentName, assetId);
      } catch (htmlError) {
        console.error(`❌ HTML viewer also failed:`, htmlError);
        return {
          success: false,
          method: 'fallback',
          message: `Failed to open ${documentName}. Please try again.`
        };
      }
    }
  }

  /**
   * Open network PDF using multiple methods
   */
  private async openNetworkPDF(pdfUrl: string, documentName: string): Promise<PDFOpenResult> {
    console.log(`🌐 PDFService: Opening network PDF with caching - ${pdfUrl}`);

    try {
      // First, try to cache the PDF for offline access
      console.log(`📥 PDFService: Caching PDF for offline access - ${documentName}`);
      try {
        await this.offlineStorage.storeAsset(pdfUrl, 'pdf', {
          type: 'pdf',
          name: documentName
        });
        console.log(`✅ PDFService: Successfully cached PDF - ${documentName}`);
      } catch (cacheError) {
        console.log(`⚠️ PDFService: Failed to cache PDF, continuing without cache - ${documentName}`);
      }

      const platform = await Device.getInfo();
      
      // For real iOS devices, try direct download approach
      if (platform.platform === 'ios' && !platform.isVirtual) {
        console.log(`📱 Real iOS device detected, trying direct download for network PDF`);
        return await this.downloadAndOpenOnRealIOS(pdfUrl, documentName);
      }
      
      // For iOS Simulator and Android, try Capacitor Browser first
      if (platform.platform === 'ios' || platform.platform === 'android') {
        const browserResult = await this.openWithCapacitorBrowser(pdfUrl, documentName, 'network');
        if (browserResult.success) {
          return browserResult;
        }
        
        // If Capacitor Browser fails, try window.open
        console.log(`🔄 Capacitor Browser failed, trying window.open`);
        const windowResult = await this.openWithWindowOpen(pdfUrl, documentName, 'network');
        if (windowResult.success) {
          return windowResult;
        }
        
        // If both fail, try to download and create HTML viewer
        console.log(`🔄 Both methods failed, trying to download and create HTML viewer`);
        return await this.downloadAndCreateHTMLViewer(pdfUrl, documentName);
      }

      // For web, use window.open
      return await this.openWithWindowOpen(pdfUrl, documentName, 'network');

    } catch (error) {
      console.error(`❌ PDFService: Error opening network PDF:`, error);
      
      // Final fallback: try to download and create HTML viewer
      try {
        return await this.downloadAndCreateHTMLViewer(pdfUrl, documentName);
      } catch (downloadError) {
        console.error(`❌ Download and HTML viewer also failed:`, downloadError);
        return {
          success: false,
          method: 'fallback',
          message: `Failed to open ${documentName}. Please try again.`
        };
      }
    }
  }

  /**
   * Open PDF using Capacitor Browser
   */
  private async openWithCapacitorBrowser(url: string, documentName: string, method: 'cached' | 'network'): Promise<PDFOpenResult> {
    try {
      console.log(`📱 PDFService: Opening with Capacitor Browser - ${url.substring(0, 50)}...`);
      
      await Browser.open({
        url: url,
        windowName: '_blank',
        presentationStyle: 'popover'
      });

      const source = method === 'cached' ? 'cache' : 'network';

      return {
        success: true,
        method: method,
        message: `Successfully opened ${documentName} from ${source}`,
        url: url
      };

    } catch (error) {
      console.error(`❌ PDFService: Capacitor Browser failed:`, error);
      console.error(`🔍 Capacitor Browser error details:`, error);
      
      return {
        success: false,
        method: method,
        message: `Capacitor Browser failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        url: url
      };
    }
  }

  /**
   * Open PDF on real iOS device using Share plugin with file URL
   */
  private async openPDFOnRealIOS(localUrl: string, documentName: string, assetId: string): Promise<PDFOpenResult> {
    try {
      console.log(`📱 PDFService: Opening PDF on real iOS device - ${documentName}`);
      
      // Get the asset to get the file data
      const asset = await this.offlineStorage.getAsset(assetId);
      if (!asset) {
        throw new Error('Asset not found');
      }
      
      // Read the PDF file
      const platform = await Device.getInfo();
      const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;
      
      const fileData = await Filesystem.readFile({
        path: asset.localPath,
        directory: baseDir
      });
      
      console.log(`📄 PDF file read successfully, size: ${typeof fileData.data === 'string' ? fileData.data.length : 'blob'} characters`);
      
      // For iOS, save PDF to a temporary file and use Share plugin with file URL
      console.log(`📱 PDFService: Saving PDF to temp file for Share plugin`);
      
      const pdfData = typeof fileData.data === 'string' ? fileData.data : '';
      
      // Create a temporary file in the app's documents directory
      const tempFileName = `temp_${assetId}_${Date.now()}.pdf`;
      const tempFilePath = `myco_offline/temp/${tempFileName}`;
      
      // Ensure temp directory exists
      try {
        await Filesystem.mkdir({
          path: 'myco_offline/temp',
          directory: baseDir,
          recursive: true
        });
      } catch (mkdirError: any) {
        if (!mkdirError.message?.includes('already exists')) {
          console.log(`📁 Temp directory creation failed, continuing...`);
        }
      }
      
      // Write PDF to temp file
      await Filesystem.writeFile({
        path: tempFilePath,
        data: pdfData,
        directory: baseDir,
        recursive: true
      });
      
      console.log(`✅ PDF saved to temp file: ${tempFilePath}`);
      
      // Get the file URI for the Share plugin
      const fileInfo = await Filesystem.getUri({
        path: tempFilePath,
        directory: baseDir
      });
      
      console.log(`📁 File URI for Share: ${fileInfo.uri}`);
      
      // Use Share plugin to open PDF in native reader with file URL
      await Share.share({
        title: documentName,
        text: `Opening ${documentName} in PDF reader`,
        url: fileInfo.uri,
        dialogTitle: `Open ${documentName}`
      });
      
      // Clean up temp file after a delay
      setTimeout(async () => {
        try {
          await Filesystem.deleteFile({
            path: tempFilePath,
            directory: baseDir
          });
          console.log(`🧹 Cleaned up temp file: ${tempFilePath}`);
        } catch (cleanupError) {
          console.log(`⚠️ Failed to cleanup temp file: ${cleanupError}`);
        }
      }, 10000);
      
      
      return {
        success: true,
        method: 'share',
        message: `${documentName} opened in native PDF reader.`,
        url: fileInfo.uri
      };
      
    } catch (error) {
      console.error(`❌ PDFService: Real iOS PDF opening failed:`, error);
      
      // Fallback: try to trigger download from original URL
      return await this.triggerPDFDownload(localUrl, documentName);
    }
  }

  /**
   * Open PDF using window.open
   */
  private async openWithWindowOpen(url: string, documentName: string, method: 'cached' | 'network'): Promise<PDFOpenResult> {
    try {
      console.log(`🌐 PDFService: Opening with window.open - ${url.substring(0, 50)}...`);
      
      const newWindow = window.open(url, '_blank');
      
      if (!newWindow) {
        throw new Error('Popup blocked by browser');
      }

      const source = method === 'cached' ? 'cache' : 'network';

      return {
        success: true,
        method: method,
        message: `Successfully opened ${documentName} from ${source}`,
        url: url
      };

    } catch (error) {
      console.error(`❌ PDFService: window.open failed:`, error);
      console.error(`🔍 window.open error details:`, error);
      
      return {
        success: false,
        method: method,
        message: `window.open failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        url: url
      };
    }
  }

      /**
   * Create HTML viewer for PDF (works in iOS Simulator and as fallback)
   */
  private async createHTMLViewerForPDF(pdfUrl: string, documentName: string, assetId: string): Promise<PDFOpenResult> {
    try {
      console.log(`📱 PDFService: Creating HTML viewer for PDF asset: ${assetId} -> ${pdfUrl.substring(0, 50)}...`);
      
      // Get the asset to get the correct file path
      const asset = await this.offlineStorage.getAsset(assetId);
      if (!asset) {
        throw new Error('Asset not found');
      }
      
      console.log(`📁 Asset found: ${asset.localPath}`);
      
      // Read the PDF file as base64
      const platform = await Device.getInfo();
      const baseDir = platform.platform === 'ios' ? Directory.Documents : Directory.Data;
      
      console.log(`📁 Reading PDF file: ${asset.localPath}`);
      
      const fileData = await Filesystem.readFile({
        path: asset.localPath,
        directory: baseDir
      });
      
      console.log(`📄 PDF file read successfully, size: ${typeof fileData.data === 'string' ? fileData.data.length : 'blob'} characters`);
      
      // For iOS, save PDF to temp file and use Share plugin with file URL
      console.log(`📱 PDFService: Saving PDF to temp file for Share plugin`);
      
      const pdfData = typeof fileData.data === 'string' ? fileData.data : '';
      
      // Create a temporary file in the app's documents directory
      const tempFileName = `temp_${assetId}_${Date.now()}.pdf`;
      const tempFilePath = `myco_offline/temp/${tempFileName}`;
      
      // Ensure temp directory exists
      try {
        await Filesystem.mkdir({
          path: 'myco_offline/temp',
          directory: baseDir,
          recursive: true
        });
      } catch (mkdirError: any) {
        if (!mkdirError.message?.includes('already exists')) {
          console.log(`📁 Temp directory creation failed, continuing...`);
        }
      }
      
      // Write PDF to temp file
      await Filesystem.writeFile({
        path: tempFilePath,
        data: pdfData,
        directory: baseDir,
        recursive: true
      });
      
      console.log(`✅ PDF saved to temp file: ${tempFilePath}`);
      
      // Get the file URI for the Share plugin
      const fileInfo = await Filesystem.getUri({
        path: tempFilePath,
        directory: baseDir
      });
      
      console.log(`📁 File URI for Share: ${fileInfo.uri}`);
      
      // Use Share plugin to open PDF in native reader with file URL
      await Share.share({
        title: documentName,
        text: `Opening ${documentName} in PDF reader`,
        url: fileInfo.uri,
        dialogTitle: `Open ${documentName}`
      });
      
      // Clean up temp file after a delay
      setTimeout(async () => {
        try {
          await Filesystem.deleteFile({
            path: tempFilePath,
            directory: baseDir
          });
          console.log(`🧹 Cleaned up temp file: ${tempFilePath}`);
        } catch (cleanupError) {
          console.log(`⚠️ Failed to cleanup temp file: ${cleanupError}`);
        }
      }, 10000);
            
      return {
        success: true,
        method: 'share',
        message: `${documentName} opened in native PDF reader.`,
        url: fileInfo.uri
      };
      
    } catch (error) {
      console.error(`❌ PDFService: HTML viewer creation failed:`, error);
      
      // Try alternative approach
      try {
        console.log(`🔄 PDFService: Trying alternative approach`);
        return await this.triggerPDFDownload(pdfUrl, documentName);
      } catch (downloadError) {
        console.error(`❌ PDFService: Alternative approach also failed:`, downloadError);
        return {
          success: false,
          method: 'fallback',
          message: `Failed to open ${documentName}. Please try again.`
        };
      }
    }
  }

  /**
   * Download and open PDF on real iOS device using Share plugin with file URL
   */
  private async downloadAndOpenOnRealIOS(pdfUrl: string, documentName: string): Promise<PDFOpenResult> {
    try {
      console.log(`📱 PDFService: Downloading and opening PDF on real iOS device - ${documentName}`);
      
      // For iOS, download PDF first, then use Share plugin with file URL
      console.log(`📱 PDFService: Downloading PDF for Share plugin`);
      
      // Download the PDF first
      const asset = await this.offlineStorage.storeAsset(pdfUrl, 'pdf', {
        type: 'pdf',
        name: documentName
      });
      
      if (asset && asset.status === 'completed') {
        console.log(`✅ PDF downloaded successfully, opening with Share plugin`);
        
        // Use the same method as cached PDFs
        const localUrl = await this.offlineStorage.getAssetUrl(asset.id);
        if (localUrl) {
          return await this.openPDFOnRealIOS(localUrl, documentName, asset.id);
        }
      }
      
      throw new Error('Failed to download PDF');
      
    } catch (error) {
      console.error(`❌ PDFService: Download and open on real iOS failed:`, error);
      
      // Fallback to direct download
      return await this.triggerPDFDownload(pdfUrl, documentName);
    }
  }

  /**
   * Download PDF and create HTML viewer
   */
  private async downloadAndCreateHTMLViewer(pdfUrl: string, documentName: string): Promise<PDFOpenResult> {
    try {
      console.log(`📥 PDFService: Downloading PDF to create HTML viewer - ${pdfUrl.substring(0, 50)}...`);
      
      // Download the PDF
      const asset = await this.offlineStorage.storeAsset(pdfUrl, 'pdf', {
        type: 'pdf',
        name: documentName
      });
      
      if (asset && asset.status === 'completed') {
        console.log(`✅ PDF downloaded successfully, creating HTML viewer`);
        const localUrl = await this.offlineStorage.getAssetUrl(asset.id);
        if (localUrl) {
          return await this.createHTMLViewerForPDF(localUrl, documentName, asset.id);
        }
      }
      
      throw new Error('Failed to download PDF');
      
    } catch (error) {
      console.error(`❌ PDFService: Download and HTML viewer creation failed:`, error);
      return {
        success: false,
        method: 'fallback',
        message: `Failed to download and open ${documentName}. Please try again.`
      };
    }
  }

  /**
   * Trigger PDF download as final fallback
   */
  private async triggerPDFDownload(pdfUrl: string, documentName: string, pdfData?: string): Promise<PDFOpenResult> {
    try {
      console.log(`📥 PDFService: Triggering PDF download as fallback - ${documentName}`);
      
      if (pdfData) {
        // Create download link with base64 data
        const blob = new Blob([Uint8Array.from(atob(pdfData), c => c.charCodeAt(0))], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        
        const link = document.createElement('a');
        link.href = url;
        link.download = `${documentName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
                
        return {
          success: true,
          method: 'download',
          message: `${documentName} downloaded successfully`,
          url: url
        };
      } else {
        // Create download link with URL
        const link = document.createElement('a');
        link.href = pdfUrl;
        link.download = `${documentName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
        link.target = '_blank';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        
        return {
          success: true,
          method: 'download',
          message: `${documentName} download started`,
          url: pdfUrl
        };
      }
      
    } catch (error) {
      console.error(`❌ PDFService: PDF download failed:`, error);
      return {
        success: false,
        method: 'fallback',
        message: `Failed to download ${documentName}. Please try again.`
      };
    }
  }





  /**
   * Get PDF cache status
   */
  async getPDFCacheStatus(pdfUrl: string): Promise<{ cached: boolean; size?: string; localUrl?: string }> {
    try {
      const assetId = this.offlineStorage.generateAssetId(pdfUrl);
      const asset = await this.offlineStorage.getAsset(assetId);
      
      if (asset && asset.status === 'completed') {
        const sizeInKB = (asset.size / 1024).toFixed(2);
        const localUrl = await this.offlineStorage.getAssetUrl(assetId);
        return {
          cached: true,
          size: `${sizeInKB} KB`,
          localUrl: localUrl || undefined
        };
      }

      return { cached: false };

    } catch (error) {
      console.error('❌ PDFService: Error getting cache status:', error);
      return { cached: false };
    }
  }

  /**
   * Test PDF service functionality
   */
  async testPDFService(pdfUrl: string, documentName: string): Promise<{
    success: boolean;
    tests: Array<{
      name: string;
      success: boolean;
      error?: string;
      details?: any;
    }>;
    summary: string;
  }> {
    console.log(`🧪 PDFService: Starting comprehensive test for ${documentName}`);
    
    const tests: Array<{
      name: string;
      success: boolean;
      error?: string;
      details?: any;
    }> = [];

    // Test 1: Check if PDF is cached
    try {
      const cacheStatus = await this.getPDFCacheStatus(pdfUrl);
      tests.push({
        name: 'Cache Status Check',
        success: true,
        details: cacheStatus
      });
      console.log(`✅ Test 1: Cache status check passed`);
    } catch (error) {
      tests.push({
        name: 'Cache Status Check',
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      console.log(`❌ Test 1: Cache status check failed`);
    }

    // Test 2: Check platform detection
    try {
      const platform = await Device.getInfo();
      tests.push({
        name: 'Platform Detection',
        success: true,
        details: {
          platform: platform.platform,
          isVirtual: platform.isVirtual,
          name: platform.name
        }
      });
      console.log(`✅ Test 2: Platform detection passed`);
    } catch (error) {
      tests.push({
        name: 'Platform Detection',
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      console.log(`❌ Test 2: Platform detection failed`);
    }

    // Test 3: Check network status
    try {
      const isOnline = navigator.onLine;
      tests.push({
        name: 'Network Status',
        success: true,
        details: { isOnline }
      });
      console.log(`✅ Test 3: Network status check passed`);
    } catch (error) {
      tests.push({
        name: 'Network Status',
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      console.log(`❌ Test 3: Network status check failed`);
    }



    // Test 4: Try to open PDF
    try {
      const openResult = await this.openPDF(pdfUrl, documentName);
      tests.push({
        name: 'PDF Opening',
        success: openResult.success,
        details: {
          method: openResult.method,
          message: openResult.message,
          url: openResult.url?.substring(0, 50) + '...'
        }
      });
      console.log(`✅ Test 5: PDF opening ${openResult.success ? 'passed' : 'failed'}`);
    } catch (error) {
      tests.push({
        name: 'PDF Opening',
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      console.log(`❌ Test 5: PDF opening failed`);
    }

    // Calculate summary
    const passedTests = tests.filter(test => test.success).length;
    const totalTests = tests.length;
    const successRate = totalTests > 0 ? (passedTests / totalTests) * 100 : 0;

    const summary = `PDF Service Test Results: ${passedTests}/${totalTests} tests passed (${successRate.toFixed(1)}%)`;

    console.log(`📊 ${summary}`);
    console.log(`🧪 PDFService: Test completed for ${documentName}`);

    return {
      success: passedTests === totalTests,
      tests,
      summary
    };
  }

  /**
   * Prepare PDF for React-PDF viewing
   * Converts file:// URLs to data URLs for React-PDF compatibility
   */
  async preparePDFForReactPDF(pdfUrl: string, documentName: string): Promise<{
    success: boolean;
    pdfData: string | null;
    error?: string;
    isOffline: boolean;
  }> {
    try {
      console.log(`🔍 PDFService: Preparing PDF for React-PDF - ${documentName}`);
      
      const isOffline = !navigator.onLine;
      
      // Check if PDF is cached
      const assetId = this.offlineStorage.generateAssetId(pdfUrl);
      const asset = await this.offlineStorage.getAsset(assetId);
      
      if (asset && asset.status === 'completed') {
        console.log(`✅ PDFService: Found cached PDF for React-PDF - ${documentName}`);
        const assetUrl = await this.offlineStorage.getAssetUrl(assetId);
        
        if (assetUrl && assetUrl.startsWith('data:')) {
          return {
            success: true,
            pdfData: assetUrl,
            isOffline
          };
        }
      }
      
      if (isOffline) {
        return {
          success: false,
          pdfData: null,
          error: 'PDF is not available offline. Please connect to the internet to download it first.',
          isOffline
        };
      }
      
      // If not cached and online, try to cache it
      console.log(`📥 PDFService: Caching PDF for React-PDF - ${documentName}`);
      try {
        await this.offlineStorage.storeAsset(pdfUrl, 'pdf', {
          type: 'pdf',
          name: documentName
        });
        
        // Try to get the cached version again
        const updatedAsset = await this.offlineStorage.getAsset(assetId);
        if (updatedAsset && updatedAsset.status === 'completed') {
          const assetUrl = await this.offlineStorage.getAssetUrl(assetId);
          if (assetUrl && assetUrl.startsWith('data:')) {
            return {
              success: true,
              pdfData: assetUrl,
              isOffline
            };
          }
        }
      } catch (cacheError) {
        console.error('PDFService: Failed to cache PDF for React-PDF:', cacheError);
      }
      
      return {
        success: false,
        pdfData: null,
        error: 'Failed to prepare PDF for viewing. Please try again.',
        isOffline
      };
      
    } catch (error) {
      console.error('PDFService: Error preparing PDF for React-PDF:', error);
      return {
        success: false,
        pdfData: null,
        error: error instanceof Error ? error.message : 'Unknown error occurred',
        isOffline: !navigator.onLine
      };
    }
  }

  /**
   * Open PDF directly in React-PDF viewer (in-app)
   */
  async openPDFInApp(pdfUrl: string, documentName: string): Promise<PDFOpenResult> {
    try {
      console.log(`🔍 PDFService: Opening PDF in app - ${documentName}`);
      
      // Check if we're offline and if PDF is cached
      const isOffline = !navigator.onLine;
      
      if (isOffline) {
        const assetId = this.offlineStorage.generateAssetId(pdfUrl);
        const asset = await this.offlineStorage.getAsset(assetId);
        
        if (!asset || asset.status !== 'completed') {
          return {
            success: false,
            method: 'fallback',
            message: `${documentName} is not available offline. Please connect to the internet to download it first.`
          };
        }
      }
      
      return {
        success: true,
        method: 'react_pdf',
        message: `Opening ${documentName} in app viewer`,
        url: pdfUrl
      };
      
    } catch (error) {
      console.error('PDFService: Error opening PDF in app:', error);
      return {
        success: false,
        method: 'fallback',
        message: `Failed to open ${documentName}. Please try again.`
      };
    }
  }

  /**
   * Open PDF with platform-specific handling and React-PDF fallback
   */
  async openPDFWithReactPDFFallback(pdfUrl: string, documentName: string): Promise<PDFOpenResult> {
    try {
      console.log(`🔍 PDFService: Opening PDF with React-PDF fallback - ${documentName}`);
      
      const platform = await Device.getInfo();
      
      // For web platform, prefer React-PDF
      if (platform.platform === 'web') {
        console.log(`🌐 Web platform detected, using React-PDF`);
        return {
          success: true,
          method: 'react_pdf',
          message: `Opening ${documentName} in React-PDF viewer`,
          url: pdfUrl
        };
      }
      
      // For mobile platforms, try native methods first
      if (platform.platform === 'ios' || platform.platform === 'android') {
        console.log(`📱 Mobile platform detected, trying native methods first`);
        
        // Try native opening methods
        const nativeResult = await this.openPDF(pdfUrl, documentName);
        
        if (nativeResult.success) {
          return nativeResult;
        }
        
        // If native methods fail, fallback to React-PDF
        console.log(`🔄 Native methods failed, falling back to React-PDF`);
        return {
          success: true,
          method: 'react_pdf',
          message: `Opening ${documentName} in React-PDF viewer (native methods failed)`,
          url: pdfUrl
        };
      }
      
      // Default fallback to React-PDF
      return {
        success: true,
        method: 'react_pdf',
        message: `Opening ${documentName} in React-PDF viewer`,
        url: pdfUrl
      };
      
    } catch (error) {
      console.error('PDFService: Error in React-PDF fallback:', error);
      return {
        success: false,
        method: 'fallback',
        message: `Failed to open ${documentName}. Please try again.`
      };
    }
  }

  /**
   * Get comprehensive PDF service diagnostics
   */
  async getDiagnostics(): Promise<{
    timestamp: string;
    platform: any;
    networkStatus: boolean;
    offlineStorage: any;
    cachedPDFs: any[];
    errors: string[];
  }> {
    console.log(`🔍 PDFService: Getting comprehensive diagnostics`);
    
    const diagnostics = {
      timestamp: new Date().toISOString(),
      platform: null as any,
      networkStatus: false,
      offlineStorage: null as any,
      cachedPDFs: [] as any[],
      errors: [] as string[]
    };

    try {
      // Platform info
      diagnostics.platform = await Device.getInfo();
    } catch (error) {
      diagnostics.errors.push(`Platform detection failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    try {
      // Network status
      diagnostics.networkStatus = navigator.onLine;
    } catch (error) {
      diagnostics.errors.push(`Network status check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    try {
      // Offline storage status
      const allAssets = await this.offlineStorage.getAllAssets();
      const pdfAssets = allAssets.filter(asset => asset.type === 'pdf');
      diagnostics.cachedPDFs = pdfAssets.map(asset => ({
        id: asset.id,
        name: asset.metadata?.name || 'Unknown',
        size: `${(asset.size / 1024).toFixed(2)} KB`,
        status: asset.status,
        timestamp: new Date(asset.timestamp).toISOString()
      }));
    } catch (error) {
      diagnostics.errors.push(`Offline storage check failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    console.log(`📊 PDFService Diagnostics:`, diagnostics);
    return diagnostics;
  }
} 