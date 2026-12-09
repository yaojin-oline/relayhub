import { useQuery } from '@tanstack/react-query'
import type { PlazaResponse } from './types'

export async function fetchPlazaData(): Promise<PlazaResponse> {
  const response = await fetch('/api/plaza/pricing')
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  return response.json()
}

export function usePlazaData() {
  return useQuery({
    queryKey: ['plaza', 'pricing'],
    queryFn: fetchPlazaData,
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchInterval: 5 * 60 * 1000,
  })
}
