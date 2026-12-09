import { Moon, PanelLeft, RefreshCw, Sun } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { Pricing } from '@/features/pricing'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import { cn } from '@/lib/utils'
import { deriveSiteFilterEntries } from '@/plaza/pricing-helpers'
import type { RelayHubShellController } from '@/types/relayhub-shell'

import { PlazaNavigationShell } from './plaza-sidebar'

export function PlazaApp() {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : true
  )

  const mainRef = useRef<HTMLElement>(null)
  const mainContentRef = useRef<HTMLDivElement>(null)
  const burgerButtonRef = useRef<HTMLButtonElement>(null)
  const shellControllerRef = useRef<RelayHubShellController | null>(null)

  const { models, isFetching, refetch } = usePricingData()

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark)
    const themeMeta = document.querySelector('meta[name="theme-color"]')
    if (themeMeta) {
      themeMeta.setAttribute('content', isDark ? '#09090b' : '#fbfaf6')
    }
    try {
      localStorage.setItem('rh-plaza-theme', isDark ? 'dark' : 'light')
    } catch {
      // Ignore storage failures in restricted contexts.
    }
  }, [isDark])

  const modelCount = models.length
  const siteCount = useMemo(
    () => deriveSiteFilterEntries(models).length,
    [models]
  )

  return (
    <TooltipProvider delay={350}>
      <div className='rh-app text-foreground'>
        <PlazaNavigationShell
          mainRef={mainRef}
          mainContentRef={mainContentRef}
          burgerButtonRef={burgerButtonRef}
          controllerRef={shellControllerRef}
        >
          <main ref={mainRef} className='rh-main' id='rhMain'>
          <header className='rh-topbar'>
            <div className='rh-topbar-leading'>
              <button
                ref={burgerButtonRef}
                type='button'
                className='rh-burger-btn'
                aria-label='切换侧边栏'
                aria-controls='rhSidebar'
                title='切换侧边栏'
              >
                <PanelLeft strokeWidth={1.8} aria-hidden />
              </button>

              <div className='rh-topbar-titles'>
                <h1 className='rh-page-title'>模型广场</h1>
                <p className='rh-page-sub'>
                  {modelCount > 0
                    ? `跨站模型比价 · 已聚合 ${modelCount.toLocaleString()} 个模型${siteCount > 0 ? ` · ${siteCount} 个站点` : ''}`
                    : '跨站模型比价 · 聚合已同步中转站的价格与能力'}
                </p>
              </div>
            </div>

            <div className='rh-top-actions'>
              <button
                type='button'
                className='rh-btn ghost'
                onClick={() => {
                  void refetch()
                  void shellControllerRef.current?.refreshSiteSummary()
                }}
                disabled={isFetching}
                title='刷新模型报价'
              >
                <RefreshCw
                  strokeWidth={1.8}
                  className={cn(
                    isFetching && 'animate-spin motion-reduce:animate-none'
                  )}
                  aria-hidden
                />
                <span>刷新</span>
              </button>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type='button'
                      onClick={() => setIsDark((prev) => !prev)}
                      aria-label={isDark ? '切换为浅色主题' : '切换为深色主题'}
                      className='rh-btn icon'
                    >
                      {isDark ? (
                        <Sun strokeWidth={1.8} aria-hidden />
                      ) : (
                        <Moon strokeWidth={1.8} aria-hidden />
                      )}
                    </button>
                  }
                />
                <TooltipContent side='bottom' className='text-xs'>
                  {isDark ? '切换浅色主题' : '切换深色主题'}
                </TooltipContent>
              </Tooltip>

              <a href='/#/dashboard' className='rh-btn primary'>
                返回控制台
              </a>
            </div>
          </header>

          <div
            ref={mainContentRef}
            id='rhMainContent'
            tabIndex={-1}
            className='rh-view'
          >
            <Pricing />
          </div>

            <footer className='border-border-subtle text-subtle-foreground mx-auto w-full max-w-[1680px] border-t px-4 py-6 text-center text-xs sm:px-7'>
              跨站模型比价 · 数据来自 RelayHub 已同步的中转站
            </footer>
          </main>
        </PlazaNavigationShell>
      </div>
    </TooltipProvider>
  )
}
