import { Grid2X2, Table2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export { BadgeCell } from './core/badge-cell'
export { BadgeListCell } from './core/badge-list-cell'
export { TruncatedCell } from './core/truncated-cell'
export {
  StaticDataTable,
  type StaticDataTableColumn,
} from './static/static-data-table'
export { staticDataTableClassNames } from './static/static-data-table-classnames'

export type DataTableViewMode = 'card' | 'table'

export const DATA_TABLE_VIEW_MODES = {
  CARD: 'card',
  TABLE: 'table',
} as const

export function DataTableViewModeToggle(props: {
  value: DataTableViewMode
  onChange: (mode: DataTableViewMode) => void
  className?: string
}) {
  const { t } = useTranslation()
  const segments = [
    {
      value: DATA_TABLE_VIEW_MODES.CARD as DataTableViewMode,
      icon: Grid2X2,
      tooltip: t('Card view'),
    },
    {
      value: DATA_TABLE_VIEW_MODES.TABLE as DataTableViewMode,
      icon: Table2,
      tooltip: t('Table view'),
    },
  ]
  return (
    <div
      role='group'
      aria-label={t('View mode')}
      className={cn(
        'bg-muted/50 inline-flex h-8 items-center rounded-lg border p-0.5',
        props.className
      )}
    >
      {segments.map((segment) => {
        const Icon = segment.icon
        const isActive = segment.value === props.value
        return (
          <Tooltip key={segment.value}>
            <TooltipTrigger
              render={
                <Button
                  type='button'
                  variant='ghost'
                  size='icon-sm'
                  onClick={() => props.onChange(segment.value)}
                  aria-label={segment.tooltip}
                  aria-pressed={isActive}
                  className={cn(
                    'h-full w-7 rounded-md',
                    isActive
                      ? 'bg-background text-foreground shadow-xs font-semibold'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Icon className='size-3.5' />
                </Button>
              }
            />
            <TooltipContent side='bottom' className='text-xs'>
              {segment.tooltip}
            </TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}
