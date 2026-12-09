import { create } from 'zustand'

import { DEFAULT_LOGO, DEFAULT_SYSTEM_NAME } from '@/lib/constants'

export type CurrencyDisplayType = 'USD' | 'CNY' | 'TOKENS' | 'CUSTOM'

export interface CurrencyConfig {
  displayInCurrency: boolean
  quotaDisplayType: CurrencyDisplayType
  quotaPerUnit: number
  usdExchangeRate: number
  customCurrencySymbol: string
  customCurrencyExchangeRate: number
}

export interface SystemConfig {
  systemName: string
  logo: string
  footerHtml?: string
  currency: CurrencyConfig
}

export const DEFAULT_CURRENCY_CONFIG: CurrencyConfig = {
  displayInCurrency: true,
  // RelayHub already normalises every site price to CNY, so treat the
  // incoming amounts as CNY with a 1:1 exchange rate.
  quotaDisplayType: 'CNY',
  quotaPerUnit: 500000,
  usdExchangeRate: 1,
  customCurrencySymbol: '¥',
  customCurrencyExchangeRate: 1,
}

interface SystemConfigState {
  config: SystemConfig
  loading: boolean
  loadedLogoUrl: string
  setConfig: (config: Partial<SystemConfig>) => void
  setLoadedLogoUrl: (url: string) => void
  setLoading: (loading: boolean) => void
}

export const useSystemConfigStore = create<SystemConfigState>((set) => ({
  config: {
    systemName: DEFAULT_SYSTEM_NAME,
    logo: DEFAULT_LOGO,
    currency: { ...DEFAULT_CURRENCY_CONFIG },
  },
  loading: false,
  loadedLogoUrl: DEFAULT_LOGO,
  setConfig: (next) =>
    set((state) => ({
      config: {
        ...state.config,
        ...next,
        currency: {
          ...state.config.currency,
          ...(next.currency ?? {}),
        },
      },
    })),
  setLoadedLogoUrl: (url) => set({ loadedLogoUrl: url }),
  setLoading: (loading) => set({ loading }),
}))

export const getSystemName = () =>
  useSystemConfigStore.getState().config.systemName

export const getLogo = () => useSystemConfigStore.getState().config.logo

export const getFooterHtml = () =>
  useSystemConfigStore.getState().config.footerHtml
