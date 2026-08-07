import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowLeft } from "lucide-react"
import PageContainer from "@/components/PageContainer"
import { SessionDetailContent } from "@/components/sessions/session-detail-content"

export const Route = createFileRoute("/sessions/$id")({
    component: SessionDetail,
})

function SessionDetail() {
    const { id } = Route.useParams()

    return (
        <PageContainer maxWidth="lg">
            <Link
                to="/sessions"
                className="animate-fade-up mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
                <ArrowLeft size={14} /> Sessions
            </Link>

            <div className="animate-fade-up stagger-1">
                <SessionDetailContent sessionId={id} />
            </div>
        </PageContainer>
    )
}
