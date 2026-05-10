// src/component/InstallModal.tsx
"use client";
import { useState } from "react";
import { usePWAInstall } from "../ulits/hooks";

export default function InstallModal() {
  const { isInstallable, installApp } = usePWAInstall();
  const [isVisible, setIsVisible] = useState(true);

  if (!isInstallable || !isVisible) return null;

  return (
    <div className="flex items-start justify-center px-4 md:px-[160px]">
      <div className="flex justify-center md:justify-between items-center bg-white rounded-lg p-6 border-b-1 w-full text-center">
        <h2 className="hidden md:block text-xl font-bold text-[#005F9E]">
          Install Our App
        </h2>
        <div className="flex justify-center gap-4">
          <button
            onClick={installApp}
            className="bg-[#005F9E] text-white px-4 py-2 rounded hover:bg-[#005F9E] cursor-pointer"
          >
            Install
          </button>
          <button
            onClick={() => setIsVisible(false)}
            className="text-gray-500 hover:text-gray-700 cursor-pointer"
          >
            Maybe later
          </button>
        </div>
      </div>
    </div>
  );
}
