import { useCallback, useRef, useState } from "react"

/**
 * Like useState, but persists to sessionStorage so state survives
 * navigation within the same tab. Falls back to regular useState
 * if sessionStorage is unavailable.
 */
export function usePersistedState<T>(
    key: string,
    defaultValue: T,
): [T, (value: T | ((prev: T) => T)) => void] {
    const storageKey = `ocia:${key}`

    const [state, setState] = useState<T>(() => {
        try {
            const stored = sessionStorage.getItem(storageKey)
            if (stored !== null) return JSON.parse(stored) as T
        } catch {
            // noop
        }
        return defaultValue
    })

    const stateRef = useRef(state)
    stateRef.current = state

    const setPersistedState = useCallback(
        (value: T | ((prev: T) => T)) => {
            setState((prev) => {
                const next =
                    typeof value === "function"
                        ? (value as (prev: T) => T)(prev)
                        : value
                try {
                    sessionStorage.setItem(storageKey, JSON.stringify(next))
                } catch {
                    // noop — quota exceeded or unavailable
                }
                return next
            })
        },
        [storageKey],
    )

    return [state, setPersistedState]
}
