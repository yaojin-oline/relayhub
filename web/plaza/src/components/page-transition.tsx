import type { ReactNode } from 'react'

export function PageTransition(props: {
  children: ReactNode
  className?: string
}) {
  return <div className={props.className}>{props.children}</div>
}
