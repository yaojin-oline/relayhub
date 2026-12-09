import { FILTER_ALL, QUOTA_TYPE_VALUES } from '@/features/pricing/constants'
import type { TokenUnit } from '@/features/pricing/types'

import type { PlazaModel, SiteOffer } from './types'

export type EffectivePricingMode = 'token' | 'request' | 'unpriced'

export interface EffectiveModelPricing {
  mode: EffectivePricingMode
  inputCny: number
  outputCny: number
  cacheCny: number | null
  perCallCny: number
  groupRatio: number
  scopedOffers: SiteOffer[]
  pricedOffers: SiteOffer[]
  bestOffer: SiteOffer | null
  highestOffer: SiteOffer | null
  totalSiteCount: number
  pricedSiteCount: number
  spreadRatio: number | null
  savingsPct: number | null
}

export interface EffectiveModelPerf {
  hasData: boolean
  requests30d: number
  avgOutputTokens?: number
  activeSites: number
  lastUsedAt?: number
  avgLatencyMs?: number
  avgTps?: number
  latencyWindow?: '24h' | '30d'
  tpsWindow?: '24h' | '30d'
  isSiteScoped: boolean
}

export function resolveOfferGroupRatio(ratio?: number | null): number {
  return typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0
    ? ratio
    : 1
}

export function formatGroupRatio(ratio?: number | null): string {
  const val = resolveOfferGroupRatio(ratio)
  const fixed = val
    .toFixed(4)
    .replace(/(\.\d*?[1-9])0+$/, '$1')
    .replace(/\.0+$/, '')
  return `${fixed}×`
}

export function getOfferSiteName(offer: SiteOffer): string {
  return offer.site_name || offer.site_domain || `站点 ${offer.site_id}`
}

export function isOfferPriced(offer: SiteOffer): boolean {
  return offer.input_cny > 0 || offer.per_call_cny > 0
}

export function sortOffersByPrice(offers: SiteOffer[]): SiteOffer[] {
  return [...offers].sort((a, b) => {
    const aTok = a.input_cny > 0 ? a.input_cny : Infinity
    const bTok = b.input_cny > 0 ? b.input_cny : Infinity
    if (aTok !== bTok) return aTok - bTok
    const aCall = a.per_call_cny > 0 ? a.per_call_cny : Infinity
    const bCall = b.per_call_cny > 0 ? b.per_call_cny : Infinity
    if (aCall !== bCall) return aCall - bCall
    const aOut = a.output_cny > 0 ? a.output_cny : Infinity
    const bOut = b.output_cny > 0 ? b.output_cny : Infinity
    if (aOut !== bOut) return aOut - bOut
    return getOfferSiteName(a).localeCompare(getOfferSiteName(b), 'zh-CN')
  })
}

/**
 * Resolve effective pricing and site-comparison metrics for a model,
 * honoring the active site filter (`selectedSite`) when one is selected.
 */
