import { ArrowLeft, SearchX } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <section className="flex min-h-[60vh] items-center justify-center px-5 py-10 text-center">
      <div className="max-w-md">
        <SearchX className="mx-auto h-8 w-8 text-[var(--text-muted)]" aria-hidden="true" />
        <h1 className="mt-4 text-lg font-semibold text-[var(--text-heading)]">页面不存在</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">当前地址没有对应的工作区，可能已被移动或删除。</p>
        <Button asChild className="mt-5">
          <Link to="/"><ArrowLeft className="mr-2 h-4 w-4" />返回总览</Link>
        </Button>
      </div>
    </section>
  )
}
