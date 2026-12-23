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

export default defineConfig({
  root: "site",
  base: "./",
  plugins: [pages],
  build: {
    outDir: "../dist-site",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    rollupOptions: { input: { fr: "site/index.html", en: "site/en/index.html" } },
  },
});
