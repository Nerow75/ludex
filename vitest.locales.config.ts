import { defineConfig } from "vitest/config";

export default defineConfig({ test: { environment: "node", include: ["src/locales/audit.run.ts"], silent: false, disableConsoleIntercept: true } });
