import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  formatLatency,
  formatThroughput,
  formatUptimePct,
  getSuccessRateColor,
} from '@/features/performance-metrics/lib/format'
import { cn } from '@/lib/utils'

import type {
  LatencyTimePoint,
  UptimeDayPoint,
} from '../lib/mock-stats'

const GROUP_LINE_PALETTE = [
  '#2563eb', // deep blue accent
  '#10b981', // emerald
  '#8b5cf6', // violet
  '#f59e0b', // amber
  '#06b6d4', // cyan
  '#ec4899', // pink
  '#6366f1', // indigo
  '#14b8a6', // teal
]

function useContainerWidth(initialWidth = 640) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState<number>(initialWidth)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const next = Math.round(el.clientWidth)
      if (next > 0) {
        setWidth((prev) => (prev === next ? prev : next))
      }
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return [ref, Math.max(320, width)] as const
}

function formatHourLabel(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return `${String(date.getHours()).padStart(2, '0')}:00`
}

function formatDayLabel(date: string): string {
  const parsed = new Date(date)
  if (Number.isNaN(parsed.getTime())) return date
  if (date.includes('T')) {
    return parsed.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
    })
  }
  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })
}

const UPTIME_AXIS_MAX = 100
const UPTIME_FOCUSED_AXIS_MIN = 95
const UPTIME_MINOR_OUTAGE_AXIS_MIN = 90

function toUptimeChartValue(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(UPTIME_AXIS_MAX, Math.max(0, value))
}

function getUptimeAxisMin(values: number[]): number {
  const finiteValues = values.filter((value) => Number.isFinite(value))
  if (finiteValues.length === 0) return UPTIME_FOCUSED_AXIS_MIN

  const minValue = Math.max(0, Math.min(...finiteValues))
  if (minValue >= UPTIME_FOCUSED_AXIS_MIN) return UPTIME_FOCUSED_AXIS_MIN
  if (minValue >= UPTIME_MINOR_OUTAGE_AXIS_MIN) {
    return UPTIME_MINOR_OUTAGE_AXIS_MIN
  }

  return Math.max(0, Math.floor((minValue - 5) / 10) * 10)
}

