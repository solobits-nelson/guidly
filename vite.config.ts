import { defineConfig } from "vite";
import { resolve } from "node:path";
import { copyFileSync, existsSync } from "node:fs";

function copyManifest() {
  return {
    name: "copy-manifest",
    writeBundle() {
      const manifestPath = resolve(__dirname, "manifest.json");
      const outPath = resolve(__dirname, "dist", "manifest.json");
      if (existsSync(manifestPath)) {
        copyFileSync(manifestPath, outPath);
      }
    }
  };
}

export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, "src/popup/popup.html"),
        service_worker: resolve(__dirname, "src/background/service_worker.ts"),
        content_script: resolve(__dirname, "src/content/content_script.ts")
      },
      output: {
        entryFileNames: "assets/[name].js",
        chunkFileNames: "assets/[name].js",
        assetFileNames: "assets/[name].[ext]"
      }
    }
  },
  plugins: [copyManifest()]
});
