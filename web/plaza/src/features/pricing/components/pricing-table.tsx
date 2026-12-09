import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { StaticDataTable } from '@/components/data-table'
import { PaginationBar } from '@/components/pagination-bar'
import { TableCell, TableRow } from '@/components/ui/table'
import { getPerfMetricsSummary } from '@/features/performance-metrics/api'
import { cn } from '@/lib/utils'
import type { PlazaModel } from '@/plaza/types'

import {
  DEFAULT_PRICING_PAGE_SIZE,
  DEFAULT_TOKEN_UNIT,
  FILTER_ALL,
} from '../constants'
import type { TokenUnit } from '../types'
import type { ModelPerfBadgeData } from './model-perf-badge'
import { usePricingColumns } from './pricing-columns'

export interface PricingTableProps {
  models: PlazaModel[]
  page: number
  onPageChange: (page: number) => void
  isLoading?: boolean
  priceRate?: number
  usdExchangeRate?: number
  tokenUnit?: TokenUnit
  showRechargePrice?: boolean
  selectedGroup?: string
  onModelClick?: (modelName: string) => void
}

export function PricingTable(props: PricingTableProps) {
  const { t } = useTranslation()
  const {
    models,
    page,
    onPageChange,
    isLoading = false,
    priceRate = 1,
    usdExchangeRate = 1,
    tokenUnit = DEFAULT_TOKEN_UNIT,
    showRechargePrice = false,
    selectedGroup,
    onModelClick,
  } = props

  const pageSize = DEFAULT_PRICING_PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(models.length / pageSize))
  const currentPage = Math.min(page, totalPages)

  const pagedModels = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return models.slice(start, start + pageSize)
  }, [currentPage, pageSize, models])

  const recentModels = useMemo(
    () => pagedModels.map((model) => model.model_name || '').filter(Boolean),
    [pagedModels]
  )

  const perfQuery = useQuery({
    queryKey: [
      'perf-metrics-summary',
      24,
      selectedGroup || FILTER_ALL,
      recentModels,
    ],
    queryFn: () => getPerfMetricsSummary(24, recentModels, selectedGroup),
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

  const columns = usePricingColumns({
    tokenUnit,
    priceRate,
    usdExchangeRate,
    showRechargePrice,
    selectedGroup,
    perfMap,
  })

  return (
    <div className='space-y-4'>
      <StaticDataTable<PlazaModel>
        className='bg-card rounded-xl border shadow-xs'
        headerRowClassName='hover:bg-transparent [&_th]:text-muted-foreground [&_th]:font-medium'
        columns={columns}
        data={pagedModels}
        getRowKey={(model, idx) => model.id ?? model.model_name ?? idx}
        empty={!isLoading && pagedModels.length === 0}
        emptyContent={
          <div className='py-6 text-center'>
            <div className='text-sm font-medium'>{t('No Models Found')}</div>
            <div className='text-muted-foreground mt-1 text-xs'>
              {t('No models match your current filters.')}
            </div>
          </div>
        }
        renderRow={(model, rowIndex) => (
          <TableRow
            key={model.id ?? model.model_name ?? rowIndex}
            className={cn(onModelClick && 'cursor-pointer')}
            onClick={() => onModelClick?.(model.model_name)}
          >
            {columns.map((column) => (
              <TableCell
                key={column.id}
                className={cn(
                  'max-w-full min-w-0 overflow-hidden py-3',
                  typeof column.cellClassName === 'function'
                    ? column.cellClassName(model, rowIndex)
                    : column.cellClassName
                )}
              >
                {column.cell?.(model, rowIndex)}
              </TableCell>
            ))}
          </TableRow>
        )}
      />

      {totalPages > 1 && (
        <PaginationBar
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={models.length}
          pageSize={pageSize}
          onPageChange={onPageChange}
        />
      )}
    </div>
  )
}
