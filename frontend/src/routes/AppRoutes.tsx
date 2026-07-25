import { lazy, Suspense, type ReactNode } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { PageScaffold } from '@/components/layout/PageScaffold'
import type { ThemeMode } from '@/hooks/use-theme-mode'

const Accounts = lazy(() => import('@/pages/Accounts'))
const CtfGptPlus = lazy(() => import('@/pages/CtfGptPlus'))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const EmailFission = lazy(() => import('@/pages/EmailFission'))
const EmailGroups = lazy(() => import('@/pages/EmailGroups'))
const GoPayGptPlus = lazy(() => import('@/pages/GoPayGptPlus'))
const MailboxLiveness = lazy(() => import('@/pages/MailboxLiveness'))
const PlusManager = lazy(() => import('@/pages/PlusManager'))
const Proxies = lazy(() => import('@/pages/Proxies'))
const Register = lazy(() => import('@/pages/Register'))
const SettingsPage = lazy(() => import('@/pages/SettingsPage'))
const SmsPoolBlacklist = lazy(() => import('@/pages/SmsPoolBlacklist'))
const TaskHistory = lazy(() => import('@/pages/TaskHistory'))
const WorkspaceIds = lazy(() => import('@/pages/WorkspaceIds'))
const NotFound = lazy(() => import('@/pages/NotFound'))

type AppRoutesProps = {
  theme: ThemeMode
  setTheme: (theme: string) => void
}

function RouteFallback() {
  return (
    <div className="flex min-h-[320px] items-center justify-center border-y border-[var(--border)] bg-[var(--bg-surface)] text-sm text-[var(--text-muted)]">
      <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent)]" />
      页面加载中...
    </div>
  )
}

function withPageScaffold(element: ReactNode, fixedContent = false) {
  return <PageScaffold fixedContent={fixedContent}>{element}</PageScaffold>
}

export function AppRoutes({ theme, setTheme }: AppRoutesProps) {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={withPageScaffold(<Dashboard />)} />
        <Route path="/accounts" element={withPageScaffold(<Accounts />, true)} />
        <Route path="/accounts/sms-pool" element={withPageScaffold(<SmsPoolBlacklist />)} />
        <Route path="/accounts/:platform" element={withPageScaffold(<Accounts />, true)} />
        <Route path="/register" element={withPageScaffold(<Register />)} />
        <Route path="/ctf-gpt-plus" element={withPageScaffold(<CtfGptPlus />, true)} />
        <Route path="/gopay-gpt-plus" element={withPageScaffold(<GoPayGptPlus />, true)} />
        <Route path="/plus-manager" element={withPageScaffold(<PlusManager />, true)} />
        <Route path="/history" element={withPageScaffold(<TaskHistory />)} />
        <Route path="/proxies" element={withPageScaffold(<Proxies />)} />
        <Route path="/mailbox-liveness" element={withPageScaffold(<MailboxLiveness />)} />
        <Route path="/email-fission" element={withPageScaffold(<EmailFission />)} />
        <Route path="/email-groups" element={withPageScaffold(<EmailGroups />)} />
        <Route path="/workspace-ids" element={withPageScaffold(<WorkspaceIds />)} />
        <Route path="/settings" element={withPageScaffold(<SettingsPage theme={theme} setTheme={setTheme} />)} />
        <Route path="/settings/:tab" element={withPageScaffold(<SettingsPage theme={theme} setTheme={setTheme} />)} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}
