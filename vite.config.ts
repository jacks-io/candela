import { defineConfig } from "vite"
import { devtools } from "@tanstack/devtools-vite"
import tsconfigPaths from "vite-tsconfig-paths"
import { esbuildCommonjs } from "@originjs/vite-plugin-commonjs"

import { tanstackStart } from "@tanstack/react-start/plugin/vite"

import viteReact from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { nitro } from "nitro/vite"

const config = defineConfig({
    server: {
        /**
         * Vite rejects requests whose Host header it does not recognise — DNS
         * rebinding protection, and correct by default. But tenancy is resolved
         * FROM the hostname, so testing multi-parish behaviour locally means
         * sending `Host: <parish>.candela.church` at a dev server on localhost.
         *
         * Scoped to the product domain rather than `true`: allowing any host
         * would disable the protection outright, and dev servers do get exposed
         * on shared networks.
         */
        allowedHosts: [".candela.church"],
    },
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
    // romcal is CommonJS and pulls in moment, moment-recur and moment-range.
    // They must be pre-bundled and inlined for SSR, or Vite fails to resolve
    // their named exports on the server — e.g. "Named export 'extendMoment' not
    // found. 'moment-range' is a CommonJS module". moment-range is a transitive
    // dependency of romcal, not a direct one, which is why it was missed.
    optimizeDeps: {
        include: ["romcal", "moment", "moment-recur", "moment-range"],
        esbuildOptions: {
            plugins: [esbuildCommonjs(["moment-recur", "moment-range"])],
        },
    },
    ssr: {
        noExternal: ["romcal", "moment-recur", "moment-range"],
    },
})

export default config
