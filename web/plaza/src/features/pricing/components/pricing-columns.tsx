import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import {
  BadgeCell,
  BadgeListCell,
  type StaticDataTableColumn,
} from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import {
  formatLatency,
  formatThroughput,
  formatUptimePct,
  getSuccessRateDotClass,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import { getLobeIcon, resolveBrandIconKey } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'
import {
  formatCompactCount,
  formatGroupRatio,
  getEffectiveModelPerf,
  getEffectiveModelPricing,
  getOfferSiteName,
  sortOffersByPrice,
} from '@/plaza/pricing-helpers'
import { SiteAvatar } from '@/plaza/site-avatar'
import type { PlazaModel } from '@/plaza/types'

import { FILTER_ALL } from '../constants'
import { parseTags } from '../lib/filters'
import { CachedPriceCell } from './cached-price-cell'
import { ModelBillingModeBadge } from './model-billing-mode-badge'
import type { ModelPerfBadgeData } from './model-perf-badge'
import { ModelPriceCell, type ModelPriceCellOptions } from './model-price-cell'

export type PricingColumnsOptions = ModelPriceCellOptions & {
  perfMap?: Map<string, ModelPerfBadgeData>
}

export function usePricingColumns(
  options: PricingColumnsOptions = {}
): StaticDataTableColumn<PlazaModel>[] {
  const { t } = useTranslation()
  const scopedSite =
    options.selectedGroup && options.selectedGroup !== FILTER_ALL
      ? options.selectedGroup
      : undefined
  const priceOptions: ModelPriceCellOptions = {
    ...options,
    selectedGroup: scopedSite,
  }

  return [
    {
      id: 'model_name',
      header: t('Model'),
      className: 'min-w-[200px]',
      cell: (model) => {
        const iconKey = resolveBrandIconKey(
          model.icon,
          model.vendor_icon,
          model.vendor_name,
          model.model_name
        )
        const modelIcon = iconKey ? getLobeIcon(iconKey, 16) : null

        return (
          <div className='flex max-w-full min-w-0 items-center justify-between gap-2'>
            <div className='flex min-w-0 items-center gap-2'>
              {modelIcon}
              <span
                className='truncate font-mono text-sm font-medium'
                title={model.model_name}
              >
                {model.model_name}
              </span>
            </div>
            <span
              className='opacity-0 transition-opacity group-hover:opacity-100'
              onClick={(e) => e.stopPropagation()}
            >
              <CopyButton
                value={model.model_name}
                tooltip={t('Copy model name')}
                className='size-6'
                iconClassName='size-3'
              />
            </span>
          </div>
        )
      },
    },

    {
      id: 'quota_type',
      header: t('Type'),
      className: 'w-[100px]',
      cell: (model) => (
        <ModelBillingModeBadge model={model} className='-ml-1.5' />
      ),
    },

    {
      id: 'price',
      header: t('Price'),
      className: 'min-w-[180px]',
      cell: (model) => <ModelPriceCell model={model} options={priceOptions} />,
    },

    {
      id: 'cached_price',
      header: t('Cached'),
      className: 'w-[110px]',
      cell: (model) => <CachedPriceCell model={model} options={priceOptions} />,
    },

    {
      id: 'vendor_name',
      header: t('Vendor'),
      className: 'w-[130px]',
      cell: (model) => {
        if (!model.vendor_name) {
          return <span className='text-muted-foreground/50 text-xs'>—</span>
        }
        const vendorIcon = model.vendor_icon
          ? getLobeIcon(model.vendor_icon, 12)
          : null
        return (
          <BadgeCell className='gap-1.5'>
            {vendorIcon}
            <StatusBadge
              label={model.vendor_name}
              autoColor={model.vendor_name}
              size='sm'
              copyable={false}
            />
          </BadgeCell>
        )
      },
    },

    {
      id: 'tags',
      header: t('Tags'),
      className: 'w-[140px]',
      cell: (model) => {
        const tags = parseTags(model.tags)
        return (
          <BadgeListCell
            items={tags.map((tag) => (
              <StatusBadge
                key={tag}
                label={tag}
                autoColor={tag}
                size='sm'
                copyable={false}
              />
            ))}
          />
        )
      },
    },

    {
      id: 'supported_endpoint_types',
      header: t('Endpoints'),
      className: 'w-[130px]',
      cell: (model) => {
        const endpoints = model.supported_endpoint_types || []
        return (
          <BadgeListCell
            items={endpoints.map((ep) => (
              <StatusBadge
                key={ep}
                label={ep}
                autoColor={ep}
                size='sm'
                copyable={false}
              />
            ))}
          />
        )
      },
    },

    {
      id: 'sites',
      header: '可用站点',
      className: 'min-w-[160px]',
      cell: (model) => {
        const eff = getEffectiveModelPricing(model, scopedSite)
        const offers = sortOffersByPrice(eff.scopedOffers)
        if (offers.length === 0) {
          const groups = model.enable_groups || []
          return (
            <BadgeListCell
              items={groups.map((g) => (
                <StatusBadge
                  key={g}
                  label={g}
                  autoColor={g}
                  size='sm'
                  copyable={false}
                />
              ))}
            />
          )
        }
        return (
          <div className='flex min-w-0 items-center gap-1.5'>
            <BadgeListCell
              max={2}
              items={offers.map((offer) => {
                const name = getOfferSiteName(offer)
                return (
                  <span
                    key={offer.site_id}
                    className='bg-muted/60 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs'
                    title={`${name} (${formatGroupRatio(offer.group_ratio)})`}
                  >
                    <SiteAvatar name={name} src={offer.site_avatar} size={14} />
                    <span className='max-w-[90px] truncate'>{name}</span>
                  </span>
                )
              })}
            />
            {!scopedSite && eff.savingsPct != null && eff.savingsPct > 0 && (
              <span className='shrink-0 rounded bg-emerald-500/12 px-1 py-0.5 font-mono text-[10px] font-medium text-emerald-600 dark:text-emerald-400'>
                -{eff.savingsPct}%
              </span>
            )}
          </div>
        )
      },
    },

    {
      id: 'perf',
      header: '状态 / 性能',
      className: 'w-[170px]',
      cell: (model) => {
        const key = (model.model_name || '').toLowerCase()
        const upstream = options.perfMap?.get(key)
        const localPerf = getEffectiveModelPerf(model, scopedSite)
        const successRate = upstream?.success_rate
        const hasRate =
          successRate != null &&
          Number.isFinite(successRate) &&
          successRate >= 0 &&
          successRate <= 100
        const latencyMs = upstream?.avg_latency_ms ?? localPerf.avgLatencyMs ?? 0
        const tps = upstream?.avg_tps ?? localPerf.avgTps ?? 0
        const hasMetrics =
          hasRate || latencyMs > 0 || tps > 0 || localPerf.requests30d > 0

        if (!hasMetrics) {
          return <span className='text-muted-foreground/60 text-xs'>—</span>
        }

        return (
          <div className='flex flex-col gap-0.5 font-mono text-xs tabular-nums'>
            <div className='flex items-center gap-2'>
              {hasRate && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 font-medium',
                    getSuccessRateTextClass(successRate)
                  )}
                >
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      getSuccessRateDotClass(successRate)
                    )}
                  />
                  {formatUptimePct(successRate)}
                </span>
              )}
              {latencyMs > 0 && <span>{formatLatency(latencyMs)}</span>}
              {tps > 0 && (
                <span className='text-muted-foreground'>
                  {formatThroughput(tps)}
                </span>
              )}
            </div>
            {localPerf.requests30d > 0 && (
              <span className='text-muted-foreground/70 text-[10px]'>
                30d {formatCompactCount(localPerf.requests30d)} 请求
              </span>
            )}
          </div>
        )
      },
    },
  ]
}
