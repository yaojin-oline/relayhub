import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { requireServerSuccess } from '@/lib/server-error-message'
import type { PlazaModel } from '@/plaza/types'

import { getPricing } from '../api'

export function usePricingData(enabled = true) {
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['plaza-pricing'],
    queryFn: async () => requireServerSuccess(await getPricing()),
    staleTime: 5 * 60 * 1000,
    enabled,
  })

  // RelayHub prices are already normalised to CNY with a 1:1 rate.
  const priceRate = 1
  const usdExchangeRate = 1

  const models = useMemo<PlazaModel[]>(() => {
    if (!data?.data) return []

    const vendorMap = new Map((data.vendors || []).map((v) => [v.id, v]))

    return data.data.map((model) => {
      const vendor = model.vendor_id
        ? vendorMap.get(model.vendor_id)
        : undefined
      return {
        ...(model as PlazaModel),
        key: model.model_name,
        vendor_name: model.vendor_name || vendor?.name,
        vendor_icon: model.vendor_icon || vendor?.icon,
        vendor_description: vendor?.description,
        group_ratio: data.group_ratio,
      }
    })
  }, [data])

  return {
    models,
    vendors: data?.vendors ?? [],
    groupRatio: data?.group_ratio ?? {},
    usableGroup: data?.usable_group ?? {},
    endpointMap: data?.supported_endpoint ?? {},
    autoGroups: data?.auto_groups ?? [],
    modelOrder: data?.model_order,
    isLoading,
    isFetching,
    error,
    refetch,
    priceRate,
    usdExchangeRate,
  }
}