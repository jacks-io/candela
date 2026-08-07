/**
 * The local receipt — what the confirmation screen echoes back.
 *
 * Two rules govern this:
 *
 *   1. **It is not in the URL.** A confirmation carrying `?email=` in the
 *      address bar puts a stranger's contact details into browser history, into
 *      any referrer header the page emits, and into whatever the next person on
 *      a shared phone can scroll back to.
 *   2. **It is `sessionStorage`, not `localStorage`.** The echo is only useful
 *      for this visit; it must not outlive the tab on a family phone. The draft
 *      is the thing that survives the tab, and it is cleared on success.
 *
 * The echo exists because it is how a typo gets caught — `maria@gmial.com` is
 * visible here in a way it never was while typing — and because it is the
 * proof-of-receipt an anxious person is actually looking for. If storage is
 * unavailable the confirmation still renders; only the personalisation is lost.
 */

const RECEIPT_KEY = "ocia:receipt:becoming-catholic"

export type Receipt = {
    firstName: string
    contact: string
}

export function writeReceipt(receipt: Receipt): void {
    try {
        sessionStorage.setItem(RECEIPT_KEY, JSON.stringify(receipt))
    } catch {
        // Private mode or a full quota. Never surface a storage failure.
    }
}

export function readReceipt(): Receipt | null {
    try {
        const raw = sessionStorage.getItem(RECEIPT_KEY)
        if (!raw) return null
        const parsed = JSON.parse(raw) as Partial<Receipt>
        if (typeof parsed.firstName !== "string") return null
        return {
            firstName: parsed.firstName,
            contact: typeof parsed.contact === "string" ? parsed.contact : "",
        }
    } catch {
        return null
    }
}
