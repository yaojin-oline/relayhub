import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

export type PluginIconInput = {
  key?: string
  name: string
  icon?: string
}

export function PluginIcon({
  plugin,
  size = 16,
  className,
}: {
  plugin: PluginIconInput
  size?: number
  className?: string
}) {
  const iconNode = plugin.icon
    ? getLobeIcon(plugin.icon, size, { bare: true })
    : null
  if (iconNode) {
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center',
          className
        )}
        style={{ width: size, height: size }}
      >
        {iconNode}
      </span>
    )
  }

  const label = (plugin.name || plugin.key || '?').trim()
  const initial = (label[0] ?? '?').toUpperCase()
  return (
    <span
      className={cn(
        'bg-muted text-muted-foreground inline-flex shrink-0 items-center justify-center rounded text-[10px] font-semibold uppercase select-none',
        className
      )}
      style={{ width: size, height: size }}
      aria-hidden
    >
      {initial}
    </span>
  )
}
