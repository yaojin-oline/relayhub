import { AlertCircle, RotateCcw } from 'lucide-react'

import { Button } from '@/components/ui/button'

export interface ErrorStateProps {
  error: unknown
  onRetry: () => void
  isRetrying?: boolean
}

export function ErrorState(props: ErrorStateProps) {
  const message =
    props.error instanceof Error && props.error.message
      ? props.error.message
      : '加载模型广场数据时发生网络或服务异常，请稍后重试。'

  return (
    <div
      role='alert'
      className='bg-card border-border flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center'
    >
      <div className='bg-destructive/12 text-destructive border-destructive/25 mb-3.5 grid size-12 place-items-center rounded-xl border'>
        <AlertCircle className='size-6' aria-hidden />
      </div>

      <h2 className='text-foreground mb-1.5 text-base font-semibold'>
        模型广场数据加载失败
      </h2>

      <p className='text-muted-foreground mb-5 max-w-[65ch] text-sm leading-relaxed'>
        {message}
      </p>

      <Button
        type='button'
        variant='outline'
        size='sm'
        onClick={props.onRetry}
        disabled={props.isRetrying}
        className='gap-1.5 text-xs'
      >
        <RotateCcw
          className={
            props.isRetrying
              ? 'size-3.5 animate-spin motion-reduce:animate-none'
              : 'size-3.5'
          }
          aria-hidden
        />
        {props.isRetrying ? '正在重新加载...' : '重试加载'}
      </Button>
    </div>
  )
}
