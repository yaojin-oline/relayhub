import {
  getEffectiveModelPerf,
  getEffectiveModelPricing,
  getOfferSiteName,
} from '@/plaza/pricing-helpers'
import type { PlazaModel } from '@/plaza/types'

import {
  ENDPOINT_TYPES,
  FILTER_ALL,
  QUOTA_TYPES,
  QUOTA_TYPE_VALUES,
  SORT_OPTIONS,
  type QuotaTypeOption,
  type SortOption,
} from '../constants'
import type { ModelOrder, PricingModel } from '../types'
import { hasTaskUsageSchema } from './dynamic-price'
import { withBasePricing } from './plugin-pricing'

export function filterBySearch(
  models: PlazaModel[],
  query: string
): PlazaModel[] {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) return models

  return models.filter((m) => {
    if (
      m.model_name?.toLowerCase().includes(trimmed) ||
      m.description?.toLowerCase().includes(trimmed) ||
      m.tags?.toLowerCase().includes(trimmed) ||
      m.vendor_name?.toLowerCase().includes(trimmed)
    ) {
      return true
    }
    if (
      m.supported_endpoint_types?.some((ep) => ep.toLowerCase().includes(trimmed))
    ) {
      return true
    }
    if (
      m.site_offers?.some(
        (o) =>
          o.site_name?.toLowerCase().includes(trimmed) ||
          o.site_domain?.toLowerCase().includes(trimmed)
      )
    ) {
      return true
    }
    return false
  })
}

export function filterByVendor(
  models: PlazaModel[],
  vendor: string
): PlazaModel[] {
  if (vendor === FILTER_ALL) return models
  return models.filter((m) => m.vendor_name === vendor)
}

export function filterByGroup(
  models: PlazaModel[],
  site: string
): PlazaModel[] {
  if (site === FILTER_ALL) return models
  return models.filter(
    (m) =>
      m.enable_groups?.includes(site) ||
      m.site_offers?.some((o) => getOfferSiteName(o) === site)
  )
}

export function getModelQuotaType(
  listedModel: PricingModel
): Exclude<QuotaTypeOption, 'all'> | undefined {
  const model = withBasePricing(listedModel)
  if (hasTaskUsageSchema(model)) return QUOTA_TYPES.TASK

  const pricing = getEffectiveModelPricing(listedModel as PlazaModel)
  if (pricing.mode === 'token') return QUOTA_TYPES.TOKEN
  if (pricing.mode === 'request') return QUOTA_TYPES.REQUEST

  if (model.quota_type === QUOTA_TYPE_VALUES.TOKEN) return QUOTA_TYPES.TOKEN
  if (model.quota_type === QUOTA_TYPE_VALUES.REQUEST) {
    return QUOTA_TYPES.REQUEST
  }
  return undefined
}

export function filterByQuotaType(
  models: PlazaModel[],
  quotaType: string
): PlazaModel[] {
  if (quotaType === QUOTA_TYPES.ALL) return models
  return models.filter((model) => getModelQuotaType(model) === quotaType)
}

export function filterByEndpointType(
  models: PlazaModel[],
  endpointType: string
): PlazaModel[] {
  if (endpointType === ENDPOINT_TYPES.ALL) return models
  return models.filter((m) =>
    m.supported_endpoint_types?.includes(endpointType)
  )
}

