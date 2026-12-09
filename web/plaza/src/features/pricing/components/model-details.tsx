import { useQuery } from '@tanstack/react-query'
import {
  CalendarClock,
  Code2,
  FileText,
  HeartPulse,
  Info,
  Layers,
  Maximize2,
  Sparkles,
  Timer,
} from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { StaticDataTable } from '@/components/data-table'
import { sideDrawerContentClassName } from '@/components/drawer-layout'
import { Badge } from '@/components/ui/badge'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getPerfMetrics } from '@/features/performance-metrics/api'
import {
  formatLatency,
  formatThroughput,
  formatUptimePct,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import { FILTER_ALL } from '@/features/pricing/constants'
import { getLobeIcon, resolveBrandIconKey } from '@/lib/lobe-icon'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import {
  formatCny,
  formatCompactCount,
  formatGroupRatio,
  getEffectiveModelPerf,
  getEffectiveModelPricing,
  getOfferDiffPct,
  getOfferSiteName,
  sortOffersByPrice,
} from '@/plaza/pricing-helpers'
import { SiteAvatar } from '@/plaza/site-avatar'
import type { PlazaModel, SiteOffer } from '@/plaza/types'

import { parseTags } from '../lib/filters'
import { isDynamicPricingModel } from '../lib/dynamic-price'
import { withBasePricing } from '../lib/plugin-pricing'
import { getTaskPricingDisplayTiers } from '../lib/task-matrix-display'
import { hasSimpleTaskPricing } from '../lib/task-price-display'
import type { ModelCapability, PricingModel, TokenUnit } from '../types'
import { DynamicPricingBreakdown } from './dynamic-pricing-breakdown'
import { ModelBillingModeBadge } from './model-billing-mode-badge'
import { ModelDetailsApi } from './model-details-api'
import { ModelDetailsPerformance } from './model-details-performance'

function SectionTitle(props: { children: React.ReactNode }) {
  return (
    <h2 className='text-muted-foreground mb-3 text-xs font-semibold tracking-wider uppercase'>
      {props.children}
    </h2>
  )
}

const CAPABILITY_LABEL_KEYS: Record<ModelCapability, string> = {
  function_calling: 'Function calling',
  streaming: 'Streaming',
  vision: 'Vision',
  json_mode: 'JSON mode',
  structured_output: 'Structured output',
  reasoning: 'Reasoning',
  tools: 'Tools',
  system_prompt: 'System prompt',
  web_search: 'Web search',
  code_interpreter: 'Code interpreter',
  caching: 'Prompt caching',
  embeddings: 'Embeddings',
}

const MODALITY_LABEL_KEYS: Record<string, string> = {
  text: 'Text',
  image: 'Image',
  audio: 'Audio',
  video: 'Video',
  file: 'File',
}

const TOKEN_FORMAT = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
})

function formatCatalogTokenCount(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return ''
  if (tokens >= 1_000_000) {
    return `${TOKEN_FORMAT.format(tokens / 1_000_000)}M`
  }
  if (tokens >= 1_000) {
    return `${TOKEN_FORMAT.format(tokens / 1_000)}K`
  }
  return TOKEN_FORMAT.format(tokens)
}

function formatCatalogYearMonth(value?: string): string {
  if (!value) return ''
  const [yearStr, monthStr] = value.split('-')
  const year = Number(yearStr)
  const month = Number(monthStr)
  if (!Number.isFinite(year) || !Number.isFinite(month)) return value
  const date = new Date(Date.UTC(year, month - 1, 1))
  return date.toLocaleString(undefined, { year: 'numeric', month: 'short' })
}

function normalizeCatalogItems(items?: readonly string[]): string[] {
  if (!items) return []
  return items.filter((item) => item.trim().length > 0)
}

function OverviewMetric(props: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: React.ReactNode
  valueClassName?: string
}) {
  const Icon = props.icon

  return (
    <div className='flex min-w-0 items-center gap-2 px-3 py-2'>
      <Icon className='text-muted-foreground/70 size-3.5 shrink-0' />
      <div className='min-w-0 flex-1'>
        <div className='text-muted-foreground truncate text-[10px] font-medium tracking-wider uppercase'>
          {props.label}
        </div>
        <div
          className={cn(
            'text-foreground truncate font-mono text-sm font-semibold tabular-nums',
            props.valueClassName
          )}
        >
          {props.value}
        </div>
      </div>
    </div>
  )
}

