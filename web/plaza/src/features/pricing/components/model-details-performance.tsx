import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, HeartPulse, Info, Timer } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import {
  StaticDataTable,
  staticDataTableClassNames as tableStyles,
} from '@/components/data-table'
import { GroupBadge } from '@/components/group-badge'
import { Badge } from '@/components/ui/badge'
import { getPerfMetrics } from '@/features/performance-metrics/api'
import {
  formatLatency,
  formatThroughput,
  formatUptimePct,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import type {
  PerformanceGroup,
  PerformanceSeriesPoint,
} from '@/features/performance-metrics/types'
import { FILTER_ALL } from '@/features/pricing/constants'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import {
  formatCompactCount,
  getEffectiveModelPerf,
} from '@/plaza/pricing-helpers'
import type { PlazaModel } from '@/plaza/types'

import type { LatencyTimePoint, UptimeDayPoint } from '../lib/mock-stats'
import { LatencyTrendChart, UptimeTrendChart } from './model-details-charts'
import { UptimeSparkline } from './model-details-uptime-sparkline'

function StatCard(props: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: React.ReactNode
  hint?: string
  valueClassName?: string
}) {
  const Icon = props.icon
  return (
    <div className='bg-card flex min-w-0 flex-col gap-1 rounded-lg border p-3'>
      <span className='text-muted-foreground inline-flex items-center gap-1.5 text-[10px] font-medium tracking-wider uppercase'>
        <Icon className='size-3' />
        {props.label}
      </span>
      <span
        className={cn(
          'text-foreground font-mono text-lg font-semibold tabular-nums',
          props.valueClassName
        )}
      >
        {props.value}
      </span>
      {props.hint && (
        <span className='text-muted-foreground/70 text-[11px]'>
          {props.hint}
        </span>
      )}
    </div>
  )
}

type PerformanceRow = {
  group: string
  avg_ttft_ms: number
  avg_latency_ms: number
  success_rate: number | null
  avg_tps: number
}

function toFiniteRate(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null
  return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100
}

function toLatencySeries(
  series: PerformanceSeriesPoint[],
  groups: PerformanceGroup[]
): LatencyTimePoint[] {
  const points: LatencyTimePoint[] = []
  for (const g of groups) {
    for (const point of g.series || []) {
      const ms =
        point.avg_ttft_ms != null && point.avg_ttft_ms > 0
          ? point.avg_ttft_ms
          : point.avg_latency_ms != null && point.avg_latency_ms > 0
            ? point.avg_latency_ms
            : 0
      if (ms > 0) {
        points.push({
          timestamp: new Date(point.ts * 1000).toISOString(),
          group: g.group,
          ttft_ms: ms,
        })
      }
    }
  }
  if (points.length > 0) return points

  for (const point of series) {
    const ms =
      point.avg_ttft_ms != null && point.avg_ttft_ms > 0
        ? point.avg_ttft_ms
        : point.avg_latency_ms != null && point.avg_latency_ms > 0
          ? point.avg_latency_ms
          : 0
    if (ms > 0) {
      points.push({
        timestamp: new Date(point.ts * 1000).toISOString(),
        group: 'latency',
        ttft_ms: ms,
      })
    }
  }
  return points
}

function toUptimeSeries(series: PerformanceSeriesPoint[]): UptimeDayPoint[] {
  const result: UptimeDayPoint[] = []
  for (const point of series) {
    const rate = toFiniteRate(point.success_rate)
    if (rate == null) continue
    result.push({
      date: new Date(point.ts * 1000).toISOString(),
      uptime_pct: rate,
      incidents: rate < 100 ? 1 : 0,
      outage_minutes: 0,
    })
  }
  return result
}

function toGroupUptimeSeries(group: PerformanceGroup): UptimeDayPoint[] {
  const result: UptimeDayPoint[] = []
  for (const point of group.series || []) {
    const rate = toFiniteRate(point.success_rate)
    if (rate == null) continue
    result.push({
      date: new Date(point.ts * 1000).toISOString(),
      uptime_pct: rate,
      incidents: rate < 100 ? 1 : 0,
      outage_minutes: 0,
    })
  }
  return result
}

