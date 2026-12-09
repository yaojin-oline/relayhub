import * as React from 'react'
import { useTranslation } from 'react-i18next'

import { StatusBadgeList } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'

interface BadgeListCellProps {
  items: React.ReactNode[]
  max?: number
  tooltipClassName?: string
  expandable?: boolean
  expandLabel?: string
}

/**
 * Table cell renderer for a list of badges with overflow tooltip or inline expand.
 * Matches NewAPI's BadgeListCell behavior while staying compatible with RelayHub UI primitives.
 */
export function BadgeListCell({
  items,
  max = 2,
  tooltipClassName,
  expandable = false,
  expandLabel,
}: BadgeListCellProps) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = React.useState(false)

  if (items.length === 0) {
    return <span className='text-muted-foreground text-xs'>-</span>
  }

  const showTooltip = items.length > max

  if (expandable && showTooltip) {
    return (
      <div className='flex min-w-0 flex-wrap items-center gap-1'>
        {expanded ? (
          items
        ) : (
          <StatusBadgeList
            items={items.slice(0, max)}
            max={max}
            renderItem={(item) => item}
          />
        )}
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='h-6 shrink-0 px-1 text-xs'
          onClick={(e) => {
            e.stopPropagation()
            setExpanded((prev) => !prev)
          }}
          aria-label={expandLabel ?? t('Show all tags')}
        >
          {expanded ? t('Show less') : `+${items.length - max}`}
        </Button>
      </div>
    )
  }

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger render={<div className='-ml-1.5 max-w-full' />}>
          <StatusBadgeList
            items={items}
            max={max}
            renderItem={(item) => item}
          />
        </TooltipTrigger>
        {showTooltip && (
          <TooltipContent
            side='top'
            className={
              tooltipClassName ??
              'border-border bg-popover max-h-48 max-w-[320px] overflow-y-auto p-2'
            }
          >
            <div className='flex flex-wrap gap-1'>{items}</div>
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  )
}
