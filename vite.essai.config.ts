import react from "@vitejs/plugin-react";
import { defineConfig, runnerImport } from "vite";
// @ts-expect-error type error without @types/node package
import { execFileSync } from "node:child_process";
// @ts-expect-error type error without @types/node package
import { existsSync, mkdirSync, rmSync } from "node:fs";
// @ts-expect-error type error without @types/node package
import { resolve } from "node:path";

const git = (...args: string[]) => execFileSync("git", args, { stdio: ["ignore", "ignore", "pipe"] });

function released(tag: string): string {
  const folder = `.essai/${tag}`;
  if (existsSync(`${folder}/src/main.tsx`)) return resolve(folder, "src");
  try {
    git("rev-parse", "--verify", `refs/tags/${tag}`);
  } catch {
    git("fetch", "--depth", "1", "origin", `refs/tags/${tag}:refs/tags/${tag}`);
  }
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  git("archive", "--format=tar", "-o", `${folder}/src.tar`, tag, "src", "tsconfig.json", "tsconfig.node.json");
  execFileSync("tar", ["-xf", "src.tar"], { cwd: folder });
  return resolve(folder, "src");
}

/** `--mode travail` (`npm run essai`) : le code du dossier de travail, avec les cartes, sur un serveur de développement. */
export default defineConfig(async ({ mode }) => {
  const local = mode === "travail";
  const { module } = await runnerImport<typeof import("./site/links")>("./site/links.ts");
  const { tag } = module.RELEASE;
  return {
    root: "site/essai/appli",
    base: "./",
    plugins: [react()],
    define: { __VERSION__: JSON.stringify(local ? "local" : tag), __LOCAL__: JSON.stringify(local) },
    resolve: { alias: { ludex: local ? resolve("src") : released(`v${tag}`) } },
    server: { host: "127.0.0.1", port: 4190, strictPort: true, fs: { allow: [resolve(".")] } },
    build: { outDir: "../../../dist-site/essai/appli", emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
  };
});
