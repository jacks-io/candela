import { rankItem } from "@tanstack/match-sorter-utils"
import {
    createFileRoute,
    Link,
    Outlet,
    useMatches,
    useNavigate,
} from "@tanstack/react-router"
import {
    type ColumnFiltersState,
    createColumnHelper,
    flexRender,
    getCoreRowModel,
    getFilteredRowModel,
    getPaginationRowModel,
    getSortedRowModel,
    type PaginationState,
    type SortingState,
    useReactTable,
} from "@tanstack/react-table"
import {
    AlertTriangle,
    ArrowUpDown,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Download,
    LayoutGrid,
    Loader2,
    Mail,
    Phone,
    Plus,
    Search,
    Table2,
    Upload,
    Users,
    X,
} from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { ImportParticipantsModal } from "@/components/import-participants-modal"
import PageContainer from "@/components/PageContainer"
import { Badge } from "@/components/ui/badge"
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { QueryState } from "@/components/ui/query-state"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { useCohorts } from "@/hooks/use-cohorts"
import { useParticipants } from "@/hooks/use-participants"
import { usePersistedState } from "@/hooks/use-persisted-state"
import { useStages } from "@/hooks/use-stages"
import { usePendingCount } from "@/hooks/use-walk-in"
import { useAuth } from "@/lib/auth"
import { exportParticipants } from "@/lib/export"
import type { ParticipantWithRelations } from "@/lib/types"
import { PARTICIPANT_TYPE_SHORT_LABELS, PARTICIPANT_TYPES } from "@/lib/types"

export const Route = createFileRoute("/participants")({
    component: ParticipantsLayout,
})

const columnHelper = createColumnHelper<ParticipantWithRelations>()

const statusVariant = {
    active: "success",
    inactive: "secondary",
    withdrawn: "destructive",
    completed: "default",
    pending: "warning",
} as const

