import { useSyncExternalStore } from 'react'

const LAPTOP_QUERY = '(min-width: 1024px)'

function subscribe(onChange: () => void) {
  const media = window.matchMedia(LAPTOP_QUERY)
  media.addEventListener('change', onChange)
  return () => { media.removeEventListener('change', onChange) }
}

function matchesLaptop() {
  return window.matchMedia(LAPTOP_QUERY).matches
}

function serverLayout() {
  return null
}

/** @returns Whether to use laptop columns, or null until the client layout is known. */
export function useLaptopLayout() {
  return useSyncExternalStore(subscribe, matchesLaptop, serverLayout)
}
