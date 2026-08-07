import {
    AlertCircle,
    AlertTriangle,
    CheckCircle2,
    Download,
    FileUp,
    Loader2,
    Upload,
    X,
} from "lucide-react"
import { useCallback, useMemo, useRef, useState } from "react"
import { useCohorts } from "@/hooks/use-cohorts"
import { useCreateParticipant, useParticipants } from "@/hooks/use-participants"
import { useStages } from "@/hooks/use-stages"
import { useAuth } from "@/lib/auth"
import {
    detectDuplicates,
    downloadImportTemplate,
    type ParsedRow,
    type ParseResult,
    parseImportFile,
} from "@/lib/csv-import"
import type { Stage } from "@/lib/types"

type Step = "upload" | "review" | "importing"

const ACCEPTED_EXTENSIONS = [".csv", ".xlsx", ".xls"]
const ACCEPT_ATTR = ".csv,.xlsx,.xls"

function hasValidExtension(name: string): boolean {
    return ACCEPTED_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext))
}

export function ImportParticipantsModal({
    open,
    onClose,
}: {
    open: boolean
    onClose: () => void
}) {
    const { user } = useAuth()
    const { data: stages } = useStages()
    const { data: cohorts } = useCohorts()
    const { data: participants } = useParticipants()
    const createParticipant = useCreateParticipant()

    const activeCohort = cohorts?.find((c) => c.isActive)

    const [step, setStep] = useState<Step>("upload")
    const [parseResult, setParseResult] = useState<ParseResult | null>(null)
    const [fileName, setFileName] = useState("")
    const [fileSize, setFileSize] = useState(0)
    const [dragOver, setDragOver] = useState(false)
    const [parsing, setParsing] = useState(false)
    const [importProgress, setImportProgress] = useState(0)
    const [importTotal, setImportTotal] = useState(0)
    const [importDone, setImportDone] = useState(false)
    const [importErrors, setImportErrors] = useState<string[]>([])
    const [excludedRows, setExcludedRows] = useState<Set<number>>(new Set())
    const fileInputRef = useRef<HTMLInputElement>(null)

    const reset = useCallback(() => {
        setStep("upload")
        setParseResult(null)
        setFileName("")
        setFileSize(0)
        setDragOver(false)
        setParsing(false)
        setImportProgress(0)
        setImportTotal(0)
        setImportDone(false)
        setImportErrors([])
        setExcludedRows(new Set())
    }, [])

    const handleClose = useCallback(() => {
        reset()
        onClose()
    }, [onClose, reset])

    const handleFile = useCallback(
        async (file: File) => {
            if (!stages || !activeCohort || !user) return
            setFileName(file.name)
            setFileSize(file.size)
            setParsing(true)

            try {
                const result = await parseImportFile(
                    file,
                    stages,
                    activeCohort.name,
                    user.parishId,
                )

                // Run duplicate detection against existing participants
                if (participants?.length) {
                    detectDuplicates(result.rows, participants)
                }

                // Auto-exclude duplicate rows
                const autoExcluded = new Set<number>()
                for (const row of result.rows) {
                    if (row.duplicateOf) {
                        autoExcluded.add(row.rowNumber)
                    }
                }
                setExcludedRows(autoExcluded)

                setParseResult(result)
                setStep("review")
            } finally {
                setParsing(false)
            }
        },
        [stages, activeCohort, user, participants],
    )

    const handleDrop = useCallback(
        (e: React.DragEvent) => {
            e.preventDefault()
            setDragOver(false)
            const file = e.dataTransfer.files[0]
            if (file && hasValidExtension(file.name)) {
                handleFile(file)
            }
        },
        [handleFile],
    )

    const handleFileInput = useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            const file = e.target.files?.[0]
            if (file) handleFile(file)
        },
        [handleFile],
    )

    const toggleRow = useCallback((rowNumber: number) => {
        setExcludedRows((prev) => {
            const next = new Set(prev)
            if (next.has(rowNumber)) {
                next.delete(rowNumber)
            } else {
                next.add(rowNumber)
            }
            return next
        })
    }, [])

    const duplicateCount = useMemo(
        () => parseResult?.rows.filter((r) => r.duplicateOf).length ?? 0,
        [parseResult],
    )

    const handleImport = useCallback(async () => {
        if (!parseResult) return
        const importableRows = parseResult.rows.filter(
            (r) => r.valid && !excludedRows.has(r.rowNumber),
        )
        setStep("importing")
        setImportTotal(importableRows.length)
        setImportProgress(0)
        setImportDone(false)

        const errors: string[] = []

        for (let i = 0; i < importableRows.length; i++) {
            const row = importableRows[i]
            try {
                await createParticipant.mutateAsync({
                    ...row.data,
                    createdBy: user!.id,
                })
            } catch (err) {
                errors.push(
                    `Row ${row.rowNumber}: ${err instanceof Error ? err.message : "Unknown error"}`,
                )
            }
            setImportProgress(i + 1)
        }

        setImportErrors(errors)
        setImportDone(true)
    }, [parseResult, createParticipant, excludedRows])

    const handleTemplateDownload = useCallback(() => {
        if (stages) downloadImportTemplate(stages)
    }, [stages])

    const validCount = useMemo(() => {
        if (!parseResult) return 0
        return parseResult.rows.filter(
            (r) => r.valid && !excludedRows.has(r.rowNumber),
        ).length
    }, [parseResult, excludedRows])

    if (!open) return null

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-2xl rounded-xl border border-border bg-card shadow-lg">
                {/* Header */}
                <div className="flex items-center justify-between border-b border-border px-6 py-4">
                    <h2 className="text-xl font-semibold leading-snug">
                        {step === "upload" && "Import Participants"}
                        {step === "review" && "Review Import"}
                        {step === "importing" && "Import Progress"}
                    </h2>
                    <button
                        type="button"
                        onClick={handleClose}
                        className="rounded-lg p-1 hover:bg-accent transition-colors"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Content */}
                <div className="px-6 py-5">
                    {step === "upload" && (
                        <UploadStep
                            dragOver={dragOver}
                            parsing={parsing}
                            fileInputRef={fileInputRef}
                            fileName={fileName}
                            fileSize={fileSize}
                            onTemplateDownload={handleTemplateDownload}
                            onDragOver={(e) => {
                                e.preventDefault()
                                setDragOver(true)
                            }}
                            onDragLeave={() => setDragOver(false)}
                            onDrop={handleDrop}
                            onFileInput={handleFileInput}
                            onBrowse={() => fileInputRef.current?.click()}
                        />
                    )}

                    {step === "review" && parseResult && (
                        <ReviewStep
                            result={parseResult}
                            stages={stages ?? []}
                            excludedRows={excludedRows}
                            onToggleRow={toggleRow}
                            duplicateCount={duplicateCount}
                        />
                    )}

                    {step === "importing" && (
                        <ImportingStep
                            progress={importProgress}
                            total={importTotal}
                            done={importDone}
                            errors={importErrors}
                            skipped={
                                (parseResult?.totalInvalid ?? 0) +
                                excludedRows.size
                            }
                        />
                    )}
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-4">
                    {step === "upload" && (
                        <button
                            type="button"
                            onClick={handleClose}
                            className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
                        >
                            Cancel
                        </button>
                    )}

                    {step === "review" && (
                        <>
                            <button
                                type="button"
                                onClick={reset}
                                className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
                            >
                                Back
                            </button>
                            <button
                                type="button"
                                onClick={handleImport}
                                disabled={validCount === 0}
                                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:pointer-events-none"
                            >
                                <Upload size={16} />
                                Import {validCount} Participant
                                {validCount !== 1 ? "s" : ""}
                            </button>
                        </>
                    )}

                    {step === "importing" && importDone && (
                        <button
                            type="button"
                            onClick={handleClose}
                            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                        >
                            Done
                        </button>
                    )}
                </div>
            </div>
        </div>
    )
}

