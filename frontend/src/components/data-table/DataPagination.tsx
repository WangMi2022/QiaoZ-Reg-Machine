import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

const DEFAULT_PAGE_SIZE_OPTIONS = [20, 50, 100]

type DataPaginationProps = {
  page: number
  pageSize: number
  totalPages: number
  totalItems: number
  rangeStart: number
  rangeEnd: number
  onPageChange: (nextPage: number) => void
  onPageSizeChange: (nextPageSize: number) => void
  pageSizeOptions?: number[]
  className?: string
  itemLabel?: string
  pageSizeSelectId?: string
}

export function DataPagination({
  page,
  pageSize,
  totalPages,
  totalItems,
  rangeStart,
  rangeEnd,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  className = '',
  itemLabel = '条',
  pageSizeSelectId = 'data-pagination-page-size',
}: DataPaginationProps) {
  return (
    <div className={`flex flex-col gap-2 border-t border-[var(--border)] px-3 py-2.5 text-xs text-[var(--text-muted)] md:flex-row md:items-center md:justify-between ${className}`}>
      <div>
        第 {page} / {totalPages} 页，显示 {rangeStart}-{rangeEnd} {itemLabel}，共 {totalItems} {itemLabel}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2" htmlFor={pageSizeSelectId}>
          <span>每页</span>
          <select
            id={pageSizeSelectId}
            value={pageSize}
            onChange={event => onPageSizeChange(Number(event.target.value))}
            className="control-surface control-surface-compact w-auto appearance-none pr-8"
          >
            {pageSizeOptions.map(size => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
        >
          <ChevronLeft className="mr-1 h-4 w-4" />
          上一页
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
        >
          下一页
          <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  )
}
