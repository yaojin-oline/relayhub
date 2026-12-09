/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.
*/
import type { TFunction } from 'i18next'

import type { TokenUnit } from './types'

export const SORT_OPTIONS = {
  RECOMMENDED: 'recommended',
  MOST_SITES: 'sites-desc',
  SPREAD_HIGH: 'spread-desc',
  LATENCY_ASC: 'latency-asc',
  TPS_DESC: 'tps-desc',
  REQUESTS_30D_DESC: 'requests-30d-desc',
  AVG_OUTPUT_DESC: 'avg-output-desc',
  ACTIVE_SITES_DESC: 'active-sites-desc',
  LAST_USED_DESC: 'last-used-desc',
  INPUT_PRICE_LOW: 'input-price-low',
  INPUT_PRICE_HIGH: 'input-price-high',
  OUTPUT_PRICE_LOW: 'output-price-low',
  OUTPUT_PRICE_HIGH: 'output-price-high',
  REQUEST_PRICE_LOW: 'request-price-low',
  REQUEST_PRICE_HIGH: 'request-price-high',
  NAME: 'name',
} as const

export type SortOption = (typeof SORT_OPTIONS)[keyof typeof SORT_OPTIONS]

export const MODEL_ORDER_SORTS: ReadonlySet<string> = new Set([
  SORT_OPTIONS.RECOMMENDED,
  SORT_OPTIONS.MOST_SITES,
  SORT_OPTIONS.SPREAD_HIGH,
])

export const PERF_SORTS: ReadonlySet<string> = new Set([
  SORT_OPTIONS.LATENCY_ASC,
  SORT_OPTIONS.TPS_DESC,
  SORT_OPTIONS.REQUESTS_30D_DESC,
  SORT_OPTIONS.AVG_OUTPUT_DESC,
  SORT_OPTIONS.ACTIVE_SITES_DESC,
  SORT_OPTIONS.LAST_USED_DESC,
])

export function getSortLabels(t: TFunction): Record<SortOption, string> {
  return {
    [SORT_OPTIONS.RECOMMENDED]: t('Recommended'),
    [SORT_OPTIONS.MOST_SITES]: '覆盖站点最多',
    [SORT_OPTIONS.SPREAD_HIGH]: '跨站价差最大',
    [SORT_OPTIONS.LATENCY_ASC]: '延迟：从低到高',
    [SORT_OPTIONS.TPS_DESC]: '吞吐：从高到低',
    [SORT_OPTIONS.REQUESTS_30D_DESC]: '近30天请求量：从高到低',
    [SORT_OPTIONS.AVG_OUTPUT_DESC]: '平均输出 Token：从高到低',
    [SORT_OPTIONS.ACTIVE_SITES_DESC]: '活跃站点数：从多到少',
    [SORT_OPTIONS.LAST_USED_DESC]: '最近调用时间：从新到旧',
    [SORT_OPTIONS.INPUT_PRICE_LOW]: t('Input Price: Low to High'),
    [SORT_OPTIONS.INPUT_PRICE_HIGH]: t('Input Price: High to Low'),
    [SORT_OPTIONS.OUTPUT_PRICE_LOW]: t('Output Price: Low to High'),
    [SORT_OPTIONS.OUTPUT_PRICE_HIGH]: t('Output Price: High to Low'),
    [SORT_OPTIONS.REQUEST_PRICE_LOW]: t('Per-request Price: Low to High'),
    [SORT_OPTIONS.REQUEST_PRICE_HIGH]: t('Per-request Price: High to Low'),
    [SORT_OPTIONS.NAME]: t('Name'),
  }
}

export const FILTER_ALL = 'all'

export const QUOTA_TYPES = {
  ALL: 'all',
  TOKEN: 'token',
  REQUEST: 'request',
  TASK: 'task',
} as const

export type QuotaTypeOption = (typeof QUOTA_TYPES)[keyof typeof QUOTA_TYPES]

export function getQuotaTypeLabels(
  t: TFunction
): Record<QuotaTypeOption, string> {
  return {
    [QUOTA_TYPES.ALL]: t('All Models'),
    [QUOTA_TYPES.TOKEN]: t('Token-based'),
    [QUOTA_TYPES.REQUEST]: t('Per Request'),
    [QUOTA_TYPES.TASK]: t('Task billing'),
  }
}

export const ENDPOINT_TYPES = {
  ALL: 'all',
  OPENAI: 'openai',
  OPENAI_RESPONSE: 'openai-response',
  ANTHROPIC: 'anthropic',
  GEMINI: 'gemini',
  JINA_RERANK: 'jina-rerank',
  IMAGE_GENERATION: 'image-generation',
  EMBEDDINGS: 'embeddings',
  OPENAI_VIDEO: 'openai-video',
} as const

export type EndpointTypeOption =
  (typeof ENDPOINT_TYPES)[keyof typeof ENDPOINT_TYPES]

export function getEndpointTypeLabels(
  t: TFunction
): Record<EndpointTypeOption, string> {
  return {
    [ENDPOINT_TYPES.ALL]: t('All Types'),
    [ENDPOINT_TYPES.OPENAI]: 'Chat',
    [ENDPOINT_TYPES.OPENAI_RESPONSE]: 'Response',
    [ENDPOINT_TYPES.ANTHROPIC]: 'Anthropic',
    [ENDPOINT_TYPES.GEMINI]: 'Gemini',
    [ENDPOINT_TYPES.JINA_RERANK]: 'Rerank',
    [ENDPOINT_TYPES.IMAGE_GENERATION]: t('Image'),
    [ENDPOINT_TYPES.EMBEDDINGS]: t('Embeddings'),
    [ENDPOINT_TYPES.OPENAI_VIDEO]: t('Video'),
  }
}

export const MAX_FILTER_ITEMS = 8

export const EXCLUDED_GROUPS = ['', 'auto']

export const QUOTA_TYPE_VALUES = {
  TOKEN: 0,
  REQUEST: 1,
} as const

export const TOKEN_UNIT_DIVISORS = {
  M: 1,
  K: 1000,
} as const

export const DEFAULT_TOKEN_UNIT: TokenUnit = 'M'

export const VIEW_MODES = {
  CARD: 'card',
  TABLE: 'table',
} as const

export type ViewMode = (typeof VIEW_MODES)[keyof typeof VIEW_MODES]

/** 24 divides cleanly across 1, 2, 3, and 4 columns without orphan cards. */
export const DEFAULT_PRICING_PAGE_SIZE = 24
