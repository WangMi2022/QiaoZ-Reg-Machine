import { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { createAccount } from '../api'

export function AddAccountModal({ platform, onClose, onDone }: { platform: string; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ email: '', password: '', lifecycle_status: 'registered', primary_token: '', cashier_url: '' })
  const [saving, setSaving] = useState(false)
  const set = (key: keyof typeof form, value: string) => setForm(current => ({ ...current, [key]: value }))

  const save = async () => {
    setSaving(true)
    try {
      await createAccount(platform, form)
      onDone()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog-panel dialog-panel-sm" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-4">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">手动新增账号</h2>
          <button onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]" aria-label="关闭新增账号弹窗">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3 px-6 py-4">
          {([
            ['email', '邮箱', 'email'],
            ['password', '密码', 'text'],
            ['primary_token', '主凭证', 'text'],
            ['cashier_url', '试用链接', 'url'],
          ] as const).map(([key, label, type]) => (
            <div key={key}>
              <label className="mb-1 block text-xs text-[var(--text-muted)]">{label}</label>
              <input
                type={type}
                value={form[key]}
                onChange={event => set(key, event.target.value)}
                className="control-surface"
              />
            </div>
          ))}
          <div>
            <label className="mb-1 block text-xs text-[var(--text-muted)]">生命周期状态</label>
            <select
              value={form.lifecycle_status}
              onChange={event => set('lifecycle_status', event.target.value)}
              className="control-surface appearance-none"
            >
              <option value="registered">已注册</option>
              <option value="trial">试用中</option>
              <option value="subscribed">已订阅</option>
            </select>
          </div>
        </div>
        <div className="flex gap-3 border-t border-[var(--border)] px-6 py-4">
          <Button onClick={save} disabled={saving} className="flex-1">{saving ? '保存中...' : '保存'}</Button>
          <Button variant="outline" onClick={onClose} className="flex-1">取消</Button>
        </div>
      </div>
    </div>
  )
}
