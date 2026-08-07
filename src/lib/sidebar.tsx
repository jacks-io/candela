import { createContext, useCallback, useContext, useState } from "react"

type SidebarContextType = {
    collapsed: boolean
    toggle: () => void
}

const SidebarContext = createContext<SidebarContextType>({
    collapsed: true,
    toggle: () => {},
})

const STORAGE_KEY = "ocia:sidebar:collapsed"

export function SidebarProvider({ children }: { children: React.ReactNode }) {
    const [collapsed, setCollapsed] = useState(() => {
        try {
            const stored = localStorage.getItem(STORAGE_KEY)
            if (stored !== null) return JSON.parse(stored) as boolean
        } catch {
            // noop
        }
        return true
    })

    const toggle = useCallback(() => {
        setCollapsed((prev) => {
            const next = !prev
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
            } catch {
                // noop
            }
            return next
        })
    }, [])

    return (
        <SidebarContext.Provider value={{ collapsed, toggle }}>
            {children}
        </SidebarContext.Provider>
    )
}

export function useSidebar() {
    return useContext(SidebarContext)
}
