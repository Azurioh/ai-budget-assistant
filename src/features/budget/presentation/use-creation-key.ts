import { useRef } from 'react'
import { newBrowserRequestId } from '@/shared/providers/browser-id.provider'

/** @returns A getter for the creation key retained until the form unmounts. */
export function useCreationKey() {
  const key = useRef<string | undefined>(undefined)
  return () => {
    key.current ??= newBrowserRequestId()
    return key.current
  }
}
