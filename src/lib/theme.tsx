import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState,
} from "react"

type Theme = "light" | "dark" | "system"

type ThemeContext = {
    theme: Theme
    setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContext>({
    theme: "system",
    setTheme: () => {},
})

const STORAGE_KEY = "ocia-theme"

function applyTheme(theme: Theme) {
    const root = document.documentElement
    if (theme === "system") {
        const prefersDark = window.matchMedia(
            "(prefers-color-scheme: dark)",
        ).matches
        root.classList.toggle("dark", prefersDark)
    } else {
        root.classList.toggle("dark", theme === "dark")
    }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
    const [theme, setThemeState] = useState<Theme>("system")

    useEffect(() => {
        const stored = localStorage.getItem(STORAGE_KEY) as Theme | null
        if (stored && ["light", "dark", "system"].includes(stored)) {
            setThemeState(stored)
            applyTheme(stored)
        } else {
            applyTheme("system")
        }
    }, [])

    useEffect(() => {
        if (theme !== "system") return
        const mq = window.matchMedia("(prefers-color-scheme: dark)")
        const handler = () => applyTheme("system")
        mq.addEventListener("change", handler)
        return () => mq.removeEventListener("change", handler)
    }, [theme])

    const setTheme = useCallback((t: Theme) => {
        setThemeState(t)
        localStorage.setItem(STORAGE_KEY, t)
        applyTheme(t)
    }, [])

    return (
        <ThemeContext.Provider value={{ theme, setTheme }}>
            {children}
        </ThemeContext.Provider>
    )
}

export function useTheme() {
    return useContext(ThemeContext)
}
