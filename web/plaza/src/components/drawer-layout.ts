import { cn } from '@/lib/utils'

export const sideDrawerContentClassName = (className?: string) =>
  cn(
    'bg-surface-elevated text-foreground flex h-dvh w-full flex-col gap-0 overflow-hidden p-0 shadow-[var(--shadow-elevated)]',
    className
  )

export const sideDrawerHeaderClassName = (className?: string) =>
  cn(
    'border-border bg-surface-elevated/95 border-b px-4 py-3 text-start backdrop-blur sm:px-6 sm:py-4',
    className
  )

export const sideDrawerFormClassName = (className?: string) =>
  cn(
    'flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5',
    className
  )

export const sideDrawerFooterClassName = (className?: string) =>
  cn(
    'border-border bg-surface-elevated/95 grid grid-cols-2 gap-2 border-t px-4 py-3 backdrop-blur sm:flex sm:flex-row sm:justify-end sm:px-6 sm:py-4',
    className
  )