export function getEffectiveModelPricing(
  model: PlazaModel,
  selectedSite?: string
): EffectiveModelPricing {
  const allOffers = Array.isArray(model.site_offers) ? model.site_offers : []
  const scoped =
    selectedSite && selectedSite !== FILTER_ALL
      ? allOffers.filter((o) => getOfferSiteName(o) === selectedSite)
      : allOffers

  const sortedOffers = sortOffersByPrice(scoped)
  const pricedOffers = sortedOffers.filter(isOfferPriced)

  const uniqueSites = new Set(
    (allOffers.length > 0 ? allOffers : []).map((o) => o.site_id)
  )
  const totalSiteCount =
    model.site_count && model.site_count > 0
      ? model.site_count
      : uniqueSites.size || (model.enable_groups?.length ?? 0)

  const bestToken = sortedOffers.find((o) => o.input_cny > 0) ?? null
  const bestCall = sortedOffers.find((o) => o.per_call_cny > 0) ?? null

  if (bestToken) {
    const inputCny = bestToken.input_cny
    const outputCny = bestToken.output_cny > 0 ? bestToken.output_cny : 0
    const cacheCny =
      model.cache_ratio != null && Number.isFinite(model.cache_ratio)
        ? inputCny * Number(model.cache_ratio)
        : null

    const tokenOffers = sortedOffers.filter((o) => o.input_cny > 0)
    const highestOffer =
      tokenOffers.length > 1 ? tokenOffers[tokenOffers.length - 1] : null
    const spreadRatio =
      highestOffer && inputCny > 0 && highestOffer.input_cny > inputCny * 1.005
        ? highestOffer.input_cny / inputCny
        : null
    const savingsPct =
      highestOffer && highestOffer.input_cny > inputCny * 1.005
        ? Math.round(
            ((highestOffer.input_cny - inputCny) / highestOffer.input_cny) * 100
          )
        : null

    return {
      mode: 'token',
      inputCny,
      outputCny,
      cacheCny,
      perCallCny: 0,
      groupRatio: resolveOfferGroupRatio(bestToken.group_ratio),
      scopedOffers: sortedOffers,
      pricedOffers,
      bestOffer: bestToken,
      highestOffer,
      totalSiteCount,
      pricedSiteCount: pricedOffers.length,
      spreadRatio,
      savingsPct,
    }
  }

  if (bestCall) {
    const perCallCny = bestCall.per_call_cny
    const callOffers = sortedOffers.filter((o) => o.per_call_cny > 0)
    const highestOffer =
      callOffers.length > 1 ? callOffers[callOffers.length - 1] : null
    const spreadRatio =
      highestOffer && perCallCny > 0 && highestOffer.per_call_cny > perCallCny * 1.005
        ? highestOffer.per_call_cny / perCallCny
        : null
    const savingsPct =
      highestOffer && highestOffer.per_call_cny > perCallCny * 1.005
        ? Math.round(
            ((highestOffer.per_call_cny - perCallCny) / highestOffer.per_call_cny) *
              100
          )
        : null

    return {
      mode: 'request',
      inputCny: 0,
      outputCny: 0,
      cacheCny: null,
      perCallCny,
      groupRatio: resolveOfferGroupRatio(bestCall.group_ratio),
      scopedOffers: sortedOffers,
      pricedOffers,
      bestOffer: bestCall,
      highestOffer,
      totalSiteCount,
      pricedSiteCount: pricedOffers.length,
      spreadRatio,
      savingsPct,
    }
  }

  // Fallback for synthetic models without site_offers (values from /api/plaza/pricing
  // already include group_ratio and currency_rate; never multiply group_ratio again).
  if (allOffers.length === 0) {
    const fallbackRatio = resolveOfferGroupRatio(
      selectedSite && selectedSite !== FILTER_ALL
        ? model.group_ratio?.[selectedSite]
        : undefined
    )
    if (
      model.quota_type === QUOTA_TYPE_VALUES.REQUEST &&
      (model.min_call ?? model.model_price ?? 0) > 0
    ) {
      const perCallCny = model.min_call || model.model_price || 0
      return {
        mode: 'request',
        inputCny: 0,
        outputCny: 0,
        cacheCny: null,
        perCallCny,
        groupRatio: fallbackRatio,
        scopedOffers: [],
        pricedOffers: [],
        bestOffer: null,
        highestOffer: null,
        totalSiteCount,
        pricedSiteCount: 0,
        spreadRatio: null,
        savingsPct: null,
      }
    }
    const fallbackInput = model.min_input ?? (model.model_ratio > 0 ? model.model_ratio * 2 : 0)
    if (fallbackInput > 0) {
      const fallbackOutput = model.min_output ?? 0
      return {
        mode: 'token',
        inputCny: fallbackInput,
        outputCny: fallbackOutput,
        cacheCny:
          model.cache_ratio != null ? fallbackInput * model.cache_ratio : null,
        perCallCny: 0,
        groupRatio: fallbackRatio,
        scopedOffers: [],
        pricedOffers: [],
        bestOffer: null,
        highestOffer: null,
        totalSiteCount,
        pricedSiteCount: 0,
        spreadRatio: null,
        savingsPct: null,
      }
    }
  }

  return {
    mode: 'unpriced',
    inputCny: 0,
    outputCny: 0,
    cacheCny: null,
    perCallCny: 0,
    groupRatio: resolveOfferGroupRatio(sortedOffers[0]?.group_ratio),
    scopedOffers: sortedOffers,
    pricedOffers: [],
    bestOffer: sortedOffers[0] ?? null,
    highestOffer: null,
    totalSiteCount,
    pricedSiteCount: 0,
    spreadRatio: null,
    savingsPct: null,
  }
}

