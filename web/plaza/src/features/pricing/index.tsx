import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PageTransition } from '@/components/page-transition'
import { getEffectiveModelPricing } from '@/plaza/pricing-helpers'

import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  ModelCardGrid,
  ModelDetailsDrawer,
  PricingSidebar,
  PricingTable,
  PricingToolbar,
  SearchBar,
} from './components'
import { VIEW_MODES } from './constants'
import { useFilters } from './hooks/use-filters'
import { usePricingData } from './hooks/use-pricing-data'

export function Pricing() {
  const { t } = useTranslation()
  const [selectedModelName, setSelectedModelName] = useState<string | null>(
    null
  )

  const {
    models,
    vendors,
    groupRatio,
    usableGroup,
    endpointMap,
    autoGroups,
    modelOrder,
    priceRate,
    usdExchangeRate,
    isLoading,
    isFetching,
    error,
    refetch,
  } = usePricingData()

  const {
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
  } = useFilters(models || [], modelOrder)

  const handleModelClick = useCallback((modelName: string) => {
    setSelectedModelName(modelName)
  }, [])

  const selectedModel = useMemo(
    () =>
      selectedModelName
        ? (models || []).find(
            (model) => model.model_name === selectedModelName
          ) || null
        : null,
    [models, selectedModelName]
  )

  const overviewStats = useMemo(() => {
    let priced = 0
    let multiSite = 0
    for (const m of models) {
      if (getEffectiveModelPricing(m).mode !== 'unpriced') priced++
      if ((m.site_count ?? m.site_offers?.length ?? 0) >= 2) multiSite++
    }
    return {
      totalModels: models.length,
      totalSites: availableSites.length,
      priced,
      multiSite,
    }
  }, [models, availableSites.length])

  const handleClearAll = useCallback(() => {
    clearFilters()
    clearSearch()
  }, [clearFilters, clearSearch])

  const renderPricingContent = () => {
    if (filteredModels.length === 0) {
      return (
        <EmptyState
          searchQuery={searchInput}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={handleClearAll}
        />
      )
    }

    if (viewMode === VIEW_MODES.CARD) {
      return (
        <ModelCardGrid
          models={filteredModels}
          page={page}
          onPageChange={setPage}
          onModelClick={handleModelClick}
          tokenUnit={tokenUnit}
          selectedGroup={groupFilter}
        />
      )
    }

    return (
      <PricingTable
        models={filteredModels}
        page={page}
        onPageChange={setPage}
        priceRate={priceRate}
        usdExchangeRate={usdExchangeRate}
        tokenUnit={tokenUnit}
        selectedGroup={groupFilter}
        onModelClick={handleModelClick}
      />
    )
  }

  if (isLoading) {
    return (
      <div className='mx-auto w-full max-w-[1800px] px-3 py-6 sm:px-6 sm:py-8 xl:px-8'>
        <LoadingSkeleton viewMode={viewMode} />
      </div>
    )
  }

  if (error && models.length === 0) {
    return (
      <div className='mx-auto w-full max-w-[1800px] px-3 py-6 sm:px-6 sm:py-8 xl:px-8'>
        <ErrorState error={error} onRetry={() => void refetch()} isRetrying={isFetching} />
      </div>
    )
  }

  return (
    <div className='relative'>
      <div
        aria-hidden
        className='pointer-events-none absolute inset-x-0 top-0 h-[360px] opacity-[0.025] dark:opacity-[0.14]'
        style={{
          background:
            'radial-gradient(ellipse 52% 45% at 50% 0%, #1d4ed8 0%, transparent 72%)',
        }}
      />
      <PageTransition className='relative mx-auto w-full max-w-[1800px] px-3 pt-4 pb-8 sm:px-6 sm:pt-6 sm:pb-10 xl:px-8'>
        <header className='mx-auto mb-5 max-w-3xl pt-2 text-center sm:mb-8 sm:pt-4'>
          <h1 className='text-[clamp(1.85rem,4.5vw,3rem)] leading-[1.15] font-bold tracking-tight'>
            {t('Model Square')}
          </h1>
          <p className='text-muted-foreground/85 mt-2.5 text-sm sm:mt-3 sm:text-base'>
            当前已聚合{' '}
            <span className='text-foreground font-semibold tabular-nums'>
              {overviewStats.totalModels.toLocaleString()}
            </span>{' '}
            个模型 ·{' '}
            <span className='text-foreground font-semibold tabular-nums'>
              {overviewStats.totalSites}
            </span>{' '}
            个站点 · 其中{' '}
            <span className='text-foreground font-semibold tabular-nums'>
              {overviewStats.multiSite.toLocaleString()}
            </span>{' '}
            个可跨站比价
          </p>
          <p className='text-muted-foreground/70 mx-auto mt-1.5 max-w-2xl text-xs leading-relaxed sm:text-sm'>
            实时对比已同步中转站的折后单价、计费倍率、接口端点与运行状态，快速选出最稳定划算的模型渠道。
          </p>
          <SearchBar
            value={searchInput}
            onChange={setSearchInput}
            onClear={clearSearch}
            placeholder={t('Search model name, provider, endpoint, or tag...')}
            className='mx-auto mt-4 max-w-2xl sm:mt-5'
          />
        </header>

        <div className='grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)]'>
          <PricingSidebar
            quotaTypeFilter={quotaTypeFilter}
            endpointTypeFilter={endpointTypeFilter}
            vendorFilter={vendorFilter}
            groupFilter={groupFilter}
            tagFilter={tagFilter}
            onlyPriced={onlyPriced}
            multiSiteOnly={multiSiteOnly}
            onQuotaTypeChange={setQuotaTypeFilter}
            onEndpointTypeChange={setEndpointTypeFilter}
            onVendorChange={setVendorFilter}
            onGroupChange={setGroupFilter}
            onTagChange={setTagFilter}
            onOnlyPricedChange={setOnlyPriced}
            onMultiSiteOnlyChange={setMultiSiteOnly}
            vendors={vendors || []}
            sites={availableSites}
            tags={availableTags}
            models={models || []}
            hasActiveFilters={hasActiveFilters}
            onClearFilters={clearFilters}
            className='hover-scrollbar sticky top-20 hidden max-h-[calc(100dvh-6rem)] self-start overflow-y-auto xl:block'
          />

          <main className='min-w-0 space-y-4'>
            <PricingToolbar
              filteredCount={filteredModels.length}
              totalCount={models?.length}
              sortBy={sortBy}
              onSortChange={setSortBy}
              tokenUnit={tokenUnit}
              onTokenUnitChange={setTokenUnit}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              quotaTypeFilter={quotaTypeFilter}
              endpointTypeFilter={endpointTypeFilter}
              vendorFilter={vendorFilter}
              groupFilter={groupFilter}
              tagFilter={tagFilter}
              onlyPriced={onlyPriced}
              multiSiteOnly={multiSiteOnly}
              onQuotaTypeChange={setQuotaTypeFilter}
              onEndpointTypeChange={setEndpointTypeFilter}
              onVendorChange={setVendorFilter}
              onGroupChange={setGroupFilter}
              onTagChange={setTagFilter}
              onOnlyPricedChange={setOnlyPriced}
              onMultiSiteOnlyChange={setMultiSiteOnly}
              vendors={vendors || []}
              sites={availableSites}
              tags={availableTags}
              models={models || []}
              hasActiveFilters={hasActiveFilters}
              activeFilterCount={activeFilterCount}
              onClearFilters={clearFilters}
            />

            {renderPricingContent()}
          </main>
        </div>

        {selectedModel && (
          <ModelDetailsDrawer
            open={Boolean(selectedModel)}
            onOpenChange={(open) => {
              if (!open) setSelectedModelName(null)
            }}
            model={selectedModel}
            groupRatio={groupRatio || {}}
            usableGroup={usableGroup || {}}
            endpointMap={
              (endpointMap as Record<
                string,
                { path?: string; method?: string }
              >) || {}
            }
            autoGroups={autoGroups || []}
            priceRate={priceRate ?? 1}
            usdExchangeRate={usdExchangeRate ?? 1}
            tokenUnit={tokenUnit}
            selectedSite={groupFilter}
          />
        )}
      </PageTransition>
    </div>
  )
}
