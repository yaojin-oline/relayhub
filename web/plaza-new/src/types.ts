// API types for model plaza
export interface ModelProvider {
  id: string
  name: string
  website?: string
}

export interface SitePrice {
  site_id: string
  site_name: string
  site_url?: string
  model_id: string
  display_name: string

  // TODO: Pricing fields - waiting for Codex backend implementation
  input_price_per_1m?: number
  output_price_per_1m?: number
  total_price_1k_in_1k_out?: number

  // TODO: Availability fields - waiting for Codex backend implementation
  is_available?: boolean
  status?: string
  last_checked?: string
}

export interface ModelInfo {
  id: string
  name: string
  display_name: string
  provider_id: string
  provider_name: string

  // TODO: Aggregated pricing - waiting for Codex backend implementation
  min_input_price?: number
  min_output_price?: number
  min_total_price?: number

  sites: SitePrice[]
  site_count: number

  tags?: string[]
  capabilities?: string[]
  context_length?: number
}

export interface PlazaResponse {
  models: ModelInfo[]
  providers: ModelProvider[]
  last_updated: string
}

export type ViewMode = 'card' | 'table'
export type SortKey = 'name' | 'provider' | 'price' | 'sites'
export type Theme = 'light' | 'dark'
export type Language = 'zh' | 'en'