export function getEffectiveModelPerf(
  model: PlazaModel,
  selectedSite?: string
): EffectiveModelPerf {
  const isSiteScoped = Boolean(selectedSite && selectedSite !== FILTER_ALL)
  if (isSiteScoped) {
    const offers = (model.site_offers ?? []).filter(
      (o) => getOfferSiteName(o) === selectedSite
    )
    const seenSites = new Set<number>()
    let requests30d = 0
    let lastUsedAt = 0
    let weightedTokens = 0
    let weightedCount = 0
    let lat24Sum = 0
    let lat24W = 0
    let lat30Sum = 0
    let lat30W = 0
    let tps24Sum = 0
    let tps24W = 0
    let tps30Sum = 0
    let tps30W = 0

    for (const offer of offers) {
      if (seenSites.has(offer.site_id)) continue
      seenSites.add(offer.site_id)
      const req = offer.requests_30d ?? 0
      const w = req > 0 ? req : 1
      requests30d += req
      if ((offer.last_used_at ?? 0) > lastUsedAt) {
        lastUsedAt = offer.last_used_at ?? 0
      }
      if (
        offer.avg_output_tokens != null &&
        Number.isFinite(offer.avg_output_tokens) &&
        offer.avg_output_tokens > 0
      ) {
        weightedTokens += offer.avg_output_tokens * w
        weightedCount += w
      }
      if (offer.avg_latency_ms_24h != null && offer.avg_latency_ms_24h > 0) {
        lat24Sum += offer.avg_latency_ms_24h * w
        lat24W += w
      }
      if (offer.avg_latency_ms != null && offer.avg_latency_ms > 0) {
        lat30Sum += offer.avg_latency_ms * w
        lat30W += w
      }
      if (offer.avg_tps_24h != null && offer.avg_tps_24h > 0) {
        tps24Sum += offer.avg_tps_24h * w
        tps24W += w
      }
      if (offer.avg_tps != null && offer.avg_tps > 0) {
        tps30Sum += offer.avg_tps * w
        tps30W += w
      }
    }

    const avgOutputTokens =
      weightedCount > 0 ? Math.round(weightedTokens / weightedCount) : undefined
    const avgLatencyMs =
      lat24W > 0
        ? Math.round(lat24Sum / lat24W)
        : lat30W > 0
          ? Math.round(lat30Sum / lat30W)
          : undefined
    const avgTps =
      tps24W > 0
        ? Math.round((tps24Sum / tps24W) * 100) / 100
        : tps30W > 0
          ? Math.round((tps30Sum / tps30W) * 100) / 100
          : undefined

    return {
      hasData:
        requests30d > 0 ||
        lastUsedAt > 0 ||
        avgLatencyMs != null ||
        avgTps != null,
      requests30d,
      avgOutputTokens,
      activeSites: requests30d > 0 ? seenSites.size : 0,
      lastUsedAt: lastUsedAt > 0 ? lastUsedAt : undefined,
      avgLatencyMs,
      avgTps,
      latencyWindow: lat24W > 0 ? '24h' : lat30W > 0 ? '30d' : undefined,
      tpsWindow: tps24W > 0 ? '24h' : tps30W > 0 ? '30d' : undefined,
      isSiteScoped: true,
    }
  }

  const perf = model.perf
  const requests30d = perf?.requests_30d ?? 0
  const lastUsedAt = perf?.last_used_at ?? 0
  const avgOutputTokens =
    perf?.avg_output_tokens != null &&
    Number.isFinite(perf.avg_output_tokens) &&
    perf.avg_output_tokens > 0
      ? Math.round(perf.avg_output_tokens)
      : undefined
  const avgLatencyMs =
    perf?.avg_latency_ms_24h != null && perf.avg_latency_ms_24h > 0
      ? perf.avg_latency_ms_24h
      : perf?.avg_latency_ms != null && perf.avg_latency_ms > 0
        ? perf.avg_latency_ms
        : undefined
  const avgTps =
    perf?.avg_tps_24h != null && perf.avg_tps_24h > 0
      ? perf.avg_tps_24h
      : perf?.avg_tps != null && perf.avg_tps > 0
        ? perf.avg_tps
        : undefined

  return {
    hasData:
      requests30d > 0 ||
      lastUsedAt > 0 ||
      avgLatencyMs != null ||
      avgTps != null,
    requests30d,
    avgOutputTokens,
    activeSites: perf?.active_sites ?? 0,
    lastUsedAt: lastUsedAt > 0 ? lastUsedAt : undefined,
    avgLatencyMs,
    avgTps,
    latencyWindow:
      perf?.avg_latency_ms_24h && perf.avg_latency_ms_24h > 0
        ? '24h'
        : perf?.avg_latency_ms && perf.avg_latency_ms > 0
          ? '30d'
          : undefined,
    tpsWindow:
      perf?.avg_tps_24h && perf.avg_tps_24h > 0
        ? '24h'
        : perf?.avg_tps && perf.avg_tps > 0
          ? '30d'
          : undefined,
    isSiteScoped: false,
  }
}

export function formatCompactCount(value?: number | null): string {
  if (value == null || !Number.isFinite(value) || value < 0) return '—'
  if (value >= 1_000_000) {
    const m = value / 1_000_000
    return `${m >= 10 ? m.toFixed(1) : m.toFixed(2).replace(/\.?0+$/, '')}M`
  }
  if (value >= 10_000) {
    const k = value / 1_000
    return `${k >= 100 ? k.toFixed(0) : k.toFixed(1).replace(/\.0$/, '')}K`
  }
  return Math.round(value).toLocaleString()
}

