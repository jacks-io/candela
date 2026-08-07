import { defineConfig } from "vite"
import { devtools } from "@tanstack/devtools-vite"
import tsconfigPaths from "vite-tsconfig-paths"
import { esbuildCommonjs } from "@originjs/vite-plugin-commonjs"

import { tanstackStart } from "@tanstack/react-start/plugin/vite"

import viteReact from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { nitro } from "nitro/vite"

const config = defineConfig({
    plugins: [
        devtools(),
        tsconfigPaths({ projects: ["./tsconfig.json"] }),
        tailwindcss(),
        tanstackStart(),
        // Deploy target is Vercel (BACKLOG ENG-2). Without an explicit preset
        // Nitro defaults to node-server, which silently produced output that did
        // not match what netlify.toml published.
        nitro({ preset: "vercel" }),
        viteReact(),
    ],
    build: {
        commonjsOptions: {
            requireReturnsDefault: "auto",
        },
    },
    optimizeDeps: {
        include: ["romcal", "moment", "moment-recur"],
        esbuildOptions: {
            plugins: [esbuildCommonjs(["moment-recur"])],
        },
    },
    ssr: {
        noExternal: ["romcal", "moment-recur"],
    },
})

export default config