// ============================================================================
// Step Components
// ============================================================================

function UploadStep({
    dragOver,
    parsing,
    fileInputRef,
    fileName,
    fileSize,
    onTemplateDownload,
    onDragOver,
    onDragLeave,
    onDrop,
    onFileInput,
    onBrowse,
}: {
    dragOver: boolean
    parsing: boolean
    fileInputRef: React.RefObject<HTMLInputElement | null>
    fileName: string
    fileSize: number
    onTemplateDownload: () => void
    onDragOver: (e: React.DragEvent) => void
    onDragLeave: () => void
    onDrop: (e: React.DragEvent) => void
    onFileInput: (e: React.ChangeEvent<HTMLInputElement>) => void
    onBrowse: () => void
}) {
    return (
        <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
                Upload a CSV or Excel file with participant data. The Excel
                template includes dropdown menus for Type, Stage, and Status.
            </p>

            <button
                type="button"
                onClick={onTemplateDownload}
                className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-accent transition-colors"
            >
                <Download size={16} />
                Download Template (.xlsx)
            </button>

            {/* Drop zone */}
            <div
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                onClick={onBrowse}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 transition-colors ${
                    dragOver
                        ? "border-primary bg-primary/5"
                        : "border-border hover:border-primary/50 hover:bg-muted/30"
                }`}
            >
                {parsing ? (
                    <Loader2
                        size={32}
                        className="mb-3 animate-spin text-primary"
                    />
                ) : (
                    <FileUp
                        size={32}
                        className="mb-3 text-muted-foreground/50"
                    />
                )}
                <p className="text-sm font-medium">
                    {parsing ? "Reading file..." : "Drag & drop a file here"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                    .xlsx, .xls, or .csv
                </p>
                <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPT_ATTR}
                    onChange={onFileInput}
                    className="hidden"
                />
            </div>

            {fileName && !parsing && (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
                    <FileUp size={14} className="text-muted-foreground" />
                    <span className="font-medium">{fileName}</span>
                    <span className="text-muted-foreground">
                        ({(fileSize / 1024).toFixed(1)} KB)
                    </span>
                </div>
            )}
        </div>
    )
}

function ReviewStep({
    result,
    stages,
    excludedRows,
    onToggleRow,
    duplicateCount,
}: {
    result: ParseResult
    stages: Stage[]
    excludedRows: Set<number>
    onToggleRow: (rowNumber: number) => void
    duplicateCount: number
}) {
    return (
        <div className="space-y-4">
            {!result.headerValid && (
                <div className="flex items-start gap-2 rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-3 py-2 text-sm text-yellow-700 dark:text-yellow-400">
                    <AlertCircle size={16} className="mt-0.5 shrink-0" />
                    <span>
                        Some expected headers are missing. Check that your file
                        matches the template format.
                    </span>
                </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-medium">
                    {result.rows.length} row
                    {result.rows.length !== 1 ? "s" : ""} found
                </span>
                <span className="text-green-600 dark:text-green-400">
                    {result.totalValid} valid
                </span>
                {result.totalInvalid > 0 && (
                    <span className="text-red-600 dark:text-red-400">
                        {result.totalInvalid} with errors
                    </span>
                )}
                {duplicateCount > 0 && (
                    <span className="text-amber-600 dark:text-amber-400">
                        {duplicateCount} possible duplicate
                        {duplicateCount !== 1 ? "s" : ""}
                    </span>
                )}
            </div>

            {/* Scrollable table */}
            <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
                <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-muted/80 backdrop-blur-sm">
                        <tr className="border-b border-border">
                            <th className="w-10 px-2 py-2 text-center font-medium text-muted-foreground">
                                <span className="sr-only">Include</span>
                            </th>
                            <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                                #
                            </th>
                            <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                                Last Name
                            </th>
                            <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                                First Name
                            </th>
                            <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                                Type
                            </th>
                            <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                                Stage
                            </th>
                            <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                                Status
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        {result.rows.map((row) => (
                            <ReviewRow
                                key={row.rowNumber}
                                row={row}
                                stages={stages}
                                excluded={excludedRows.has(row.rowNumber)}
                                onToggle={() => onToggleRow(row.rowNumber)}
                            />
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}

function ReviewRow({
    row,
    stages,
    excluded,
    onToggle,
}: {
    row: ParsedRow
    stages: Stage[]
    excluded: boolean
    onToggle: () => void
}) {
    const stageName =
        stages.find((s) => s.id === row.data.currentStageId)?.displayName ?? "—"

    const isDuplicate = row.duplicateOf !== null
    const canToggle = row.valid || isDuplicate

    let rowBg = ""
    if (!row.valid && !isDuplicate) {
        rowBg = "bg-red-500/5"
    } else if (isDuplicate) {
        rowBg = "bg-amber-500/5"
    }

    return (
        <>
            <tr className={`border-b border-border last:border-0 ${rowBg}`}>
                <td className="px-2 py-2 text-center">
                    <input
                        type="checkbox"
                        checked={canToggle && !excluded}
                        disabled={!canToggle}
                        onChange={onToggle}
                        className="h-3.5 w-3.5 rounded border-border accent-primary disabled:opacity-30"
                    />
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                    {row.rowNumber}
                </td>
                <td className="px-3 py-2">{row.data.lastName || "—"}</td>
                <td className="px-3 py-2">{row.data.firstName || "—"}</td>
                <td className="px-3 py-2 capitalize">{row.data.type}</td>
                <td className="px-3 py-2">{stageName}</td>
                <td className="px-3 py-2">
                    {row.errors.length > 0 ? (
                        <span className="text-xs text-red-600 dark:text-red-400">
                            {row.errors.join("; ")}
                        </span>
                    ) : isDuplicate ? (
                        <AlertTriangle
                            size={14}
                            className="text-amber-600 dark:text-amber-400"
                        />
                    ) : (
                        <CheckCircle2
                            size={14}
                            className="text-green-600 dark:text-green-400"
                        />
                    )}
                </td>
            </tr>
            {isDuplicate && (
                <tr className={`border-b border-border last:border-0 ${rowBg}`}>
                    <td />
                    <td colSpan={6} className="px-3 py-2">
                        <span className="text-xs text-amber-600 dark:text-amber-400">
                            Possible duplicate of {row.duplicateOf!.name} (
                            {row.duplicateOf!.reason})
                        </span>
                    </td>
                </tr>
            )}
        </>
    )
}

function ImportingStep({
    progress,
    total,
    done,
    errors,
    skipped,
}: {
    progress: number
    total: number
    done: boolean
    errors: string[]
    skipped: number
}) {
    const successCount = progress - errors.length
    const pct = total > 0 ? Math.round((progress / total) * 100) : 0

    return (
        <div className="space-y-4">
            {!done ? (
                <>
                    <div className="flex items-center gap-3">
                        <Loader2
                            size={20}
                            className="animate-spin text-primary"
                        />
                        <span className="text-sm font-medium">
                            Importing {progress} of {total}...
                        </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                            className="h-full rounded-full bg-primary transition-all duration-300"
                            style={{ width: `${pct}%` }}
                        />
                    </div>
                </>
            ) : (
                <>
                    <div className="flex items-center gap-3">
                        <CheckCircle2
                            size={20}
                            className="text-green-600 dark:text-green-400"
                        />
                        <span className="text-sm font-medium">
                            Successfully imported {successCount} participant
                            {successCount !== 1 ? "s" : ""}
                        </span>
                    </div>

                    {skipped > 0 && (
                        <p className="text-sm text-muted-foreground">
                            {skipped} row{skipped !== 1 ? "s" : ""} skipped due
                            to validation errors.
                        </p>
                    )}

                    {errors.length > 0 && (
                        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3">
                            <p className="mb-2 text-sm font-medium text-red-600 dark:text-red-400">
                                {errors.length} row
                                {errors.length !== 1 ? "s" : ""} failed to
                                import:
                            </p>
                            <ul className="space-y-1 text-xs text-red-600 dark:text-red-400">
                                {errors.map((err) => (
                                    <li key={err}>{err}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                </>
            )}
        </div>
    )
}