function OverviewSummaryGrid(props: {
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

  const summary = metricsQuery.data?.data.summary
  const successRate =
    summary?.success_rate != null && Number.isFinite(summary.success_rate)
      ? summary.success_rate
      : Number.NaN
  const avgTps = summary?.avg_tps ?? localPerf.avgTps ?? 0
  const avgLatency = summary?.avg_latency_ms ?? localPerf.avgLatencyMs ?? 0

  return (
    <div className='bg-muted/20 grid overflow-hidden rounded-lg border sm:grid-cols-3 sm:divide-x'>
      <OverviewMetric
        icon={Timer}
        label='TPS'
        value={formatThroughput(avgTps)}
      />
      <OverviewMetric
        icon={Timer}
        label={t('Average latency')}
        value={formatLatency(avgLatency)}
      />
      <OverviewMetric
        icon={HeartPulse}
        label={t('Success rate')}
        value={formatUptimePct(successRate)}
        valueClassName={getSuccessRateTextClass(successRate)}
      />
    </div>
  )
}

function CatalogPillList(props: { items: string[] }) {
  return (
    <div className='flex min-w-0 flex-wrap gap-1.5'>
      {props.items.map((item) => (
        <span
          key={item}
          className='bg-muted text-muted-foreground rounded-md px-2 py-1 text-xs font-medium'
        >
          {item}
        </span>
      ))}
    </div>
  )
}

function CatalogTextValue(props: { children: React.ReactNode }) {
  return (
    <span className='text-foreground min-w-0 truncate text-sm font-semibold'>
      {props.children}
    </span>
  )
}

function CatalogInfoCell(props: { label: string; children: React.ReactNode }) {
  return (
    <div className='bg-card flex min-w-0 flex-col gap-1 px-3 py-2.5'>
      <span className='text-muted-foreground text-[10px] font-medium tracking-wider uppercase'>
        {props.label}
      </span>
      {props.children}
    </div>
  )
}

function ModalityLabels(props: { items: string[] }) {
  const { t } = useTranslation()
  return (
    <>
      {props.items
        .map((item) => t(MODALITY_LABEL_KEYS[item.toLowerCase()] ?? item))
        .join(', ')}
    </>
  )
}

function ModelBackendQuickStats(props: { model: PricingModel }) {
  const { t } = useTranslation()
  const model = props.model
  const inputModalities = normalizeCatalogItems(model.input_modalities)
  const outputModalities = normalizeCatalogItems(model.output_modalities)
  const contextLength = model.context_length ?? 0
  const maxOutput = model.max_output_tokens ?? 0
  const knowledgeCutoff = formatCatalogYearMonth(model.knowledge_cutoff)
  const releaseDate = formatCatalogYearMonth(model.release_date)

  const stats: {
    key: string
    icon: React.ComponentType<{ className?: string }>
    label: string
    value: React.ReactNode
    hint?: string
  }[] = []

  if (contextLength > 0) {
    stats.push({
      key: 'context',
      icon: Layers,
      label: t('Context'),
      value: formatCatalogTokenCount(contextLength),
      hint: t('Maximum input window'),
    })
  }
  if (maxOutput > 0) {
    stats.push({
      key: 'max-output',
      icon: Maximize2,
      label: t('Max output'),
      value: formatCatalogTokenCount(maxOutput),
      hint: t('Maximum tokens per response'),
    })
  }
  if (inputModalities.length > 0 || outputModalities.length > 0) {
    stats.push({
      key: 'modalities',
      icon: FileText,
      label: t('Modalities'),
      value: (
        <span className='inline-flex items-center gap-1'>
          <ModalityLabels items={inputModalities} />
          {inputModalities.length > 0 && outputModalities.length > 0 && (
            <span className='text-muted-foreground/40'>→</span>
          )}
          <ModalityLabels items={outputModalities} />
        </span>
      ),
    })
  }
  if (knowledgeCutoff) {
    stats.push({
      key: 'knowledge',
      icon: Sparkles,
      label: t('Knowledge cutoff'),
      value: knowledgeCutoff,
    })
  }
  if (releaseDate) {
    stats.push({
      key: 'release',
      icon: CalendarClock,
      label: t('Released'),
      value: releaseDate,
    })
  }

  if (stats.length === 0) return null

  const statsColsClass =
    stats.length >= 5
      ? 'grid-cols-2 @md/details:grid-cols-3 @2xl/details:grid-cols-5'
      : stats.length === 4
        ? 'grid-cols-2 @2xl/details:grid-cols-4'
        : stats.length === 3
          ? 'grid-cols-1 @sm/details:grid-cols-3'
          : stats.length === 2
            ? 'grid-cols-2'
            : 'grid-cols-1'

  return (
    <div
      className={cn(
        'border-border/80 bg-border/80 grid gap-px overflow-hidden rounded-lg border',
        statsColsClass
      )}
    >
      {stats.map((stat) => {
        const Icon = stat.icon
        return (
          <div
            key={stat.key}
            className='bg-card flex min-w-0 flex-col gap-0.5 px-3 py-2.5'
          >
            <span className='text-muted-foreground inline-flex min-w-0 items-center gap-1 text-[10px] font-medium tracking-wider uppercase'>
              <Icon className='size-3 shrink-0' />
              <span className='truncate'>{stat.label}</span>
            </span>
            <span className='text-foreground truncate text-sm font-semibold tabular-nums'>
              {stat.value}
            </span>
            {stat.hint && (
              <span className='text-muted-foreground/60 truncate text-[10px]'>
                {stat.hint}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

function ModelBackendSignalsSection(props: { model: PricingModel }) {
  const { t } = useTranslation()
  const capabilities = normalizeCatalogItems(props.model.capabilities)
  const inputModalities = normalizeCatalogItems(props.model.input_modalities)
  const outputModalities = normalizeCatalogItems(props.model.output_modalities)

  if (
    capabilities.length === 0 &&
    inputModalities.length === 0 &&
    outputModalities.length === 0
  ) {
    return null
  }

  const hasCapabilities = capabilities.length > 0
  const hasModalities =
    inputModalities.length > 0 || outputModalities.length > 0

  return (
    <section>
      <SectionTitle>
        {t('Capabilities')} / {t('Supported modalities')}
      </SectionTitle>
      <div
        className={cn(
          'grid gap-3 rounded-xl border p-3',
          hasCapabilities &&
            hasModalities &&
            '@2xl/details:grid-cols-[minmax(0,1.5fr)_minmax(240px,1fr)]'
        )}
      >
        {hasCapabilities && (
          <CatalogPillList
            items={capabilities.map((capability) =>
              t(
                CAPABILITY_LABEL_KEYS[capability as ModelCapability] ??
                  capability
              )
            )}
          />
        )}
        {hasModalities && (
          <div
            className={cn(
              'grid gap-2',
              inputModalities.length > 0 &&
                outputModalities.length > 0 &&
                'sm:grid-cols-2'
            )}
          >
            {inputModalities.length > 0 && (
              <div className='flex items-center justify-between gap-3 rounded-lg border px-3 py-2'>
                <span className='text-muted-foreground text-xs font-medium'>
                  {t('Input')}
                </span>
                <CatalogTextValue>
                  <ModalityLabels items={inputModalities} />
                </CatalogTextValue>
              </div>
            )}
            {outputModalities.length > 0 && (
              <div className='flex items-center justify-between gap-3 rounded-lg border px-3 py-2'>
                <span className='text-muted-foreground text-xs font-medium'>
                  {t('Output')}
                </span>
                <CatalogTextValue>
                  <ModalityLabels items={outputModalities} />
                </CatalogTextValue>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function ModelBackendProviderSection(props: { model: PlazaModel }) {
  const { t } = useTranslation()
  const model = props.model
  const endpoints = normalizeCatalogItems(model.supported_endpoint_types)
  const tags = parseTags(model.tags)
  const sites = useMemo(
    () => sortOffersByPrice(model.site_offers || []).map(getOfferSiteName),
    [model.site_offers]
  )
  const cells: React.ReactNode[] = []

  if (model.vendor_name) {
    cells.push(
      <CatalogInfoCell key='provider' label={t('Provider')}>
        <CatalogTextValue>{model.vendor_name}</CatalogTextValue>
      </CatalogInfoCell>
    )
  }

  cells.push(
    <CatalogInfoCell key='type' label={t('Type')}>
      <ModelBillingModeBadge model={model} />
    </CatalogInfoCell>
  )

  if (sites.length > 0) {
    cells.push(
      <CatalogInfoCell key='sites' label='可用站点'>
        <CatalogPillList items={sites} />
      </CatalogInfoCell>
    )
  }

  if (endpoints.length > 0) {
    cells.push(
      <CatalogInfoCell key='endpoints' label={t('Endpoints')}>
        <CatalogPillList items={endpoints} />
      </CatalogInfoCell>
    )
  }

  if (tags.length > 0) {
    cells.push(
      <CatalogInfoCell key='tags' label={t('Tags')}>
        <CatalogPillList items={tags} />
      </CatalogInfoCell>
    )
  }

  if (model.parameter_count) {
    cells.push(
      <CatalogInfoCell key='parameters' label={t('Parameters')}>
        <CatalogTextValue>{model.parameter_count}</CatalogTextValue>
      </CatalogInfoCell>
    )
  }

  if (cells.length === 0) return null

  return (
    <section>
      <SectionTitle>{t('Model')}</SectionTitle>
      <div
        className={cn(
          'border-border/70 bg-border/70 grid grid-cols-1 gap-px overflow-hidden rounded-lg border sm:grid-cols-2',
          cells.length % 2 === 1 && 'sm:[&>*:last-child]:col-span-2'
        )}
      >
        {cells}
      </div>
    </section>
  )
}

function ModelBackendDetailsSection(props: { model: PlazaModel }) {
  return (
    <>
      <ModelBackendQuickStats model={props.model} />
      <ModelBackendSignalsSection model={props.model} />
      <ModelBackendProviderSection model={props.model} />
    </>
  )
}

function ModelHeader(props: { model: PlazaModel; className?: string }) {
  const { t } = useTranslation()
  const model = props.model
  const iconKey = resolveBrandIconKey(
    model.icon,
    model.vendor_icon,
    model.vendor_name,
    model.model_name
  )
  const modelIcon = iconKey ? getLobeIcon(iconKey, 20) : null
  const description = model.description || model.vendor_description || null

  return (
    <header className={cn('pb-4', props.className)}>
      <div className='flex min-w-0 items-center gap-2.5'>
        {modelIcon}
        <h1 className='min-w-0 truncate font-mono text-lg font-bold tracking-tight sm:text-xl'>
          {model.model_name}
        </h1>
        <CopyButton
          value={model.model_name || ''}
          className='size-6 shrink-0'
          iconClassName='size-3'
          tooltip={t('Copy model name')}
          successTooltip={t('Copied!')}
          aria-label={t('Copy model name')}
        />
      </div>
      <div className='mt-1 flex flex-wrap items-center gap-1.5 text-xs'>
        {model.vendor_name && (
          <span className='text-muted-foreground'>{model.vendor_name}</span>
        )}
        <span className='text-muted-foreground/30'>·</span>
        <ModelBillingModeBadge model={model} />
      </div>
      {description && (
        <p className='text-muted-foreground mt-2 text-xs leading-relaxed sm:text-sm'>
          {description}
        </p>
      )}
    </header>
  )
}

function PriceSection(props: {
  model: PlazaModel
  tokenUnit: TokenUnit
  selectedSite?: string
}) {
  const { t } = useTranslation()
  const scopedSite =
    props.selectedSite && props.selectedSite !== FILTER_ALL
      ? props.selectedSite
      : undefined
  const pricing = useMemo(
    () => getEffectiveModelPricing(props.model, scopedSite),
    [props.model, scopedSite]
  )
  const tokenUnitLabel = props.tokenUnit === 'K' ? '1K' : '1M'

  if (pricing.mode === 'unpriced') {
    return (
      <section>
        <SectionTitle>{t('Base Price')}</SectionTitle>
        <div className='bg-muted/20 text-muted-foreground rounded-lg border px-3 py-2.5 text-sm'>
          {t('Unpriced')}
        </div>
      </section>
    )
  }

  if (pricing.mode === 'request') {
    const highPerCall = pricing.highestOffer?.per_call_cny
    return (
      <section>
        <SectionTitle>
          {scopedSite ? `${scopedSite} 报价` : '最低按次实付单价'}
        </SectionTitle>
        <div className='bg-muted/20 flex items-baseline justify-between rounded-lg border px-3 py-2.5'>
          <span className='text-muted-foreground text-sm'>
            {t('Per request')}
          </span>
          <span className='text-foreground font-mono text-base font-semibold tabular-nums'>
            {formatCny(pricing.perCallCny, 'M', true)}
            {highPerCall != null &&
              highPerCall > pricing.perCallCny &&
              ` ~ ${formatCny(highPerCall, 'M', true)}`}
          </span>
        </div>
      </section>
    )
  }

  const secondaryItems: { label: string; value: string }[] = []
  if (pricing.cacheCny != null && pricing.cacheCny > 0) {
    secondaryItems.push({
      label: t('Cached input'),
      value: formatCny(pricing.cacheCny, props.tokenUnit),
    })
  }
  if (props.model.create_cache_ratio != null && pricing.inputCny > 0) {
    secondaryItems.push({
      label: t('Cache write'),
      value: formatCny(
        pricing.inputCny * Number(props.model.create_cache_ratio),
        props.tokenUnit
      ),
    })
  }
  if (props.model.image_ratio != null && pricing.inputCny > 0) {
    secondaryItems.push({
      label: t('Image input'),
      value: formatCny(
        pricing.inputCny * Number(props.model.image_ratio),
        props.tokenUnit
      ),
    })
  }
  if (props.model.audio_ratio != null && pricing.inputCny > 0) {
    secondaryItems.push({
      label: t('Audio input'),
      value: formatCny(
        pricing.inputCny * Number(props.model.audio_ratio),
        props.tokenUnit
      ),
    })
  }

  return (
    <section>
      <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
        <h2 className='text-muted-foreground text-xs font-semibold tracking-wider uppercase'>
          {scopedSite ? `${scopedSite} 实付单价` : '最低实付单价'}
        </h2>
        {!scopedSite && pricing.savingsPct != null && pricing.savingsPct > 0 && (
          <Badge
            variant='secondary'
            className='bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
          >
            最低可省 {pricing.savingsPct}%
          </Badge>
        )}
      </div>
      <div className='grid grid-cols-2 gap-2'>
        <div className='bg-muted/20 rounded-lg border p-3'>
          <div className='text-muted-foreground text-xs'>{t('Input')}</div>
          <div className='text-foreground mt-1 font-mono text-base font-semibold tabular-nums'>
            {formatCny(pricing.inputCny, props.tokenUnit)}
            <span className='text-muted-foreground/40 ml-1 text-xs font-normal'>
              / {tokenUnitLabel}
            </span>
          </div>
          {!scopedSite &&
            pricing.highestOffer &&
            pricing.highestOffer.input_cny > pricing.inputCny && (
              <div className='text-muted-foreground/70 mt-0.5 font-mono text-[11px]'>
                最高 {formatCny(pricing.highestOffer.input_cny, props.tokenUnit)}
              </div>
            )}
        </div>
        <div className='bg-muted/20 rounded-lg border p-3'>
          <div className='text-muted-foreground text-xs'>{t('Output')}</div>
          <div className='text-foreground mt-1 font-mono text-base font-semibold tabular-nums'>
            {pricing.outputCny > 0
              ? formatCny(pricing.outputCny, props.tokenUnit)
              : '—'}
            {pricing.outputCny > 0 && (
              <span className='text-muted-foreground/40 ml-1 text-xs font-normal'>
                / {tokenUnitLabel}
              </span>
            )}
          </div>
          {!scopedSite &&
            pricing.highestOffer &&
            pricing.highestOffer.output_cny > pricing.outputCny && (
              <div className='text-muted-foreground/70 mt-0.5 font-mono text-[11px]'>
                最高 {formatCny(pricing.highestOffer.output_cny, props.tokenUnit)}
              </div>
            )}
        </div>
      </div>
      {secondaryItems.length > 0 && (
        <div className='bg-muted/20 mt-3 rounded-lg border px-3 py-2.5'>
          <div className='space-y-1.5'>
            {secondaryItems.map((item) => (
              <div
                key={item.label}
                className='flex items-baseline justify-between gap-4'
              >
                <span className='text-muted-foreground/70 text-sm'>
                  {item.label}
                </span>
                <span className='text-muted-foreground font-mono text-sm tabular-nums'>
                  {item.value}
                  <span className='text-muted-foreground/40 ml-1 text-xs font-normal'>
                    / {tokenUnitLabel}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function SiteOffersSection(props: {
  model: PlazaModel
  tokenUnit: TokenUnit
  selectedSite?: string
}) {
  const { t } = useTranslation()
  const scopedSite =
    props.selectedSite && props.selectedSite !== FILTER_ALL
      ? props.selectedSite
      : undefined
  const pricing = useMemo(
    () => getEffectiveModelPricing(props.model),
    [props.model]
  )
  const offers = useMemo(
    () => sortOffersByPrice(props.model.site_offers || []),
    [props.model.site_offers]
  )

  const metricsQuery = useQuery({
    queryKey: ['perf-metrics', props.model.model_name, '__all__'],
    queryFn: async () =>
      requireServerSuccess(await getPerfMetrics(props.model.model_name, 24)),
    staleTime: 60 * 1000,
  })

  const siteHealthMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const g of metricsQuery.data?.data.groups ?? []) {
      if (g.success_rate != null && Number.isFinite(g.success_rate)) {
        map.set(g.group, g.success_rate)
      }
    }
    return map
  }, [metricsQuery.data])

  const tokenUnitLabel = props.tokenUnit === 'K' ? '1K' : '1M'
  const thClass =
    'text-muted-foreground py-2 text-[10px] font-medium tracking-wider uppercase'

  if (offers.length === 0) {
    return (
      <section>
        <SectionTitle>站点价格对比</SectionTitle>
        <p className='text-muted-foreground text-sm'>
          {t(
            'This model is not available in any group, or no group pricing information is configured.'
          )}
        </p>
      </section>
    )
  }

  return (
    <section>
      <div className='mb-3 flex flex-wrap items-center justify-between gap-2'>
        <h2 className='text-muted-foreground text-xs font-semibold tracking-wider uppercase'>
          站点价格对比（{offers.length} 个站点）
        </h2>
        <span className='text-muted-foreground/70 text-[11px]'>
          已折算分组倍率与汇率（CNY）
        </span>
      </div>
      <StaticDataTable<SiteOffer>
        className='rounded-lg border'
        tableClassName='text-sm'
        headerRowClassName='hover:bg-transparent'
        data={offers}
        getRowKey={(offer) => offer.site_id}
        getRowClassName={(offer) => {
          const isBest =
            pricing.bestOffer && pricing.bestOffer.site_id === offer.site_id
          const isScoped = scopedSite && getOfferSiteName(offer) === scopedSite
          return cn(
            isBest &&
              'bg-emerald-50/60 hover:bg-emerald-50/80 dark:bg-emerald-500/8 dark:hover:bg-emerald-500/12',
            isScoped && !isBest && 'bg-primary/5'
          )
        }}
        columns={[
          {
            id: 'site',
            header: '站点',
            className: thClass,
            cellClassName: 'py-2.5',
            cell: (offer) => {
              const name = getOfferSiteName(offer)
              const isBest =
                pricing.bestOffer && pricing.bestOffer.site_id === offer.site_id
              return (
                <div className='flex min-w-0 items-center gap-2'>
                  <SiteAvatar name={name} src={offer.site_avatar} size={22} />
                  <div className='min-w-0'>
                    <div className='flex items-center gap-1.5'>
                      <span className='truncate font-medium'>{name}</span>
                      {isBest && (
                        <Badge
                          variant='secondary'
                          className='h-4 px-1.5 text-[10px] bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        >
                          最低价
                        </Badge>
                      )}
                    </div>
                    {offer.site_domain && (
                      <div className='text-muted-foreground/70 truncate text-[11px] font-normal'>
                        {offer.site_domain}
                      </div>
                    )}
                  </div>
                </div>
              )
            },
          },
          {
            id: 'ratio',
            header: '倍率',
            className: thClass,
            cellClassName: 'text-muted-foreground py-2.5 font-mono',
            cell: (offer) => formatGroupRatio(offer.group_ratio),
          },
          {
            id: 'price',
            header:
              pricing.mode === 'request'
                ? t('Price')
                : `${t('Input')} / ${t('Output')}`,
            className: `${thClass} text-right`,
            cellClassName: 'py-2.5 text-right font-mono',
            cell: (offer) => {
              if (offer.input_cny > 0) {
                return (
                  <div className='flex flex-col items-end'>
                    <span>
                      {formatCny(offer.input_cny, props.tokenUnit)}
                      {offer.output_cny > 0
                        ? ` / ${formatCny(offer.output_cny, props.tokenUnit)}`
                        : ''}
                    </span>
                    <span className='text-muted-foreground/60 text-[10px] font-normal'>
                      / {tokenUnitLabel}
                    </span>
                  </div>
                )
              }
              if (offer.per_call_cny > 0) {
                return (
                  <span>
                    {formatCny(offer.per_call_cny, 'M', true)}
                    <span className='text-muted-foreground/60 ml-1 text-[10px] font-normal'>
                      /次
                    </span>
                  </span>
                )
              }
              return <span className='text-muted-foreground'>—</span>
            },
          },
          {
            id: 'diff',
            header: '价差',
            className: `${thClass} text-right`,
            cellClassName: 'py-2.5 text-right',
            cell: (offer) => {
              const diff = getOfferDiffPct(offer, pricing)
              if (diff === 0) {
                return (
                  <span className='font-mono text-xs font-medium text-emerald-600 dark:text-emerald-400'>
                    最优
                  </span>
                )
              }
              if (diff != null && diff > 0) {
                return (
                  <span className='text-muted-foreground font-mono text-xs'>
                    +{diff}%
                  </span>
                )
              }
              return <span className='text-muted-foreground text-xs'>—</span>
            },
          },
          {
            id: 'health',
            header: '延迟 / 健康度',
            className: `${thClass} text-right`,
            cellClassName: 'py-2.5 text-right font-mono text-xs',
            cell: (offer) => {
              const siteName = getOfferSiteName(offer)
              const rate = offer.success_rate ?? siteHealthMap.get(siteName)
              const lat = offer.avg_latency_ms_24h ?? offer.avg_latency_ms ?? 0
              const reqs = offer.requests_30d ?? 0
              return (
                <div className='flex flex-col items-end gap-0.5'>
                  <div className='flex items-center gap-1.5'>
                    {lat > 0 && <span>{formatLatency(lat)}</span>}
                    {rate != null && Number.isFinite(rate) && (
                      <span className={getSuccessRateTextClass(rate)}>
                        {formatUptimePct(rate)}
                      </span>
                    )}
                    {lat <= 0 && rate == null && (
                      <span className='text-muted-foreground'>—</span>
                    )}
                  </div>
                  {reqs > 0 && (
                    <span className='text-muted-foreground/60 text-[10px] font-normal'>
                      30d {formatCompactCount(reqs)}
                    </span>
                  )}
                </div>
              )
            },
          },
        ]}
      />
      <p className='text-muted-foreground/60 mt-1.5 text-[10px]'>
        {pricing.mode === 'token'
          ? t('Prices shown per {{unit}} tokens', { unit: tokenUnitLabel })
          : '按次固定计费'}
      </p>
    </section>
  )
}

const TAB_VALUES = ['overview', 'performance', 'api'] as const
type TabValue = (typeof TAB_VALUES)[number]

const TAB_META: Record<
  TabValue,
  { icon: React.ComponentType<{ className?: string }>; labelKey: string }
> = {
  overview: { icon: Info, labelKey: 'Overview' },
  performance: { icon: HeartPulse, labelKey: 'Performance' },
  api: { icon: Code2, labelKey: 'API' },
}

export interface ModelDetailsContentProps {
  model: PlazaModel
  groupRatio: Record<string, number>
  usableGroup: Record<string, { desc: string; ratio: number }>
  endpointMap: Record<string, { path?: string; method?: string }>
  autoGroups: string[]
  priceRate: number
  usdExchangeRate: number
  tokenUnit: TokenUnit
  showRechargePrice?: boolean
  selectedSite?: string
  hideHeader?: boolean
}

export function ModelDetailsContent(props: ModelDetailsContentProps) {
  const { t } = useTranslation()
  const showRechargePrice = props.showRechargePrice ?? false
  const baseModel = useMemo(() => withBasePricing(props.model), [props.model])
  const isDynamic =
    isDynamicPricingModel(baseModel) && Boolean(baseModel.billing_expr)
  const simpleTaskPricing = hasSimpleTaskPricing(baseModel)
  const taskTiers = getTaskPricingDisplayTiers(
    baseModel.billing_expr,
    baseModel.billing_usage_schema
  )
  const showBasePrices =
    !baseModel.billing_usage_schema ||
    simpleTaskPricing ||
    taskTiers.length === 0

  return (
    <div className='@container/details space-y-4'>
      {!props.hideHeader && <ModelHeader model={props.model} />}

      <Tabs defaultValue='overview' className='gap-4'>
        <TabsList className='bg-muted/70 border-border/70 grid w-full grid-cols-3 gap-1 rounded-xl border p-1 group-data-horizontal/tabs:h-auto'>
          {TAB_VALUES.map((value) => {
            const Icon = TAB_META[value].icon
            return (
              <TabsTrigger
                key={value}
                value={value}
                className='h-8 min-w-0 gap-1.5 rounded-md px-3 text-xs sm:text-sm'
              >
                <Icon className='size-3.5' />
                <span className='truncate'>{t(TAB_META[value].labelKey)}</span>
              </TabsTrigger>
            )
          })}
        </TabsList>

        <TabsContent value='overview' className='space-y-6 outline-none'>
          <OverviewSummaryGrid
            model={props.model}
            selectedSite={props.selectedSite}
          />

          <section className='bg-card/60 space-y-5 rounded-xl border p-4 shadow-sm'>
            <SectionTitle>{t('Pricing')}</SectionTitle>
            {showBasePrices && (
              <PriceSection
                model={props.model}
                tokenUnit={props.tokenUnit}
                selectedSite={props.selectedSite}
              />
            )}
            {isDynamic && !simpleTaskPricing && (
              <DynamicPricingBreakdown
                modelName={baseModel.model_name}
                billingExpr={baseModel.billing_expr}
                usageSchema={baseModel.billing_usage_schema}
                taskPriceOptions={{
                  showRechargePrice,
                  priceRate: props.priceRate,
                  usdExchangeRate: props.usdExchangeRate,
                }}
              />
            )}
            <SiteOffersSection
              model={props.model}
              tokenUnit={props.tokenUnit}
              selectedSite={props.selectedSite}
            />
          </section>

          <ModelBackendDetailsSection model={props.model} />
        </TabsContent>

        <TabsContent value='performance' className='outline-none'>
          <ModelDetailsPerformance
            model={props.model}
            selectedSite={props.selectedSite}
          />
        </TabsContent>

        <TabsContent value='api' className='outline-none'>
          <ModelDetailsApi
            model={props.model}
            endpointMap={props.endpointMap}
            selectedSite={props.selectedSite}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}

export interface ModelDetailsDrawerProps extends ModelDetailsContentProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ModelDetailsDrawer(props: ModelDetailsDrawerProps) {
  const { t } = useTranslation()
  const { open, onOpenChange, ...contentProps } = props

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side='right'
        className={sideDrawerContentClassName(
          'sm:max-w-2xl lg:max-w-3xl xl:max-w-4xl 2xl:max-w-5xl'
        )}
      >
        <SheetHeader className='sr-only'>
          <SheetTitle>{props.model.model_name}</SheetTitle>
          <SheetDescription>{t('Model details')}</SheetDescription>
        </SheetHeader>
        <div className='border-border bg-surface-elevated shrink-0 border-b px-4 py-3.5 pr-12 sm:px-6 sm:py-4 sm:pr-14'>
          <ModelHeader model={props.model} className='pb-0' />
        </div>
        <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5'>
          <ModelDetailsContent {...contentProps} hideHeader />
        </div>
      </SheetContent>
    </Sheet>
  )
}