function ParticipantsLayout() {
    const navigate = useNavigate()
    const matches = useMatches()
    const isNewRoute = matches.some((m) => m.routeId === "/participants/new")
    const hasChildRoute = matches.some(
        (m) =>
            m.routeId === "/participants/$id" ||
            m.routeId === "/participants/new",
    )

    // The whole result, not just `data` — the roster below reads its error and
    // pending flags through QueryState.
    const participantsQuery = useParticipants()
    const { data: participants } = participantsQuery
    const { data: stages } = useStages()
    const { data: cohorts } = useCohorts()
    const activeCohort = cohorts?.find((c) => c.isActive)
    const { data: pendingCount } = usePendingCount(activeCohort?.name)

    const cohortHasParticipants = useMemo(
        () =>
            activeCohort
                ? (participants ?? []).some(
                      (p) => p.cohortYear === activeCohort.name,
                  )
                : (participants ?? []).length > 0,
        [participants, activeCohort],
    )

    const [showImport, setShowImport] = useState(false)
    const [viewMode, setViewMode] = usePersistedState<"table" | "cards">(
        "participants:viewMode",
        "table",
    )
    const [globalFilter, setGlobalFilter] = usePersistedState(
        "participants:search",
        "",
    )
    const [sorting, setSorting] = usePersistedState<SortingState>(
        "participants:sorting",
        [{ id: "name", desc: false }],
    )
    const [columnFilters, setColumnFilters] =
        usePersistedState<ColumnFiltersState>("participants:filters", [])
    const [pagination, setPagination] = usePersistedState<PaginationState>(
        "participants:pagination",
        {
            pageIndex: 0,
            pageSize: 10,
        },
    )

    // Always filter by active cohort
    const [cohortFilterSet, setCohortFilterSet] = useState(false)
    useEffect(() => {
        if (!cohortFilterSet && activeCohort) {
            setColumnFilters((prev) => [
                ...prev,
                { id: "cohortYear", value: activeCohort.name },
            ])
            setCohortFilterSet(true)
        }
    }, [activeCohort, cohortFilterSet])

    // Clear "pending" status filter when no pending participants remain
    useEffect(() => {
        if (pendingCount === 0) {
            setColumnFilters((prev) => {
                const statusFilter = prev.find((f) => f.id === "status")
                const current = (statusFilter?.value as string[]) ?? []
                if (current.length === 1 && current[0] === "pending") {
                    return prev.filter((f) => f.id !== "status")
                }
                if (current.includes("pending")) {
                    const next = current.filter((v) => v !== "pending")
                    const rest = prev.filter((f) => f.id !== "status")
                    return next.length
                        ? [...rest, { id: "status", value: next }]
                        : rest
                }
                return prev
            })
        }
    }, [pendingCount])

    // Multi-select filter helpers
    const toggleFilter = (columnId: string, value: string) => {
        setColumnFilters((prev) => {
            const existing = prev.find((f) => f.id === columnId)
            const current = (existing?.value as string[]) ?? []
            const next = current.includes(value)
                ? current.filter((v) => v !== value)
                : [...current, value]
            const rest = prev.filter((f) => f.id !== columnId)
            return next.length ? [...rest, { id: columnId, value: next }] : rest
        })
    }

    const removeFilter = (columnId: string, value: string) => {
        setColumnFilters((prev) => {
            const existing = prev.find((f) => f.id === columnId)
            const current = (existing?.value as string[]) ?? []
            const next = current.filter((v) => v !== value)
            const rest = prev.filter((f) => f.id !== columnId)
            return next.length ? [...rest, { id: columnId, value: next }] : rest
        })
    }

    const clearFilters = () => {
        setColumnFilters((prev) => prev.filter((f) => f.id === "cohortYear"))
        setGlobalFilter("")
    }

    const stageFilterValues =
        (columnFilters.find((f) => f.id === "stage")?.value as string[]) ?? []
    const typeFilterValues =
        (columnFilters.find((f) => f.id === "type")?.value as string[]) ?? []
    const statusFilterValues =
        (columnFilters.find((f) => f.id === "status")?.value as string[]) ?? []

    const pillColors: Record<string, Record<string, string>> = {
        stage: { _default: "border-gold/40 bg-gold/8 text-gold" },
        type: {
            catechumen: "border-info/40 bg-info/8 text-info",
            candidate: "border-chart-4/40 bg-chart-4/8 text-chart-4",
            confirmation_candidate:
                "border-chart-3/40 bg-chart-3/8 text-chart-3",
        },
        status: {
            active: "border-success/40 bg-success/8 text-success",
            inactive:
                "border-muted-foreground/40 bg-muted-foreground/8 text-muted-foreground",
            withdrawn:
                "border-destructive/40 bg-destructive/8 text-destructive",
            completed: "border-primary/40 bg-primary/8 text-primary",
            pending: "border-warning/40 bg-warning/8 text-warning",
        },
    }

    const filterPills = useMemo(() => {
        const pills: Array<{
            id: string
            columnId: string
            value: string
            label: string
            color: string
        }> = []
        for (const f of columnFilters) {
            if (f.id === "cohortYear") continue
            const values = f.value as string[]
            if (!Array.isArray(values)) continue
            for (const v of values) {
                let label = v
                if (f.id === "stage") {
                    label = stages?.find((s) => s.id === v)?.displayName ?? v
                } else if (f.id === "type") {
                    label =
                        PARTICIPANT_TYPE_SHORT_LABELS[
                            v as keyof typeof PARTICIPANT_TYPE_SHORT_LABELS
                        ] ?? v
                } else {
                    label = v.charAt(0).toUpperCase() + v.slice(1)
                }
                const colorMap = pillColors[f.id]
                const color =
                    colorMap?.[v] ??
                    colorMap?._default ??
                    "border-border/60 bg-surface-1"
                pills.push({
                    id: `${f.id}-${v}`,
                    columnId: f.id,
                    value: v,
                    label,
                    color,
                })
            }
        }
        return pills
    }, [columnFilters, stages])

    // Track exiting pills for fade-out animation
    type Pill = (typeof filterPills)[number]
    type PillWithState = Pill & { exiting?: boolean }
    const prevPillsRef = useRef<Pill[]>([])
    const [exitingPills, setExitingPills] = useState<PillWithState[]>([])

    useEffect(() => {
        const currentIds = new Set(filterPills.map((p) => p.id))
        const prev = prevPillsRef.current
        const removed = prev.filter((p) => !currentIds.has(p.id))

        if (removed.length > 0) {
            setExitingPills(removed.map((p) => ({ ...p, exiting: true })))
            const timer = setTimeout(() => setExitingPills([]), 450)
            prevPillsRef.current = filterPills
            return () => clearTimeout(timer)
        }

        prevPillsRef.current = filterPills
    }, [filterPills])

    const allPills: PillWithState[] = [
        ...filterPills.filter((p) => !exitingPills.some((e) => e.id === p.id)),
        ...exitingPills,
    ]

    const columns = [
        columnHelper.accessor((row) => `${row.lastName}, ${row.firstName}`, {
            id: "name",
            header: "Name",
            cell: ({ row }) => (
                <Link
                    to="/participants/$id"
                    params={{ id: row.original.id }}
                    className="font-medium text-primary hover:underline"
                >
                    {row.original.lastName}, {row.original.firstName}
                </Link>
            ),
            sortingFn: "alphanumeric",
        }),
        columnHelper.accessor("type", {
            header: "Type",
            cell: ({ getValue }) => {
                const type = getValue()
                const typeColor =
                    pillColors.type[type] ?? "border-border/60 bg-surface-1"
                const typeLabel =
                    type === "confirmation_candidate" ? "Confirmation" : type
                return (
                    <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${typeColor}`}
                    >
                        {typeLabel}
                    </span>
                )
            },
            filterFn: (row, _columnId, filterValue) => {
                const vals = filterValue as string[]
                if (!vals?.length) return true
                return vals.includes(row.original.type)
            },
        }),
        columnHelper.accessor("currentStage.displayName", {
            id: "stage",
            header: "Stage",
            cell: ({ getValue }) => (
                <span className="text-sm">{getValue()}</span>
            ),
            filterFn: (row, _columnId, filterValue) => {
                const vals = filterValue as string[]
                if (!vals?.length) return true
                return vals.includes(row.original.currentStageId)
            },
        }),
        columnHelper.accessor("status", {
            header: "Status",
            cell: ({ getValue }) => {
                const status = getValue()
                return (
                    <Badge
                        variant={statusVariant[status]}
                        className="capitalize"
                    >
                        {status}
                    </Badge>
                )
            },
            filterFn: (row, _columnId, filterValue) => {
                const vals = filterValue as string[]
                if (!vals?.length) return true
                return vals.includes(row.original.status)
            },
        }),
        columnHelper.accessor("email", {
            header: "Email",
            cell: ({ getValue }) => (
                <span className="text-sm text-muted-foreground">
                    {getValue() ?? "—"}
                </span>
            ),
        }),
        columnHelper.accessor("phone", {
            header: "Phone",
            cell: ({ getValue }) => (
                <span className="text-sm text-muted-foreground">
                    {getValue() ?? "—"}
                </span>
            ),
        }),
        columnHelper.accessor("cohortYear", {
            id: "cohortYear",
            header: "Cohort",
            filterFn: "equals",
        }),
        columnHelper.display({
            id: "actions",
            cell: ({ row }) => (
                <Link
                    to="/participants/$id"
                    params={{ id: row.original.id }}
                    className="inline-flex items-center rounded-md p-1 hover:bg-accent transition-colors"
                >
                    <ChevronRight size={16} />
                </Link>
            ),
        }),
    ]

    const table = useReactTable({
        data: participants ?? [],
        columns,
        state: {
            globalFilter,
            sorting,
            columnFilters,
            pagination,
            columnVisibility: { cohortYear: false },
        },
        onGlobalFilterChange: setGlobalFilter,
        onSortingChange: setSorting,
        onColumnFiltersChange: setColumnFilters,
        onPaginationChange: setPagination,
        globalFilterFn: (row, _columnId, filterValue) => {
            const search = filterValue as string
            const name = `${row.original.firstName} ${row.original.lastName}`
            return rankItem(name, search).passed
        },
        getCoreRowModel: getCoreRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getSortedRowModel: getSortedRowModel(),
        getPaginationRowModel: getPaginationRowModel(),
    })

    return (
        <PageContainer>
            <div className="animate-fade-up mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-3xl font-bold leading-tight tracking-tight md:text-4xl">
                        Participants
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        {table.getFilteredRowModel().rows.length} participants
                    </p>
                </div>
                <div className="flex gap-2">
                    <ImportButton onClick={() => setShowImport(true)} />
                    <ExportRosterButton participants={participants ?? []} />
                    <Link
                        to="/participants/new"
                        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                        <Plus size={16} />
                        Add Participant
                    </Link>
                </div>
            </div>

            {/* Pending Walk-In Banner */}
            {(pendingCount ?? 0) > 0 && (
                <div className="animate-fade-up stagger-1 mb-4 flex items-center justify-between rounded-xl border border-warning/30 bg-warning/5 px-4 py-3">
                    <div className="flex items-center gap-3">
                        <AlertTriangle size={18} className="text-warning" />
                        <span className="text-sm font-medium text-warning">
                            {pendingCount} new walk-in
                            {pendingCount === 1 ? "" : "s"} awaiting review
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            setColumnFilters((prev) => {
                                const rest = prev.filter(
                                    (f) => f.id !== "status",
                                )
                                return [
                                    ...rest,
                                    { id: "status", value: ["pending"] },
                                ]
                            })
                        }}
                        className="rounded-lg bg-warning/10 px-3 py-1.5 text-sm font-medium text-warning hover:bg-warning/20 transition-colors"
                    >
                        Review
                    </button>
                </div>
            )}

            {/* Search and Filters */}
            <div className="animate-fade-up stagger-1 mb-4 flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                    <Search
                        size={16}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                        type="text"
                        placeholder="Search by name..."
                        value={globalFilter}
                        onChange={(e) => setGlobalFilter(e.target.value)}
                        className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm"
                    />
                </div>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button className="inline-flex items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 text-sm">
                            Stage
                            {stageFilterValues.length > 0 && (
                                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                                    {stageFilterValues.length}
                                </span>
                            )}
                            <ChevronDown
                                size={14}
                                className="text-muted-foreground"
                            />
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-56">
                        <DropdownMenuLabel className="text-xs text-muted-foreground">
                            OCIA
                        </DropdownMenuLabel>
                        {(stages ?? [])
                            .filter((s) => s.track === "ocia")
                            .map((s) => (
                                <DropdownMenuCheckboxItem
                                    key={s.id}
                                    checked={stageFilterValues.includes(s.id)}
                                    onCheckedChange={() =>
                                        toggleFilter("stage", s.id)
                                    }
                                    onSelect={(e) => e.preventDefault()}
                                >
                                    {s.displayName}
                                </DropdownMenuCheckboxItem>
                            ))}
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel className="text-xs text-muted-foreground">
                            Confirmation
                        </DropdownMenuLabel>
                        {(stages ?? [])
                            .filter((s) => s.track === "confirmation")
                            .map((s) => (
                                <DropdownMenuCheckboxItem
                                    key={s.id}
                                    checked={stageFilterValues.includes(s.id)}
                                    onCheckedChange={() =>
                                        toggleFilter("stage", s.id)
                                    }
                                    onSelect={(e) => e.preventDefault()}
                                >
                                    {s.displayName}
                                </DropdownMenuCheckboxItem>
                            ))}
                    </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button className="inline-flex items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 text-sm">
                            Type
                            {typeFilterValues.length > 0 && (
                                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                                    {typeFilterValues.length}
                                </span>
                            )}
                            <ChevronDown
                                size={14}
                                className="text-muted-foreground"
                            />
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                        {PARTICIPANT_TYPES.map((t) => (
                            <DropdownMenuCheckboxItem
                                key={t}
                                checked={typeFilterValues.includes(t)}
                                onCheckedChange={() => toggleFilter("type", t)}
                                onSelect={(e) => e.preventDefault()}
                            >
                                {PARTICIPANT_TYPE_SHORT_LABELS[t]}
                            </DropdownMenuCheckboxItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button className="inline-flex items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 text-sm">
                            Status
                            {statusFilterValues.length > 0 && (
                                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                                    {statusFilterValues.length}
                                </span>
                            )}
                            <ChevronDown
                                size={14}
                                className="text-muted-foreground"
                            />
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                        {[
                            "active",
                            "inactive",
                            "withdrawn",
                            "completed",
                            "pending",
                        ].map((s) => (
                            <DropdownMenuCheckboxItem
                                key={s}
                                checked={statusFilterValues.includes(s)}
                                onCheckedChange={() =>
                                    toggleFilter("status", s)
                                }
                                onSelect={(e) => e.preventDefault()}
                                className="capitalize"
                            >
                                {s}
                            </DropdownMenuCheckboxItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
                {viewMode === "cards" &&
                    (() => {
                        const isDesc =
                            sorting.find((s) => s.id === "name")?.desc ?? false
                        return (
                            <button
                                type="button"
                                onClick={() => {
                                    const current = sorting.find(
                                        (s) => s.id === "name",
                                    )
                                    setSorting([
                                        {
                                            id: "name",
                                            desc: current
                                                ? !current.desc
                                                : false,
                                        },
                                    ])
                                }}
                                className="sort-btn inline-flex items-center gap-1.5 rounded-lg border border-input bg-background px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
                            >
                                <ArrowUpDown
                                    size={14}
                                    className="sort-icon shrink-0"
                                    data-desc={isDesc}
                                />
                                <span
                                    className="sort-label"
                                    key={isDesc ? "desc" : "asc"}
                                >
                                    {isDesc ? "Z\u2013A" : "A\u2013Z"}
                                </span>
                            </button>
                        )
                    })()}
                <div className="flex rounded-lg border border-input bg-background p-0.5">
                    <button
                        type="button"
                        onClick={() => setViewMode("table")}
                        className={`flex items-center justify-center rounded-md px-2.5 py-1.5 transition-colors ${viewMode === "table" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                    >
                        <Table2 size={16} />
                    </button>
                    <button
                        type="button"
                        onClick={() => setViewMode("cards")}
                        className={`flex items-center justify-center rounded-md px-2.5 py-1.5 transition-colors ${viewMode === "cards" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                    >
                        <LayoutGrid size={16} />
                    </button>
                </div>
            </div>

            {/* Active filter pills */}
            <div
                className="grid transition-all duration-500 ease-[cubic-bezier(0.25,0.1,0.25,1)]"
                style={{
                    gridTemplateRows: filterPills.length > 0 ? "1fr" : "0fr",
                }}
            >
                <div className="overflow-hidden">
                    <div className="mb-4 flex flex-wrap items-center gap-2 pt-0.5">
                        {allPills.map((pill) => (
                            <button
                                key={pill.id}
                                type="button"
                                onClick={() =>
                                    !pill.exiting &&
                                    removeFilter(pill.columnId, pill.value)
                                }
                                className={`group inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors duration-200 hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive ${pill.color} ${pill.exiting ? "animate-pill-out pointer-events-none" : "animate-pill-in"}`}
                            >
                                {pill.label}
                                <X
                                    size={12}
                                    className="opacity-50 transition-opacity group-hover:opacity-100"
                                />
                            </button>
                        ))}
                        {filterPills.length > 0 && (
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="animate-pill-in px-2 py-1 text-xs text-muted-foreground/60 transition-colors hover:text-foreground"
                            >
                                Clear all
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/*
                Loading · error · empty · data, in that order — and error ahead
                of empty is the point. Before this, a failed fetch fell through
                to "No participants yet — get started by adding your first OCIA
                participant" while the network was down, inviting a director to
                re-enter a roster that already exists (BACKLOG UX-1).
            */}
            <QueryState
                query={participantsQuery}
                error="the participant roster"
                pending={
                    <div className="flex items-center justify-center py-12">
                        <Loader2 className="animate-spin text-muted-foreground" />
                    </div>
                }
                empty={
                    <div className="card-inset p-12 text-center">
                        <Users
                            size={32}
                            className="mx-auto mb-3 text-muted-foreground/50"
                        />
                        <p className="font-medium text-muted-foreground">
                            No participants yet
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground/70">
                            Get started by adding your first OCIA participant.
                        </p>
                        <Link
                            to="/participants/new"
                            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                        >
                            <Plus size={16} />
                            Add your first participant
                        </Link>
                    </div>
                }
            >
                {() => (
                    <div className="animate-fade-up stagger-2">
                        {table.getRowModel().rows.length > 0 ? (
                            <>
                                {viewMode === "table" ? (
                                    <>
                                        {/* Desktop table */}
                                        <div className="card-elevated hidden overflow-hidden md:block">
                                            <table className="w-full text-sm">
                                                <thead>
                                                    {table
                                                        .getHeaderGroups()
                                                        .map((hg) => (
                                                            <tr
                                                                key={hg.id}
                                                                className="border-b border-border bg-muted/50"
                                                            >
                                                                {hg.headers.map(
                                                                    (
                                                                        header,
                                                                    ) => (
                                                                        <th
                                                                            key={
                                                                                header.id
                                                                            }
                                                                            className="px-4 py-3 text-left font-medium text-muted-foreground"
                                                                        >
                                                                            {header.isPlaceholder ? null : (
                                                                                <button
                                                                                    type="button"
                                                                                    className="inline-flex items-center gap-1"
                                                                                    onClick={header.column.getToggleSortingHandler()}
                                                                                >
                                                                                    {flexRender(
                                                                                        header
                                                                                            .column
                                                                                            .columnDef
                                                                                            .header,
                                                                                        header.getContext(),
                                                                                    )}
                                                                                    {header.column.getCanSort() && (
                                                                                        <ArrowUpDown
                                                                                            size={
                                                                                                14
                                                                                            }
                                                                                            className="text-muted-foreground/50"
                                                                                        />
                                                                                    )}
                                                                                </button>
                                                                            )}
                                                                        </th>
                                                                    ),
                                                                )}
                                                            </tr>
                                                        ))}
                                                </thead>
                                                <tbody>
                                                    {table
                                                        .getRowModel()
                                                        .rows.map((row) => (
                                                            <tr
                                                                key={row.id}
                                                                className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                                                            >
                                                                {row
                                                                    .getVisibleCells()
                                                                    .map(
                                                                        (
                                                                            cell,
                                                                        ) => (
                                                                            <td
                                                                                key={
                                                                                    cell.id
                                                                                }
                                                                                className="px-4 py-3"
                                                                            >
                                                                                {flexRender(
                                                                                    cell
                                                                                        .column
                                                                                        .columnDef
                                                                                        .cell,
                                                                                    cell.getContext(),
                                                                                )}
                                                                            </td>
                                                                        ),
                                                                    )}
                                                            </tr>
                                                        ))}
                                                </tbody>
                                            </table>
                                        </div>

                                        {/* Mobile cards (table mode falls back to cards on small screens) */}
                                        <div className="flex flex-col gap-2 md:hidden">
                                            {table
                                                .getRowModel()
                                                .rows.map((row) => {
                                                    const p = row.original
                                                    const borderColor =
                                                        p.type === "catechumen"
                                                            ? "border-l-info"
                                                            : p.type ===
                                                                "confirmation_candidate"
                                                              ? "border-l-chart-3"
                                                              : "border-l-chart-4"
                                                    return (
                                                        <Link
                                                            key={p.id}
                                                            to="/participants/$id"
                                                            params={{
                                                                id: p.id,
                                                            }}
                                                            className={`card-elevated flex items-center justify-between border-l-[3px] p-4 transition-colors ${borderColor}`}
                                                        >
                                                            <div className="min-w-0 flex-1">
                                                                <span className="font-medium">
                                                                    {p.lastName}
                                                                    ,{" "}
                                                                    {
                                                                        p.firstName
                                                                    }
                                                                </span>
                                                                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                                                    <Badge
                                                                        variant={
                                                                            statusVariant[
                                                                                p
                                                                                    .status
                                                                            ]
                                                                        }
                                                                        className="capitalize text-xs"
                                                                    >
                                                                        {
                                                                            p.status
                                                                        }
                                                                    </Badge>
                                                                    <span className="inline-flex items-center rounded-full border border-gold/30 bg-gold/8 px-2 py-0.5 text-xs font-medium text-gold">
                                                                        {
                                                                            p
                                                                                .currentStage
                                                                                .displayName
                                                                        }
                                                                    </span>
                                                                </div>
                                                            </div>
                                                            <ChevronRight
                                                                size={18}
                                                                className="ml-2 shrink-0 text-muted-foreground"
                                                            />
                                                        </Link>
                                                    )
                                                })}
                                        </div>
                                    </>
                                ) : (
                                    /* Card grid view */
                                    <>
                                        <div className="mb-3 flex items-center gap-4 text-xs text-muted-foreground">
                                            <div className="flex items-center gap-1.5">
                                                <span className="inline-block h-3 w-3 rounded-sm border-l-[3px] border-l-info bg-info/10" />
                                                Catechumen
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <span className="inline-block h-3 w-3 rounded-sm border-l-[3px] border-l-chart-4 bg-chart-4/10" />
                                                Candidate
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <span className="inline-block h-3 w-3 rounded-sm border-l-[3px] border-l-chart-3 bg-chart-3/10" />
                                                Confirmation
                                            </div>
                                        </div>
                                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                            {table
                                                .getRowModel()
                                                .rows.map((row) => {
                                                    const p = row.original
                                                    const initials = `${p.firstName[0]}${p.lastName[0]}`
                                                    const borderColor =
                                                        p.type === "catechumen"
                                                            ? "border-l-info"
                                                            : p.type ===
                                                                "confirmation_candidate"
                                                              ? "border-l-chart-3"
                                                              : "border-l-chart-4"
                                                    const avatarColor =
                                                        p.type === "catechumen"
                                                            ? "bg-info/10 text-info"
                                                            : p.type ===
                                                                "confirmation_candidate"
                                                              ? "bg-chart-3/10 text-chart-3"
                                                              : "bg-chart-4/10 text-chart-4"
                                                    return (
                                                        <Link
                                                            key={p.id}
                                                            to="/participants/$id"
                                                            params={{
                                                                id: p.id,
                                                            }}
                                                            className={`card-elevated group flex items-start gap-4 border-l-[3px] p-5 transition-all duration-200 hover:-translate-y-0.5 ${borderColor}`}
                                                        >
                                                            <div
                                                                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold ${avatarColor}`}
                                                                style={{
                                                                    fontFamily:
                                                                        "var(--font-heading)",
                                                                }}
                                                            >
                                                                {initials}
                                                            </div>
                                                            <div className="min-w-0 flex-1">
                                                                <span
                                                                    className="text-base font-semibold leading-tight"
                                                                    style={{
                                                                        fontFamily:
                                                                            "var(--font-heading)",
                                                                    }}
                                                                >
                                                                    {
                                                                        p.firstName
                                                                    }{" "}
                                                                    {p.lastName}
                                                                </span>
                                                                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                                    <Badge
                                                                        variant={
                                                                            statusVariant[
                                                                                p
                                                                                    .status
                                                                            ]
                                                                        }
                                                                        className="capitalize text-xs"
                                                                    >
                                                                        {
                                                                            p.status
                                                                        }
                                                                    </Badge>
                                                                    <span className="inline-flex items-center rounded-full border border-gold/30 bg-gold/8 px-2 py-0.5 text-xs font-medium text-gold">
                                                                        {
                                                                            p
                                                                                .currentStage
                                                                                ?.displayName
                                                                        }
                                                                    </span>
                                                                </div>
                                                                {(p.email ||
                                                                    p.phone) && (
                                                                    <div className="mt-2.5 space-y-1 text-xs text-muted-foreground">
                                                                        {p.email && (
                                                                            <div className="flex items-center gap-1.5 truncate">
                                                                                <Mail
                                                                                    size={
                                                                                        12
                                                                                    }
                                                                                    className="shrink-0"
                                                                                />
                                                                                {
                                                                                    p.email
                                                                                }
                                                                            </div>
                                                                        )}
                                                                        {p.phone && (
                                                                            <div className="flex items-center gap-1.5">
                                                                                <Phone
                                                                                    size={
                                                                                        12
                                                                                    }
                                                                                    className="shrink-0"
                                                                                />
                                                                                {
                                                                                    p.phone
                                                                                }
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <ChevronRight
                                                                size={16}
                                                                className="mt-1 shrink-0 text-muted-foreground/40 transition-colors group-hover:text-muted-foreground"
                                                            />
                                                        </Link>
                                                    )
                                                })}
                                        </div>
                                    </>
                                )}
                            </>
                        ) : /* Empty state */
                        !cohortHasParticipants ? (
                            <div className="card-inset p-12 text-center">
                                <Users
                                    size={32}
                                    className="mx-auto mb-3 text-muted-foreground/50"
                                />
                                <p className="font-medium text-muted-foreground">
                                    No participants yet
                                </p>
                                <p className="mt-1 text-sm text-muted-foreground/70">
                                    Get started by adding your first OCIA
                                    participant.
                                </p>
                                <Link
                                    to="/participants/new"
                                    className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                                >
                                    <Plus size={16} />
                                    Add your first participant
                                </Link>
                            </div>
                        ) : (
                            <div className="card-inset p-12 text-center">
                                <Search
                                    size={32}
                                    className="mx-auto mb-3 text-muted-foreground/50"
                                />
                                <p className="font-medium text-muted-foreground">
                                    No participants match your filters
                                </p>
                                <p className="mt-1 text-sm text-muted-foreground/70">
                                    Try adjusting your search or clearing the
                                    filters above.
                                </p>
                                <button
                                    type="button"
                                    onClick={clearFilters}
                                    className="mt-4 inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent transition-colors"
                                >
                                    Clear all filters
                                </button>
                            </div>
                        )}

                        {/* Pagination */}
                        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                <span>
                                    Showing{" "}
                                    {table.getState().pagination.pageIndex *
                                        table.getState().pagination.pageSize +
                                        1}
                                    –
                                    {Math.min(
                                        (table.getState().pagination.pageIndex +
                                            1) *
                                            table.getState().pagination
                                                .pageSize,
                                        table.getFilteredRowModel().rows.length,
                                    )}{" "}
                                    of {table.getFilteredRowModel().rows.length}
                                </span>
                                <Select
                                    value={String(
                                        table.getState().pagination.pageSize,
                                    )}
                                    onValueChange={(v) =>
                                        table.setPageSize(Number(v))
                                    }
                                >
                                    <SelectTrigger
                                        size="sm"
                                        className="rounded-lg"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {[10, 25, 50, 100].map((size) => (
                                            <SelectItem
                                                key={size}
                                                value={String(size)}
                                            >
                                                {size} / page
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => table.previousPage()}
                                    disabled={!table.getCanPreviousPage()}
                                    className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-accent transition-colors disabled:opacity-40 disabled:pointer-events-none"
                                >
                                    <ChevronLeft size={14} />
                                    Prev
                                </button>
                                <span className="px-3 text-sm text-muted-foreground">
                                    Page{" "}
                                    {table.getState().pagination.pageIndex + 1}{" "}
                                    of {table.getPageCount()}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => table.nextPage()}
                                    disabled={!table.getCanNextPage()}
                                    className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-accent transition-colors disabled:opacity-40 disabled:pointer-events-none"
                                >
                                    Next
                                    <ChevronRight size={14} />
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </QueryState>

            <ImportParticipantsModal
                open={showImport}
                onClose={() => setShowImport(false)}
            />

            {/* Sheet overlay for child routes (new / $id) */}
            <Sheet
                open={hasChildRoute}
                onOpenChange={(open) => {
                    if (!open) navigate({ to: "/participants" })
                }}
            >
                <SheetContent
                    side="right"
                    className={`p-0 sheet-slide ${isNewRoute ? "w-[90vw] sm:w-[50vw] sm:max-w-2xl" : "w-[90vw] sm:w-[80vw] sm:max-w-5xl"}`}
                    showCloseButton={false}
                >
                    <SheetTitle className="sr-only">
                        Participant Details
                    </SheetTitle>
                    <div className="h-full overflow-y-auto px-6 py-6">
                        <Outlet />
                    </div>
                </SheetContent>
            </Sheet>
        </PageContainer>
    )
}

function ImportButton({ onClick }: { onClick: () => void }) {
    const { hasPermission } = useAuth()
    if (!hasPermission("participants:write")) return null
    return (
        <button
            type="button"
            onClick={onClick}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-accent transition-colors"
        >
            <Upload size={16} />
            Import
        </button>
    )
}

function ExportRosterButton({
    participants,
}: {
    participants: ParticipantWithRelations[]
}) {
    const { hasPermission } = useAuth()
    if (!hasPermission("export")) return null
    return (
        <button
            type="button"
            onClick={() => exportParticipants(participants)}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-accent transition-colors"
        >
            <Download size={16} />
            Export
        </button>
    )
}
