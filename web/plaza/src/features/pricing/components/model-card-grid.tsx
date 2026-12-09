import { useQuery } from '@tanstack/react-query'
import { memo, useMemo } from 'react'

import { PaginationBar } from '@/components/pagination-bar'
import { getPerfMetricsSummary } from '@/features/performance-metrics/api'
import type { PlazaModel } from '@/plaza/types'

import {
  DEFAULT_PRICING_PAGE_SIZE,
  DEFAULT_TOKEN_UNIT,
  FILTER_ALL,
} from '../constants'
import type { TokenUnit } from '../types'
import { ModelCard } from './model-card'
import type { ModelPerfBadgeData } from './model-perf-badge'

export interface ModelCardGridProps {
  models: PlazaModel[]
  page: number
  onPageChange: (page: number) => void
  onModelClick: (modelName: string) => void
  tokenUnit?: TokenUnit
  selectedGroup?: string
}

export const ModelCardGrid = memo(function ModelCardGrid(
  props: ModelCardGridProps
) {
  const pageSize = DEFAULT_PRICING_PAGE_SIZE
  const tokenUnit = props.tokenUnit ?? DEFAULT_TOKEN_UNIT
  const totalPages = Math.max(1, Math.ceil(props.models.length / pageSize))
  const currentPage = Math.min(props.page, totalPages)

  const pagedModels = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return props.models.slice(start, start + pageSize)
  }, [currentPage, pageSize, props.models])

  const recentModels = useMemo(
    () => pagedModels.map((model) => model.model_name || '').filter(Boolean),
    [pagedModels]
  )

  const perfQuery = useQuery({
    queryKey: [
      'perf-metrics-summary',
      24,
      props.selectedGroup || FILTER_ALL,
      recentModels,
    ],
    queryFn: () =>
      getPerfMetricsSummary(24, recentModels, props.selectedGroup),
    enabled: recentModels.length > 0,
    staleTime: 60 * 1000,
    retry: false,
  })

  const perfMap = useMemo(() => {
    const map = new Map<string, ModelPerfBadgeData>()
    const windowStart = perfQuery.data?.data?.window_start
    const windowEnd = perfQuery.data?.data?.window_end
    for (const model of perfQuery.data?.data?.models ?? []) {
      const key = (model.model_name || '').toLowerCase()
      if (!key) continue
      map.set(key, {
        ...model,
        window_start: windowStart,
        window_end: windowEnd,
      })
    }
    for (const [name, series] of Object.entries(
      perfQuery.data?.data?.recent_success_series ?? {}
    )) {
      const key = name.toLowerCase()
      if (!key) continue
      map.set(key, {
        avg_latency_ms: null,
        avg_tps: null,
        success_rate: null,
        ...map.get(key),
        recent_success_series: series,
      })
    }
    return map
  }, [perfQuery.data])

  if (props.models.length === 0) {
    return null
  }

  return (
    <div className='flex flex-col gap-4 sm:gap-5'>
      <div className='grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3'>
        {pagedModels.map((model) => (
          <ModelCard
            key={model.id ?? model.model_name}
            model={model}
            tokenUnit={tokenUnit}
            selectedGroup={props.selectedGroup}
            perf={perfMap.get((model.model_name || '').toLowerCase())}
            onClick={props.onModelClick}
          />
        ))}
      </div>

      {totalPages > 1 && (
        <PaginationBar
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={props.models.length}
          pageSize={pageSize}
          onPageChange={props.onPageChange}
        />
      )}
    </div>
  )
})
