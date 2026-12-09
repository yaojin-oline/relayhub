import type { SuccessRatePoint } from '@/features/performance-metrics/types'
import type { PricingModel } from '@/features/pricing/types'

export type SiteOffer = {
  site_id: number
  site_name: string
  site_avatar: string
  site_domain: string
  input_cny: number
  output_cny: number
  per_call_cny: number
  input_raw?: number
  output_raw?: number
  per_call_raw?: number
  currency_rate?: number
  quota_type?: number
  group_ratio?: number
  requests_30d?: number
  avg_output_tokens?: number
  avg_latency_ms?: number
  avg_ttft_ms?: number
  avg_tps?: number
  avg_latency_ms_24h?: number
  avg_tps_24h?: number
  success_rate?: number | null
  recent_success_series?: SuccessRatePoint[]
  site_status?: string
  last_used_at?: number
  updated_at: string
}

export type ModelPerf = {
  requests_30d: number
  avg_output_tokens?: number
  active_sites: number
  last_used_at?: number
  avg_latency_ms?: number
  avg_tps?: number
  avg_latency_ms_24h?: number
  avg_tps_24h?: number
  success_rate?: number | null
}

export type PlazaModel = PricingModel & {
  site_offers?: SiteOffer[]
  site_count?: number
  min_input?: number
  min_output?: number
  min_call?: number
  perf?: ModelPerf
}
