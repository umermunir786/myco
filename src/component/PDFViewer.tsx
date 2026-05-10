import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/esm/Page/AnnotationLayer.css';
import 'react-pdf/dist/esm/Page/TextLayer.css';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'react-toastify';
import { X, ZoomIn, ZoomOut, RotateCw, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { PDFService } from '../ulits/pdfService';
import { OfflineStorageService } from '../ulits/offlineStorage';

// Set worker path to locally bundled worker (works in Capacitor WebView)
pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.js', import.meta.url).toString();

interface PDFViewerProps {
  pdfUrl: string;
  documentName: string;
  onClose: () => void;
  isOpen: boolean;
}

interface PDFViewerState {
  numPages: number;
  pageNumber: number;
  loading: boolean;
  error: string | null;
  scale: number;
  rotation: number;
  pdfData: string | null;
  isOffline: boolean;
  isFullscreen: boolean;
  showControls: boolean;
  isDragging: boolean;
  dragStart: { x: number; y: number } | null;
  contentOffset: { x: number; y: number };
  dragDistance: number;
}

const PDFViewer: React.FC<PDFViewerProps> = ({ 
  pdfUrl, 
  documentName, 
  onClose, 
  isOpen 
}) => {
  const [state, setState] = useState<PDFViewerState>({
    numPages: 0,
    pageNumber: 1,
    loading: true,
    error: null,
    scale: 1,
    rotation: 0,
    pdfData: null,
    isOffline: false,
    isFullscreen: false,
    showControls: true,
    isDragging: false,
    dragStart: null,
    contentOffset: { x: 0, y: 0 },
    dragDistance: 0
  });

  const pdfService = PDFService.getInstance();
  const offlineStorage = OfflineStorageService.getInstance();
  const documentRef = useRef<any>(null);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Zoom levels optimized for mobile
  const zoomLevels = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

  // Load PDF data
  const loadPDFData = useCallback(async () => {
    try {
      setState(prev => ({ ...prev, loading: true, error: null }));

      // Check if we're offline
      const isOffline = !navigator.onLine;
      setState(prev => ({ ...prev, isOffline }));

      // Check if PDF is cached as a data URL
      const assetId = offlineStorage.generateAssetId(pdfUrl);
      const asset = await offlineStorage.getAsset(assetId);

      let pdfData: string | null = null;

      if (asset && asset.status === 'completed') {
        console.log('📄 PDFViewer: Using cached PDF');
        try {
          const assetUrl = await offlineStorage.getAssetUrl(assetId);
          if (assetUrl && assetUrl.startsWith('data:')) {
            pdfData = assetUrl;
          }
        } catch (error) {
          console.error('Error reading cached PDF:', error);
        }
      }

      // If no cached data URL and we're online, fetch the PDF bytes directly
      if (!pdfData && !isOffline) {
        console.log('📄 PDFViewer: Fetching PDF bytes via CapacitorHttp to bypass CORS...');
        try {
          // Dynamically import to tree-shake on web
          const { Capacitor, CapacitorHttp } = await import('@capacitor/core');

          if (Capacitor.isNativePlatform()) {
            // Native: use CapacitorHttp which is not subject to WebView CORS
            const response = await CapacitorHttp.get({
              url: pdfUrl,
              responseType: 'blob',
              headers: { 'Accept': 'application/pdf,*/*' },
            });

            if (response.status >= 200 && response.status < 300 && response.data) {
              // CapacitorHttp blob response.data may be:
              //   (a) raw base64 string, or
              //   (b) already a full data URI: "data:application/pdf;base64,XXXX"
              // Strip prefix if present so we never double-prefix.
              const raw: string = typeof response.data === 'string'
                ? response.data
                : btoa(String.fromCharCode(...new Uint8Array(response.data)));
              const base64 = raw.includes(',') ? raw.split(',').slice(1).join(',') : raw;
              pdfData = `data:application/pdf;base64,${base64}`;
              console.log('✅ PDFViewer: PDF fetched via CapacitorHttp, base64 length:', base64.length);
            } else {
              throw new Error(`HTTP ${response.status}`);
            }
          } else {
            // Web: fetch normally (Vite dev server or same-origin deployment)
            const res = await fetch(pdfUrl, { headers: { 'Accept': 'application/pdf,*/*' } });
            if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
            const blob = await res.blob();
            const base64 = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve((reader.result as string).split(',')[1]);
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
            pdfData = `data:application/pdf;base64,${base64}`;
          }

          // Cache in the background using offlineStorage (now uses CapacitorHttp on native)
          offlineStorage.storeAsset(pdfUrl, 'pdf', { type: 'pdf', name: documentName }).catch(() => {});

        } catch (fetchErr) {
          console.error('PDFViewer: Direct fetch failed:', fetchErr);
        }
      }

      if (!pdfData) {
        if (isOffline) {
          throw new Error('PDF is not available offline. Please connect to the internet to download it first.');
        } else {
          throw new Error('Could not load PDF. Please check your connection and try again.');
        }
      }

      setState(prev => ({ ...prev, pdfData, loading: false }));

    } catch (error) {
      console.error('PDFViewer: Error loading PDF:', error);
      setState(prev => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      }));
      toast.error(error instanceof Error ? error.message : 'Failed to load PDF');
    }
  }, [pdfUrl, documentName, pdfService, offlineStorage]);

  // Load PDF when component mounts or URL changes
  useEffect(() => {
    if (isOpen && pdfUrl) {
      loadPDFData();
    }
  }, [isOpen, pdfUrl, loadPDFData]);

  // Auto-hide controls after 3 seconds
  useEffect(() => {
    if (state.showControls && !state.loading && !state.error) {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
      controlsTimeoutRef.current = setTimeout(() => {
        setState(prev => ({ ...prev, showControls: false }));
      }, 3000);
    }

    return () => {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
    };
  }, [state.showControls, state.loading, state.error]);

  // Touch and drag handling
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    // Don't prevent default or stop propagation for touch events
    // This allows click events to work on controls
    
    setState(prev => ({ ...prev, showControls: true }));
    
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      setState(prev => ({
        ...prev,
        isDragging: false, // Start as false, will be set to true after threshold
        dragStart: { x: touch.clientX, y: touch.clientY },
        dragDistance: 0
      }));
    }
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (state.dragStart && e.touches.length === 1) {
      const touch = e.touches[0];
      const deltaX = touch.clientX - state.dragStart.x;
      const deltaY = touch.clientY - state.dragStart.y;
      const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
      
      // Only start dragging after a minimum distance threshold (10px)
      if (distance > 10) {
        if (!state.isDragging) {
          setState(prev => ({ ...prev, isDragging: true }));
        }
        
        e.preventDefault();
        e.stopPropagation();
        
        setState(prev => ({
          ...prev,
          contentOffset: {
            x: prev.contentOffset.x + deltaX,
            y: prev.contentOffset.y + deltaY
          },
          dragStart: { x: touch.clientX, y: touch.clientY },
          dragDistance: distance
        }));
      }
    }
  }, [state.isDragging, state.dragStart, state.contentOffset]);

  const handleTouchEnd = useCallback(() => {
    // Don't prevent default or stop propagation for touch end
    // This allows click events to work on controls
    
    setState(prev => ({
      ...prev,
      isDragging: false,
      dragStart: null
    }));
  }, []);

  // Mouse drag handling for desktop
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    // Don't prevent default or stop propagation for mouse down
    // This allows click events to work on controls
    
    setState(prev => ({ ...prev, showControls: true }));
    
    setState(prev => ({
      ...prev,
      isDragging: false, // Start as false, will be set to true after threshold
      dragStart: { x: e.clientX, y: e.clientY },
      dragDistance: 0
    }));
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (state.dragStart) {
      const deltaX = e.clientX - state.dragStart.x;
      const deltaY = e.clientY - state.dragStart.y;
      const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
      
      // Only start dragging after a minimum distance threshold (10px)
      if (distance > 10) {
        if (!state.isDragging) {
          setState(prev => ({ ...prev, isDragging: true }));
        }
        
        e.preventDefault();
        e.stopPropagation();
        
        setState(prev => ({
          ...prev,
          contentOffset: {
            x: prev.contentOffset.x + deltaX,
            y: prev.contentOffset.y + deltaY
          },
          dragStart: { x: e.clientX, y: e.clientY },
          dragDistance: distance
        }));
      }
    }
  }, [state.isDragging, state.dragStart, state.contentOffset]);

  const handleMouseUp = useCallback(() => {
    // Don't prevent default or stop propagation for mouse up
    // This allows click events to work on controls
    
    setState(prev => ({
      ...prev,
      isDragging: false,
      dragStart: null
    }));
  }, []);

  // Handle document load success
  const onDocumentLoadSuccess = useCallback(({ numPages }: { numPages: number }) => {
    setState(prev => ({ 
      ...prev, 
      numPages, 
      loading: false,
      pageNumber: 1 
    }));
    console.log(`📄 PDF loaded successfully: ${numPages} pages`);
  }, []);

  // Handle document load error
  const onDocumentLoadError = useCallback((error: Error) => {
    console.error('PDFViewer: Document load error:', error);
    setState(prev => ({ 
      ...prev, 
      loading: false, 
      error: error.message 
    }));
    toast.error(`Failed to load PDF: ${error.message}`);
  }, []);

  // Handle page load success
  const onPageLoadSuccess = useCallback(({ pageNumber }: { pageNumber: number }) => {
    console.log(`📄 Page ${pageNumber} loaded successfully`);
  }, []);

  // Navigation functions
  const goToPreviousPage = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    setState(prev => ({
      ...prev,
      pageNumber: Math.max(1, prev.pageNumber - 1),
      contentOffset: { x: 0, y: 0 } // Reset position when changing pages
    }));
  }, []);

  const goToNextPage = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    setState(prev => ({
      ...prev,
      pageNumber: Math.min(prev.numPages, prev.pageNumber + 1),
      contentOffset: { x: 0, y: 0 } // Reset position when changing pages
    }));
  }, []);

  // Zoom functions
  const zoomIn = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    setState(prev => ({
      ...prev,
      scale: Math.min(3, prev.scale + 0.25),
      contentOffset: { x: 0, y: 0 } // Reset position when zooming
    }));
  }, []);

  const zoomOut = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    setState(prev => ({
      ...prev,
      scale: Math.max(0.5, prev.scale - 0.25),
      contentOffset: { x: 0, y: 0 } // Reset position when zooming
    }));
  }, []);

  const setZoom = useCallback((zoom: number, e?: React.ChangeEvent<HTMLSelectElement>) => {
    e?.stopPropagation();
    setState(prev => ({ 
      ...prev, 
      scale: zoom,
      contentOffset: { x: 0, y: 0 } // Reset position when zooming
    }));
  }, []);

  // Rotation function
  const rotate = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    setState(prev => ({
      ...prev,
      rotation: (prev.rotation + 90) % 360,
      contentOffset: { x: 0, y: 0 } // Reset position when rotating
    }));
  }, []);

  // Fullscreen functionality removed

  // Download function
  const handleDownload = useCallback(async () => {
    try {
      if (state.pdfData) {
        const link = document.createElement('a');
        link.href = state.pdfData;
        link.download = `${documentName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success('PDF download started');
      } else {
        // Fallback to original URL
        const link = document.createElement('a');
        link.href = pdfUrl;
        link.download = `${documentName.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
        link.target = '_blank';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success('PDF download started');
      }
    } catch (error) {
      console.error('Download error:', error);
      toast.error('Failed to download PDF');
    }
  }, [state.pdfData, documentName, pdfUrl]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isOpen) return;

      switch (event.key) {
        case 'Escape':
          onClose();
          break;
        case 'ArrowLeft':
          event.preventDefault();
          goToPreviousPage();
          break;
        case 'ArrowRight':
          event.preventDefault();
          goToNextPage();
          break;
        case '+':
        case '=':
          event.preventDefault();
          zoomIn();
          break;
        case '-':
          event.preventDefault();
          zoomOut();
          break;
        case 'r':
          event.preventDefault();
          rotate();
          break;
        case 'f':
          // Fullscreen functionality removed
          break;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, goToPreviousPage, goToNextPage, zoomIn, zoomOut, rotate]);

  // Close handler
  const handleClose = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    console.log('🔴 Close button clicked');
    onClose();
  }, [onClose]);

  // Retry loading
  const handleRetry = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    loadPDFData();
  }, [loadPDFData]);

  // Reset position functionality removed

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className={`fixed inset-0 bg-black ${state.isFullscreen ? 'z-[9999]' : 'z-50'}`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        style={{ cursor: state.isDragging ? 'grabbing' : 'grab' }}
      >
        {/* Permanent close button - always visible */}
        <button
          onClick={(e) => handleClose(e)}
          className="fixed top-6 right-6 z-50 p-3 bg-black bg-opacity-90 hover:bg-opacity-100 text-white rounded-full transition-all duration-200 shadow-xl border-2 border-white"
          title="Close PDF Viewer"
          style={{ 
            top: 'calc(env(safe-area-inset-top, 24px) + 20px)',
            right: 'env(safe-area-inset-right, 24px)'
          }}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Reset position button removed */}

        {/* Mobile-optimized header */}
        <AnimatePresence>
          {state.showControls && (
            <motion.div
              initial={{ y: -100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -100, opacity: 0 }}
              className="absolute top-0 left-0 right-0 bg-black bg-opacity-90 backdrop-blur-sm z-20"
            >
              <div className="flex items-center justify-between p-4" style={{ paddingTop: 'calc(env(safe-area-inset-top, 24px) + 64px)' }}>
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <h2 className="text-lg font-semibold text-white truncate">
                    {documentName}
                  </h2>
                  {state.isOffline && (
                    <span className="px-2 py-1 text-xs bg-yellow-500 text-black rounded-full flex-shrink-0">
                      Offline
                    </span>
                  )}
                </div>
                
                <div className="flex items-center gap-2">
                  {/* Fullscreen button removed */}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Mobile-optimized content */}
        <div className="w-full h-full flex flex-col overflow-hidden">
          {state.loading && (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <div className="animate-spin rounded-full h-16 w-16 border-4 border-blue-500 border-t-transparent mx-auto mb-4"></div>
                <p className="text-white text-lg">Loading PDF...</p>
              </div>
            </div>
          )}

          {state.error && (
            <div className="flex-1 flex flex-col items-center justify-center p-8">
              <div className="text-center mb-6">
                <div className="text-red-400 text-6xl mb-4">⚠️</div>
                <p className="text-white text-lg font-medium mb-2">Error loading PDF</p>
                <p className="text-gray-300 text-sm">{state.error}</p>
              </div>
              <button
                onClick={(e) => handleRetry(e)}
                className="px-6 py-3 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors font-medium"
              >
                Retry
              </button>
            </div>
          )}

          {!state.loading && !state.error && state.pdfData && (
            <div 
              ref={contentRef}
              className="flex-1 overflow-hidden relative"
              style={{
                transform: `translate(${state.contentOffset.x}px, ${state.contentOffset.y}px)`,
                transition: state.isDragging ? 'none' : 'transform 0.1s ease-out'
              }}
            >
              <div className="w-full h-full flex justify-center items-center p-4">
                <Document
                  ref={documentRef}
                  file={state.pdfData}
                  onLoadSuccess={onDocumentLoadSuccess}
                  onLoadError={onDocumentLoadError}
                  loading={
                    <div className="flex items-center justify-center">
                      <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent"></div>
                    </div>
                  }
                  error={
                    <div className="text-red-400 text-center p-4">
                      Error loading PDF document
                    </div>
                  }
                >
                  <Page
                    pageNumber={state.pageNumber}
                    scale={state.scale}
                    rotate={state.rotation}
                    onLoadSuccess={() => onPageLoadSuccess({ pageNumber: state.pageNumber })}
                    renderTextLayer={true}
                    renderAnnotationLayer={true}
                    className="shadow-2xl select-none"
                    width={state.isFullscreen ? window.innerWidth - 40 : Math.min(window.innerWidth - 40, 800)}
                  />
                </Document>
              </div>
            </div>
          )}

          {/* Mobile-optimized bottom controls */}
          <AnimatePresence>
            {state.showControls && !state.loading && !state.error && (
              <motion.div
                initial={{ y: 100, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 100, opacity: 0 }}
                className="absolute bottom-0 left-0 right-0 bg-black bg-opacity-90 backdrop-blur-sm z-20"
              >
                {/* Zoom controls */}
                <div className="flex items-center justify-center gap-2 p-3 border-b border-gray-700">
                  <button
                    onClick={(e) => zoomOut(e)}
                    disabled={state.scale <= 0.5}
                    className="p-2 bg-gray-800 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-700 transition-colors"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-5 h-5" />
                  </button>
                  
                  <select
                    value={state.scale}
                    onChange={(e) => setZoom(parseFloat(e.target.value), e)}
                    className="px-3 py-2 bg-gray-800 text-white rounded-lg border border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {zoomLevels.map(level => (
                      <option key={level} value={level}>
                        {Math.round(level * 100)}%
                      </option>
                    ))}
                  </select>
                  
                  <button
                    onClick={(e) => zoomIn(e)}
                    disabled={state.scale >= 3}
                    className="p-2 bg-gray-800 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-700 transition-colors"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-5 h-5" />
                  </button>

                  <button
                    onClick={(e) => rotate(e)}
                    className="p-2 bg-gray-800 text-white rounded-lg hover:bg-gray-700 transition-colors"
                    title="Rotate"
                  >
                    <RotateCw className="w-5 h-5" />
                  </button>

                  <button
                    onClick={handleDownload}
                    className="p-2 bg-gray-800 text-white rounded-lg hover:bg-gray-700 transition-colors"
                    title="Download"
                  >
                    <Download className="w-5 h-5" />
                  </button>
                </div>

                {/* Page navigation */}
                {state.numPages > 1 && (
                  <div className="flex items-center justify-between p-4">
                    <button
                      onClick={(e) => goToPreviousPage(e)}
                      disabled={state.pageNumber <= 1}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5" />
                      <span className="hidden sm:inline">Previous</span>
                    </button>

                    <div className="flex items-center gap-3">
                      <span className="text-white text-sm font-medium">
                        {state.pageNumber} / {state.numPages}
                      </span>
                      
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={state.numPages}
                          value={state.pageNumber}
                          onChange={(e) => {
                            e.stopPropagation();
                            const page = parseInt(e.target.value);
                            if (page >= 1 && page <= state.numPages) {
                              setState(prev => ({ ...prev, pageNumber: page, contentOffset: { x: 0, y: 0 } }));
                            }
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="w-16 px-2 py-1 text-sm bg-gray-800 text-white border border-gray-600 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>

                    <button
                      onClick={(e) => goToNextPage(e)}
                      disabled={state.pageNumber >= state.numPages}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <span className="hidden sm:inline">Next</span>
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};

export default PDFViewer;
