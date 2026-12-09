import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import * as path from "node:path";

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const localTestnet = env.VERCEL_ENV === "preview" && env.CRYPTOID_TESTNET_BACKEND === "local";
  const privatePlayablePreview = env.VERCEL_ENV === "preview" && env.CRYPTOID_PRIVATE_PREVIEW === "1";
  const version = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")).version;
  let commit = env.VERCEL_GIT_COMMIT_SHA;
  if (!commit) { try { commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(); } catch { commit = "local"; } }
  let sourceTree = '', workingTreeDirty = true;
  try {
    sourceTree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
    workingTreeDirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], { encoding: 'utf8' }).trim().length > 0;
  } catch { /* Unknown identity is explicit; do not invent a clean release. */ }
  return {
    define: { __CRYPTOID_RELEASE__: JSON.stringify(`${version} · ${commit.slice(0, 8)}`),
      __CRYPTOID_BUILD__: JSON.stringify({ sourceCommit: commit, sourceTree, workingTreeDirty }) },
    // Existing public layout tools keep their URLs and share the game language catalogs.
    // The native animation acceptance fixtures remain limited to protected previews.
    build: {
      rollupOptions: { input: {
        app: path.resolve(__dirname, "index.html"),
        mobileLayout: path.resolve(__dirname, "mobile-layout-check.html"),
        galaxyLayout: path.resolve(__dirname, "galaxy-layout-check.html"),
        ...(env.VERCEL_ENV === "preview" ? {
          framePacing: path.resolve(__dirname, "scripts/fixtures/frame-pacing.html"),
          reactorWork: path.resolve(__dirname, "scripts/fixtures/reactor-work.html"),
          projectileWork: path.resolve(__dirname, "scripts/fixtures/projectile-work.html"),
          memoryWork: path.resolve(__dirname, "scripts/fixtures/memory-work.html"),
        } : {}),
      } },
    },
    plugins: [
      react(),
      {
        name: "html-env-replace",
        transformIndexHtml(html) {
          return html.replace(/\$\$BACKEND_URL\$\$/g, () => localTestnet ? "/api" : env.VITE_BACKEND_URL || "$$BACKEND_URL$$").replace(/\$\$APP_NETWORK\$\$/g, () => localTestnet ? "testnet" : "");
        },
      },
    ],
    resolve: {
      alias: [
        ...(privatePlayablePreview ? [{ find: /^(?:\.\.\/)+hooks\/useAuth(?:\.ts)?$/, replacement: path.resolve(__dirname, "../private-preview/auth.mjs") }] : []),
        { find: "@mui/styled-engine", replacement: path.resolve(__dirname, "node_modules/@mui/styled-engine-sc") },
      ],
    },
    server: {
      port: parseInt(env.PORT) || 3314,
    },
  };
});
