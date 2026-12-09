import { useMemo } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { usePlazaData } from './api'
import { usePlazaStore } from './store'
import { translations } from './i18n'
import { Toolbar } from './components/Toolbar'
import { ProviderFilter } from './components/ProviderFilter'
import { CardGrid } from './components/CardGrid'
import { ModelTable } from './components/ModelTable'
import type { ModelInfo } from './types'

const queryClient = new QueryClient()

function PlazaContent() {
  const { data, isLoading, error, refetch } = usePlazaData()
  const {
    viewMode,
    sortKey,
    sortAsc,
    theme,
    language,
    searchQuery,
    selectedProvider,
  } = usePlazaStore()

  const t = translations[language]

  // Apply theme
  useMemo(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [theme])

  // Filter and sort models
  const filteredModels = useMemo(() => {
    if (!data) return []

    let models = data.models

    // Filter by search
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      models = models.filter(
        (m) =>
          m.display_name.toLowerCase().includes(query) ||
          m.name.toLowerCase().includes(query) ||
          m.provider_name.toLowerCase().includes(query)
      )
    }

    // Filter by provider
    if (selectedProvider) {
      models = models.filter((m) => m.provider_id === selectedProvider)
    }

    // Sort
    models = [...models].sort((a, b) => {
      let comparison = 0

      switch (sortKey) {
        case 'name':
          comparison = a.display_name.localeCompare(b.display_name)
          break
        case 'provider':
          comparison = a.provider_name.localeCompare(b.provider_name)
          break
        case 'price':
          // TODO: Sort by min_total_price when backend provides it
          const priceA = a.min_total_price ?? Infinity
          const priceB = b.min_total_price ?? Infinity
          comparison = priceA - priceB
          break
        case 'sites':
          comparison = a.site_count - b.site_count
          break
      }

      return sortAsc ? comparison : -comparison
    })

    return models
  }, [data, searchQuery, selectedProvider, sortKey, sortAsc])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-white dark:bg-gray-900 flex items-center justify-center">
        <div className="text-gray-600 dark:text-gray-400">{t.loading}</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-white dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-500 mb-4">{t.error.loadFailed}</p>
          <button
            onClick={() => refetch()}
            className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
          >
            {t.error.retry}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white dark:bg-gray-900">
      <Toolbar />

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100 mb-2">
            {t.title}
          </h1>
          {data?.last_updated && (
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {t.lastUpdated}: {new Date(data.last_updated).toLocaleString()}
            </p>
          )}
        </div>

        {/* Provider Filter */}
        {data?.providers && <ProviderFilter providers={data.providers} />}

        {/* Model List */}
        {viewMode === 'card' ? (
          <CardGrid models={filteredModels} />
        ) : (
          <ModelTable models={filteredModels} />
        )}
      </div>
    </div>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PlazaContent />
    </QueryClientProvider>
  )
}
