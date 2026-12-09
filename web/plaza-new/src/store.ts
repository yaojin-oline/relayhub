import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ViewMode, SortKey, Theme, Language } from './types'

interface PlazaStore {
  viewMode: ViewMode
  sortKey: SortKey
  sortAsc: boolean
  theme: Theme
  language: Language
  searchQuery: string
  selectedProvider: string | null

  setViewMode: (mode: ViewMode) => void
  setSortKey: (key: SortKey) => void
  toggleSortOrder: () => void
  setTheme: (theme: Theme) => void
  setLanguage: (lang: Language) => void
  setSearchQuery: (query: string) => void
  setSelectedProvider: (provider: string | null) => void
}

export const usePlazaStore = create<PlazaStore>()(
  persist(
    (set) => ({
      viewMode: 'card',
      sortKey: 'name',
      sortAsc: true,
      theme: 'dark',
      language: 'zh',
      searchQuery: '',
      selectedProvider: null,

      setViewMode: (mode) => set({ viewMode: mode }),
      setSortKey: (key) => set({ sortKey: key }),
      toggleSortOrder: () => set((state) => ({ sortAsc: !state.sortAsc })),
      setTheme: (theme) => set({ theme }),
      setLanguage: (lang) => set({ language: lang }),
      setSearchQuery: (query) => set({ searchQuery: query }),
      setSelectedProvider: (provider) => set({ selectedProvider: provider }),
    }),
    {
      name: 'plaza-settings',
    }
  )
)
