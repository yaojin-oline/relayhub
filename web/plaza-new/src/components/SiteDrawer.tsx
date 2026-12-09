import { X } from 'lucide-react'
import type { ModelInfo } from '../types'
import { usePlazaStore } from '../store'
import { translations } from '../i18n'
import { formatPrice, cn } from '../utils'
import { useEffect } from 'react'

interface SiteDrawerProps {
  model: ModelInfo
  open: boolean
  onClose: () => void
}

export function SiteDrawer({ model, open, onClose }: SiteDrawerProps) {
  const { language } = usePlazaStore()
  const t = translations[language]

  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  if (!open) return null

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 z-40 transition-opacity"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="fixed right-0 top-0 bottom-0 w-full md:w-2/3 lg:w-1/2 bg-white dark:bg-gray-900 z-50 overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
              {model.display_name}
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
              {t.drawer.title}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            <X className="w-5 h-5 text-gray-600 dark:text-gray-400" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          <div className="space-y-4">
            {model.sites.map((site) => (
              <div
                key={`${site.site_id}-${site.model_id}`}
                className="bg-gray-50 dark:bg-gray-800 rounded-lg p-4 border border-gray-200 dark:border-gray-700"
              >
                {/* Site Name */}
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="font-semibold text-gray-900 dark:text-gray-100">
                      {site.site_name}
                    </h3>
                    {site.site_url && (
                      <a
                        href={site.site_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-blue-500 hover:underline"
                      >
                        {site.site_url}
                      </a>
                    )}
                  </div>
                  <span
                    className={cn(
                      'px-2 py-1 rounded text-xs font-medium',
                      site.is_available === true
                        ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400'
                        : site.is_available === false
                        ? 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400'
                        : 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-300'
                    )}
                  >
                    {/* TODO: Display actual availability status when backend provides it */}
                    {site.is_available === true
                      ? t.drawer.available
                      : site.is_available === false
                      ? t.drawer.unavailable
                      : t.drawer.unknown}
                  </span>
                </div>

                {/* Model Display Name */}
                <div className="mb-3">
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    {t.drawer.modelName}
                  </div>
                  <div className="text-sm font-mono text-gray-900 dark:text-gray-100">
                    {site.display_name}
                  </div>
                </div>

                {/* Pricing */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {t.drawer.inputPrice}
                    </div>
                    <div className="text-sm font-mono font-medium text-gray-900 dark:text-gray-100">
                      {/* TODO: Display actual prices when backend provides them */}
                      {formatPrice(site.input_price_per_1m)}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {t.drawer.priceUnit}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {t.drawer.outputPrice}
                    </div>
                    <div className="text-sm font-mono font-medium text-gray-900 dark:text-gray-100">
                      {formatPrice(site.output_price_per_1m)}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {t.drawer.priceUnit}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {t.drawer.totalPrice}
                    </div>
                    <div className="text-sm font-mono font-medium text-gray-900 dark:text-gray-100">
                      {formatPrice(site.total_price_1k_in_1k_out)}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {t.drawer.pricePerK}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
