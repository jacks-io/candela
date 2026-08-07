import { useCallback, useEffect, useRef, useState } from "react"

/**
 * Draft preservation for a form a stranger might not finish in one sitting.
 *
 * A logged-in catechist who loses a half-typed note retypes it. A stranger who
 * loses their input closes the tab and does not come back — this is a one-shot
 * funnel, and it is the only path the parish has to a person who is quietly
 * wondering whether they can become Catholic. The cost of losing input is not
 * annoyance; it is the whole feature.
 *
 * A companion to `usePersistedState`, not a replacement. That hook is
 * `sessionStorage` and is exactly right for UI state — list filters, sort, view
 * mode — but it is the wrong tool here for four reasons this hook fixes:
 *
 *   1. It reads storage inside a `useState` initializer, i.e. during render.
 *      On the server there is no storage, so the server HTML and the first
 *      client render disagree. This hook ALWAYS starts from defaults and
 *      rehydrates in an effect, so hydration cannot mismatch.
 *   2. It writes synchronously on every keystroke. This one debounces, with a
 *      flush on `pagehide` — the only reliable mobile lifecycle hook, and the
 *      one that catches someone swiping away to answer a text message.
 *   3. It has no TTL. Stale drafts on a shared family phone are a privacy
 *      problem, so this expires them on read.
 *   4. It has no clear API. This one clears on confirmed success only — never
 *      on submit, never on navigate, never in a `finally`.
 *
 * Every storage failure degrades silently. Private mode, a full quota, or a
 * disabled store must never surface to the user and must never block typing.
 */

const NAMESPACE = "ocia:draft:"
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000
const DEBOUNCE_MS = 500

type DraftEnvelope<T> = {
    v: 1
    savedAt: number
    value: Partial<T>
}

function resolveStorage(): Storage | null {
    try {
        if (typeof window === "undefined") return null
        const store = window.localStorage
        // Safari in private mode exposes the API and throws on write.
        const probe = `${NAMESPACE}__probe`
        store.setItem(probe, "1")
        store.removeItem(probe)
        return store
    } catch {
        return null
    }
}

function pick<T extends object>(
    source: Partial<T>,
    keys: ReadonlyArray<keyof T>,
): Partial<T> {
    const out: Partial<T> = {}
    for (const key of keys) {
        if (Object.hasOwn(source, key)) out[key] = source[key]
    }
    return out
}

export type UseDraftResult<T> = {
    /**
     * The rehydrated values, once. `null` until the mount effect has run, and
     * `null` forever if there was no usable draft. Apply it with `form.reset`.
     */
    restored: Partial<T> | null
    /** True once a draft has actually been restored into the form. */
    isRestored: boolean
    /** Debounced, allow-listed write. Safe to call on every change. */
    save: (values: T) => void
    /** Removes the draft and stops any pending write. Call on success only. */
    clear: () => void
}

export function useDraft<T extends object>(
    key: string,
    persistKeys: ReadonlyArray<keyof T>,
    ttlMs: number = DEFAULT_TTL_MS,
): UseDraftResult<T> {
    const storageKey = NAMESPACE + key
    const [restored, setRestored] = useState<Partial<T> | null>(null)
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
    const pending = useRef<T | null>(null)
    const cleared = useRef(false)

    // Keep the allow-list stable across renders without making callers memoise
    // a literal. The field list of a form does not change at runtime.
    const keysRef = useRef(persistKeys)
    keysRef.current = persistKeys

    const writeNow = useCallback(() => {
        const values = pending.current
        pending.current = null
        if (!values || cleared.current) return
        const store = resolveStorage()
        if (!store) return
        try {
            const envelope: DraftEnvelope<T> = {
                v: 1,
                savedAt: Date.now(),
                value: pick(values, keysRef.current),
            }
            store.setItem(storageKey, JSON.stringify(envelope))
        } catch {
            // Quota exceeded or storage disabled. Never block typing.
        }
    }, [storageKey])

    // Rehydrate after mount, never during render.
    useEffect(() => {
        const store = resolveStorage()
        if (!store) return
        let raw: string | null = null
        try {
            raw = store.getItem(storageKey)
        } catch {
            return
        }
        if (!raw) return
        try {
            const envelope = JSON.parse(raw) as DraftEnvelope<T>
            if (envelope.v !== 1 || Date.now() - envelope.savedAt > ttlMs) {
                store.removeItem(storageKey)
                return
            }
            setRestored(pick(envelope.value ?? {}, keysRef.current))
        } catch {
            store.removeItem(storageKey)
        }
    }, [storageKey, ttlMs])

    // The debounce alone loses the last 500ms of typing when the tab is hidden.
    useEffect(() => {
        function flush() {
            if (timer.current) clearTimeout(timer.current)
            timer.current = null
            writeNow()
        }
        window.addEventListener("pagehide", flush)
        document.addEventListener("visibilitychange", flush)
        return () => {
            window.removeEventListener("pagehide", flush)
            document.removeEventListener("visibilitychange", flush)
            if (timer.current) clearTimeout(timer.current)
        }
    }, [writeNow])

    const save = useCallback(
        (values: T) => {
            cleared.current = false
            pending.current = values
            if (timer.current) clearTimeout(timer.current)
            timer.current = setTimeout(writeNow, DEBOUNCE_MS)
        },
        [writeNow],
    )

    const clear = useCallback(() => {
        cleared.current = true
        pending.current = null
        if (timer.current) clearTimeout(timer.current)
        timer.current = null
        setRestored(null)
        try {
            resolveStorage()?.removeItem(storageKey)
        } catch {
            // Nothing to do and nothing worth telling anyone.
        }
    }, [storageKey])

    return { restored, isRestored: restored !== null, save, clear }
}
