import { ChevronLeft, ChevronRight } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface PaginationBarProps {
  currentPage: number
  totalPages: number
  totalItems?: number
  pageSize?: number
  onPageChange: (page: number) => void
  className?: string
}

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }
  const pages: Array<number | 'ellipsis'> = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  if (start > 2) pages.push('ellipsis')
  for (let p = start; p <= end; p++) pages.push(p)
  if (end < total - 1) pages.push('ellipsis')
  pages.push(total)
  return pages
}

export function PaginationBar({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  className,
}: PaginationBarProps) {
  if (totalPages <= 1) {
    return null
  }

  const pages = getPageNumbers(currentPage, totalPages)
  const rangeStart =
    totalItems != null && pageSize != null
      ? (currentPage - 1) * pageSize + 1
      : null
  const rangeEnd =
    totalItems != null && pageSize != null
      ? Math.min(totalItems, currentPage * pageSize)
      : null

  return (
    <div
      className={cn(
        'border-border text-muted-foreground flex flex-col items-center justify-between gap-3 border-t px-1 pt-4 text-xs sm:flex-row',
        className
      )}
    >
      <p className='tabular-nums'>
        {rangeStart != null && rangeEnd != null && totalItems != null
          ? `显示第 ${rangeStart}–${rangeEnd} 个，共 ${totalItems.toLocaleString()} 个模型 · 第 ${currentPage} / ${totalPages} 页`
          : `第 ${currentPage} / ${totalPages} 页`}
      </p>
      <div className='flex items-center gap-1.5'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          disabled={currentPage <= 1}
          className='h-8 gap-1 px-2.5 text-xs'
        >
          <ChevronLeft className='size-3.5' aria-hidden />
          上一页
        </Button>

        <div className='hidden items-center gap-1 sm:flex'>
          {pages.map((item, idx) =>
            item === 'ellipsis' ? (
              <span
                key={`e-${idx}`}
                className='text-subtle-foreground px-1.5 text-xs'
              >
                …
              </span>
            ) : (
              <button
                key={item}
                type='button'
                onClick={() => onPageChange(item)}
                aria-current={item === currentPage ? 'page' : undefined}
                className={cn(
                  'inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 font-mono text-xs tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.96]',
                  item === currentPage
                    ? 'border-primary bg-primary text-primary-foreground font-semibold'
                    : 'border-transparent text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-surface-hover [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground'
                )}
              >
                {item}
              </button>
            )
          )}
        </div>

        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
          disabled={currentPage >= totalPages}
          className='h-8 gap-1 px-2.5 text-xs'
        >
          下一页
          <ChevronRight className='size-3.5' aria-hidden />
        </Button>
      </div>
    </div>
  )
}
