import type { PricingData } from './types'

// ----------------------------------------------------------------------------
// Pricing APIs
// ----------------------------------------------------------------------------

// RelayHub adapter: /api/plaza/pricing already returns New API's PricingData
// shape, including vendors, group ratios and endpoint metadata.
export async function getPricing(): Promise<PricingData> {
  const res = await fetch('/api/plaza/pricing', {
    headers: { Accept: 'application/json' },
  })
  let payload: PricingData | null = null
  try {
    payload = (await res.json()) as PricingData
  } catch {
    // fall through to the status error below
  }
  if (!res.ok || !payload) {
    throw new Error(`模型广场数据加载失败 (HTTP ${res.status})`)
  }
  if (payload.success === false) {
    throw new Error(payload.message || '模型广场数据加载失败')
  }
  return payload
}