import { useEffect, useState } from 'react'

export function usePersistentState<T>(key: string, initialValue: T, serialize: (value: T) => string = String, parse?: (value: string) => T) {
  const [value, setValue] = useState<T>(() => {
    if (typeof window === 'undefined') return initialValue
    const stored = window.localStorage.getItem(key)
    if (stored == null) return initialValue
    if (parse) {
      try {
        return parse(stored)
      } catch {
        return initialValue
      }
    }
    return stored as T
  })

  useEffect(() => {
    window.localStorage.setItem(key, serialize(value))
  }, [key, serialize, value])

  return [value, setValue] as const
}
