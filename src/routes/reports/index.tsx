import { createFileRoute } from "@tanstack/react-router"
import { Download, FileSpreadsheet, FileText, Upload } from "lucide-react"
import PageContainer from "@/components/PageContainer"

export const Route = createFileRoute("/reports/")({
    component: ReportsPage,
})

function ReportsPage() {
    return (
        <PageContainer maxWidth="lg">
            <div className="animate-fade-up mb-8">
                <h1 className="text-3xl font-bold leading-tight tracking-tight md:text-4xl">
                    Reports
                </h1>
                <p className="text-sm text-muted-foreground">
                    Generate reports and export data
                </p>
            </div>

            <div className="animate-fade-up stagger-1 grid grid-cols-1 gap-4 md:grid-cols-2">
                <ReportCard
                    icon={<FileText size={24} />}
                    title="Roster by Stage"
                    description="Generate a PDF roster of participants filtered by stage"
                    action="Generate PDF"
                />
                <ReportCard
                    icon={<FileSpreadsheet size={24} />}
                    title="Attendance Summary"
                    description="Export attendance records as CSV or Excel"
                    action="Export"
                />
                <ReportCard
                    icon={<FileText size={24} />}
                    title="Sacrament Records"
                    description="Generate PDF of sacraments received per participant"
                    action="Generate PDF"
                />
                <ReportCard
                    icon={<Download size={24} />}
                    title="Full Data Export"
                    description="Export all participant data as CSV"
                    action="Export CSV"
                />
                <ReportCard
                    icon={<Upload size={24} />}
                    title="Import from CSV"
                    description="Import participants from a CSV file"
                    action="Upload CSV"
                />
            </div>
        </PageContainer>
    )
}

function ReportCard({
    icon,
    title,
    description,
    action,
}: {
    icon: React.ReactNode
    title: string
    description: string
    action: string
}) {
    return (
        <div className="card-elevated flex flex-col p-6">
            <div className="mb-3 text-muted-foreground">{icon}</div>
            <h3 className="mb-1 text-lg font-semibold leading-snug">{title}</h3>
            <p className="mb-4 flex-1 text-sm text-muted-foreground">
                {description}
            </p>
            <button className="self-start rounded-lg border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-accent transition-colors">
                {action}
            </button>
        </div>
    )
}
