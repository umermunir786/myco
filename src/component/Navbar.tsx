"use client";
import { useState, useEffect } from "react";
import { Menu, X } from "lucide-react";
import { Button, Link } from "@heroui/react";
import { useLocation } from "react-router-dom";
import { useSafeArea } from "../ulits/hooks";

interface NavbarProps {
  currentPage?: "home" | "settings";
}

export default function Navbar({ currentPage }: NavbarProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [screenSize, setScreenSize] = useState<
    "mobile" | "tablet" | "desktop" | "tv"
  >("desktop");
  const location = useLocation();
  const { isIOS, isAndroid, hasNotch } = useSafeArea();
  const getCurrentPage = () => {
    if (currentPage) return currentPage;
    if (location?.pathname === "/settings") return "settings";
    return "home";
  };
  const activePage = getCurrentPage();
  useEffect(() => {
    const updateScreenSize = () => {
      const width = window.innerWidth;
      if (width < 640) setScreenSize("mobile");
      else if (width < 1024) setScreenSize("tablet");
      else if (width < 1920) setScreenSize("desktop");
      else setScreenSize("tv");
    };

    updateScreenSize();
    window.addEventListener("resize", updateScreenSize);
    return () => window.removeEventListener("resize", updateScreenSize);
  }, []);

  // Close mobile menu when screen size changes
  useEffect(() => {
    if (screenSize !== "mobile") {
      setIsMobileMenuOpen(false);
    }
  }, [screenSize]);

  const getButtonSize = () => {
    switch (screenSize) {
      case "mobile":
        return "sm";
      case "tablet":
        return "md";
      case "desktop":
        return "lg";
      case "tv":
        return "lg";
      default:
        return "lg";
    }
  };
  const buttonSize = getButtonSize();

  return (
    <nav className={`bg-white ${(isIOS || isAndroid) && hasNotch ? 'safe-area-top' : ''}`}>
      <div className="lg:px-[160px] px-4 py-8">
        <div className="flex items-center justify-between h-16 sm:h-18 lg:h-20">
          {/* Logo */}
          <div className="flex items-center w-[150px] h-[80px]">
            <img src={"/Logo.png"} alt="logo" />
          </div>

          {/* Desktop Navigation */}
          <div className="hidden md:flex items-center justify-between">
            <Link href="/">
              <Button
                variant={activePage === "home" ? "solid" : "ghost"}
                size={buttonSize}
                className={`flex items-center w-full justify-between gap-2 transition-all cursor-pointer font-medium ${
                  activePage === "home"
                    ? "bg-[#005F9E] text-white rounded-lg"
                    : "bg-transparent text-[#005F9E] border-blue-200"
                }`}
              >
                <img
                  src={activePage != "home" ? "/home_white.png" : "/home.png"}
                  alt="setting"
                  width={24}
                  height={24}
                />
                <span>Home</span>
              </Button>
            </Link>
            <Link href="/settings">
              <Button
                variant={activePage === "settings" ? "solid" : "ghost"}
                size={buttonSize}
                className={`flex items-center gap-2 transition-all cursor-pointer font-medium ${
                  activePage === "settings"
                    ? "bg-[#005F9E] text-white rounded-lg"
                    : "bg-transparent text-[#005F9E] border-blue-200"
                }`}
              >
                <img
                  src={
                    activePage == "settings"
                      ? "/settings_white.png"
                      : "/setting.png"
                  }
                  alt="setting"
                  width={24}
                  height={24}
                />
                <span>Settings</span>
              </Button>
            </Link>
          </div>

          {/* Mobile menu button */}
          <div className="md:hidden">
            <Button
              variant="solid"
              size="sm"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="bg-transparent border-blue-200 text-[#005F9E] hover:bg-blue-50"
            >
              {isMobileMenuOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
            </Button>
          </div>
        </div>

        {/* Mobile Navigation Menu */}
        {isMobileMenuOpen && (
          <div
            className="md:hidden py-5"
            style={{ boxShadow: "0px 2px 20px 0px #0000000D" }}
          >
            <div className="px-2 pt-2 pb-3 space-y-2">
              <Link href="/" onClick={() => setIsMobileMenuOpen(false)}>
                <Button
                  variant={activePage === "home" ? "solid" : "ghost"}
                  className={`w-full flex justify-center py-6 gap-3 transition-all font-medium cursor-pointer ${
                    activePage === "home"
                      ? "bg-[#005F9E] hover:bg-blue-700 text-white"
                      : "text-[#005F9E] hover:bg-blue-50"
                  }`}
                >
                  <img src="/home.png" alt="setting" width={24} height={24} />
                  <span>Home</span>
                </Button>
              </Link>
              <Link href="/settings" onClick={() => setIsMobileMenuOpen(false)}>
                <Button
                  variant={activePage === "settings" ? "solid" : "ghost"}
                  size="sm"
                  className={`w-full flex justify-center py-6  gap-3 transition-all font-medium cursor-pointer ${
                    activePage === "settings"
                      ? "bg-[#005F9E] hover:bg-blue-700 text-white"
                      : "text-[#005F9E] hover:bg-blue-50"
                  }`}
                >
                  <img
                    src={
                      activePage == "settings"
                        ? "/settings_white.png"
                        : "/setting.png"
                    }
                    alt="setting"
                    width={24}
                    height={24}
                  />
                  <span>Settings</span>
                </Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
}
