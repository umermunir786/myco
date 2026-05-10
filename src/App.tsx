import { Routes, Route, useNavigate, useLocation } from "react-router-dom";
import { App as CapacitorApp } from "@capacitor/app";
import RadialProductWheel from "./component/CategoryRadial";
import SettingsPage from "./component/SettingsPage";
import Navbar from "./component/Navbar";
import ProductListingWrapper from "./pages/ProductListingPage";
import ProductDetailWrapper from "./pages/ProductDetailPage";
import InstallModal from "./component/InstallModal";
import { LoadingScreen } from "./component/LoadingScreen";
import { useEffect, useState } from "react";
import { useSafeArea } from "./ulits/hooks";
import { ApiService } from "./ulits/apiService";

function App() {
  const { isIOS, isAndroid, platform, hasNotch } = useSafeArea();
  const [showLoading, setShowLoading] = useState(true);
  const [isInitialized, setIsInitialized] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    // Handle Android back button
    const backButtonHandler = CapacitorApp.addListener("backButton", (data) => {
      console.log("🔙 Back button pressed", data);

      if (location.pathname === "/") {
        // If we're at the root, exit the app
        CapacitorApp.exitApp();
      } else {
        // Otherwise, navigate back
        navigate(-1);
      }
    });

    return () => {
      backButtonHandler.then((handler) => handler.remove());
    };
  }, [location.pathname, navigate]);

  useEffect(() => {
    // Initialize service worker
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => console.log("✅ Service Worker registered"))
        .catch((err) => console.error("❌ SW registration failed:", err));
    }

    // Initialize offline storage system
    const initializeOfflineStorage = async () => {
      try {
        await ApiService.initializeOfflineStorage();
        console.log("✅ Offline storage system initialized");
        setIsInitialized(true);
      } catch (error) {
        console.error("❌ Failed to initialize offline storage:", error);
        setIsInitialized(true); // Continue anyway
      }
    };

    initializeOfflineStorage();
  }, []);

  const handleLoadingComplete = () => {
    setShowLoading(false);
  };

  return (
    <div
      className={`mobile-tap-highlight ${platform === "ios" ? "mobile-scroll" : platform === "android" ? "android-scroll" : ""}`}
      style={{
        fontFamily:
          '"SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        minHeight: (isIOS || isAndroid) && hasNotch ? "100vh" : "auto",
      }}
    >
      {/* Show loading screen until initialization and caching is complete */}
      {showLoading && isInitialized && (
        <LoadingScreen onComplete={handleLoadingComplete} />
      )}

      <InstallModal />
      <Navbar />
      <Routes>
        <Route path="/" element={<RadialProductWheel />} />
        <Route path="/:categoryId" element={<ProductListingWrapper />} />
        <Route
          path="/:categoryId/:productId"
          element={<ProductDetailWrapper />}
        />
        <Route path="/settings" element={<SettingsPage />} />
      </Routes>
    </div>
  );
}

export default App;
