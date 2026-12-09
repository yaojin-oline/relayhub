/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import {
  formatLatency,
  formatThroughput,
  getSuccessRateDotClass,
} from '@/features/performance-metrics/lib/format'
import type { SuccessRatePoint } from '@/features/performance-metrics/types'
import { cn } from '@/lib/utils'

export type ModelPerfBadgeData = {
  window_start?: number
  window_end?: number
  avg_latency_ms?: number | null
  success_rate?: number | null
  avg_tps?: number | null
  recent_success_series?: SuccessRatePoint[]
  source?: 'upstream' | 'usage_records' | 'mixed'
  window_label?: string
}

export interface ModelPerfBadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  perf: ModelPerfBadgeData | undefined
}

const STATUS_SAMPLE_LIMIT = 24

function formatBucketHour(ts: number): string {
  const d = new Date(ts * 1000)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`
}

export const ModelPerfBadge = memo(function ModelPerfBadge(
  props: ModelPerfBadgeProps
) {
  const { t } = useTranslation()
  const latencyMs = props.perf?.avg_latency_ms ?? 0
  const avgTps = props.perf?.avg_tps ?? 0
  const latencyText = formatLatency(latencyMs)
  const throughputText = formatThroughput(avgTps).replace(' t/s', 't/s')
  const successRate = props.perf?.success_rate
  const hasSuccessRate =
    successRate != null &&
    Number.isFinite(successRate) &&
    successRate >= 0 &&
    successRate <= 100
  const statusSamples = useMemo(
    () =>
      (props.perf?.recent_success_series ?? [])
        .filter(
          (point) =>
            Number.isFinite(point.ts) &&
            Number.isFinite(point.success_rate) &&
            point.success_rate >= 0 &&
            point.success_rate <= 100
        )
        .sort((a, b) => a.ts - b.ts)
        .slice(-STATUS_SAMPLE_LIMIT),
    [props.perf?.recent_success_series]
  )

  const sourceHint =
    props.perf?.source === 'upstream'
      ? '来自上游站点 /api/perf-metrics/summary（近24小时）'
      : props.perf?.source === 'mixed'
        ? '状态/部分指标来自上游 /api/perf-metrics/summary，缺失项由本地 usage_records 补充'
        : props.perf?.source === 'usage_records'
          ? `延迟与吞吐由本地 usage_records 推导（${props.perf.window_label === '30d' ? '近30天' : '近24小时'}）；本地消费日志不含失败请求，无法计算真实成功率`
          : '暂无性能监控数据'

  const statusTooltip = hasSuccessRate
    ? `上游站点请求成功率（${sourceHint}）`
    : '本地 usage_records 仅同步成功消费日志，未接入上游 /api/perf-metrics/summary 时不伪造成功率'

  const statusLabel =
    statusSamples.length > 0
      ? t('Success rate')
      : t('No performance data available')

  return (
    <div
      aria-label={t('Performance metrics for the last 24 hours')}
      className={cn(
        'flex w-full min-w-0 items-center justify-between gap-2',
        props.className
      )}
    >
      <dl className='flex min-w-0 items-start gap-2.5 text-xs tabular-nums sm:gap-3.5'>
        <div className='w-20 shrink-0 sm:w-24'>
          <dt
            title={statusTooltip}
            className='text-muted-foreground flex items-center justify-between gap-1 text-[11px] leading-4'
          >
            <span>{t('Status')}</span>
            <span className='font-mono'>
              {hasSuccessRate ? `${successRate.toFixed(2)}%` : '—'}
            </span>
          </dt>
          <dd
            role='img'
            aria-label={statusLabel}
            title={statusSamples.length > 0 ? `${statusLabel} · ${sourceHint}` : statusTooltip}
            className='mt-1 flex h-3 w-full items-center gap-px overflow-hidden'
          >
            {statusSamples.length > 0 ? (
              statusSamples.map((sample) => (
                <span
                  key={sample.ts}
                  aria-hidden
                  title={`${formatBucketHour(sample.ts)} · ${sample.success_rate.toFixed(2)}%`}
                  className={cn(
                    'h-full w-[2px] shrink-0 rounded-xs sm:w-[3px]',
                    getSuccessRateDotClass(sample.success_rate)
                  )}
                />
              ))
            ) : (
              <span className='text-muted-foreground leading-none'>—</span>
            )}
          </dd>
        </div>

        <div title={`${t('Average latency')} · ${sourceHint}`} className='shrink-0'>
          <dt className='text-muted-foreground text-[11px] leading-4'>
            {t('Latency short')}
          </dt>
          <dd className='text-foreground mt-1 font-mono leading-3 whitespace-nowrap'>
            {latencyText === '—' ? '—s' : latencyText}
          </dd>
        </div>

        <div title={`${t('Throughput')} · ${sourceHint}`} className='shrink-0'>
          <dt className='text-muted-foreground text-[11px] leading-4'>
            {t('Throughput short')}
          </dt>
          <dd className='text-foreground mt-1 font-mono leading-3 whitespace-nowrap'>
            {throughputText === '—' ? '—t/s' : throughputText}
          </dd>
        </div>
      </dl>
      {props.children}
    </div>
  )
})
