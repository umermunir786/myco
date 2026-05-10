// Service Worker for Myco Product App
const CACHE_NAME = "myco-product-cache-v1";
const IMAGE_CACHE_NAME = "myco-image-cache-v1";

// Files to cache immediately
const STATIC_CACHE_FILES = [
  '/',
  '/index.html',
  '/static/js/bundle.js',
  '/static/css/main.css',
  '/placeholder.svg',
  '/product.png',
  '/dummy-1.png',
  '/dummy-2.png',
  '/dummy-3.png',
  '/dummy-4.png',
  '/dummy-5.png',
  '/dummy-6.png',
  '/dummy-7.png',
  '/dummy.png'
];

// PDF.js worker script URLs to cache
const PDF_WORKER_URLS = [
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js.map'
];

self.addEventListener("install", (event) => {
  console.log("✅ Service Worker installing...");
  
  event.waitUntil(
    Promise.all([
      // Cache static files
      caches.open(CACHE_NAME).then((cache) => {
        console.log("📦 Caching static files...");
        return cache.addAll(STATIC_CACHE_FILES);
      }),
      // Create image cache
      caches.open(IMAGE_CACHE_NAME).then((cache) => {
        console.log("🖼️ Image cache created");
        return cache;
      }),
      // Cache PDF.js worker scripts
      caches.open(CACHE_NAME).then((cache) => {
        console.log("📄 Caching PDF.js worker scripts...");
        return Promise.all(
          PDF_WORKER_URLS.map(url => 
            cache.add(url).catch(error => {
              console.warn(`⚠️ Failed to cache PDF worker script: ${url}`, error);
            })
          )
        );
      })
    ]).then(() => {
      console.log("✅ Service Worker installed successfully");
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", (event) => {
  console.log("✅ Service Worker activating...");
  
  event.waitUntil(
    Promise.all([
      // Clean up old caches
      caches.keys().then((cacheNames) => {
        return Promise.all(
          cacheNames.map((cacheName) => {
            if (cacheName !== CACHE_NAME && cacheName !== IMAGE_CACHE_NAME) {
              console.log("🗑️ Deleting old cache:", cacheName);
              return caches.delete(cacheName);
            }
          })
        );
      }),
      // Take control of all clients
      self.clients.claim()
    ]).then(() => {
      console.log("✅ Service Worker activated successfully");
    })
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Handle image requests
  if (request.method === "GET" && isImageRequest(request)) {
    event.respondWith(handleImageRequest(request));
    return;
  }

  // Handle API requests
  if (request.method === "GET" && isApiRequest(request)) {
    event.respondWith(handleApiRequest(request));
    return;
  }

  // Handle static file requests
  if (request.method === "GET" && isStaticRequest(request)) {
    event.respondWith(handleStaticRequest(request));
    return;
  }

  // Default: try network first, fallback to cache
  event.respondWith(
    fetch(request)
      .then((response) => {
        // Cache successful responses for static resources
        if (response.status === 200 && isCacheableRequest(request)) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseClone);
          });
        }
        return response;
      })
      .catch(() => {
        // Fallback to cache
        return caches.match(request);
      })
  );
});

// Helper functions
function isImageRequest(request) {
  const url = request.url.toLowerCase();
  return (
    url.includes('s3.amazonaws.com') ||
    url.includes('mycoproducts3112025.s3.amazonaws.com') ||
    url.includes('.jpg') ||
    url.includes('.jpeg') ||
    url.includes('.png') ||
    url.includes('.gif') ||
    url.includes('.webp') ||
    url.includes('.svg')
  );
}

function isApiRequest(request) {
  const url = request.url.toLowerCase();
  return url.includes('api-dev.myco-medical.com') || url.includes('/api/');
}

function isStaticRequest(request) {
  const url = request.url.toLowerCase();
  return (
    url.includes('/static/') ||
    url.includes('/assets/') ||
    url.includes('.js') ||
    url.includes('.css') ||
    url.includes('.html')
  );
}

function isCacheableRequest(request) {
  const url = request.url.toLowerCase();
  return (
    url.includes('/static/') ||
    url.includes('/assets/') ||
    url.includes('.js') ||
    url.includes('.css') ||
    url.includes('.html') ||
    url.includes('/placeholder.svg') ||
    url.includes('/product.png')
  );
}

async function handleImageRequest(request) {
  try {
    // Try cache first for images
    const imageCache = await caches.open(IMAGE_CACHE_NAME);
    const cachedResponse = await imageCache.match(request);
    
    if (cachedResponse) {
      console.log("🖼️ Serving cached image:", request.url);
      return cachedResponse;
    }

    // Try network
    const networkResponse = await fetch(request);
    
    if (networkResponse.ok) {
      // Cache the image for future use
      const responseClone = networkResponse.clone();
      imageCache.put(request, responseClone);
      console.log("🖼️ Cached new image:", request.url);
      return networkResponse;
    }

    // Fallback to placeholder
    console.log("⚠️ Image not found, serving placeholder:", request.url);
    return imageCache.match('/placeholder.svg') || new Response('Image not available', { status: 404 });
    
  } catch (error) {
    console.error("❌ Image fetch error:", error);
    
    // Return placeholder on error
    const imageCache = await caches.open(IMAGE_CACHE_NAME);
    return imageCache.match('/placeholder.svg') || new Response('Image not available', { status: 404 });
  }
}

async function handleApiRequest(request) {
  try {
    // Try network first for API requests
    const response = await fetch(request);
    
    if (response.ok) {
      // Cache successful API responses
      const responseClone = response.clone();
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, responseClone);
      return response;
    }
    
    // Try cache if network fails
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      console.log("📡 Serving cached API response:", request.url);
      return cachedResponse;
    }
    
    return response;
  } catch (error) {
    console.error("❌ API fetch error:", error);
    
    // Return cached response if available
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      console.log("📡 Serving cached API response (offline):", request.url);
      return cachedResponse;
    }
    
    // Return error response
    return new Response(JSON.stringify({ error: 'Network error' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

async function handleStaticRequest(request) {
  try {
    // Try cache first for static files
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }

    // Try network
    const response = await fetch(request);
    if (response.ok) {
      // Cache the response
      const responseClone = response.clone();
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, responseClone);
      return response;
    }

    return response;
  } catch (error) {
    console.error("❌ Static file fetch error:", error);
    return new Response('File not available', { status: 404 });
  }
}

// Background sync for offline functionality
self.addEventListener("sync", (event) => {
  if (event.tag === "background-sync") {
    console.log("🔄 Background sync triggered");
    event.waitUntil(performBackgroundSync());
  }
});

async function performBackgroundSync() {
  try {
    // Perform any background sync operations here
    console.log("✅ Background sync completed");
  } catch (error) {
    console.error("❌ Background sync failed:", error);
  }
}

// Push notification handling
self.addEventListener("push", (event) => {
  if (event.data) {
    const data = event.data.json();
    const options = {
      body: data.body,
      icon: '/Logo.png',
      badge: '/Logo.png',
      vibrate: [100, 50, 100],
      data: {
        dateOfArrival: Date.now(),
        primaryKey: 1
      }
    };

    event.waitUntil(
      self.registration.showNotification(data.title, options)
    );
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  
  event.waitUntil(
    clients.openWindow('/')
  );
});
