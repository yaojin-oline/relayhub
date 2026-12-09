import { FILTER_ALL } from '@/features/pricing/constants'

import type { PerformanceMetricsData, PerfSummaryAllData } from './types'

export async function getPerfMetricsSummary(
  hours = 24,
  recentModels?: string[],
  site?: string
): Promise<PerfSummaryAllData> {
  const params = new URLSearchParams()
  params.set('hours', String(hours))
  if (site && site !== FILTER_ALL) {
    params.set('site', site)
  }
  for (const model of recentModels ?? []) {
    const trimmed = model.trim()
    if (trimmed) {
      params.append('recent_model', trimmed)
    }
  }

  try {
    const res = await fetch(`/api/perf-metrics/summary?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) {
      return {
        success: true,
        data: { models: [], recent_success_series: {} },
      }
    }
    const payload = (await res.json()) as PerfSummaryAllData
    if (!payload || payload.success === false || !payload.data) {
      return {
        success: true,
        data: { models: [], recent_success_series: {} },
      }
    }
    return payload
  } catch {
    return {
      success: true,
      data: { models: [], recent_success_series: {} },
    }
  }
}

export async function getPerfMetrics(
  modelName: string,
  hours = 24,
  site?: string
): Promise<PerformanceMetricsData> {
  const params = new URLSearchParams()
  params.set('model', modelName)
  params.set('hours', String(hours))
  if (site && site !== FILTER_ALL) {
    params.set('site', site)
  }

  try {
    const res = await fetch(`/api/perf-metrics?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) {
      return {
        success: true,
        data: { model_name: modelName, groups: [], series: [] },
      }
    }
    const payload = (await res.json()) as PerformanceMetricsData
    if (!payload || payload.success === false || !payload.data) {
      return {
        success: true,
        data: { model_name: modelName, groups: [], series: [] },
      }
    }
    return payload
  } catch {
    return {
      success: true,
      data: { model_name: modelName, groups: [], series: [] },
    }
  }
}
