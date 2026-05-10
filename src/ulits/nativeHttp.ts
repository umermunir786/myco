// Native HTTP implementation for better iOS compatibility
import { Capacitor } from '@capacitor/core';
import axios from 'axios';

interface HttpResponse<T = any> {
  data: T;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  config: any;
}

interface HttpError {
  message: string;
  status?: number;
  statusText?: string;
  url?: string;
  details?: any;
}

export class NativeHttp {
  private static requestId = 0;

  /**
   * Enhanced logging for debugging network issues
   */
  private static log(_message: string, _data?: any) {
    // console.log(`[${timestamp}] [${platform}] ${message}`, data || '');
  }

  /**
   * Enhanced error logging
   */
  private static logError(message: string, error: any) {
    const timestamp = new Date().toISOString();
    const platform = Capacitor.isNativePlatform() ? 'NATIVE' : 'WEB';
    console.error(`[${timestamp}] [${platform}] ❌ ${message}`, error);
  }

  /**
   * Make HTTP GET request with native support and enhanced error handling
   */
  static async get<T = any>(url: string, config?: any): Promise<HttpResponse<T>> {
    const requestId = ++this.requestId;
    this.log(`🚀 [${requestId}] Starting GET request to: ${url}`);

    // For native platforms, we'll use a more compatible approach
    if (Capacitor.isNativePlatform()) {
      try {
        this.log(`📱 [${requestId}] Using native fetch for iOS/Android`);
        
        // Use fetch with proper configuration for iOS
        const controller = new AbortController();
        const timeout = config?.timeout || 30000; // Increased timeout for mobile
        const timeoutId = setTimeout(() => {
          this.log(`⏰ [${requestId}] Request timeout after ${timeout}ms`);
          controller.abort();
        }, timeout);

        this.log(`🔧 [${requestId}] Request configuration:`, {
          url,
          timeout,
          headers: config?.headers,
          platform: Capacitor.getPlatform()
        });

        // Try a simpler fetch configuration for iOS
        const fetchOptions: RequestInit = {
          method: 'GET',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            ...config?.headers,
          },
          mode: 'cors',
          credentials: 'omit',
          signal: controller.signal,
        };

        this.log(`🔧 [${requestId}] Fetch options:`, fetchOptions);
        const response = await fetch(url, fetchOptions);

        clearTimeout(timeoutId);

        this.log(`📊 [${requestId}] Response received:`, {
          status: response.status,
          statusText: response.statusText,
          headers: Object.fromEntries(response.headers.entries()),
          url: response.url
        });

        if (!response.ok) {
          const errorText = await response.text();
          const error: HttpError = {
            message: `HTTP ${response.status}: ${response.statusText}`,
            status: response.status,
            statusText: response.statusText,
            url: response.url,
            details: errorText
          };
          this.logError(`[${requestId}] HTTP error response`, error);
          throw error;
        }

        const data = await response.json();
        
        this.log(`✅ [${requestId}] Request successful, data size: ${JSON.stringify(data).length} chars`);
        
        return {
          data,
          status: response.status,
          statusText: response.statusText,
          headers: Object.fromEntries(response.headers.entries()),
          config,
        };
      } catch (error: any) {
        this.logError(`[${requestId}] Native HTTP GET failed`, {
          url,
          error: error.message,
          stack: error.stack,
          name: error.name,
          details: error
        });

        // Enhanced error information
        const enhancedError: HttpError = {
          message: error.message || 'Network request failed',
          url,
          details: {
            originalError: error,
            platform: Capacitor.getPlatform(),
            timestamp: new Date().toISOString()
          }
        };

        throw enhancedError;
      }
    } else {
      // Use axios for web
      this.log(`🌐 [${requestId}] Using axios for web platform`);
      try {
        const response = await axios.get(url, config);
        this.log(`✅ [${requestId}] Web request successful`);
        return {
          data: response.data,
          status: response.status,
          statusText: response.statusText,
          headers: response.headers as Record<string, string>,
          config: response.config,
        };
      } catch (error: any) {
        this.logError(`[${requestId}] Web HTTP GET failed`, error);
        throw error;
      }
    }
  }

  /**
   * Make HTTP POST request with native support and enhanced error handling
   */
  static async post<T = any>(url: string, data?: any, config?: any): Promise<HttpResponse<T>> {
    const requestId = ++this.requestId;
    this.log(`🚀 [${requestId}] Starting POST request to: ${url}`);

    if (Capacitor.isNativePlatform()) {
      try {
        this.log(`📱 [${requestId}] Using native fetch for iOS/Android`);
        
        const controller = new AbortController();
        const timeout = config?.timeout || 30000;
        const timeoutId = setTimeout(() => {
          this.log(`⏰ [${requestId}] Request timeout after ${timeout}ms`);
          controller.abort();
        }, timeout);

        this.log(`🔧 [${requestId}] Request configuration:`, {
          url,
          dataSize: data ? JSON.stringify(data).length : 0,
          timeout,
          headers: config?.headers
        });

        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Accept': 'application/json, text/plain, */*',
            'Content-Type': 'application/json',
            'Cache-Control': 'no-cache',
            'User-Agent': 'MycoApp/1.0 (Mobile)',
            'Origin': 'https://myco-medical.com',
            'Referer': 'https://myco-medical.com/',
            'X-Requested-With': 'XMLHttpRequest',
            ...config?.headers,
          },
          body: data ? JSON.stringify(data) : undefined,
          mode: 'cors',
          credentials: 'omit',
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        this.log(`📊 [${requestId}] Response received:`, {
          status: response.status,
          statusText: response.statusText,
          url: response.url
        });

        if (!response.ok) {
          const errorText = await response.text();
          const error: HttpError = {
            message: `HTTP ${response.status}: ${response.statusText}`,
            status: response.status,
            statusText: response.statusText,
            url: response.url,
            details: errorText
          };
          this.logError(`[${requestId}] HTTP error response`, error);
          throw error;
        }

        const responseData = await response.json();
        
        this.log(`✅ [${requestId}] Request successful, response size: ${JSON.stringify(responseData).length} chars`);
        
        return {
          data: responseData,
          status: response.status,
          statusText: response.statusText,
          headers: Object.fromEntries(response.headers.entries()),
          config,
        };
      } catch (error: any) {
        this.logError(`[${requestId}] Native HTTP POST failed`, {
          url,
          error: error.message,
          stack: error.stack,
          name: error.name,
          details: error
        });

        const enhancedError: HttpError = {
          message: error.message || 'Network request failed',
          url,
          details: {
            originalError: error,
            platform: Capacitor.getPlatform(),
            timestamp: new Date().toISOString()
          }
        };

        throw enhancedError;
      }
    } else {
      // Use axios for web
      this.log(`🌐 [${requestId}] Using axios for web platform`);
      try {
        const response = await axios.post(url, data, config);
        this.log(`✅ [${requestId}] Web request successful`);
        return {
          data: response.data,
          status: response.status,
          statusText: response.statusText,
          headers: response.headers as Record<string, string>,
          config: response.config,
        };
      } catch (error: any) {
        this.logError(`[${requestId}] Web HTTP POST failed`, error);
        throw error;
      }
    }
  }

  /**
   * Test network connectivity
   */
  static async testConnectivity(): Promise<{ connected: boolean; details: any }> {
    const testUrl = 'https://httpbin.org/get';
    this.log('🔍 Testing network connectivity...');
    
    try {
      const response = await this.get(testUrl, { timeout: 10000 });
      this.log('✅ Network connectivity test successful');
      return {
        connected: true,
        details: {
          status: response.status,
          url: testUrl,
          timestamp: new Date().toISOString()
        }
      };
    } catch (error: any) {
      this.logError('❌ Network connectivity test failed', error);
      return {
        connected: false,
        details: {
          error: error.message,
          url: testUrl,
          timestamp: new Date().toISOString()
        }
      };
    }
  }

  /**
   * Test specific domain connectivity
   */
  static async testDomainConnectivity(domain: string): Promise<{ connected: boolean; details: any }> {
    this.log(`🔍 Testing domain connectivity: ${domain}`);
    
    try {
      const response = await this.get(`https://${domain}`, { timeout: 10000 });
      this.log(`✅ Domain connectivity test successful for ${domain}`);
      return {
        connected: true,
        details: {
          status: response.status,
          url: domain,
          timestamp: new Date().toISOString()
        }
      };
    } catch (error: any) {
      this.logError(`❌ Domain connectivity test failed for ${domain}`, error);
      return {
        connected: false,
        details: {
          error: error.message,
          url: domain,
          timestamp: new Date().toISOString()
        }
      };
    }
  }

  /**
   * Test DNS resolution for a domain
   */
  static async testDNSResolution(domain: string): Promise<{ resolved: boolean; details: any }> {
    this.log(`🔍 Testing DNS resolution for: ${domain}`);
    
    try {
      // Try to resolve the domain using a simple ping-like approach
      const testUrl = `https://${domain}/ping`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(testUrl, {
        method: 'HEAD',
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      
      this.log(`✅ DNS resolution successful for ${domain}`);
      return {
        resolved: true,
        details: {
          status: response.status,
          url: domain,
          timestamp: new Date().toISOString()
        }
      };
    } catch (error: any) {
      this.logError(`❌ DNS resolution failed for ${domain}`, error);
      return {
        resolved: false,
        details: {
          error: error.message,
          url: domain,
          timestamp: new Date().toISOString()
        }
      };
    }
  }

  /**
   * Alternative HTTP method using XMLHttpRequest for iOS
   */
  static async getWithXHR<T = any>(url: string, config?: any): Promise<HttpResponse<T>> {
    const requestId = ++this.requestId;
    this.log(`🚀 [${requestId}] Starting XHR GET request to: ${url}`);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const timeout = config?.timeout || 30000;

      xhr.timeout = timeout;
      xhr.open('GET', url, true);
      
      // Set headers
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.setRequestHeader('Content-Type', 'application/json');
      
      if (config?.headers) {
        Object.entries(config.headers).forEach(([key, value]) => {
          xhr.setRequestHeader(key, value as string);
        });
      }

      xhr.onload = function() {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const data = JSON.parse(xhr.responseText);
            resolve({
              data,
              status: xhr.status,
              statusText: xhr.statusText,
              headers: {}, // XHR doesn't provide easy access to response headers
              config,
            });
          } catch (error) {
            reject(new Error(`Failed to parse JSON response: ${error}`));
          }
        } else {
          reject(new Error(`HTTP ${xhr.status}: ${xhr.statusText}`));
        }
      };

      xhr.onerror = function() {
        reject(new Error('XHR request failed'));
      };

      xhr.ontimeout = function() {
        reject(new Error(`XHR request timed out after ${timeout}ms`));
      };

      xhr.send();
    });
  }
}