import type { Session } from "@supabase/supabase-js"
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useRef,
    useState,
} from "react"
import { supabase } from "@/lib/supabase"
import type { Profile } from "@/lib/types"

/**
 * BACKLOG SEC-3 — real Supabase Auth.
 *
 * This file used to be a localStorage shim over a MOCK_USERS array. Nothing in
 * it ever touched `supabase.auth`, so every request the browser made to
 * PostgREST carried the bare anon key: `auth.uid()` was `NULL`, and with it
 * `auth_parish_id()` and `auth_role()`. That is why the correct `inquiries`
 * policies in `drizzle/0006_inquiries_rls.sql` denied the staff queue to
 * everyone, and why SEC-4 could not rewrite the other ten tables' policies —
 * a correct policy keyed on the JWT denies everybody when there is no JWT.
 *
 * The contract this module now holds up:
 *
 *   * `user` is non-null ONLY when there is a live Supabase session AND a
 *     `profiles` row whose `id` equals that session's `auth.uid()` AND that
 *     row carries a role we recognise. Any other combination yields `null`.
 *     We never synthesise a role, a parish, or a profile — a signed-in user
 *     with no profile row is a signed-in user with no access.
 *   * `profiles.id` IS `auth.users.id`. See `drizzle/0010_profile_auth_link.sql`
 *     for how a profile created before auth existed gets relinked.
 */

type AuthState = {
    user: Profile | null
    isLoading: boolean
}

type AuthContextValue = AuthState & {
    login: (email: string, password: string) => Promise<{ error?: string }>
    logout: () => Promise<void>
    hasPermission: (action: Permission) => boolean
    /**
     * Set when we hold a valid session that we refuse to act on — today that
     * means "authenticated, but no `profiles` row". Surfaced on /login so the
     * failure is legible instead of an invisible redirect loop.
     */
    authError: string | null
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

const KNOWN_ROLES = Object.keys(ROLE_PERMISSIONS) as Profile["role"][]

const NO_PROFILE_MESSAGE =
    "Your sign-in worked, but this account is not attached to a parish yet. Ask your parish administrator to finish setting it up."

const AuthContext = createContext<AuthContextValue | null>(null)

type ProfileRow = {
    id: string
    email: string
    full_name: string
    role: string
    parish_id: string
    created_at: string
}

/**
 * Resolve the `profiles` row for a session's `auth.uid()`.
 *
 * Returns `null` for "no row", "unrecognised role", and "query failed" alike.
 * Those are different causes with the same correct consequence: we do not know
 * who this is, so they get nothing. `maybeSingle()` rather than `single()`
 * because a missing row is an expected state (an invited user who has not been
 * given a profile), not an exception.
 */
async function loadProfile(userId: string): Promise<Profile | null> {
    const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, role, parish_id, created_at")
        .eq("id", userId)
        .maybeSingle<ProfileRow>()

    if (error || !data) return null
    if (!KNOWN_ROLES.includes(data.role as Profile["role"])) return null

    return {
        id: data.id,
        email: data.email,
        fullName: data.full_name,
        role: data.role as Profile["role"],
        parishId: data.parish_id,
        createdAt: new Date(data.created_at),
    }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [state, setState] = useState<AuthState>({
        user: null,
        isLoading: true,
    })
    const [authError, setAuthError] = useState<string | null>(null)

    // The auth.uid() we have already resolved a profile for. Guards against
    // re-querying `profiles` on every TOKEN_REFRESHED (hourly) and on the
    // duplicate SIGNED_IN that follows signInWithPassword.
    const resolvedUserId = useRef<string | null>(null)

    useEffect(() => {
        let cancelled = false

        const applySession = async (session: Session | null) => {
            const userId = session?.user?.id ?? null

            if (!userId) {
                resolvedUserId.current = null
                if (!cancelled) setState({ user: null, isLoading: false })
                return
            }

            if (resolvedUserId.current === userId) {
                // Same identity, refreshed token. Nothing to re-resolve.
                if (!cancelled) setState((s) => ({ ...s, isLoading: false }))
                return
            }

            const profile = await loadProfile(userId)
            if (cancelled) return

            resolvedUserId.current = profile ? userId : null
            setState({ user: profile, isLoading: false })
            // A session with no profile is the fail-closed case. We do NOT
            // sign out from inside the auth listener — calling supabase.auth
            // there can deadlock the client — so we leave the session in
            // place, hold `user` at null, and let /login explain why.
            setAuthError(profile ? null : NO_PROFILE_MESSAGE)
        }

        supabase.auth
            .getSession()
            .then(({ data }) => applySession(data.session))
            .catch(() => {
                if (!cancelled) setState({ user: null, isLoading: false })
            })

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
            void applySession(session)
        })

        return () => {
            cancelled = true
            subscription.unsubscribe()
        }
    }, [])

    const login = useCallback(
        async (
            email: string,
            password: string,
        ): Promise<{ error?: string }> => {
            setAuthError(null)

            const { data, error } = await supabase.auth.signInWithPassword({
                email: email.trim(),
                password,
            })

            if (error) {
                return { error: describeAuthError(error) }
            }

            const userId = data.session?.user?.id
            if (!userId) {
                return {
                    error: "Sign-in did not complete. Please try again.",
                }
            }

            const profile = await loadProfile(userId)
            if (!profile) {
                // Authenticated but unknown to this parish. Drop the session
                // rather than leaving a half-signed-in client holding a JWT
                // it has no authorisation to use.
                await supabase.auth.signOut()
                return { error: NO_PROFILE_MESSAGE }
            }

            resolvedUserId.current = userId
            setState({ user: profile, isLoading: false })
            return {}
        },
        [],
    )

    const logout = useCallback(async () => {
        setAuthError(null)
        resolvedUserId.current = null
        // Clear locally first so the UI cannot keep rendering staff data while
        // the network round-trip is in flight, or if it fails outright.
        setState({ user: null, isLoading: false })
        await supabase.auth.signOut()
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
            value={{ ...state, login, logout, hasPermission, authError }}
        >
            {children}
        </AuthContext.Provider>
    )
}

