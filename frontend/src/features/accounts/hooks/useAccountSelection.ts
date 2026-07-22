import { useCallback, useMemo, useState } from 'react'
import type { AccountRecord } from '../model'

type SelectionState = {
  resetKey: string
  ids: Set<number>
}

const EMPTY_SELECTION = new Set<number>()

export function useAccountSelection(accounts: AccountRecord[], resetKey: string) {
  const [state, setState] = useState<SelectionState>({ resetKey, ids: new Set() })
  const pageIds = useMemo(() => accounts.map(account => account.id), [accounts])

  const selectedIds = useMemo(() => {
    const source = state.resetKey === resetKey ? state.ids : EMPTY_SELECTION
    const visible = new Set(pageIds)
    return new Set([...source].filter(id => visible.has(id)))
  }, [pageIds, resetKey, state.ids, state.resetKey])

  const allSelectedOnPage = pageIds.length > 0 && pageIds.every(id => selectedIds.has(id))

  const toggleOne = useCallback((id: number) => {
    setState(current => {
      const next = current.resetKey === resetKey ? new Set(current.ids) : new Set<number>()
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { resetKey, ids: next }
    })
  }, [resetKey])

  const togglePage = useCallback(() => {
    setState(current => {
      const next = current.resetKey === resetKey ? new Set(current.ids) : new Set<number>()
      if (pageIds.length > 0 && pageIds.every(id => next.has(id))) {
        pageIds.forEach(id => next.delete(id))
      } else {
        pageIds.forEach(id => next.add(id))
      }
      return { resetKey, ids: next }
    })
  }, [pageIds, resetKey])

  const clearSelection = useCallback(() => {
    setState({ resetKey, ids: new Set() })
  }, [resetKey])

  return {
    selectedIds,
    selectedCount: selectedIds.size,
    allSelectedOnPage,
    toggleOne,
    togglePage,
    clearSelection,
  }
}
