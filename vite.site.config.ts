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
      return module.render(html, path.includes("/en/") ? "en" : "fr", process.env.SITE_URL, path.includes("/essai/") ? "try" : "home");
    },
  },
};

const search: Plugin = {
  name: "ludex-site-search-engines",
  async generateBundle() {
    if (!process.env.SITE_URL) return;
    const { module } = await runnerImport<typeof import("./site/seo")>("./site/seo.ts");
    this.emitFile({ type: "asset", fileName: "robots.txt", source: module.robots(process.env.SITE_URL) });
    this.emitFile({ type: "asset", fileName: "sitemap.xml", source: module.sitemap(process.env.SITE_URL) });
  },
};

export default defineConfig({
  root: "site",
  base: "./",
  plugins: [pages, search],
  build: {
    outDir: "../dist-site",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: { input: { fr: "site/index.html", en: "site/en/index.html", essai: "site/essai/index.html", try: "site/en/essai/index.html" } },
  },
});
