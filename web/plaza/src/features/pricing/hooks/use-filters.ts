import { useCallback, useEffect, useMemo, useState } from 'react'

import { useDebounce } from '@/hooks/use-debounce'
import { deriveSiteFilterEntries } from '@/plaza/pricing-helpers'
import type { PlazaModel } from '@/plaza/types'

import {
  DEFAULT_TOKEN_UNIT,
  ENDPOINT_TYPES,
  FILTER_ALL,
  QUOTA_TYPES,
  SORT_OPTIONS,
  VIEW_MODES,
  type ViewMode,
} from '../constants'
import { extractAllTags, filterAndSortModels } from '../lib/filters'
import type { ModelOrder, TokenUnit } from '../types'

type FilterState = {
  search?: string
  sort?: string
  vendor?: string
  group?: string
  quotaType?: string
  endpointType?: string
  tag?: string
  onlyPriced?: boolean
  multiSiteOnly?: boolean
  tokenUnit?: TokenUnit
  view?: ViewMode
}

function normalizeViewMode(value: unknown): ViewMode {
  return value === VIEW_MODES.TABLE ? VIEW_MODES.TABLE : VIEW_MODES.CARD
}

export function useFilters(models: PlazaModel[], modelOrder?: ModelOrder) {
  const [filterState, setFilterState] = useState<FilterState>({})
  const [page, setPage] = useState(1)

  const searchInput = filterState.search || ''
  const debouncedSearchInput = useDebounce(searchInput, 180)
  const sortBy = filterState.sort || SORT_OPTIONS.RECOMMENDED
  const vendorFilter = filterState.vendor || FILTER_ALL
  const groupFilter = filterState.group || FILTER_ALL
  const quotaTypeFilter = filterState.quotaType || QUOTA_TYPES.ALL
  const endpointTypeFilter = filterState.endpointType || ENDPOINT_TYPES.ALL
  const tagFilter = filterState.tag || FILTER_ALL
  const onlyPriced = filterState.onlyPriced === true
  const multiSiteOnly = filterState.multiSiteOnly === true
  const tokenUnit: TokenUnit =
    filterState.tokenUnit === 'K' ? 'K' : DEFAULT_TOKEN_UNIT
  const viewMode = normalizeViewMode(filterState.view)

  const updateFilters = useCallback((updates: Record<string, unknown>) => {
    setFilterState((prev) => {
      const next: Record<string, unknown> = { ...prev, ...updates }
      for (const key of Object.keys(next)) {
        if (next[key] === undefined || next[key] === null) {
          delete next[key]
        }
      }
      return next as FilterState
    })
  }, [])

  const setSearchInput = useCallback(
    (v: string) => updateFilters({ search: v || undefined }),
    [updateFilters]
  )
  const setSortBy = useCallback(
    (v: string) =>
      updateFilters({ sort: v === SORT_OPTIONS.RECOMMENDED ? undefined : v }),
    [updateFilters]
  )
  const setVendorFilter = useCallback(
    (v: string) => updateFilters({ vendor: v === FILTER_ALL ? undefined : v }),
    [updateFilters]
  )
  const setGroupFilter = useCallback(
    (v: string) => updateFilters({ group: v === FILTER_ALL ? undefined : v }),
    [updateFilters]
  )
  const setQuotaTypeFilter = useCallback(
    (v: string) =>
      updateFilters({ quotaType: v === QUOTA_TYPES.ALL ? undefined : v }),
    [updateFilters]
  )
  const setEndpointTypeFilter = useCallback(
    (v: string) =>
      updateFilters({
        endpointType: v === ENDPOINT_TYPES.ALL ? undefined : v,
      }),
    [updateFilters]
  )
  const setTagFilter = useCallback(
    (v: string) => updateFilters({ tag: v === FILTER_ALL ? undefined : v }),
    [updateFilters]
  )
  const setOnlyPriced = useCallback(
    (v: boolean) => updateFilters({ onlyPriced: v || undefined }),
    [updateFilters]
  )
  const setMultiSiteOnly = useCallback(
    (v: boolean) => updateFilters({ multiSiteOnly: v || undefined }),
    [updateFilters]
  )
  const setTokenUnit = useCallback(
    (v: TokenUnit) =>
      updateFilters({ tokenUnit: v === DEFAULT_TOKEN_UNIT ? undefined : v }),
    [updateFilters]
  )
  const setViewMode = useCallback(
    (v: ViewMode) =>
      updateFilters({ view: v === VIEW_MODES.CARD ? undefined : v }),
    [updateFilters]
  )

  const availableTags = useMemo(() => {
    if (!models || models.length === 0) return []
    return extractAllTags(models)
  }, [models])

  const availableSites = useMemo(() => {
    if (!models || models.length === 0) return []
    return deriveSiteFilterEntries(models)
  }, [models])

  const filteredModels = useMemo(() => {
    if (!models || models.length === 0) return []

    return filterAndSortModels(models, {
      search: debouncedSearchInput,
      vendor: vendorFilter,
      group: groupFilter,
      quotaType: quotaTypeFilter,
      endpointType: endpointTypeFilter,
      tag: tagFilter,
      onlyPriced,
      multiSiteOnly,
      sortBy,
      modelOrder,
    })
  }, [
    models,
    modelOrder,
    debouncedSearchInput,
    vendorFilter,
    groupFilter,
    quotaTypeFilter,
    endpointTypeFilter,
    tagFilter,
    onlyPriced,
    multiSiteOnly,
    sortBy,
  ])

  // Reset pagination whenever active search, filters, or sort order changes.
  useEffect(() => {
    setPage(1)
  }, [
    debouncedSearchInput,
    vendorFilter,
    groupFilter,
    quotaTypeFilter,
    endpointTypeFilter,
    tagFilter,
    onlyPriced,
    multiSiteOnly,
    sortBy,
    viewMode,
  ])

  const hasActiveFilters = useMemo(
    () =>
      vendorFilter !== FILTER_ALL ||
      groupFilter !== FILTER_ALL ||
      quotaTypeFilter !== QUOTA_TYPES.ALL ||
      endpointTypeFilter !== ENDPOINT_TYPES.ALL ||
      tagFilter !== FILTER_ALL ||
      onlyPriced ||
      multiSiteOnly,
    [
      vendorFilter,
      groupFilter,
      quotaTypeFilter,
      endpointTypeFilter,
      tagFilter,
      onlyPriced,
      multiSiteOnly,
    ]
  )

  const activeFilterCount = useMemo(
    () =>
      (vendorFilter !== FILTER_ALL ? 1 : 0) +
      (groupFilter !== FILTER_ALL ? 1 : 0) +
      (quotaTypeFilter !== QUOTA_TYPES.ALL ? 1 : 0) +
      (endpointTypeFilter !== ENDPOINT_TYPES.ALL ? 1 : 0) +
      (tagFilter !== FILTER_ALL ? 1 : 0) +
      (onlyPriced ? 1 : 0) +
      (multiSiteOnly ? 1 : 0),
    [
      vendorFilter,
      groupFilter,
      quotaTypeFilter,
      endpointTypeFilter,
      tagFilter,
      onlyPriced,
      multiSiteOnly,
    ]
  )

  const clearFilters = useCallback(() => {
    updateFilters({
      vendor: undefined,
      group: undefined,
      quotaType: undefined,
      endpointType: undefined,
      tag: undefined,
      onlyPriced: undefined,
      multiSiteOnly: undefined,
    })
  }, [updateFilters])

  const clearSearch = useCallback(() => {
    updateFilters({ search: undefined })
  }, [updateFilters])

  return {
    searchInput,
    sortBy,
    vendorFilter,
    groupFilter,
    quotaTypeFilter,
    endpointTypeFilter,
    tagFilter,
    onlyPriced,
    multiSiteOnly,
    tokenUnit,
    viewMode,
    page,
    setSearchInput,
    setSortBy,
    setVendorFilter,
    setGroupFilter,
    setQuotaTypeFilter,
    setEndpointTypeFilter,
    setTagFilter,
    setOnlyPriced,
    setMultiSiteOnly,
    setTokenUnit,
    setViewMode,
    setPage,
    filteredModels,
    hasActiveFilters,
    activeFilterCount,
    availableTags,
    availableSites,
    clearFilters,
    clearSearch,
  }
}
