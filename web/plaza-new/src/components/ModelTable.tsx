import type { ModelInfo } from '../types'
import { usePlazaStore } from '../store'
import { translations } from '../i18n'
import { formatPrice } from '../utils'
import { useState } from 'react'
import { SiteDrawer } from './SiteDrawer'

interface ModelTableProps {
  models: ModelInfo[]
}

export function ModelTable({ models }: ModelTableProps) {
  const { language } = usePlazaStore()
  const t = translations[language]
  const [selectedModel, setSelectedModel] = useState<ModelInfo | null>(null)

  if (models.length === 0) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-gray-500 dark:text-gray-400">{t.noResults}</p>
      </div>
    )
  }

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
              <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700 dark:text-gray-300">
                {t.table.model}
              </th>
              <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700 dark:text-gray-300">
                {t.table.provider}
              </th>
              <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700 dark:text-gray-300">
                {t.table.price}
              </th>
              <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700 dark:text-gray-300">
                {t.table.sites}
              </th>
              <th className="text-left px-4 py-3 text-sm font-semibold text-gray-700 dark:text-gray-300">
                {t.table.actions}
              </th>
            </tr>
          </thead>
          <tbody>
            {models.map((model) => (
              <tr
                key={model.id}
                className="border-b border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
              >
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-900 dark:text-gray-100">
                    {model.display_name}
                  </div>
                </td>
                <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                  {model.provider_name}
                </td>
                <td className="px-4 py-3 font-mono text-sm text-gray-900 dark:text-gray-100">
                  {/* TODO: Display min_total_price when backend provides it */}
                  {formatPrice(model.min_total_price)}
                </td>
                <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                  {model.site_count}
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => setSelectedModel(model)}
                    className="px-3 py-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded text-sm font-medium transition-colors"
                  >
                    {t.model.viewDetails}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedModel && (
        <SiteDrawer
          model={selectedModel}
          open={!!selectedModel}
          onClose={() => setSelectedModel(null)}
        />
      )}
    </>
  )
}
