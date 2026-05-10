import React, { useState, useEffect } from 'react';
import { AdaptiveQualityManager, type QualitySettings, type QualityRecommendation } from '../ulits/adaptiveQualityManager';
import { OfflineStorageService } from '../ulits/offlineStorage';
import { ImageService } from '../ulits/imageService';
import { Settings, Download, HardDrive, RefreshCw, Info } from 'lucide-react';

interface ImageQualitySettingsProps {
  onClose?: () => void;
}

export const ImageQualitySettings: React.FC<ImageQualitySettingsProps> = ({ onClose }) => {
  const [settings, setSettings] = useState<QualitySettings>({
    defaultQuality: 'medium',
    adaptiveQuality: true,
    networkAware: true,
    storageOptimized: true
  });
  const [recommendations, setRecommendations] = useState<Record<string, QualityRecommendation>>({});
  const [storageStats, setStorageStats] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const qualityManager = AdaptiveQualityManager.getInstance();
  const offlineStorage = OfflineStorageService.getInstance();
  const imageService = ImageService.getInstance();

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setIsLoading(true);
      
      // Load current settings
      const currentSettings = qualityManager.getSettings();
      setSettings(currentSettings);

      // Load quality recommendations
      const stats = await qualityManager.getQualityStats();
      setRecommendations(stats.recommendations);

      // Load storage statistics
      const storageInfo = await offlineStorage.getStorageStats();
      setStorageStats(storageInfo);

    } catch (error) {
      console.error('Failed to load quality settings data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSettingChange = async (key: keyof QualitySettings, value: any) => {
    try {
      setIsSaving(true);
      const newSettings = { ...settings, [key]: value };
      setSettings(newSettings);
      await qualityManager.updateSettings(newSettings);
      
      // Reload recommendations after settings change
      const stats = await qualityManager.getQualityStats();
      setRecommendations(stats.recommendations);
    } catch (error) {
      console.error('Failed to update setting:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToDefaults = async () => {
    try {
      setIsSaving(true);
      await qualityManager.resetToDefaults();
      await loadData();
    } catch (error) {
      console.error('Failed to reset settings:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearCache = async () => {
    try {
      setIsSaving(true);
      await imageService.clearImageCache();
      await loadData();
    } catch (error) {
      console.error('Failed to clear cache:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const getQualityColor = (quality: 'low' | 'medium' | 'high') => {
    switch (quality) {
      case 'low':
        return 'text-red-500';
      case 'medium':
        return 'text-yellow-500';
      case 'high':
        return 'text-green-500';
      default:
        return 'text-gray-500';
    }
  };

  const getQualityIcon = (quality: 'low' | 'medium' | 'high') => {
    switch (quality) {
      case 'low':
        return '📱';
      case 'medium':
        return '💻';
      case 'high':
        return '🖥️';
      default:
        return '📱';
    }
  };

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
        <div className="bg-white rounded-lg p-6 max-w-md w-full mx-4">
          <div className="flex items-center justify-center">
            <RefreshCw className="w-6 h-6 animate-spin text-blue-500" />
            <span className="ml-2 text-gray-600">Loading settings...</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-6 max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center">
            <Settings className="w-6 h-6 text-blue-500 mr-2" />
            <h2 className="text-xl font-semibold text-gray-800">Image Quality Settings</h2>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600"
            >
              ✕
            </button>
          )}
        </div>

        {/* Quality Settings */}
        <div className="space-y-6">
          {/* Default Quality */}
          <div className="border rounded-lg p-4">
            <h3 className="text-lg font-medium text-gray-800 mb-3">Default Quality</h3>
            <div className="grid grid-cols-3 gap-3">
              {(['low', 'medium', 'high'] as const).map((quality) => (
                <button
                  key={quality}
                  onClick={() => handleSettingChange('defaultQuality', quality)}
                  className={`p-3 rounded-lg border-2 transition-all ${
                    settings.defaultQuality === quality
                      ? 'border-blue-500 bg-blue-50 text-blue-700'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <div className="text-2xl mb-1">{getQualityIcon(quality)}</div>
                  <div className="font-medium capitalize">{quality}</div>
                  <div className="text-xs text-gray-500">
                    {quality === 'low' && 'Fast loading'}
                    {quality === 'medium' && 'Balanced'}
                    {quality === 'high' && 'Best quality'}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Adaptive Features */}
          <div className="border rounded-lg p-4">
            <h3 className="text-lg font-medium text-gray-800 mb-3">Adaptive Features</h3>
            <div className="space-y-3">
              <label className="flex items-center">
                <input
                  type="checkbox"
                  checked={settings.adaptiveQuality}
                  onChange={(e) => handleSettingChange('adaptiveQuality', e.target.checked)}
                  className="mr-3"
                />
                <span className="text-gray-700">Enable adaptive quality</span>
              </label>
              <label className="flex items-center">
                <input
                  type="checkbox"
                  checked={settings.networkAware}
                  onChange={(e) => handleSettingChange('networkAware', e.target.checked)}
                  className="mr-3"
                />
                <span className="text-gray-700">Network-aware optimization</span>
              </label>
              <label className="flex items-center">
                <input
                  type="checkbox"
                  checked={settings.storageOptimized}
                  onChange={(e) => handleSettingChange('storageOptimized', e.target.checked)}
                  className="mr-3"
                />
                <span className="text-gray-700">Storage optimization</span>
              </label>
            </div>
          </div>

          {/* Quality Recommendations */}
          <div className="border rounded-lg p-4">
            <h3 className="text-lg font-medium text-gray-800 mb-3">Current Recommendations</h3>
            <div className="grid grid-cols-2 gap-3">
              {Object.entries(recommendations).map(([context, recommendation]) => (
                <div key={context} className="border rounded p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium capitalize">{context}</span>
                    <span className={`font-bold ${getQualityColor(recommendation.quality)}`}>
                      {getQualityIcon(recommendation.quality)} {recommendation.quality.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-xs text-gray-600 mb-1">{recommendation.reason}</div>
                  <div className="text-xs text-gray-500">
                    Confidence: {Math.round(recommendation.confidence * 100)}%
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Storage Statistics */}
          {storageStats && (
            <div className="border rounded-lg p-4">
              <h3 className="text-lg font-medium text-gray-800 mb-3">Storage Statistics</h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-center">
                  <HardDrive className="w-5 h-5 text-gray-500 mr-2" />
                  <div>
                    <div className="text-sm text-gray-600">Total Size</div>
                    <div className="font-medium">{(storageStats.totalSize / 1024 / 1024).toFixed(1)} MB</div>
                  </div>
                </div>
                <div className="flex items-center">
                  <Download className="w-5 h-5 text-gray-500 mr-2" />
                  <div>
                    <div className="text-sm text-gray-600">Cached Images</div>
                    <div className="font-medium">{storageStats.assetCount}</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex space-x-3">
            <button
              onClick={handleResetToDefaults}
              disabled={isSaving}
              className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              Reset to Defaults
            </button>
            <button
              onClick={handleClearCache}
              disabled={isSaving}
              className="flex-1 bg-red-100 hover:bg-red-200 text-red-700 px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              Clear Cache
            </button>
          </div>

          {/* Info */}
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
            <div className="flex items-start">
              <Info className="w-5 h-5 text-blue-500 mr-2 mt-0.5 flex-shrink-0" />
              <div className="text-sm text-blue-700">
                <p className="font-medium mb-1">How it works:</p>
                <ul className="space-y-1 text-xs">
                  <li>• Adaptive quality automatically adjusts based on your device and network</li>
                  <li>• Network-aware optimization reduces quality on slow connections</li>
                  <li>• Storage optimization helps manage device storage efficiently</li>
                  <li>• Changes apply to new image downloads only</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}; 