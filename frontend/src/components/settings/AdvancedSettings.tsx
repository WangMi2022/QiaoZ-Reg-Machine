import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { KpiCard, MetricGrid, PageToolbar, SectionCard } from '@/components/layout/PageBlocks'
import { useI18n } from '@/lib/use-i18n'
import { RefreshCw, CheckCircle, XCircle, Sliders, Orbit } from 'lucide-react'
import { getPlatforms, type PlatformDefinition } from '@/lib/app-data'
import type { ChoiceOption } from '@/lib/config-options'
import { Save } from 'lucide-react'
import { fetchSolverStatus, resetPlatformCapabilities, restartSolver, savePlatformCapabilities } from '@/features/settings'

type PlatformCapabilityKey = 'supported_executors' | 'supported_identity_modes' | 'supported_oauth_providers'
type PlatformCapabilityDraft = Record<PlatformCapabilityKey, string[]>

function SolverPanel() {
  const { t } = useI18n()
  const [solverRunning, setSolverRunning] = useState<boolean | null>(null)

  const checkSolver = async () => {
    try {
      const d = await fetchSolverStatus()
      setSolverRunning(Boolean(d.running))
    } catch {
      setSolverRunning(false)
    }
  }

  const handleRestartSolver = async () => {
    await restartSolver()
    setSolverRunning(null)
    setTimeout(checkSolver, 4000)
  }

  useEffect(() => {
    let active = true
    fetchSolverStatus()
      .then(data => {
        if (active) setSolverRunning(Boolean(data.running))
      })
      .catch(() => {
        if (active) setSolverRunning(false)
      })
    return () => { active = false }
  }, [])

  const solverLabel = solverRunning === null ? t('advanced.solver.statusChecking') : solverRunning ? t('advanced.solver.running') : t('advanced.solver.stopped')

  return (
    <SectionCard
      title={t('advanced.solver.title')}
      description={t('advanced.solver.desc')}
      actions={
        <Button variant="outline" size="sm" onClick={handleRestartSolver}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          {t('advanced.solver.restart')}
        </Button>
      }
    >
      <div className="mt-4 flex items-center gap-4">
        <div className="flex items-center gap-2">
          {solverRunning === null ? (
            <RefreshCw className="h-4 w-4 animate-spin text-[var(--text-muted)]" />
          ) : solverRunning ? (
            <CheckCircle className="h-4 w-4 text-emerald-400" />
          ) : (
            <XCircle className="h-4 w-4 text-red-400" />
          )}
          <span
            className={cn(
              'text-sm font-medium',
              solverRunning ? 'text-emerald-400' : 'text-[var(--text-secondary)]'
            )}
          >
            {solverLabel}
          </span>
        </div>
      </div>
    </SectionCard>
  )
}

