// CORS Proxy solution for mobile apps
import { Capacitor } from '@capacitor/core';

interface ProxyResponse<T = any> {
  data: T;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  config: any;
}

export class CorsProxy {
  /**
   * Make HTTP request bypassing CORS for native apps
   */
  static async request<T = any>(
    method: 'GET' | 'POST',
    url: string,
    data?: any,
    config?: any
  ): Promise<ProxyResponse<T>> {
    
    if (Capacitor.isNativePlatform()) {
      // For native platforms, try to use a CORS proxy or direct request
      return this.nativeRequest(method, url, data, config);
    } else {
      // For web, use regular fetch
      return this.webRequest(method, url, data, config);
    }
  }

  private static async nativeRequest<T = any>(
    method: 'GET' | 'POST',
    url: string,
    data?: any,
    config?: any
  ): Promise<ProxyResponse<T>> {
    try {
      console.log(`🔄 Making native ${method} request to:`, url);
      
      // Try direct request first (some APIs work without CORS on native)
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), config?.timeout || 15000);

      const requestOptions: RequestInit = {
        method,
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'MycoApp/1.0 (Mobile)',
          // Don't set Origin header - let the native platform handle it
          ...config?.headers,
        },
        signal: controller.signal,
      };

      if (method === 'POST' && data) {
        requestOptions.body = JSON.stringify(data);
      }

      const response = await fetch(url, requestOptions);
      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const responseData = await response.json();
      
      return {
        data: responseData,
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers.entries()),
        config,
      };
    } catch (error: any) {
      console.error(`❌ Native ${method} request failed:`, error.message);
      
      // If direct request fails, try with CORS proxy
      if (error.message.includes('CORS') || 
          error.message.includes('Failed to fetch') || 
          error.message.includes('Load failed') ||
          error.message.includes('NetworkError') ||
          error.message.includes('TypeError') ||
          error.name === 'TypeError' ||
          error.name === 'NetworkError') {
        console.log('🔄 Direct request failed, trying with CORS proxy...');
        return this.proxyRequest(method, url, data, config);
      }
      
      throw error;
    }
  }

  private static async proxyRequest<T = any>(
    method: 'GET' | 'POST',
    url: string,
    data?: any,
    config?: any
  ): Promise<ProxyResponse<T>> {
    // Try multiple CORS proxy services for better reliability
    const proxyServices = [
      'https://thingproxy.freeboard.io/fetch/',
      'https://api.allorigins.win/raw?url=',
      'https://cors-anywhere.herokuapp.com/'
    ];
    
    for (const proxyBase of proxyServices) {
      try {
        const proxyUrl = `${proxyBase}${encodeURIComponent(url)}`;
        console.log(`🔄 Trying CORS proxy: ${proxyBase}`);
        
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), config?.timeout || 20000);

        const requestOptions: RequestInit = {
          method: method === 'GET' ? 'GET' : 'POST',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': 'MycoApp/1.0 (Mobile)',
            ...config?.headers,
          },
          signal: controller.signal,
        };

        // For POST requests, try to send data in body if proxy supports it
        if (method === 'POST' && data) {
          try {
            // First try with POST body
            requestOptions.method = 'POST';
            requestOptions.body = JSON.stringify(data);
            
            const response = await fetch(proxyUrl, requestOptions);
            clearTimeout(timeoutId);
            
            if (response.ok) {
              const responseData = await response.json();
              console.log(`✅ CORS proxy POST successful with: ${proxyBase}`);
              return {
                data: responseData,
                status: response.status,
                statusText: response.statusText,
                headers: Object.fromEntries(response.headers.entries()),
                config,
              };
            }
          } catch (postError) {
            console.log(`⚠️ POST with body failed for ${proxyBase}, trying URL encoding...`);
          }
          
          // Fallback: encode data in URL for proxies that don't support POST body
          try {
            const postData = encodeURIComponent(JSON.stringify(data));
            const postUrl = `${proxyBase}${encodeURIComponent(url)}&method=POST&data=${postData}`;
            requestOptions.method = 'GET';
            delete requestOptions.body;
            
            const response = await fetch(postUrl, requestOptions);
            clearTimeout(timeoutId);
            
            if (response.ok) {
              const responseData = await response.json();
              console.log(`✅ CORS proxy POST successful (URL encoded) with: ${proxyBase}`);
              return {
                data: responseData,
                status: response.status,
                statusText: response.statusText,
                headers: Object.fromEntries(response.headers.entries()),
                config,
              };
            }
          } catch (urlError) {
            console.log(`⚠️ URL encoded POST failed for ${proxyBase}`);
          }
        } else {
          // GET request through proxy
          const response = await fetch(proxyUrl, requestOptions);
          clearTimeout(timeoutId);
          
          if (response.ok) {
            const responseData = await response.json();
            console.log(`✅ CORS proxy GET successful with: ${proxyBase}`);
            return {
              data: responseData,
              status: response.status,
              statusText: response.statusText,
              headers: Object.fromEntries(response.headers.entries()),
              config,
            };
          }
        }
      } catch (error: any) {
        console.log(`❌ CORS proxy ${proxyBase} failed:`, error.message);
        // Continue to next proxy service
      }
    }
    
    // If all proxy services fail
    throw new Error('All CORS proxy services failed');
  }

  private static async webRequest<T = any>(
    method: 'GET' | 'POST',
    url: string,
    data?: any,
    config?: any
  ): Promise<ProxyResponse<T>> {
    // For web, use regular fetch (CORS should work)
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), config?.timeout || 15000);

    const requestOptions: RequestInit = {
      method,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        ...config?.headers,
      },
      mode: 'cors',
      credentials: 'omit',
      signal: controller.signal,
    };

    if (method === 'POST' && data) {
      requestOptions.body = JSON.stringify(data);
    }

    const response = await fetch(url, requestOptions);
    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const responseData = await response.json();
    
    return {
      data: responseData,
      status: response.status,
      statusText: response.statusText,
      headers: Object.fromEntries(response.headers.entries()),
      config,
    };
  }

  static async get<T = any>(url: string, config?: any): Promise<ProxyResponse<T>> {
    return this.request<T>('GET', url, undefined, config);
  }

  static async post<T = any>(url: string, data?: any, config?: any): Promise<ProxyResponse<T>> {
    return this.request<T>('POST', url, data, config);
  }
}