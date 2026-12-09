declare module '../../../static/shell.js' {}

export type RelayHubRouteId =
  | 'dashboard'
  | 'sites'
  | 'models'
  | 'logs'
  | 'analysis'
  | 'settings'

export interface RelayHubNavItem {
  id: RelayHubRouteId
  label: string
  href: string
  hasCount?: boolean
  icon: string
}

export interface RelayHubSyncSummary {
  loaded: boolean
  siteCount: number
  errorSites: number
  latestSyncAt: string | null
  syncing?: boolean
  loginTasks?: number
  otherTasks?: number
}

export interface RelayHubShellCloseOptions {
  restoreFocus?: boolean
  immediate?: boolean
  focusTarget?: HTMLElement | null
}

export interface RelayHubShellMountOptions {
  host: HTMLElement
  main?: HTMLElement | null
  mainContent?: HTMLElement | null
  burgerButton?: HTMLButtonElement | null
  activeRoute?: RelayHubRouteId
  autoFetchSites?: boolean
  hasBlockingLayerOpen?: () => boolean
  onNavigate?: (
    item: RelayHubNavItem,
    event: MouseEvent
  ) => boolean | void
}

export interface RelayHubShellController {
  setActiveRoute: (route: RelayHubRouteId) => void
  setSyncSummary: (summary: RelayHubSyncSummary) => void
  refreshSiteSummary: () => Promise<void>
  openDrawer: () => void
  closeDrawer: (options?: boolean | RelayHubShellCloseOptions) => void
  toggleSidebar: () => void
  isDrawerOpen: () => boolean
  destroy: () => void
}

export interface RelayHubShellGlobal {
  NAV_ITEMS: RelayHubNavItem[]
  timeAgo: (iso?: string | null) => string
  deriveSiteSummary: (
    sites: Array<{ status?: string; last_sync_at?: string | null }>,
    opts?: {
      totalCount?: number
      syncing?: boolean
      loginTasks?: number
      otherTasks?: number
    }
  ) => RelayHubSyncSummary
  mount: (options: RelayHubShellMountOptions) => RelayHubShellController
}

declare global {
  var RelayHubShell: RelayHubShellGlobal | undefined
}
