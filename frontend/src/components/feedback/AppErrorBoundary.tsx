import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'

type AppErrorBoundaryProps = {
  children: ReactNode
}

type AppErrorBoundaryState = {
  error: Error | null
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application render failed', error, info)
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--bg-base)] p-6">
        <section className="w-full max-w-lg border border-[var(--border)] bg-[var(--bg-surface)] p-6 text-center">
          <AlertTriangle className="mx-auto h-7 w-7 text-[var(--danger)]" aria-hidden="true" />
          <h1 className="mt-3 text-base font-semibold text-[var(--text-heading)]">页面加载失败</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            当前页面遇到异常。刷新后仍未恢复时，请保留控制台日志用于排查。
          </p>
          <Button className="mt-5" onClick={() => window.location.reload()}>
            <RotateCcw className="mr-2 h-4 w-4" />
            重新加载
          </Button>
        </section>
      </main>
    )
  }
}
