import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import AdRails from "./components/AdRails";
import "./styles/global.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AdRails>
        <App />
      </AdRails>
    </BrowserRouter>
  </StrictMode>,
);