/**
 * Turn a Supabase auth error into something a parish catechist can act on,
 * without confirming or denying that an address has an account.
 *
 * `invalid_credentials` covers both "no such user" and "wrong password" —
 * Supabase deliberately returns one code for both, and the copy keeps it that
 * way. `email_not_confirmed` does imply the address exists, but Supabase only
 * returns it once the password already matched, so it discloses nothing to
 * someone who does not already hold the credentials.
 */
export function describeAuthError(error: {
    code?: string
    status?: number
    message?: string
    name?: string
}): string {
    if (error.name === "AuthRetryableFetchError" || error.status === 0) {
        return "Could not reach the server. Check your internet connection and try again."
    }

    switch (error.code) {
        case "invalid_credentials":
        case "invalid_grant":
            return "That email and password do not match. Check both and try again."
        case "email_not_confirmed":
            return "This email address has not been confirmed yet. Open the link in your invitation email to finish setting up your account, then sign in."
        case "user_banned":
            return "This account has been suspended. Contact your parish administrator."
        case "over_request_rate_limit":
        case "over_email_send_rate_limit":
            return "Too many sign-in attempts. Wait a minute, then try again."
        default:
            break
    }

    if (error.status === 429) {
        return "Too many sign-in attempts. Wait a minute, then try again."
    }
    if (error.status && error.status >= 500) {
        return "The sign-in service is temporarily unavailable. Please try again in a moment."
    }

    return "Could not sign you in. Check your email and password and try again."
}

export function useAuth(): AuthContextValue {
    const ctx = useContext(AuthContext)
    if (!ctx) {
        throw new Error("useAuth must be used within AuthProvider")
    }
    return ctx
}
