import { defineConfig } from "vite"
import { posts } from "./posts-plugin.js"

export default defineConfig({
    plugins: [posts()],
    build: { target: "es2022", chunkSizeWarningLimit: 800 }, // es2022: top-level await in src/main.js; three is ~550 kB
})
