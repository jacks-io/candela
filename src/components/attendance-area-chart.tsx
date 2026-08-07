import { useCallback, useEffect, useRef, useState } from "react"
import { parseLocalDate } from "@/lib/utils"

interface SessionStat {
    id: string
    date: string
    topic?: string | null
    present: number
    excused: number
    absent: number
    total: number
    rate: number
}

interface Props {
    data: SessionStat[]
}

// ─── Monotone cubic spline (Fritsch-Carlson) ────────────────────────

type Point = [number, number]

function monotoneCubicPath(pts: Point[]): string {
    if (pts.length === 0) return ""
    if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`
    if (pts.length === 2)
        return `M${pts[0][0]},${pts[0][1]}L${pts[1][0]},${pts[1][1]}`

    const n = pts.length
    const dx: number[] = []
    const dy: number[] = []
    const m: number[] = []

    for (let i = 0; i < n - 1; i++) {
        dx.push(pts[i + 1][0] - pts[i][0])
        dy.push(pts[i + 1][1] - pts[i][1])
    }

    const slopes = dx.map((d, i) => (d === 0 ? 0 : dy[i] / d))

    m.push(slopes[0])
    for (let i = 1; i < n - 1; i++) {
        if (slopes[i - 1] * slopes[i] <= 0) {
            m.push(0)
        } else {
            m.push((slopes[i - 1] + slopes[i]) / 2)
        }
    }
    m.push(slopes[n - 2])

    // Fritsch-Carlson constraints
    for (let i = 0; i < n - 1; i++) {
        if (slopes[i] === 0) {
            m[i] = 0
            m[i + 1] = 0
        } else {
            const alpha = m[i] / slopes[i]
            const beta = m[i + 1] / slopes[i]
            const tau = alpha * alpha + beta * beta
            if (tau > 9) {
                const t = 3 / Math.sqrt(tau)
                m[i] = t * alpha * slopes[i]
                m[i + 1] = t * beta * slopes[i]
            }
        }
    }

    let d = `M${pts[0][0]},${pts[0][1]}`
    for (let i = 0; i < n - 1; i++) {
        const seg = dx[i] / 3
        const cp1x = pts[i][0] + seg
        const cp1y = pts[i][1] + m[i] * seg
        const cp2x = pts[i + 1][0] - seg
        const cp2y = pts[i + 1][1] - m[i + 1] * seg
        d += `C${cp1x},${cp1y},${cp2x},${cp2y},${pts[i + 1][0]},${pts[i + 1][1]}`
    }
    return d
}

function areaPath(upper: Point[], lower: Point[]): string {
    const top = monotoneCubicPath(upper)
    const bottom = [...lower].reverse()
    if (bottom.length === 0) return top
    const bottomLine = monotoneCubicPath(bottom)
    return `${top}L${bottom[0][0]},${bottom[0][1]}${bottomLine.slice(bottomLine.indexOf("C") === -1 ? 1 : bottomLine.indexOf("C"))}Z`
}

// ─── Chart constants ────────────────────────────────────────────────

const W = 800
const H = 260
const PAD = { top: 4, right: 0, bottom: 0, left: 0 }
const PLOT_W = W
const PLOT_H = H - PAD.top

// Stacking order: absent (bottom) → excused → present (top)
const LAYERS = [
    { key: "absent" as const, color: "rgb(248,113,113)", id: "grad-absent" },
    { key: "excused" as const, color: "rgb(251,191,36)", id: "grad-excused" },
    { key: "present" as const, color: "rgb(16,185,129)", id: "grad-present" },
]

// ─── Component ──────────────────────────────────────────────────────

export function AttendanceAreaChart({ data }: Props) {
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
    const [isDark, setIsDark] = useState(false)
    const containerRef = useRef<HTMLDivElement>(null)

    // Track dark mode
    useEffect(() => {
        const html = document.documentElement
        const check = () => setIsDark(html.classList.contains("dark"))
        check()
        const observer = new MutationObserver(check)
        observer.observe(html, { attributes: true, attributeFilter: ["class"] })
        return () => observer.disconnect()
    }, [])

    // Compute independent percentages (each from 0 baseline)
    const rawPcts = data.map((s) => {
        const t = s.total || 1
        return {
            pPresent: (s.present / t) * 100,
            pExcused: (s.excused / t) * 100,
            pAbsent: (s.absent / t) * 100,
        }
    })

    // For a single data point, pad with zero-value shoulders to create a hill
    const isSingle = data.length === 1
    const pcts = isSingle
        ? [
              { pPresent: 0, pExcused: 0, pAbsent: 0 },
              {
                  pPresent: rawPcts[0].pPresent * 0.4,
                  pExcused: rawPcts[0].pExcused * 0.4,
                  pAbsent: rawPcts[0].pAbsent * 0.4,
              },
              rawPcts[0],
              {
                  pPresent: rawPcts[0].pPresent * 0.4,
                  pExcused: rawPcts[0].pExcused * 0.4,
                  pAbsent: rawPcts[0].pAbsent * 0.4,
              },
              { pPresent: 0, pExcused: 0, pAbsent: 0 },
          ]
        : rawPcts

    // Dynamic Y-axis max — round up to nearest 25 above the highest value
    const maxPct = Math.max(
        ...pcts.map((p) => Math.max(p.pPresent, p.pExcused, p.pAbsent)),
        25,
    )
    const yMax = Math.ceil(maxPct / 25) * 25

    const n = pcts.length

    // X position for index
    const xFor = useCallback(
        (i: number) =>
            PAD.left + (n === 1 ? PLOT_W / 2 : (i / (n - 1)) * PLOT_W),
        [n],
    )
    // Y position for percentage (scaled to yMax)
    const yFor = (pct: number) => PAD.top + PLOT_H - (pct / yMax) * PLOT_H

    // Each layer shares the zero baseline — overlapping, not stacked
    const baseLine: Point[] = pcts.map((_, i) => [xFor(i), yFor(0)])
    const presentLine: Point[] = pcts.map((p, i) => [xFor(i), yFor(p.pPresent)])
    const excusedLine: Point[] = pcts.map((p, i) => [xFor(i), yFor(p.pExcused)])
    const absentLine: Point[] = pcts.map((p, i) => [xFor(i), yFor(p.pAbsent)])

    // Render order: present (largest, behind) → excused → absent (smallest, in front)
    const areas = [
        { upper: presentLine, layer: LAYERS[2] },
        { upper: excusedLine, layer: LAYERS[1] },
        { upper: absentLine, layer: LAYERS[0] },
    ]

    // Format date
    const fmtDate = (dateStr: string) =>
        parseLocalDate(dateStr).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
        })

    // Tooltip position
    const tooltipX =
        hoveredIndex !== null ? xFor(isSingle ? 2 : hoveredIndex) : 0
    const tooltipOnRight = tooltipX < W / 2

    return (
        <div ref={containerRef} className="relative select-none">
            <svg
                viewBox={`0 0 ${W} ${H}`}
                className="h-auto w-full"
                onMouseLeave={() => setHoveredIndex(null)}
            >
                <defs>
                    {LAYERS.map((l) => (
                        <linearGradient
                            key={l.id}
                            id={l.id}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                        >
                            <stop
                                offset="0%"
                                stopColor={l.color}
                                stopOpacity={
                                    isDark
                                        ? l.key === "present"
                                            ? 0.55
                                            : l.key === "excused"
                                              ? 0.5
                                              : 0.45
                                        : l.key === "present"
                                          ? 0.7
                                          : l.key === "excused"
                                            ? 0.6
                                            : 0.55
                                }
                            />
                            <stop
                                offset="100%"
                                stopColor={l.color}
                                stopOpacity={isDark ? 0.06 : 0.03}
                            />
                        </linearGradient>
                    ))}
                </defs>

                {/* Overlapping areas + strokes (largest behind, smallest in front) */}
                <g className="area-chart-reveal">
                    {areas.map(({ upper, layer }) => (
                        <g key={layer.key}>
                            <path
                                d={areaPath(upper, baseLine)}
                                fill={`url(#${layer.id})`}
                            />
                            <path
                                d={monotoneCubicPath(upper)}
                                fill="none"
                                stroke={layer.color}
                                strokeWidth={2}
                                strokeOpacity={isDark ? 0.7 : 0.85}
                                strokeLinejoin="round"
                            />
                        </g>
                    ))}
                </g>

                {/* Hover hit areas */}
                {data.map((_, di) => {
                    // Map real data index to padded chart index
                    const ci = isSingle ? 2 : di
                    const colW = isSingle ? PLOT_W : PLOT_W / (n - 1)
                    const x0 = xFor(ci) - colW / 2
                    return (
                        <rect
                            key={di}
                            x={Math.max(PAD.left, x0)}
                            y={PAD.top}
                            width={Math.min(colW, PLOT_W)}
                            height={PLOT_H}
                            fill="transparent"
                            onMouseEnter={() => setHoveredIndex(di)}
                            onTouchStart={() => setHoveredIndex(di)}
                        />
                    )
                })}

                {/* Hover crosshair + dots */}
                {hoveredIndex !== null &&
                    (() => {
                        const ci = isSingle ? 2 : hoveredIndex
                        return (
                            <g>
                                <line
                                    x1={xFor(ci)}
                                    y1={0}
                                    x2={xFor(ci)}
                                    y2={H}
                                    stroke="currentColor"
                                    strokeOpacity={0.2}
                                    strokeWidth={1}
                                    strokeDasharray="4 3"
                                />
                                {[
                                    {
                                        pts: presentLine,
                                        color: LAYERS[2].color,
                                    },
                                    {
                                        pts: excusedLine,
                                        color: LAYERS[1].color,
                                    },
                                    { pts: absentLine, color: LAYERS[0].color },
                                ].map((dot, li) => (
                                    <circle
                                        key={li}
                                        cx={dot.pts[ci][0]}
                                        cy={dot.pts[ci][1]}
                                        r={3.5}
                                        fill={dot.color}
                                        stroke="var(--background)"
                                        strokeWidth={2}
                                        className="hover-dot"
                                    />
                                ))}
                            </g>
                        )
                    })()}
            </svg>

            {/* HTML tooltip */}
            {hoveredIndex !== null && (
                <div
                    className="pointer-events-none absolute z-10 rounded-xl border border-border bg-popover px-4 py-3 text-sm shadow-lg animate-tooltip"
                    style={{
                        top: 16,
                        ...(tooltipOnRight
                            ? { left: `${((tooltipX + 16) / W) * 100}%` }
                            : { right: `${((W - tooltipX + 16) / W) * 100}%` }),
                    }}
                >
                    <div className="mb-1.5 font-semibold text-foreground">
                        {fmtDate(data[hoveredIndex].date)}
                    </div>
                    {data[hoveredIndex].topic && (
                        <div className="mb-2 text-xs text-muted-foreground leading-snug max-w-48 truncate">
                            {data[hoveredIndex].topic}
                        </div>
                    )}
                    <div className="space-y-1">
                        {[
                            {
                                label: "Present",
                                count: data[hoveredIndex].present,
                                pct: rawPcts[hoveredIndex].pPresent,
                                color: LAYERS[2].color,
                            },
                            {
                                label: "Excused",
                                count: data[hoveredIndex].excused,
                                pct: rawPcts[hoveredIndex].pExcused,
                                color: LAYERS[1].color,
                            },
                            {
                                label: "Absent",
                                count: data[hoveredIndex].absent,
                                pct: rawPcts[hoveredIndex].pAbsent,
                                color: LAYERS[0].color,
                            },
                        ].map((row) => (
                            <div
                                key={row.label}
                                className="flex items-center gap-2"
                            >
                                <span
                                    className="inline-block h-2.5 w-2.5 rounded-full"
                                    style={{ backgroundColor: row.color }}
                                />
                                <span className="text-muted-foreground">
                                    {row.label}
                                </span>
                                <span className="ml-auto tabular-nums font-medium text-foreground">
                                    {row.count}
                                </span>
                                <span className="w-10 text-right tabular-nums text-muted-foreground">
                                    {Math.round(row.pct)}%
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    )
}
