import type { ModelProvider } from '../types'
import { usePlazaStore } from '../store'
import { translations } from '../i18n'
import { cn } from '../utils'

interface ProviderFilterProps {
  providers: ModelProvider[]
}

export function ProviderFilter({ providers }: ProviderFilterProps) {
  const { language, selectedProvider, setSelectedProvider } = usePlazaStore()
  const t = translations[language]

  return (
    <div className="flex gap-2 flex-wrap mb-6">
      <button
        onClick={() => setSelectedProvider(null)}
        className={cn(
          'px-4 py-2 rounded-lg text-sm font-medium transition-colors',
          selectedProvider === null
            ? 'bg-blue-500 text-white'
            : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
        )}
      >
        {t.allProviders}
      </button>
      {providers.map((provider) => (
        <button
          key={provider.id}
          onClick={() => setSelectedProvider(provider.id)}
          className={cn(
            'px-4 py-2 rounded-lg text-sm font-medium transition-colors',
            selectedProvider === provider.id
              ? 'bg-blue-500 text-white'
              : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
          )}
        >
          {provider.name}
        </button>
      ))}
    </div>
  )
}
