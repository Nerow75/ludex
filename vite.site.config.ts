import react from "@vitejs/plugin-react";
import { defineConfig, runnerImport, type Plugin } from "vite";
// @ts-expect-error type error without @types/node package
import process from "node:process";

const pages: Plugin = {
  name: "ludex-site",
  transformIndexHtml: {
    order: "pre",
    async handler(html, { path }) {
      const { module } = await runnerImport<typeof import("./site/render")>("./site/render.tsx", { plugins: [react()] });
      return module.render(html, path.includes("/en/") ? "en" : "fr", process.env.SITE_URL);
    },
  },
};

const light: Plugin = {
  name: "ludex-site-search",
  enforce: "pre",
  resolveId(source, importer) {
    if (source === "./i18n" && importer?.endsWith("/src/lib/search.ts")) return this.resolve("/i18n.ts", undefined, { skipSelf: true });
  },
};

export default defineConfig({
  root: "site",
  base: "./",
  plugins: [pages, light],
  build: {
    outDir: "../dist-site",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: { input: { fr: "site/index.html", en: "site/en/index.html" } },
  },
});
