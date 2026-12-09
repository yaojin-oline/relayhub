import { useCallback, useRef, useState } from 'react'

import { copyToClipboard as copyToClipboardUtil } from '@/lib/copy-to-clipboard'

export function useCopyToClipboard(options?: { resetAfterMs?: number }) {
  const resetAfterMs = options?.resetAfterMs ?? 2000
  const [copiedText, setCopiedText] = useState<string | null>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  )

  const copyToClipboard = useCallback(
    async (text: string): Promise<boolean> => {
      const success = await copyToClipboardUtil(text)
      if (success) {
        setCopiedText(text)
        if (timeoutRef.current) clearTimeout(timeoutRef.current)
        timeoutRef.current = setTimeout(() => setCopiedText(null), resetAfterMs)
      }
      return success
    },
    [resetAfterMs]
  )

  return { copiedText, copyToClipboard }
}