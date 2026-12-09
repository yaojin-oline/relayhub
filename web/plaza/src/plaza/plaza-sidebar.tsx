import '../../../static/shell.js'
import {
  useLayoutEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react'

import type { RelayHubShellController } from '@/types/relayhub-shell'

export interface PlazaNavigationShellProps {
  mainRef: RefObject<HTMLElement | null>
  mainContentRef: RefObject<HTMLDivElement | null>
  burgerButtonRef: RefObject<HTMLButtonElement | null>
  controllerRef?: RefObject<RelayHubShellController | null>
  children: ReactNode
}

export function PlazaNavigationShell({
  mainRef,
  mainContentRef,
  burgerButtonRef,
  controllerRef,
  children,
}: PlazaNavigationShellProps) {
  const hostRef = useRef<HTMLDivElement>(null)

  // Wrap <main> so React attaches descendant refs before this layout effect mounts RelayHubShell.
  useLayoutEffect(() => {
    const api = globalThis.RelayHubShell
    const host = hostRef.current
    if (!api || !host) return

    const controller = api.mount({
      host,
      main: mainRef.current,
      mainContent: mainContentRef.current,
      burgerButton: burgerButtonRef.current,
      activeRoute: 'models',
      autoFetchSites: true,
      hasBlockingLayerOpen: () =>
        Boolean(document.querySelector('[data-slot="sheet-content"]')),
      onNavigate: (item, event) => {
        if (item.id === 'models') {
          event.preventDefault()
          return true
        }
        return false
      },
    })

    if (controllerRef) {
      controllerRef.current = controller
    }

    return () => {
      if (controllerRef && controllerRef.current === controller) {
        controllerRef.current = null
      }
      controller.destroy()
    }
  }, [burgerButtonRef, controllerRef, mainContentRef, mainRef])

  return (
    <>
      <div ref={hostRef} className='rh-shell-host' />
      {children}
    </>
  )
}
