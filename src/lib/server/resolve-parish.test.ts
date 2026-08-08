import { describe, expect, it } from "vitest"
import { subdomainFromHost } from "./resolve-parish"

/**
 * The hostname is the tenant key, so this function decides which parish a
 * visitor sees. Getting it wrong does not throw — it silently serves the wrong
 * parish, which is exactly the failure mode nobody notices from their own seat.
 */
describe("subdomainFromHost", () => {
    it("extracts the tenant label from a parish host", () => {
        expect(subdomainFromHost("stmichaelparish.candela.church")).toBe(
            "stmichaelparish",
        )
        expect(subdomainFromHost("st-marys.candela.church")).toBe("st-marys")
    })

    it("ignores the port", () => {
        expect(subdomainFromHost("stmichaelparish.candela.church:3000")).toBe(
            "stmichaelparish",
        )
    })

    it("is case-insensitive — DNS is, and a subdomain column is lowercase", () => {
        expect(subdomainFromHost("StMichaelParish.Candela.Church")).toBe(
            "stmichaelparish",
        )
    })

    it("returns null for hosts that carry no tenant, so the caller falls back", () => {
        // Each of these must FALL BACK during development rather than 404.
        expect(subdomainFromHost("localhost")).toBeNull()
        expect(subdomainFromHost("localhost:3000")).toBeNull()
        expect(subdomainFromHost("app.localhost:3000")).toBeNull()
        expect(subdomainFromHost("127.0.0.1:3000")).toBeNull()
        expect(subdomainFromHost("candela.church")).toBeNull() // apex
        expect(subdomainFromHost("www.candela.church")).toBeNull()
        expect(subdomainFromHost(null)).toBeNull()
        expect(subdomainFromHost("")).toBeNull()
    })

    it("does not treat a Vercel preview build id as a tenant", () => {
        // <project>-<hash>.vercel.app — the first label is a build id. Reading
        // it as a tenant would make every preview deploy 404 or, once the
        // fallback is removed, resolve to nothing.
        expect(
            subdomainFromHost("st-michael-parish-ocia-abc123.vercel.app"),
        ).toBeNull()
    })

    it("rejects labels that are not valid DNS", () => {
        expect(subdomainFromHost("not_valid.candela.church")).toBeNull()
        expect(subdomainFromHost("-leading.candela.church")).toBeNull()
        expect(subdomainFromHost("trailing-.candela.church")).toBeNull()
    })

    it("handles a deeper host by taking the leftmost label", () => {
        expect(subdomainFromHost("stmichaelparish.eu.candela.church")).toBe(
            "stmichaelparish",
        )
    })
})
