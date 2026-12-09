import { createContext, type ReactNode, useContext } from 'react'

import { CopyButton } from '@/components/copy-button'
import { cn } from '@/lib/utils'

export type BundledLanguage =
  | 'bash'
  | 'python'
  | 'typescript'
  | 'javascript'
  | 'json'

type CodeBlockContextValue = {
  code: string
  language?: BundledLanguage | string
}

const CodeBlockContext = createContext<CodeBlockContextValue>({ code: '' })

export function CodeBlock({
  code,
  language,
  showLineNumbers = false,
  className,
  children,
}: {
  code: string
  language?: BundledLanguage | string
  showLineNumbers?: boolean
  className?: string
  children?: ReactNode
}) {
  const lines = code.split('\n')

  return (
    <CodeBlockContext.Provider value={{ code, language }}>
      <div
        className={cn(
          'bg-background/90 group relative w-full overflow-hidden rounded-lg border text-foreground',
          className
        )}
      >
        {children && (
          <div className='bg-muted/40 flex items-center justify-between border-b px-3 py-1.5'>
            <span className='text-muted-foreground font-mono text-[11px] uppercase tracking-wider'>
              {language ?? 'code'}
            </span>
            <div className='flex items-center gap-1'>{children}</div>
          </div>
        )}
        <div className='overflow-x-auto p-3.5'>
          <pre className='m-0 font-mono text-xs leading-relaxed'>
            <code>
              {lines.map((line, index) => (
                <div key={index} className='table-row'>
                  {showLineNumbers && (
                    <span className='text-muted-foreground/50 table-cell pr-4 text-right select-none'>
                      {index + 1}
                    </span>
                  )}
                  <span className='table-cell whitespace-pre'>{line || ' '}</span>
                </div>
              ))}
            </code>
          </pre>
        </div>
      </div>
    </CodeBlockContext.Provider>
  )
}

export function CodeBlockCopyButton({ className }: { className?: string }) {
  const { code } = useContext(CodeBlockContext)
  return (
    <CopyButton
      value={code}
      size='icon'
      variant='ghost'
      className={cn('size-7', className)}
    />
  )
}
