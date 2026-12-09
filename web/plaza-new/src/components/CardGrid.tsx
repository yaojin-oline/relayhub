import type { ModelInfo } from '../types'
import { usePlazaStore } from '../store'
import { translations } from '../i18n'
import { formatPrice, cn } from '../utils'
import { useState } from 'react'
import { SiteDrawer } from './SiteDrawer'

interface ModelCardProps {
  model: ModelInfo
}

export function ModelCard({ model }: ModelCardProps) {
  const { language } = usePlazaStore()
  const t = translations[language]
  const [drawerOpen, setDrawerOpen] = useState(false)

  return (
    <>
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 hover:shadow-lg transition-shadow">
        <div className="flex flex-col gap-3">
          {/* Header */}
          <div className="flex items-start justify-between">
            <div className="flex-1 min-w-0">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 truncate">
                {model.display_name}
              </h3>
              <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                {model.provider_name}
              </p>
            </div>
          </div>

          {/* Stats */}
          <div className="flex items-center gap-4 text-sm">
            <div className="flex items-center gap-1 text-gray-600 dark:text-gray-400">
              <span className="font-medium">{model.site_count}</span>
              <span>{t.model.sites}</span>
            </div>
            <div className="flex items-center gap-1 text-gray-600 dark:text-gray-400">
              <span>{t.model.minPrice}:</span>
              <span className="font-mono font-medium">
                {/* TODO: Display min_total_price when backend provides it */}
                {formatPrice(model.min_total_price)}
              </span>
            </div>
          </div>

          {/* Action */}
          <button
            onClick={() => setDrawerOpen(true)}
            className="w-full px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-sm font-medium transition-colors"
          >
            {t.model.viewDetails}
          </button>
        </div>
      </div>

      <SiteDrawer
        model={model}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
      />
    </>
  )
}

interface CardGridProps {
  models: ModelInfo[]
}

export function CardGrid({ models }: CardGridProps) {
  const { language } = usePlazaStore()
  const t = translations[language]

  if (models.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-gray-500 dark:text-gray-400">{t.noResults}</p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {models.map((model) => (
        <ModelCard key={model.id} model={model} />
      ))}
    </div>
  )
}
