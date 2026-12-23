import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/sn-pro";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/tektur";
import "@fontsource-variable/pixelify-sans";
import "@fontsource-variable/fredoka";
import "@fontsource-variable/bodoni-moda/opsz.css";
import "./styles/tokens.css";
import "./styles/app.css";
import "./styles/quick.css";
import { QuickLauncher } from "./components/QuickLauncher";
import { startLanguage } from "./lib/language";
import { startTheme } from "./lib/theme";

startTheme();
await startLanguage();

// Fenêtre de la recherche rapide (`quick.rs`), ouverte par le raccourci global.
ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <QuickLauncher />
  </React.StrictMode>,
);