export function ModelDetailsPerformance(props: {
  model: PlazaModel
  selectedSite?: string
}) {
  const { t } = useTranslation()
  const scopedSite =
    props.selectedSite && props.selectedSite !== FILTER_ALL
      ? props.selectedSite
      : undefined

  const metricsQuery = useQuery({
    queryKey: ['perf-metrics', props.model.model_name, scopedSite ?? '__all__'],
    queryFn: async () =>
      requireServerSuccess(
        await getPerfMetrics(props.model.model_name, 24, scopedSite)
      ),
    staleTime: 60 * 1000,
  })

  const localPerf = useMemo(
    () => getEffectiveModelPerf(props.model, scopedSite),
    [props.model, scopedSite]
  )

  const groups = useMemo(
    () => metricsQuery.data?.data.groups ?? [],
    [metricsQuery.data]
  )
  const summary = metricsQuery.data?.data.summary
  const source = metricsQuery.data?.data.source
  const series = useMemo(
    () => metricsQuery.data?.data.series ?? [],
    [metricsQuery.data]
  )

  const performances = useMemo<PerformanceRow[]>(() => {
    if (groups.length > 0) {
      return groups.map((group) => ({
        group: group.group,
        avg_ttft_ms: group.avg_ttft_ms ?? 0,
        avg_latency_ms: group.avg_latency_ms ?? 0,
        success_rate: toFiniteRate(group.success_rate),
        avg_tps: group.avg_tps ?? 0,
      }))
    }
    const offers = props.model.site_offers || []
    const scopedOffers = scopedSite
      ? offers.filter((o) => (o.site_name || o.site_domain) === scopedSite)
      : offers
    return scopedOffers
      .filter(
        (o) =>
          (o.avg_latency_ms_24h ?? o.avg_latency_ms ?? 0) > 0 ||
          (o.avg_tps_24h ?? o.avg_tps ?? 0) > 0 ||
          (o.requests_30d ?? 0) > 0
      )
      .map((o) => ({
        group: o.site_name || o.site_domain || `站点 ${o.site_id}`,
        avg_ttft_ms: o.avg_ttft_ms ?? 0,
        avg_latency_ms: o.avg_latency_ms_24h ?? o.avg_latency_ms ?? 0,
        success_rate: toFiniteRate(o.success_rate),
        avg_tps: o.avg_tps_24h ?? o.avg_tps ?? 0,
      }))
  }, [groups, props.model.site_offers, scopedSite])

  const latencySeries = useMemo(
    () => toLatencySeries(series, groups),
    [series, groups]
  )
  const uptimeSeries = useMemo(() => toUptimeSeries(series), [series])
  const uptimeByGroup = useMemo<Record<string, UptimeDayPoint[]>>(() => {
    const map: Record<string, UptimeDayPoint[]> = {}
    for (const group of groups) {
      map[group.group] = toGroupUptimeSeries(group)
    }
    return map
  }, [groups])

  const avgTps = summary?.avg_tps ?? localPerf.avgTps ?? 0
  const avgLatency = summary?.avg_latency_ms ?? localPerf.avgLatencyMs ?? 0
  const successRate = toFiniteRate(summary?.success_rate)
  const incidentCount = uptimeSeries.reduce((s, p) => s + p.incidents, 0)

  const hasAnyPerf =
    avgTps > 0 ||
    avgLatency > 0 ||
    successRate != null ||
    performances.length > 0 ||
    localPerf.requests30d > 0

  if (metricsQuery.isLoading && !localPerf.hasData) {
    return (
      <div className='text-muted-foreground rounded-lg border p-6 text-center text-sm'>
        {t('Loading')}
      </div>
    )
  }

  if (!hasAnyPerf) {
    return (
      <div className='text-muted-foreground rounded-lg border p-6 text-center text-sm'>
        {t('Performance data is not yet available for this model.')}
      </div>
    )
  }

  const sourceHint =
    source === 'upstream'
      ? '上游站点实时遥测（24h）'
      : source === 'mixed'
        ? '上游站点遥测 + 本地用量日志加权'
        : source === 'usage_records' || (source == null && localPerf.hasData)
          ? '仅本地 30 日成功日志均值（上游未提供成功率）'
          : undefined

  return (
    <div className='flex flex-col gap-4'>
      {sourceHint && (
        <div className='bg-muted/30 text-muted-foreground flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs'>
          <span className='inline-flex items-center gap-1.5'>
            <Info className='size-3.5 shrink-0' />
            <span>遥测来源：{sourceHint}</span>
          </span>
          {localPerf.requests30d > 0 && (
            <Badge variant='secondary' className='font-mono text-[11px]'>
              30d {formatCompactCount(localPerf.requests30d)} 次请求
            </Badge>
          )}
        </div>
      )}

      <div className='grid grid-cols-1 gap-2 sm:grid-cols-3'>
        <StatCard
          icon={Timer}
          label='TPS'
          value={formatThroughput(avgTps)}
          hint={t('Sustained tokens per second')}
        />
        <StatCard
          icon={Timer}
          label={t('Average latency')}
          value={formatLatency(avgLatency)}
          hint={localPerf.latencyWindow === '30d' ? '近 30 日成功样本' : '近 24 小时均值'}
        />
        <StatCard
          icon={HeartPulse}
          label={t('Success rate')}
          value={
            successRate != null ? formatUptimePct(successRate) : '暂无遥测'
          }
          hint={
            successRate == null
              ? '当前站点未返回上游成功率（Sub2API 或无遥测站点仅展示本地成功延迟）'
              : incidentCount > 0
                ? t('{{count}} incidents in the last 24 hours', {
                    count: incidentCount,
                  })
                : t('No incidents in the last 24 hours')
          }
          valueClassName={
            successRate != null
              ? getSuccessRateTextClass(successRate)
              : 'text-muted-foreground text-base'
          }
        />
      </div>

      {performances.length > 0 && (
        <section>
          <SectionHeader
            icon={HeartPulse}
            title={t('Per-group performance')}
            description={t('Average latency, TTFT, TPS, and success rate')}
          />
          <StaticDataTable
            className='rounded-lg'
            tableClassName='text-sm'
            headerRowClassName={tableStyles.compactHeaderRow}
            data={performances}
            getRowKey={(perf) => perf.group}
            columns={[
              {
                id: 'group',
                header: t('Group'),
                className: tableStyles.compactHeaderCell,
                cellClassName: tableStyles.compactCell,
                cell: (perf) => <GroupBadge group={perf.group} size='sm' />,
              },
              {
                id: 'tps',
                header: 'TPS',
                className: tableStyles.compactHeaderCellRight,
                cellClassName: tableStyles.compactNumericCell,
                cell: (perf) => formatThroughput(perf.avg_tps),
              },
              {
                id: 'ttft',
                header: t('Average TTFT'),
                className: tableStyles.compactHeaderCellRight,
                cellClassName: tableStyles.compactNumericCell,
                cell: (perf) => formatLatency(perf.avg_ttft_ms),
              },
              {
                id: 'latency',
                header: t('Average latency'),
                className: tableStyles.compactHeaderCellRight,
                cellClassName: tableStyles.compactMutedNumericCell,
                cell: (perf) => formatLatency(perf.avg_latency_ms),
              },
              {
                id: 'success',
                header: t('Success rate'),
                className: cn(tableStyles.compactHeaderCell, 'min-w-[160px]'),
                cellClassName: tableStyles.compactCell,
                cell: (perf) => (
                  <UptimeSparkline
                    size='sm'
                    series={uptimeByGroup[perf.group] ?? []}
                    overallSuccessRate={perf.success_rate}
                  />
                ),
              },
            ]}
          />
        </section>
      )}

      <section>
        <SectionHeader
          icon={Timer}
          title={t('Latency trend (last 24h)')}
          description={t('Average TTFT')}
        />
        <LatencyTrendChart series={latencySeries} />
      </section>

      <section>
        <SectionHeader
          icon={HeartPulse}
          title={t('Availability (last 24h)')}
          description={t(
            'Success rate excludes business rejections and includes the current partial hour.'
          )}
          accent={
            incidentCount > 0 ? (
              <span className='inline-flex items-center gap-1 text-amber-600 dark:text-amber-400'>
                <AlertTriangle className='size-3.5' />
                {t('{{count}} incidents', {
                  count: incidentCount,
                })}
              </span>
            ) : null
          }
        />
        <UptimeTrendChart series={uptimeSeries} />
      </section>
    </div>
  )
}

function SectionHeader(props: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description?: string
  accent?: React.ReactNode
}) {
  const Icon = props.icon
  return (
    <div className='mb-3 flex flex-wrap items-baseline justify-between gap-2'>
      <div>
        <h3 className='text-foreground flex items-center gap-1.5 text-sm font-semibold'>
          <Icon className='text-muted-foreground/70 size-3.5' />
          {props.title}
        </h3>
        {props.description && (
          <p className='text-muted-foreground mt-0.5 text-xs'>
            {props.description}
          </p>
        )}
      </div>
      {props.accent && <div className='text-xs'>{props.accent}</div>}
    </div>
  )
}