export function parseTags(tagsString?: string): string[] {
  if (!tagsString) return []
  return tagsString
    .split(/[,;|\s]+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

export function extractAllTags(models: PricingModel[]): string[] {
  const tagMap = new Map<string, string>()

  for (const model of models) {
    if (!model.tags) continue
    for (const tag of parseTags(model.tags)) {
      const lower = tag.toLowerCase()
      if (!tagMap.has(lower)) {
        tagMap.set(lower, tag)
      }
    }
  }

  return [...tagMap.values()].sort((a, b) => a.localeCompare(b))
}

export function filterByTag(
  models: PlazaModel[],
  tag: string
): PlazaModel[] {
  if (tag === FILTER_ALL) return models

  const tagLower = tag.toLowerCase()
  return models.filter((m) => {
    if (!m.tags) return false
    const modelTags = parseTags(m.tags).map((t) => t.toLowerCase())
    return modelTags.includes(tagLower)
  })
}

type SortPriceKind = 'input' | 'output' | 'request'

const PRICE_SORTS: Partial<
  Record<SortOption, { kind: SortPriceKind; dir: 1 | -1 }>
> = {
  [SORT_OPTIONS.INPUT_PRICE_LOW]: { kind: 'input', dir: 1 },
  [SORT_OPTIONS.INPUT_PRICE_HIGH]: { kind: 'input', dir: -1 },
  [SORT_OPTIONS.OUTPUT_PRICE_LOW]: { kind: 'output', dir: 1 },
  [SORT_OPTIONS.OUTPUT_PRICE_HIGH]: { kind: 'output', dir: -1 },
  [SORT_OPTIONS.REQUEST_PRICE_LOW]: { kind: 'request', dir: 1 },
  [SORT_OPTIONS.REQUEST_PRICE_HIGH]: { kind: 'request', dir: -1 },
}

function getSortPrice(
  model: PlazaModel,
  kind: SortPriceKind,
  selectedSite?: string
): number | undefined {
  const pricing = getEffectiveModelPricing(model, selectedSite)
  if (kind === 'input') {
    return pricing.mode === 'token' && pricing.inputCny > 0
      ? pricing.inputCny
      : undefined
  }
  if (kind === 'output') {
    return pricing.mode === 'token' && pricing.outputCny > 0
      ? pricing.outputCny
      : undefined
  }
  return pricing.mode === 'request' && pricing.perCallCny > 0
    ? pricing.perCallCny
    : undefined
}

function compareModelNames(a: PricingModel, b: PricingModel): number {
  return (a.model_name || '').localeCompare(b.model_name || '')
}

export function compareModelUsage(
  a: { name: string; usage: number },
  b: { name: string; usage: number }
): number {
  if (a.usage !== b.usage) return b.usage - a.usage
  if (a.usage === 0) return a.name.localeCompare(b.name)
  if (a.name === b.name) return 0
  return a.name < b.name ? -1 : 1
}

export function sortModels(
  models: PlazaModel[],
  sortBy: string,
  modelOrder?: ModelOrder,
  selectedSite?: string
): PlazaModel[] {
  const sorted = [...models]

  const priceSort = PRICE_SORTS[sortBy as SortOption]
  if (priceSort) {
    const priceMap = new Map(
      sorted.map((m) => [m, getSortPrice(m, priceSort.kind, selectedSite)])
    )
    sorted.sort((a, b) => {
      const priceA = priceMap.get(a)
      const priceB = priceMap.get(b)
      if (priceA === undefined || priceB === undefined) {
        return Number(priceA === undefined) - Number(priceB === undefined)
      }
      const diff = priceSort.dir * (priceA - priceB)
      return diff !== 0 ? diff : compareModelNames(a, b)
    })
    return sorted
  }

  if (sortBy === SORT_OPTIONS.MOST_SITES) {
    const infoMap = new Map(
      sorted.map((m) => [m, getEffectiveModelPricing(m, selectedSite)])
    )
    sorted.sort((a, b) => {
      const ia = infoMap.get(a)!
      const ib = infoMap.get(b)!
      if (ia.totalSiteCount !== ib.totalSiteCount) {
        return ib.totalSiteCount - ia.totalSiteCount
      }
      const aPriced = ia.mode !== 'unpriced' ? 1 : 0
      const bPriced = ib.mode !== 'unpriced' ? 1 : 0
      if (aPriced !== bPriced) return bPriced - aPriced
      return compareModelNames(a, b)
    })
    return sorted
  }

  if (sortBy === SORT_OPTIONS.SPREAD_HIGH) {
    const infoMap = new Map(
      sorted.map((m) => [m, getEffectiveModelPricing(m, selectedSite)])
    )
    sorted.sort((a, b) => {
      const ia = infoMap.get(a)!
      const ib = infoMap.get(b)!
      const sa = ia.spreadRatio ?? 0
      const sb = ib.spreadRatio ?? 0
      if (Math.abs(sa - sb) > 1e-6) return sb - sa
      if (ia.pricedSiteCount !== ib.pricedSiteCount) {
        return ib.pricedSiteCount - ia.pricedSiteCount
      }
      if (ia.totalSiteCount !== ib.totalSiteCount) {
        return ib.totalSiteCount - ia.totalSiteCount
      }
      return compareModelNames(a, b)
    })
    return sorted
  }

  if (sortBy === SORT_OPTIONS.LATENCY_ASC) {
    const perfMap = new Map(
      sorted.map((m) => [m, getEffectiveModelPerf(m, selectedSite)])
    )
    sorted.sort((a, b) => {
      const la = perfMap.get(a)?.avgLatencyMs
      const lb = perfMap.get(b)?.avgLatencyMs
      if (la == null || lb == null) {
        return Number(la == null) - Number(lb == null)
      }
      if (la !== lb) return la - lb
      return compareModelNames(a, b)
    })
    return sorted
  }

  if (sortBy === SORT_OPTIONS.TPS_DESC) {
    const perfMap = new Map(
      sorted.map((m) => [m, getEffectiveModelPerf(m, selectedSite)])
    )
    sorted.sort((a, b) => {
      const ta = perfMap.get(a)?.avgTps
      const tb = perfMap.get(b)?.avgTps
      if (ta == null || tb == null) {
        return Number(ta == null) - Number(tb == null)
      }
      if (ta !== tb) return tb - ta
      return compareModelNames(a, b)
    })
    return sorted
  }

  if (sortBy === SORT_OPTIONS.REQUESTS_30D_DESC) {
    const perfMap = new Map(
      sorted.map((m) => [m, getEffectiveModelPerf(m, selectedSite)])
    )
    sorted.sort((a, b) => {
      const pa = perfMap.get(a)!
      const pb = perfMap.get(b)!
      if (pa.requests30d !== pb.requests30d) {
        return pb.requests30d - pa.requests30d
      }
      if (pa.activeSites !== pb.activeSites) {
        return pb.activeSites - pa.activeSites
      }
      const la = pa.lastUsedAt ?? 0
      const lb = pb.lastUsedAt ?? 0
      if (la !== lb) return lb - la
      return compareModelNames(a, b)
    })
    return sorted
  }

  if (sortBy === SORT_OPTIONS.AVG_OUTPUT_DESC) {
    const perfMap = new Map(
      sorted.map((m) => [m, getEffectiveModelPerf(m, selectedSite)])
    )
    sorted.sort((a, b) => {
      const pa = perfMap.get(a)!
      const pb = perfMap.get(b)!
      const ta = pa.avgOutputTokens
      const tb = pb.avgOutputTokens
      if (ta == null || tb == null) {
        return Number(ta == null) - Number(tb == null)
      }
      if (ta !== tb) return tb - ta
      if (pa.requests30d !== pb.requests30d) {
        return pb.requests30d - pa.requests30d
      }
      return compareModelNames(a, b)
    })
    return sorted
  }

  if (sortBy === SORT_OPTIONS.ACTIVE_SITES_DESC) {
    const perfMap = new Map(
      sorted.map((m) => [m, getEffectiveModelPerf(m, selectedSite)])
    )
    sorted.sort((a, b) => {
      const pa = perfMap.get(a)!
      const pb = perfMap.get(b)!
      if (pa.activeSites !== pb.activeSites) {
        return pb.activeSites - pa.activeSites
      }
      if (pa.requests30d !== pb.requests30d) {
        return pb.requests30d - pa.requests30d
      }
      const la = pa.lastUsedAt ?? 0
      const lb = pb.lastUsedAt ?? 0
      if (la !== lb) return lb - la
      return compareModelNames(a, b)
    })
    return sorted
  }

  if (sortBy === SORT_OPTIONS.LAST_USED_DESC) {
    const perfMap = new Map(
      sorted.map((m) => [m, getEffectiveModelPerf(m, selectedSite)])
    )
    sorted.sort((a, b) => {
      const pa = perfMap.get(a)!
      const pb = perfMap.get(b)!
      const la = pa.lastUsedAt ?? 0
      const lb = pb.lastUsedAt ?? 0
      if ((la === 0) !== (lb === 0)) {
        return Number(la === 0) - Number(lb === 0)
      }
      if (la !== lb) return lb - la
      if (pa.requests30d !== pb.requests30d) {
        return pb.requests30d - pa.requests30d
      }
      return compareModelNames(a, b)
    })
    return sorted
  }

  if (sortBy === SORT_OPTIONS.RECOMMENDED) {
    const order = modelOrder?.recommended ?? []
    const rank = new Map(order.map((name, index) => [name, index]))
    sorted.sort((a, b) => {
      const ra = rank.get(a.model_name) ?? order.length
      const rb = rank.get(b.model_name) ?? order.length
      if (ra !== rb) return ra - rb
      return compareModelNames(a, b)
    })
    return sorted
  }

  if (sortBy === SORT_OPTIONS.NAME) {
    sorted.sort(compareModelNames)
  }

  return sorted
}

export function filterAndSortModels(
  models: PlazaModel[],
  filters: {
    search: string
    vendor: string
    group: string
    quotaType: string
    endpointType: string
    tag: string
    onlyPriced?: boolean
    multiSiteOnly?: boolean
    sortBy: string
    modelOrder?: ModelOrder
  }
): PlazaModel[] {
  let result = filterBySearch(models, filters.search)
  result = filterByVendor(result, filters.vendor)
  result = filterByGroup(result, filters.group)
  result = filterByQuotaType(result, filters.quotaType)
  result = filterByEndpointType(result, filters.endpointType)
  result = filterByTag(result, filters.tag)

  if (filters.onlyPriced) {
    result = result.filter(
      (m) => getEffectiveModelPricing(m, filters.group).mode !== 'unpriced'
    )
  }
  if (filters.multiSiteOnly) {
    result = result.filter(
      (m) => (m.site_count ?? m.site_offers?.length ?? 0) >= 2
    )
  }

  result = sortModels(result, filters.sortBy, filters.modelOrder, filters.group)
  return result
}
