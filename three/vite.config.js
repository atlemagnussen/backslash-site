import { defineConfig } from "vite"
import { posts } from "./posts-plugin.js"

export default defineConfig({
    // served by the blog's Firebase site at /3d/ (see build:site, which writes into astro/dist/3d)
    base: "/3d/",
    plugins: [posts()],
    build: { target: "es2022", chunkSizeWarningLimit: 800 }, // es2022: top-level await in src/main.js; three is ~550 kB
})
