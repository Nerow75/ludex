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
import App from "./App";
import { CrashScreen } from "./components/CrashScreen";
import { startLanguage } from "./lib/language";
import { startTheme } from "./lib/theme";

startTheme();
await startLanguage();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
  </React.StrictMode>,
);
