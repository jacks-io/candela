import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState,
} from "react"
import type { Profile } from "@/lib/types"

// Mock user accounts for development
// TODO: Replace with real Supabase Auth when ready
const PARISH_ID = "58baf6e3-5381-4cf4-a5f8-de4cd122dda9"

const MOCK_USERS: (Profile & { password: string })[] = [
    {
        id: "f96c807c-a7b2-4607-a4df-b047663ff920",
        email: "director@example.org",
        fullName: "Demo Director",
        role: "director",
        parishId: PARISH_ID,
        password: "password",
        createdAt: new Date("2024-08-01"),
    },
    {
        id: "cf2954e6-92e2-4bcf-9948-40a9605d6311",
        email: "catechist@example.org",
        fullName: "Demo Catechist",
        role: "catechist",
        parishId: PARISH_ID,
        password: "password",
        createdAt: new Date("2024-09-01"),
    },
    {
        id: "a209808e-38d4-4ced-ab27-cd908c68924f",
        email: "viewer@example.org",
        fullName: "Demo Viewer",
        role: "readonly",
        parishId: PARISH_ID,
        password: "password",
        createdAt: new Date("2024-10-01"),
    },
]

type AuthState = {
    user: Profile | null
    isLoading: boolean
}

type AuthContextValue = AuthState & {
    login: (email: string, password: string) => Promise<{ error?: string }>
    logout: () => void
    hasPermission: (action: Permission) => boolean
}

export type Permission =
    | "participants:write"
    | "attendance:write"
    | "notes:write"
    | "users:manage"
    | "settings:edit"
    | "export"

const ROLE_PERMISSIONS: Record<Profile["role"], Permission[]> = {
    director: [
        "participants:write",
        "attendance:write",
        "notes:write",
        "users:manage",
        "settings:edit",
        "export",
    ],
    coordinator: [
        "participants:write",
        "attendance:write",
        "notes:write",
        "users:manage",
        "settings:edit",
        "export",
    ],
    catechist: [
        "participants:write",
        "attendance:write",
        "notes:write",
        "export",
    ],
    readonly: ["export"],
}

const AuthContext = createContext<AuthContextValue | null>(null)

const STORAGE_KEY = "ocia-auth-user"

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [state, setState] = useState<AuthState>({
        user: null,
        isLoading: true,
    })

    // Restore session from localStorage on mount
    useEffect(() => {
        const stored = localStorage.getItem(STORAGE_KEY)
        if (stored) {
            try {
                const parsed = JSON.parse(stored)
                // Re-hydrate Date
                parsed.createdAt = new Date(parsed.createdAt)
                setState({ user: parsed, isLoading: false })
            } catch {
                localStorage.removeItem(STORAGE_KEY)
                setState({ user: null, isLoading: false })
            }
        } else {
            setState({ user: null, isLoading: false })
        }
    }, [])

    const login = useCallback(
        async (
            email: string,
            password: string,
        ): Promise<{ error?: string }> => {
            // Simulate network delay
            await new Promise((r) => setTimeout(r, 500))

            const found = MOCK_USERS.find(
                (u) =>
                    u.email.toLowerCase() === email.toLowerCase() &&
                    u.password === password,
            )

            if (!found) {
                return { error: "Invalid email or password" }
            }

            const { password: _, ...profile } = found
            localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
            setState({ user: profile, isLoading: false })
            return {}
        },
        [],
    )

    const logout = useCallback(() => {
        localStorage.removeItem(STORAGE_KEY)
        setState({ user: null, isLoading: false })
    }, [])

    const hasPermission = useCallback(
        (action: Permission): boolean => {
            if (!state.user) return false
            return ROLE_PERMISSIONS[state.user.role].includes(action)
        },
        [state.user],
    )

    return (
        <AuthContext.Provider
            value={{ ...state, login, logout, hasPermission }}
        >
            {children}
        </AuthContext.Provider>
    )
}

export function useAuth(): AuthContextValue {
    const ctx = useContext(AuthContext)
    if (!ctx) {
        throw new Error("useAuth must be used within AuthProvider")
    }
    return ctx
}
