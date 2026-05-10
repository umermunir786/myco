import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "MYCO Medical Product Wheel",
        short_name: "MYCO",
        description: "Interactive product wheel for MYCO Medical",
        start_url: "/",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#2563eb",
        orientation: "portrait",
        icons: [
          {
            src: "/vite.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/vite.png",
            sizes: "512x512",
            type: "image/png",
          },
        ],
        screenshots: [
          {
            src: "/vite.png",
            sizes: "1280x720",
            type: "image/png",
            form_factor: "wide",
          },
        ],
      },
      includeAssets: [
        "favicon.ico",
        "apple-touch-icon.png",
        "vite.png",
        "Logo.png",
      ],
    }),
  ],
  server: {
    allowedHosts: ["317c8998ef9c.ngrok-free.app"],
    host: true,
    port: 5173,
  },
  resolve: {
    alias: {
      "@": "./src",
    },
  },
});