function PlatformCapsPanel() {
  const { t } = useI18n()
  const [platforms, setPlatforms] = useState<PlatformDefinition[]>([])
  const [drafts, setDrafts] = useState<Record<string, PlatformCapabilityDraft>>({})
  const [saving, setSaving] = useState<Record<string, boolean>>({})
  const [saved, setSaved] = useState<Record<string, boolean>>({})

  useEffect(() => {
    getPlatforms().then((list) => {
      setPlatforms(list)
      const init: Record<string, PlatformCapabilityDraft> = {}
      list.forEach((p) => {
        init[p.name] = {
          supported_executors: [...p.supported_executors],
          supported_identity_modes: [...p.supported_identity_modes],
          supported_oauth_providers: [...p.supported_oauth_providers],
        }
      })
      setDrafts(init)
    })
  }, [])

  const toggle = (name: string, field: PlatformCapabilityKey, value: string) => {
    setDrafts((d) => {
      const arr: string[] = [...(d[name]?.[field] || [])]
      const idx = arr.indexOf(value)
      if (idx >= 0) arr.splice(idx, 1)
      else arr.push(value)
      return { ...d, [name]: { ...d[name], [field]: arr } }
    })
  }

  const save = async (name: string) => {
    setSaving((s) => ({ ...s, [name]: true }))
    try {
      await savePlatformCapabilities(name, drafts[name])
      setSaved((s) => ({ ...s, [name]: true }))
      setTimeout(() => setSaved((s) => ({ ...s, [name]: false })), 2000)
    } finally {
      setSaving((s) => ({ ...s, [name]: false }))
    }
  }

  const reset = async (name: string) => {
    await resetPlatformCapabilities(name)
    const list = await getPlatforms({ force: true })
    const p = list.find((item) => item.name === name)
    if (p)
      setDrafts((d) => ({
        ...d,
        [name]: {
          supported_executors: [...p.supported_executors],
          supported_identity_modes: [...p.supported_identity_modes],
          supported_oauth_providers: [...p.supported_oauth_providers],
        },
      }))
  }

  return (
    <SectionCard
      title={t('advanced.capabilities.title')}
      description={t('advanced.capabilities.desc')}
    >
      <div className="space-y-4">
        {platforms.map((p) => {
          const draft = drafts[p.name]
          const executors = draft?.supported_executors || []
          const modes = draft?.supported_identity_modes || []
          const oauths = draft?.supported_oauth_providers || []
          const executorOptions: ChoiceOption[] = p.supported_executor_options || []
          const identityOptions: ChoiceOption[] = p.supported_identity_mode_options || []
          const oauthOptions: ChoiceOption[] = p.supported_oauth_provider_options || []
          return (
            <div
              key={p.name}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-5"
            >
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {p.display_name}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {p.name} v{p.version}
                  </p>
                </div>
                <button onClick={() => reset(p.name)} className="table-action-btn">
                  {t('advanced.capabilities.reset')}
                </button>
              </div>
              <div className="space-y-3">
                <div>
                  <p className="mb-2 text-xs text-[var(--text-muted)]">{t('advanced.capabilities.executors')}</p>
                  <div className="flex flex-wrap gap-4">
                    {executorOptions.map((option) => (
                      <label
                        key={option.value}
                        className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)]"
                      >
                        <input
                          type="checkbox"
                          checked={executors.includes(option.value)}
                          onChange={() => toggle(p.name, 'supported_executors', option.value)}
                          className="checkbox-accent"
                        />
                        {option.label}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs text-[var(--text-muted)]">{t('advanced.capabilities.identities')}</p>
                  <div className="flex gap-4">
                    {identityOptions.map((option) => (
                      <label
                        key={option.value}
                        className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)]"
                      >
                        <input
                          type="checkbox"
                          checked={modes.includes(option.value)}
                          onChange={() => toggle(p.name, 'supported_identity_modes', option.value)}
                          className="checkbox-accent"
                        />
                        {option.label}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-xs text-[var(--text-muted)]">{t('advanced.capabilities.oauth')}</p>
                  <div className="flex flex-wrap gap-4">
                    {oauthOptions.map((option) => (
                      <label
                        key={option.value}
                        className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)]"
                      >
                        <input
                          type="checkbox"
                          checked={oauths.includes(option.value)}
                          onChange={() =>
                            toggle(p.name, 'supported_oauth_providers', option.value)
                          }
                          className="checkbox-accent"
                        />
                        {option.label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-4">
                <Button size="sm" onClick={() => save(p.name)} disabled={saving[p.name]}>
                  <Save className="mr-1 h-3.5 w-3.5" />
                  {saved[p.name] ? `${t('common.saved')} ✓` : saving[p.name] ? t('common.saving') : t('common.save')}
                </Button>
              </div>
            </div>
          )
        })}
      </div>
    </SectionCard>
  )
}

export default function AdvancedSettings() {
  return (
    <div className="space-y-4">
      <PageToolbar
        title="高级运行配置"
        description="管理求解器运行状态和各平台暴露给注册任务的能力矩阵。"
      />
      <MetricGrid>
        <KpiCard label="配置模块" value="2" icon={Sliders} />
        <KpiCard label="能力矩阵" value="平台级" icon={Orbit} />
      </MetricGrid>
      <SolverPanel />
      <PlatformCapsPanel />
    </div>
  )
}
