import { useState } from 'react'
import type { FormEvent } from 'react'
import { BrandLogo } from '@/components/layout/BrandLogo'
import { useI18n } from '@/lib/i18n-context'
import { loginWithPassword, persistAuthToken } from '@/features/auth'

type LoginScreenProps = {
  onLogin: (token: string) => void
}

export function LoginScreen({ onLogin }: LoginScreenProps) {
  const { t } = useI18n()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const data = await loginWithPassword(password)
      if (data.ok) {
        persistAuthToken(data.token || '')
        onLogin(data.token || '')
      } else {
        setError(data.error || t('login.passwordError'))
      }
    } catch {
      setError(t('login.requestFailed'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="newapi-auth-bg flex h-screen items-center justify-center bg-[var(--bg-base)] px-4">
      <form onSubmit={submit} className="w-full max-w-[420px] space-y-5 rounded-lg bg-[var(--bg-card)] p-7 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3">
          <BrandLogo />
        </div>
        <div>
          <h1 className="text-xl font-semibold text-[var(--text-heading)]">欢迎回来</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{t('login.prompt')}</p>
        </div>
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={t('login.passwordPlaceholder')}
          autoFocus
          className="control-surface w-full"
        />
        {error && <p className="text-xs text-red-500">{error}</p>}
        <button
          type="submit"
          disabled={loading || !password}
          className="w-full rounded-md bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white shadow-[var(--shadow-primary)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {loading ? t('login.checking') : t('login.submit')}
        </button>
      </form>
    </div>
  )
}
