import { createFileRoute } from "@tanstack/react-router"
import { ClipboardCheck, Loader2 } from "lucide-react"
import { useState } from "react"
import { useAuth } from "@/lib/auth"

export const Route = createFileRoute("/login")({
    component: LoginPage,
})

function LoginPage() {
    const { login } = useAuth()
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [error, setError] = useState("")
    const [isLoading, setIsLoading] = useState(false)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setError("")
        setIsLoading(true)

        const result = await login(email, password)
        if (result.error) {
            setError(result.error)
        }
        setIsLoading(false)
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
                        OCIA Manager
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Sign in to manage your OCIA program
                    </p>
                </div>

                {/* Form card */}
                <div className="animate-fade-up stagger-1 card-float p-6">
                    <form onSubmit={handleSubmit} className="space-y-4">
                        {error && (
                            <div className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                                {error}
                            </div>
                        )}
                        <div>
                            <label
                                htmlFor="email"
                                className="mb-1 block text-sm font-medium"
                            >
                                Email
                            </label>
                            <input
                                id="email"
                                type="email"
                                placeholder="you@parish.org"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                                className="w-full rounded-xl border border-input bg-surface-2 px-3 py-2.5 text-sm transition-shadow focus:ring-2 focus:ring-gold/40 focus:outline-none"
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="password"
                                className="mb-1 block text-sm font-medium"
                            >
                                Password
                            </label>
                            <input
                                id="password"
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                                className="w-full rounded-xl border border-input bg-surface-2 px-3 py-2.5 text-sm transition-shadow focus:ring-2 focus:ring-gold/40 focus:outline-none"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={isLoading}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-all hover:bg-primary/90 hover:shadow-md disabled:opacity-50"
                        >
                            {isLoading && (
                                <Loader2 size={16} className="animate-spin" />
                            )}
                            Sign In
                        </button>
                    </form>
                </div>

                {/* Demo accounts */}
                <div className="animate-fade-up stagger-2 card-inset p-4">
                    <p className="mb-2 text-xs font-medium text-muted-foreground">
                        Demo accounts (password: "password")
                    </p>
                    <div className="space-y-1 text-xs text-muted-foreground">
                        <button
                            type="button"
                            onClick={() => {
                                setEmail("director@example.org")
                                setPassword("password")
                            }}
                            className="block w-full rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-1 hover:text-foreground"
                        >
                            <span className="font-medium">Director:</span>{" "}
                            director@example.org
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setEmail("catechist@example.org")
                                setPassword("password")
                            }}
                            className="block w-full rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-1 hover:text-foreground"
                        >
                            <span className="font-medium">Catechist:</span>{" "}
                            catechist@example.org
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setEmail("viewer@example.org")
                                setPassword("password")
                            }}
                            className="block w-full rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-1 hover:text-foreground"
                        >
                            <span className="font-medium">Read-only:</span>{" "}
                            viewer@example.org
                        </button>
                    </div>
                </div>
            </div>
        </main>
    )
}
