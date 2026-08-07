import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { ClipboardCheck, Eye, EyeOff, Loader2 } from "lucide-react"
import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

export const Route = createFileRoute("/auth/callback")({
    component: AuthCallbackPage,
})

function AuthCallbackPage() {
    const navigate = useNavigate()
    const [phase, setPhase] = useState<
        "verifying" | "setup" | "saving" | "error"
    >("verifying")
    const [errorMsg, setErrorMsg] = useState("")
    const [fullName, setFullName] = useState("")
    const [password, setPassword] = useState("")
    const [passwordConfirm, setPasswordConfirm] = useState("")
    const [showPassword, setShowPassword] = useState(false)
    const [showPasswordConfirm, setShowPasswordConfirm] = useState(false)
    const [formError, setFormError] = useState("")

    // On mount, exchange the hash token for a session
    useEffect(() => {
        const handleCallback = async () => {
            const hash = window.location.hash
            if (!hash) {
                setErrorMsg(
                    "No authentication token found. The invite link may have expired.",
                )
                setPhase("error")
                return
            }

            // Supabase client auto-reads the hash and exchanges the token
            const { data, error } = await supabase.auth.getSession()

            if (error || !data.session) {
                setErrorMsg(
                    error?.message ??
                        "Could not verify your invitation. The link may have expired.",
                )
                setPhase("error")
                return
            }

            // Pre-fill name from the profile if available
            const userMeta = data.session.user.user_metadata
            if (userMeta?.full_name) {
                setFullName(userMeta.full_name)
            }

            // Check if profile exists and pre-fill name from there
            const { data: profile } = await supabase
                .from("profiles")
                .select("full_name")
                .eq("id", data.session.user.id)
                .single()

            if (profile?.full_name) {
                setFullName(profile.full_name)
            }

            setPhase("setup")
        }

        handleCallback()
    }, [])

    const handleSetup = async (e: React.FormEvent) => {
        e.preventDefault()
        setFormError("")

        if (!fullName.trim()) {
            setFormError("Please enter your name.")
            return
        }
        if (password.length < 6) {
            setFormError("Password must be at least 6 characters.")
            return
        }
        if (password !== passwordConfirm) {
            setFormError("Passwords do not match.")
            return
        }

        setPhase("saving")

        try {
            // Update the auth user's password
            const { error: updateError } = await supabase.auth.updateUser({
                password,
                data: { full_name: fullName.trim() },
            })

            if (updateError) {
                setFormError(updateError.message)
                setPhase("setup")
                return
            }

            // Update the profile row with the name
            const { data: sessionData } = await supabase.auth.getSession()
            if (sessionData.session) {
                await supabase
                    .from("profiles")
                    .update({ full_name: fullName.trim() })
                    .eq("id", sessionData.session.user.id)
            }

            // Sign out so they can log in fresh with their new password
            await supabase.auth.signOut()
            navigate({ to: "/login" })
        } catch (err) {
            setFormError(
                err instanceof Error ? err.message : "Something went wrong.",
            )
            setPhase("setup")
        }
    }

    return (
        <main className="relative flex min-h-screen items-center justify-center overflow-hidden p-4">
            {/* Decorative background orbs */}
            <div className="pointer-events-none absolute inset-0">
                <div className="absolute -top-32 -left-32 h-[500px] w-[500px] rounded-full bg-gold/[0.06] blur-3xl" />
                <div className="absolute -bottom-40 -right-40 h-[600px] w-[600px] rounded-full bg-gold-light/40 blur-3xl" />
                <div className="absolute top-1/3 right-1/4 h-[300px] w-[300px] rounded-full bg-success/[0.04] blur-3xl" />
            </div>

            <div className="relative z-10 w-full max-w-sm space-y-6">
                {/* Logo */}
                <div className="animate-fade-up flex flex-col items-center gap-3">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-surface-1 shadow-lg">
                        <ClipboardCheck size={32} className="text-gold" />
                    </div>
                    <h1 className="text-3xl font-bold leading-tight">
                        Welcome to OCIA
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        {phase === "verifying" &&
                            "Verifying your invitation..."}
                        {phase === "setup" &&
                            "Set up your account to get started"}
                        {phase === "saving" && "Setting up your account..."}
                        {phase === "error" && "Something went wrong"}
                    </p>
                </div>

                {/* Verifying state */}
                {phase === "verifying" && (
                    <div className="animate-fade-up stagger-1 card-float flex items-center justify-center p-8">
                        <Loader2 size={32} className="animate-spin text-gold" />
                    </div>
                )}

                {/* Error state */}
                {phase === "error" && (
                    <div className="animate-fade-up stagger-1 space-y-4">
                        <div className="card-float p-6">
                            <div className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                                {errorMsg}
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => navigate({ to: "/login" })}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 hover:shadow-md"
                        >
                            Go to Login
                        </button>
                    </div>
                )}

                {/* Setup form */}
                {(phase === "setup" || phase === "saving") && (
                    <div className="animate-fade-up stagger-1 card-float p-6">
                        <form onSubmit={handleSetup} className="space-y-4">
                            {formError && (
                                <div className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                                    {formError}
                                </div>
                            )}
                            <div>
                                <label
                                    htmlFor="fullName"
                                    className="mb-1 block text-sm font-medium"
                                >
                                    Full Name
                                </label>
                                <input
                                    id="fullName"
                                    type="text"
                                    placeholder="Your full name"
                                    value={fullName}
                                    onChange={(e) =>
                                        setFullName(e.target.value)
                                    }
                                    disabled={phase === "saving"}
                                    required
                                    className="w-full rounded-xl border border-input bg-surface-2 px-3 py-2.5 text-sm transition-shadow focus:ring-2 focus:ring-gold/40 focus:outline-none disabled:opacity-50"
                                />
                            </div>
                            <div>
                                <label
                                    htmlFor="newPassword"
                                    className="mb-1 block text-sm font-medium"
                                >
                                    Password
                                </label>
                                <div className="relative">
                                    <input
                                        id="newPassword"
                                        type={
                                            showPassword ? "text" : "password"
                                        }
                                        placeholder="At least 6 characters"
                                        value={password}
                                        onChange={(e) =>
                                            setPassword(e.target.value)
                                        }
                                        disabled={phase === "saving"}
                                        required
                                        minLength={6}
                                        className="w-full rounded-xl border border-input bg-surface-2 px-3 py-2.5 pr-10 text-sm transition-shadow focus:ring-2 focus:ring-gold/40 focus:outline-none disabled:opacity-50"
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setShowPassword(!showPassword)
                                        }
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                    >
                                        {showPassword ? (
                                            <EyeOff size={16} />
                                        ) : (
                                            <Eye size={16} />
                                        )}
                                    </button>
                                </div>
                            </div>
                            <div>
                                <label
                                    htmlFor="confirmPassword"
                                    className="mb-1 block text-sm font-medium"
                                >
                                    Confirm Password
                                </label>
                                <div className="relative">
                                    <input
                                        id="confirmPassword"
                                        type={
                                            showPasswordConfirm
                                                ? "text"
                                                : "password"
                                        }
                                        placeholder="Re-enter your password"
                                        value={passwordConfirm}
                                        onChange={(e) =>
                                            setPasswordConfirm(e.target.value)
                                        }
                                        disabled={phase === "saving"}
                                        required
                                        minLength={6}
                                        className="w-full rounded-xl border border-input bg-surface-2 px-3 py-2.5 pr-10 text-sm transition-shadow focus:ring-2 focus:ring-gold/40 focus:outline-none disabled:opacity-50"
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setShowPasswordConfirm(
                                                !showPasswordConfirm,
                                            )
                                        }
                                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                                    >
                                        {showPasswordConfirm ? (
                                            <EyeOff size={16} />
                                        ) : (
                                            <Eye size={16} />
                                        )}
                                    </button>
                                </div>
                            </div>
                            <button
                                type="submit"
                                disabled={phase === "saving"}
                                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 hover:shadow-md disabled:opacity-50"
                            >
                                {phase === "saving" && (
                                    <Loader2
                                        size={16}
                                        className="animate-spin"
                                    />
                                )}
                                {phase === "saving"
                                    ? "Setting up..."
                                    : "Complete Setup"}
                            </button>
                        </form>
                    </div>
                )}
            </div>
        </main>
    )
}
