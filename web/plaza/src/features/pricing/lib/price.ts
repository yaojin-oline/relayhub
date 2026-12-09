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
import { formatCny, getEffectiveModelPricing } from '@/plaza/pricing-helpers'
import type { PlazaModel } from '@/plaza/types'

import type { PricingModel, TokenUnit, PriceType } from '../types'

// ----------------------------------------------------------------------------
// Unified Price Formatting Utilities
// ----------------------------------------------------------------------------
//
// Single source of truth: `/api/plaza/pricing` already applies `group_ratio` and
// `currency_rate` to produce `input_cny`, `output_cny`, and `per_call_cny`
// (actual usage price in CNY). This module reads directly from those normalized
// CNY amounts and NEVER multiplies `group_ratio` or `usdExchangeRate` a second
// time.

/**
 * Strip trailing zeros from formatted price string while preserving currency symbols
 */
export function stripTrailingZeros(formatted: string): string {
  const match = formatted.match(/^([^\d-]*)([-\d,]+\.?\d*)(k?)$/)
  if (!match) return formatted

  const [, symbol, number, suffix] = match
  const cleanNumber = number.replaceAll(',', '')
  const parsed = Number.parseFloat(cleanNumber)
  if (Number.isNaN(parsed)) return formatted

  let result = parsed.toString()
  if (result.includes('e')) {
    result = parsed.toFixed(20).replace(/\.?0+$/, '')
  }

  return `${symbol}${result}${suffix}`
}

function hasRatio(value: number | null | undefined): boolean {
  return value !== undefined && value !== null && Number.isFinite(Number(value))
}

/**
 * Resolve token price in CNY per 1M tokens from backend pre-multiplied values.
 *
 * The `_ratio` parameter is retained solely for signature compatibility and is
 * ignored because backend prices already include `group_ratio`.
 */
export function calculateTokenPrice(
  model: PricingModel,
  type: PriceType,
  _ratio = 1,
  selectedGroup?: string
): number {
  const pricing = getEffectiveModelPricing(model as PlazaModel, selectedGroup)
  if (pricing.mode !== 'token' || pricing.inputCny <= 0) {
    return Number.NaN
  }
  const baseInput = pricing.inputCny
  switch (type) {
    case 'input':
      return baseInput
    case 'output':
      return pricing.outputCny > 0 ? pricing.outputCny : Number.NaN
    case 'cache':
      return pricing.cacheCny != null ? pricing.cacheCny : Number.NaN
    case 'create_cache':
      return hasRatio(model.create_cache_ratio)
        ? baseInput * Number(model.create_cache_ratio)
        : Number.NaN
    case 'image':
      return hasRatio(model.image_ratio)
        ? baseInput * Number(model.image_ratio)
        : Number.NaN
    case 'audio_input':
      return hasRatio(model.audio_ratio)
        ? baseInput * Number(model.audio_ratio)
        : Number.NaN
    case 'audio_output':
      return hasRatio(model.audio_ratio) &&
        hasRatio(model.audio_completion_ratio)
        ? baseInput *
            Number(model.audio_ratio) *
            Number(model.audio_completion_ratio)
        : Number.NaN
  }
}

function formatResolvedCny(
  amountCny: number,
  tokenUnit: TokenUnit,
  perCall: boolean,
  showCurrencySymbol: boolean
): string {
  const formatted = formatCny(amountCny, tokenUnit, perCall)
  if (!showCurrencySymbol && formatted.startsWith('¥')) {
    return formatted.slice(1)
  }
  return formatted
}

/**
 * Format token-based actual usage price (already includes group_ratio) for display
 */
export function formatPrice(
  model: PricingModel,
  type: PriceType,
  tokenUnit: TokenUnit,
  _showWithRecharge = false,
  _priceRate = 1,
  _usdExchangeRate = 1,
  selectedGroup?: string,
  showCurrencySymbol = true
): string {
  const pricing = getEffectiveModelPricing(model as PlazaModel, selectedGroup)
  if (pricing.mode === 'request') {
    return '-'
  }
  const amount = calculateTokenPrice(model, type, 1, selectedGroup)
  if (!Number.isFinite(amount) || amount <= 0) {
    return '—'
  }
  return formatResolvedCny(amount, tokenUnit, false, showCurrencySymbol)
}

/**
 * Format actual usage price for a specific site/group (token-based)
 */
export function formatGroupPrice(
  model: PricingModel,
  group: string,
  type: PriceType,
  tokenUnit: TokenUnit,
  _showWithRecharge = false,
  _priceRate = 1,
  _usdExchangeRate = 1,
  _groupRatio?: Record<string, number>
): string {
  return formatPrice(model, type, tokenUnit, false, 1, 1, group, true)
}

/**
 * Format fixed per-request actual usage price for a specific site/group
 */
export function formatFixedPrice(
  model: PricingModel,
  group: string,
  _showWithRecharge = false,
  _priceRate = 1,
  _usdExchangeRate = 1,
  _groupRatio?: Record<string, number>
): string {
  return formatRequestPrice(model, false, 1, 1, group, true)
}

/**
 * Format fixed per-request actual usage price (minimum or scoped site price)
 */
export function formatRequestPrice(
  model: PricingModel,
  _showWithRecharge = false,
  _priceRate = 1,
  _usdExchangeRate = 1,
  selectedGroup?: string,
  showCurrencySymbol = true
): string {
  const pricing = getEffectiveModelPricing(model as PlazaModel, selectedGroup)
  if (pricing.mode !== 'request' || pricing.perCallCny <= 0) {
    return '-'
  }
  return formatResolvedCny(pricing.perCallCny, 'M', true, showCurrencySymbol)
}
