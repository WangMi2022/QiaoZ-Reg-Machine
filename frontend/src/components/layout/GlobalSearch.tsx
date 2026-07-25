import { useEffect, useMemo, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowRight, Search, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { NAV_GROUPS, getNavLabel } from '@/config/navigation'
import { useI18n } from '@/lib/use-i18n'
import { cn } from '@/lib/utils'

function isTextInput(target: EventTarget | null) {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
}

export function GlobalSearch() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const entries = useMemo(() => {
    const seen = new Set<string>()
    return NAV_GROUPS.flatMap(group => group.items.map(item => ({
      path: item.path,
      label: getNavLabel(item, t),
      description: item.description || '',
      section: group.label,
      icon: item.icon,
    }))).filter(entry => {
      if (seen.has(entry.path)) return false
      seen.add(entry.path)
      return true
    })
  }, [t])

  const results = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    if (!term) return entries.slice(0, 8)
    return entries.filter(entry => (
      `${entry.label} ${entry.description} ${entry.section}`.toLocaleLowerCase().includes(term)
    )).slice(0, 10)
  }, [entries, query])

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault()
        if (open) {
          setOpen(false)
        } else {
          setQuery('')
          setActiveIndex(0)
          setOpen(true)
        }
        return
      }
      if (event.key === '/' && !isTextInput(event.target)) {
        event.preventDefault()
        setQuery('')
        setActiveIndex(0)
        setOpen(true)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [open])

  const select = (path: string) => {
    setOpen(false)
    navigate(path)
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={nextOpen => {
        if (nextOpen) {
          setQuery('')
          setActiveIndex(0)
        }
        setOpen(nextOpen)
      }}
    >
      <Dialog.Trigger asChild>
        <button type="button" className="global-search-trigger" aria-label="全局搜索">
          <Search className="h-4 w-4" aria-hidden="true" />
          <span className="global-search-placeholder">搜索账号、任务或设置</span>
          <kbd>Ctrl K</kbd>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="command-overlay" />
        <Dialog.Content
          className="command-dialog"
          aria-describedby={undefined}
          onOpenAutoFocus={event => {
            event.preventDefault()
            inputRef.current?.focus()
          }}
        >
          <Dialog.Title className="sr-only">全局搜索</Dialog.Title>
          <div className="command-input-row">
            <Search className="h-4 w-4" aria-hidden="true" />
            <input
              ref={inputRef}
              value={query}
              onChange={event => {
                setQuery(event.target.value)
                setActiveIndex(0)
              }}
              onKeyDown={event => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  setActiveIndex(current => Math.min(current + 1, results.length - 1))
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  setActiveIndex(current => Math.max(current - 1, 0))
                } else if (event.key === 'Enter' && results[activeIndex]) {
                  event.preventDefault()
                  select(results[activeIndex].path)
                }
              }}
              placeholder="输入页面、资源或任务名称"
              aria-label="搜索导航"
            />
            <Dialog.Close className="command-close" aria-label="关闭搜索">
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          <div className="command-results" role="listbox" aria-label="搜索结果">
            {results.length > 0 ? results.map((entry, index) => {
              const Icon = entry.icon
              return (
                <button
                  key={entry.path}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  className={cn('command-result', index === activeIndex && 'command-result-active')}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => select(entry.path)}
                >
                  <span className="command-result-icon"><Icon className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-sm font-medium text-[var(--text-heading)]">{entry.label}</span>
                    <span className="block truncate text-xs text-[var(--text-muted)]">{entry.section} · {entry.description}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 text-[var(--text-muted)]" />
                </button>
              )
            }) : (
              <div className="command-empty">没有匹配的页面</div>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
