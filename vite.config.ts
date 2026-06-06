import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { nitro } from "nitro/vite";

const isCloudflareBuild = process.env.DEPLOY_TARGET === "cloudflare";

export default defineConfig({
  cloudflare: isCloudflareBuild ? { viteEnvironment: { name: "ssr" } } : false,
  tanstackStart: {},
  plugins: isCloudflareBuild ? [] : [nitro({ preset: "vercel" })],
});
