import { useCallback, useMemo, useState } from 'react'

export type PageUpdater = number | ((currentPage: number) => number)

export type UsePaginationOptions<T> = {
  items: T[]
  initialPageSize?: number
  resetKey?: string | number | boolean | null
}

function resolvePage(updater: PageUpdater, currentPage: number) {
  const value = typeof updater === 'function' ? updater(currentPage) : updater
  return Math.max(1, Number(value || 1))
}

export function usePagination<T>({ items, initialPageSize = 20, resetKey = '' }: UsePaginationOptions<T>) {
  const [state, setState] = useState({
    page: 1,
    pageSize: initialPageSize,
    resetKey,
  })

  const pageSize = state.pageSize
  const pageBeforeClamp = state.resetKey === resetKey ? state.page : 1
  const totalItems = items.length
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))
  const safePage = Math.min(Math.max(pageBeforeClamp, 1), totalPages)
  const startIndex = (safePage - 1) * pageSize
  const rangeStart = totalItems === 0 ? 0 : startIndex + 1
  const rangeEnd = Math.min(startIndex + pageSize, totalItems)

  const pagedItems = useMemo(
    () => items.slice(startIndex, startIndex + pageSize),
    [items, pageSize, startIndex],
  )

  const setPage = useCallback((updater: PageUpdater) => {
    setState(current => ({
      page: resolvePage(updater, current.resetKey === resetKey ? current.page : 1),
      pageSize: current.pageSize,
      resetKey,
    }))
  }, [resetKey])

  const setPageSize = useCallback((nextPageSize: number) => {
    setState({
      page: 1,
      pageSize: Math.max(1, Number(nextPageSize || initialPageSize)),
      resetKey,
    })
  }, [initialPageSize, resetKey])

  return {
    page: safePage,
    pageSize,
    pagedItems,
    rangeEnd,
    rangeStart,
    setPage,
    setPageSize,
    totalItems,
    totalPages,
  }
}