export function formatRelativeUnixTime(tsSec?: number | null): string {
  if (tsSec == null || !Number.isFinite(tsSec) || tsSec <= 0) return '—'
  return formatRelativeTime(new Date(tsSec * 1000).toISOString())
}

export function formatAbsoluteUnixTime(tsSec?: number | null): string {
  if (tsSec == null || !Number.isFinite(tsSec) || tsSec <= 0) return ''
  const d = new Date(tsSec * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Format a CNY price cleanly with adaptive precision and stripped trailing zeros. */
export function formatCny(
  amountCny: number | null | undefined,
  tokenUnit: TokenUnit = 'M',
  perCall = false
): string {
  if (amountCny == null || !Number.isFinite(amountCny) || amountCny <= 0) {
    return '—'
  }
  const value = !perCall && tokenUnit === 'K' ? amountCny / 1000 : amountCny
  let maxDigits = 4
  if (value >= 100) maxDigits = 2
  else if (value >= 1) maxDigits = 3
  else if (value >= 0.01) maxDigits = 4
  else if (value >= 0.0001) maxDigits = 6
  else maxDigits = 8

  const fixed = value.toFixed(maxDigits).replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')
  return `¥${fixed}`
}

export function formatOfferCompactPrice(
  offer: SiteOffer,
  tokenUnit: TokenUnit
): { primary: string; secondary?: string; unpriced?: boolean } {
  if (offer.input_cny > 0) {
    const inp = formatCny(offer.input_cny, tokenUnit)
    const out =
      offer.output_cny > 0 ? formatCny(offer.output_cny, tokenUnit) : undefined
    return {
      primary: out ? `${inp} / ${out}` : `${inp} 输入`,
      secondary: tokenUnit === 'K' ? '/1K' : '/1M',
    }
  }
  if (offer.per_call_cny > 0) {
    return {
      primary: formatCny(offer.per_call_cny, 'M', true),
      secondary: '/次',
    }
  }
  return { primary: '暂无报价', unpriced: true }
}

/** Calculate percentage premium relative to the cheapest offer in scope. */
export function getOfferDiffPct(
  offer: SiteOffer,
  best: EffectiveModelPricing
): number | null {
  if (best.mode === 'token' && offer.input_cny > 0 && best.inputCny > 0) {
    const diff = ((offer.input_cny - best.inputCny) / best.inputCny) * 100
    return diff >= 0.5 ? Math.round(diff) : 0
  }
  if (best.mode === 'request' && offer.per_call_cny > 0 && best.perCallCny > 0) {
    const diff = ((offer.per_call_cny - best.perCallCny) / best.perCallCny) * 100
    return diff >= 0.5 ? Math.round(diff) : 0
  }
  return null
}

export interface SiteFilterEntry {
  name: string
  domain: string
  avatar: string
  modelCount: number
  pricedCount: number
}

/** Derive deduplicated site list ordered by model coverage descending. */
export function deriveSiteFilterEntries(models: PlazaModel[]): SiteFilterEntry[] {
  const map = new Map<
    string,
    {
      name: string
      domain: string
      avatar: string
      models: Set<string>
      pricedModels: Set<string>
    }
  >()

  for (const model of models) {
    const offers = model.site_offers || []
    if (offers.length > 0) {
      for (const offer of offers) {
        const name = getOfferSiteName(offer)
        let entry = map.get(name)
        if (!entry) {
          entry = {
            name,
            domain: offer.site_domain || '',
            avatar: offer.site_avatar || '',
            models: new Set(),
            pricedModels: new Set(),
          }
          map.set(name, entry)
        }
        entry.models.add(model.model_name)
        if (isOfferPriced(offer)) {
          entry.pricedModels.add(model.model_name)
        }
      }
    } else {
      for (const name of model.enable_groups || []) {
        if (!name) continue
        let entry = map.get(name)
        if (!entry) {
          entry = {
            name,
            domain: '',
            avatar: '',
            models: new Set(),
            pricedModels: new Set(),
          }
          map.set(name, entry)
        }
        entry.models.add(model.model_name)
      }
    }
  }

  return Array.from(map.values())
    .map((entry) => ({
      name: entry.name,
      domain: entry.domain,
      avatar: entry.avatar,
      modelCount: entry.models.size,
      pricedCount: entry.pricedModels.size,
    }))
    .sort(
      (a, b) =>
        b.modelCount - a.modelCount || a.name.localeCompare(b.name, 'zh-CN')
    )
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return '—'
  const ts = Date.parse(iso)
  if (!Number.isFinite(ts) || ts <= 0) return '—'
  const diff = Date.now() - ts
  if (diff < 0) return iso.slice(0, 10)
  const min = Math.floor(diff / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} 小时前`
  const days = Math.floor(h / 24)
  if (days < 7) return `${days} 天前`
  const d = new Date(ts)
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}