function buildPolylinePath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  let d = `M ${points[0].x} ${points[0].y}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(i + 2, points.length - 1)]
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = p1.y + (p2.y - p0.y) / 6
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
  }
  return d
}

// ---------------------------------------------------------------------------
// Latency trend chart (24h, multi-group/site point-line chart)
// ---------------------------------------------------------------------------

export function LatencyTrendChart(props: {
  series: LatencyTimePoint[]
  className?: string
}) {
  const { t } = useTranslation()
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [containerRef, measuredWidth] = useContainerWidth(640)

  const chart = useMemo(() => {
    if (props.series.length === 0) return null
    const timestamps = Array.from(
      new Set(props.series.map((p) => p.timestamp))
    ).sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
    const groups = Array.from(new Set(props.series.map((p) => p.group)))
    const maxVal = Math.max(...props.series.map((p) => p.ttft_ms), 100)
    const yMax = Math.ceil((maxVal * 1.15) / 100) * 100

    const W = measuredWidth
    const H = 228
    const padL = 56
    const padR = 24
    const padT = 16
    const padB = 30
    const plotW = W - padL - padR
    const plotH = H - padT - padB

    const xForIndex = (idx: number) => {
      if (timestamps.length <= 1) return padL + plotW / 2
      return padL + (idx / (timestamps.length - 1)) * plotW
    }
    const yForValue = (val: number) =>
      padT + plotH - (Math.min(Math.max(val, 0), yMax) / yMax) * plotH

    const lookup = new Map<string, Map<string, number>>()
    for (const p of props.series) {
      let byTs = lookup.get(p.group)
      if (!byTs) {
        byTs = new Map()
        lookup.set(p.group, byTs)
      }
      byTs.set(p.timestamp, p.ttft_ms)
    }

    const lines = groups.map((group, gi) => {
      const byTs = lookup.get(group) ?? new Map<string, number>()
      const points = timestamps
        .map((ts, ti) => {
          const val = byTs.get(ts)
          if (val == null || !Number.isFinite(val)) return null
          return {
            ts,
            ti,
            value: val,
            x: xForIndex(ti),
            y: yForValue(val),
          }
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
      return {
        group,
        color: GROUP_LINE_PALETTE[gi % GROUP_LINE_PALETTE.length],
        points,
        path: buildPolylinePath(points),
      }
    })

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => {
      const value = Math.round(yMax * ratio)
      return { value, y: yForValue(value) }
    })

    const labelStep = Math.max(
      1,
      Math.ceil(timestamps.length / (measuredWidth < 460 ? 4 : 6))
    )
    const xTicks = timestamps
      .map((ts, i) => ({
        i,
        label: formatHourLabel(ts),
        x: xForIndex(i),
      }))
      .filter((_, i) => i % labelStep === 0 || i === timestamps.length - 1)

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      timestamps,
      lines,
      yTicks,
      xTicks,
      xForIndex,
    }
  }, [props.series, measuredWidth])

  if (!chart || props.series.length === 0) {
    return (
      <div
        className={cn(
          'text-muted-foreground flex h-48 items-center justify-center rounded-lg border text-xs',
          props.className
        )}
      >
        {t('No latency data available')}
      </div>
    )
  }

  const activeIdx =
    hoverIdx != null && hoverIdx >= 0 && hoverIdx < chart.timestamps.length
      ? hoverIdx
      : null
  const activeTs = activeIdx != null ? chart.timestamps[activeIdx] : null

  return (
    <div className={cn('relative flex flex-col gap-2', props.className)}>
      <div
        ref={containerRef}
        className='bg-card/50 relative w-full overflow-hidden rounded-lg border p-2'
      >
        <svg
          viewBox={`0 0 ${chart.W} ${chart.H}`}
          className='block h-[228px] w-full overflow-visible select-none'
        >
          {chart.yTicks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={chart.padL}
                x2={chart.W - chart.padR}
                y1={tick.y}
                y2={tick.y}
                className='stroke-border/80'
                strokeDasharray='3 3'
                strokeWidth={1}
              />
              <text
                x={chart.padL - 8}
                y={tick.y + 3}
                textAnchor='end'
                className='fill-muted-foreground font-mono text-[10px]'
              >
                {tick.value} ms
              </text>
            </g>
          ))}

          {chart.xTicks.map((tick) => (
            <text
              key={tick.i}
              x={tick.x}
              y={chart.H - 8}
              textAnchor='middle'
              className='fill-muted-foreground font-mono text-[10px]'
            >
              {tick.label}
            </text>
          ))}

          {activeIdx != null && (
            <line
              x1={chart.xForIndex(activeIdx)}
              x2={chart.xForIndex(activeIdx)}
              y1={chart.padT}
              y2={chart.H - chart.padB}
              className='stroke-muted-foreground/40'
              strokeWidth={1}
            />
          )}

          {chart.lines.map((line) => (
            <g key={line.group}>
              {line.path && (
                <path
                  d={line.path}
                  fill='none'
                  stroke={line.color}
                  strokeWidth={2}
                  strokeLinecap='round'
                  strokeLinejoin='round'
                />
              )}
              {line.points.map((pt) => {
                const isActive = activeIdx === pt.ti
                return (
                  <circle
                    key={`${line.group}-${pt.ti}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={isActive ? 4.5 : 3}
                    fill={line.color}
                    className='stroke-background'
                    strokeWidth={1.5}
                  />
                )
              })}
            </g>
          ))}

          {chart.timestamps.map((ts, i) => {
            const xCenter = chart.xForIndex(i)
            const prevX = i > 0 ? chart.xForIndex(i - 1) : chart.padL
            const nextX =
              i < chart.timestamps.length - 1
                ? chart.xForIndex(i + 1)
                : chart.W - chart.padR
            const xStart = i === 0 ? chart.padL : (prevX + xCenter) / 2
            const xEnd =
              i === chart.timestamps.length - 1
                ? chart.W - chart.padR
                : (xCenter + nextX) / 2
            return (
              <rect
                key={ts}
                x={xStart}
                y={chart.padT}
                width={Math.max(4, xEnd - xStart)}
                height={chart.plotH}
                fill='transparent'
                onMouseEnter={() => setHoverIdx(i)}
                onMouseLeave={() => setHoverIdx(null)}
              />
            )
          })}
        </svg>

        {activeTs && (
          <div className='bg-popover text-popover-foreground pointer-events-none absolute top-2 right-2 z-10 min-w-[160px] rounded-md border px-2.5 py-2 text-xs shadow-md'>
            <div className='text-muted-foreground mb-1 font-mono text-[11px]'>
              {formatDayLabel(activeTs)}
            </div>
            <div className='flex flex-col gap-1'>
              {chart.lines.map((line) => {
                const pt = line.points.find((p) => p.ti === activeIdx)
                if (!pt) return null
                return (
                  <div
                    key={line.group}
                    className='flex items-center justify-between gap-3'
                  >
                    <span className='flex items-center gap-1.5 truncate'>
                      <span
                        className='inline-block size-2 shrink-0 rounded-full'
                        style={{ backgroundColor: line.color }}
                      />
                      <span className='max-w-[110px] truncate'>
                        {line.group}
                      </span>
                    </span>
                    <span className='font-mono font-medium tabular-nums'>
                      {formatLatency(pt.value)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {chart.lines.length > 1 && (
        <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs'>
          {chart.lines.map((line) => (
            <span
              key={line.group}
              className='text-muted-foreground flex items-center gap-1.5'
            >
              <span
                className='inline-block size-2 rounded-full'
                style={{ backgroundColor: line.color }}
              />
              <span className='truncate'>{line.group}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Uptime trend chart (24h, point-line chart)
// ---------------------------------------------------------------------------

export function UptimeTrendChart(props: {
  series: UptimeDayPoint[]
  className?: string
}) {
  const { t } = useTranslation()
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [containerRef, measuredWidth] = useContainerWidth(640)

  const chart = useMemo(() => {
    if (props.series.length === 0) return null

    const rawData = props.series.map((point) => ({
      date: formatDayLabel(point.date),
      rawDate: point.date,
      uptime: toUptimeChartValue(point.uptime_pct),
      incidents: point.incidents,
      outage: point.outage_minutes,
    }))
    const axisMin = getUptimeAxisMin(rawData.map((p) => p.uptime))
    const axisRange = Math.max(1, UPTIME_AXIS_MAX - axisMin)

    const W = measuredWidth
    const H = 212
    const padL = 56
    const padR = 24
    const padT = 16
    const padB = 30
    const plotW = W - padL - padR
    const plotH = H - padT - padB

    const xForIndex = (idx: number) => {
      if (rawData.length <= 1) return padL + plotW / 2
      return padL + (idx / (rawData.length - 1)) * plotW
    }
    const yForValue = (val: number) =>
      padT +
      plotH -
      (Math.min(Math.max(val, axisMin), UPTIME_AXIS_MAX) - axisMin) /
        axisRange *
        plotH

    const points = rawData.map((d, i) => ({
      ...d,
      i,
      x: xForIndex(i),
      y: yForValue(d.uptime),
      color: getSuccessRateColor(d.uptime),
    }))

    const path =
      points.length === 1
        ? `M ${padL} ${points[0].y} L ${W - padR} ${points[0].y}`
        : buildPolylinePath(points)

    const yTickValues = [
      axisMin,
      axisMin + axisRange / 2,
      UPTIME_AXIS_MAX,
    ].map((v) => Number(v.toFixed(1)))

    const labelStep = Math.max(
      1,
      Math.ceil(points.length / (measuredWidth < 460 ? 4 : 6))
    )
    const xTicks = points.filter(
      (_, i) => i % labelStep === 0 || i === points.length - 1
    )

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      plotW,
      plotH,
      points,
      path,
      yTicks: yTickValues.map((value) => ({ value, y: yForValue(value) })),
      xTicks,
      xForIndex,
    }
  }, [props.series, measuredWidth])

  if (!chart || props.series.length === 0) {
    return (
      <div
        className={cn(
          'text-muted-foreground flex h-48 items-center justify-center rounded-lg border text-xs',
          props.className
        )}
      >
        {t('No uptime data available')}
      </div>
    )
  }

  const activePoint =
    hoverIdx != null && hoverIdx >= 0 && hoverIdx < chart.points.length
      ? chart.points[hoverIdx]
      : null

  return (
    <div
      ref={containerRef}
      className={cn(
        'bg-card/50 relative w-full overflow-hidden rounded-lg border p-2',
        props.className
      )}
    >
      <svg
        viewBox={`0 0 ${chart.W} ${chart.H}`}
        className='block h-[212px] w-full overflow-visible select-none'
      >
        {chart.yTicks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={chart.padL}
              x2={chart.W - chart.padR}
              y1={tick.y}
              y2={tick.y}
              className='stroke-border/80'
              strokeDasharray='3 3'
              strokeWidth={1}
            />
            <text
              x={chart.padL - 8}
              y={tick.y + 3}
              textAnchor='end'
              className='fill-muted-foreground font-mono text-[10px]'
            >
              {tick.value}%
            </text>
          </g>
        ))}

        {chart.xTicks.map((tick) => (
          <text
            key={tick.i}
            x={tick.x}
            y={chart.H - 8}
            textAnchor='middle'
            className='fill-muted-foreground font-mono text-[10px]'
          >
            {tick.date}
          </text>
        ))}

        {activePoint && (
          <line
            x1={activePoint.x}
            x2={activePoint.x}
            y1={chart.padT}
            y2={chart.H - chart.padB}
            className='stroke-muted-foreground/40'
            strokeWidth={1}
          />
        )}

        <path
          d={chart.path}
          fill='none'
          stroke='#10b981'
          strokeWidth={2}
          strokeLinecap='round'
          strokeLinejoin='round'
        />

        {chart.points.map((pt) => (
          <circle
            key={pt.i}
            cx={pt.x}
            cy={pt.y}
            r={activePoint?.i === pt.i ? 4.5 : 3}
            fill={pt.color}
            className='stroke-background'
            strokeWidth={1.5}
          />
        ))}

        {chart.points.map((pt, i) => {
          const xCenter = pt.x
          const prevX = i > 0 ? chart.points[i - 1].x : chart.padL
          const nextX =
            i < chart.points.length - 1
              ? chart.points[i + 1].x
              : chart.W - chart.padR
          const xStart = i === 0 ? chart.padL : (prevX + xCenter) / 2
          const xEnd =
            i === chart.points.length - 1
              ? chart.W - chart.padR
              : (xCenter + nextX) / 2
          return (
            <rect
              key={pt.i}
              x={xStart}
              y={chart.padT}
              width={Math.max(4, xEnd - xStart)}
              height={chart.plotH}
              fill='transparent'
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          )
        })}
      </svg>

      {activePoint && (
        <div className='bg-popover text-popover-foreground pointer-events-none absolute top-2 right-2 z-10 rounded-md border px-2.5 py-2 text-xs shadow-md'>
          <div className='text-muted-foreground mb-1 font-mono text-[11px]'>
            {activePoint.date}
          </div>
          <div className='flex items-center justify-between gap-3'>
            <span className='text-muted-foreground'>{t('Uptime')}</span>
            <span className='font-mono font-medium tabular-nums'>
              {formatUptimePct(activePoint.uptime)}
            </span>
          </div>
          {activePoint.incidents > 0 && (
            <div className='flex items-center justify-between gap-3'>
              <span className='text-muted-foreground'>{t('Incidents')}</span>
              <span className='font-mono tabular-nums'>
                {activePoint.incidents}
              </span>
            </div>
          )}
          {activePoint.outage > 0 && (
            <div className='flex items-center justify-between gap-3'>
              <span className='text-muted-foreground'>{t('Outage')}</span>
              <span className='font-mono tabular-nums'>
                {activePoint.outage} {t('minutes')}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Throughput by group / site (horizontal bar)
// ---------------------------------------------------------------------------

export function ThroughputBarChart(props: {
  rows: { group: string; throughput_tps: number }[]
  className?: string
}) {
  const filtered = useMemo(
    () => props.rows.filter((r) => r.throughput_tps > 0),
    [props.rows]
  )

  if (filtered.length === 0) {
    return null
  }

  const maxTps = Math.max(...filtered.map((r) => r.throughput_tps), 1)

  return (
    <div className={cn('flex flex-col gap-2.5', props.className)}>
      {filtered.map((row) => {
        const pct = Math.max(
          4,
          Math.min(100, (row.throughput_tps / maxTps) * 100)
        )
        return (
          <div
            key={row.group}
            className='grid grid-cols-[minmax(90px,160px)_1fr_auto] items-center gap-3 text-xs'
          >
            <span className='text-muted-foreground truncate' title={row.group}>
              {row.group}
            </span>
            <div className='bg-muted/60 h-2.5 overflow-hidden rounded-full'>
              <div
                className='bg-primary h-full rounded-full transition-[width] duration-300'
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className='font-mono font-medium tabular-nums'>
              {formatThroughput(row.throughput_tps)}
            </span>
          </div>
        )
      })}
    </div>
  )
}
