import { useState } from 'react'

import { cn } from '@/lib/utils'

const AVATAR_TONES = [
  'bg-primary/20 text-[#93c5fd] border-primary/45',
  'bg-secondary text-foreground border-border-strong',
  'bg-warning/14 text-warning border-warning/26',
  'bg-success/14 text-success border-success/26',
  'bg-chart-3/14 text-chart-3 border-chart-3/26',
  'bg-destructive/14 text-destructive border-destructive/26',
] as const

function avatarToneClass(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length]
}

const graphemeSegmenter =
  typeof Intl !== 'undefined' && Intl.Segmenter
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null

function getInitials(name: string): string {
  const s = name.trim().replace(/\s+/g, '')
  if (!s) return '?'
  const clusters = graphemeSegmenter
    ? Array.from(graphemeSegmenter.segment(s), (x) => x.segment)
    : Array.from(s)
  return clusters.slice(0, 2).join('').toUpperCase() || '?'
}

export function SiteAvatar({
  name,
  src,
  size = 24,
  className,
}: {
  name: string
  src?: string
  size?: number
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const radiusClass = size >= 28 ? 'rounded-lg' : 'rounded-md'
  const fontSize = Math.max(9, Math.round(size * 0.4))

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden border font-bold select-none',
        radiusClass,
        avatarToneClass(name),
        className
      )}
      style={{ width: size, height: size, fontSize }}
      aria-hidden
    >
      <span>{getInitials(name)}</span>
      {src && !failed && (
        <img
          src={src}
          alt=''
          loading='lazy'
          decoding='async'
          onError={() => setFailed(true)}
          className='bg-card absolute inset-0 size-full object-cover'
        />
      )}
    </span>
  )
}
