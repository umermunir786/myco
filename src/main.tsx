import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { BrowserRouter } from "react-router-dom";

import { registerSW } from "virtual:pwa-register";
import { ToastContainer } from "react-toastify";

registerSW({ immediate: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastContainer /> {/* ✅ This is the only router you need */}
      <App />
    </BrowserRouter>
  </StrictMode>
);
