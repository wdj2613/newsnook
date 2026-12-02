/**
 * WebDAV 同步设置页。
 *
 * 取代原「账户与同步」登录页：不再有账号注册/OAuth/设备列表，
 * 只有 WebDAV 三项凭据（服务器地址、用户名、应用密码）与「立即同步」。
 * 坚果云默认地址已预填；仅 Android 原生包可用（Web 端隐藏同步入口）。
 */

import { useCallback, useEffect, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  Check,
  CloudOff,
  CloudUpload,
  Eye,
  EyeOff,
  LoaderCircle,
  RefreshCw,
  Wifi,
  Trash2,
} from 'lucide-react'

import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SettingsButton } from '../../components/SettingsButton'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import { testConnection } from '../../features/webdav/client'
import {
  DEFAULT_WEBDAV_URL,
  clearCredentials,
  readCredentials,
  readDeviceName,
  readSyncScopes,
  saveCredentials,
  saveDeviceName,
  saveSyncScopes,
} from '../../features/webdav/config'
import {
  SYNC_SCOPES,
  SYNC_SCOPE_HINTS,
  SYNC_SCOPE_LABELS,
  describeSyncScopes,
  type SyncScope,
} from '../../features/webdav/scopes'
import { useWebDavSync } from '../../features/webdav/useWebDavSync'
import { relativeTime } from '../../lib/relativeTime'

function Field({
  label,
  type = 'text',
  value,
  placeholder,
  onChange,
  onBlur,
  suffix,
}: {
  label: string
  type?: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
  onBlur?: () => void
  suffix?: ReactNode
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-mono text-label tracking-[0.12em] text-paper-faint">
        {label}
      </span>
      <span className="flex min-h-11 items-center rounded-xl border border-haze bg-ink px-3.5 focus-within:border-cinnabar/55">
        <input
          type={type}
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
          onBlur={onBlur}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-ui text-paper outline-none placeholder:text-paper-faint/65"
        />
        {suffix}
      </span>
    </label>
  )
}

export function WebDavSyncScreen({ onBack }: { onBack: () => void }) {
  const { supported, configured, state, refreshConfigured, sync, resolveConflict } = useWebDavSync()
  const [url, setUrl] = useState(DEFAULT_WEBDAV_URL)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [formMessage, setFormMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [scopes, setScopes] = useState<SyncScope[]>(readSyncScopes)
  const [deviceName, setDeviceName] = useState('')

  useEffect(() => {
    void readCredentials().then((creds) => {
      if (creds?.url) setUrl(creds.url)
      if (creds?.username) setUsername(creds.username)
      if (creds?.password) setPassword(creds.password)
    })
    setDeviceName(readDeviceName() ?? '')
  }, [])

  const toggleScope = useCallback((scope: SyncScope) => {
    setScopes((current) => {
      const next = current.includes(scope)
        ? current.filter((item) => item !== scope)
        : SYNC_SCOPES.filter((item) => item === scope || current.includes(item))
      // 至少保留一项，否则同步没有意义且会与 normalize 的默认值打架
      if (!next.length) return current
      saveSyncScopes(next)
      return next
    })
  }, [])

  const handleSave = useCallback(async () => {
    setBusy(true)
    setFormMessage('')
    try {
      await saveCredentials({ url, username, password })
      await refreshConfigured()
      setFormMessage('凭据已保存到本机安全存储')
    } catch {
      setFormMessage('保存失败：当前设备不支持安全存储')
    } finally {
      setBusy(false)
    }
  }, [url, username, password, refreshConfigured])

  const handleTest = useCallback(async () => {
    setBusy(true)
    setFormMessage('正在连接…')
    try {
      const result = await testConnection({ url, username, password })
      setFormMessage(result.message)
    } catch (error) {
      setFormMessage(error instanceof Error ? error.message : '连接失败')
    } finally {
      setBusy(false)
    }
  }, [url, username, password])

  const handleClear = useCallback(async () => {
    await clearCredentials()
    setUrl(DEFAULT_WEBDAV_URL)
    setUsername('')
    setPassword('')
    await refreshConfigured()
    setConfirmClear(false)
    setFormMessage('已清除本机 WebDAV 凭据')
  }, [refreshConfigured])

  const statusIcon =
    state.phase === 'syncing' ? <LoaderCircle size={14} className="animate-spin" /> :
    state.phase === 'error' ? <CloudOff size={14} /> :
    state.phase === 'conflict' ? <RefreshCw size={14} /> :
    state.phase === 'done' ? <Check size={14} /> : <CloudUpload size={14} />

  return (
    <SettingsShell
      title="WebDAV 同步"
      onBack={onBack}
    >
      <SettingsSection title="服务器配置">
        <div className="page-x space-y-3.5 py-4">
          <p className="text-meta leading-relaxed text-paper-muted">
            用你自己的 WebDAV 网盘在多设备间同步订阅源与设置，本机数据仍是运行时真相。
          </p>
          <Field label="服务器地址" value={url} placeholder={DEFAULT_WEBDAV_URL} onChange={setUrl} />
          <Field label="用户名" value={username} placeholder="注册邮箱" onChange={setUsername} />
          <Field
            label="应用密码"
            type={showPassword ? 'text' : 'password'}
            value={password}
            placeholder="不是登录密码"
            onChange={setPassword}
            suffix={
              <SettingsButton
                variant="quiet"
                size="sm"
                iconOnly
                icon={showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                onClick={() => setShowPassword((v) => !v)}
                className="ml-2"
              />
            }
          />
          <div className="space-y-2.5">
            <SettingsButton block disabled={busy} icon={<Check size={15} />} onClick={() => void handleSave()}>
              保存凭据
            </SettingsButton>
            <SettingsButton block disabled={busy} icon={<Wifi size={15} />} onClick={() => void handleTest()}>
              测试连接
            </SettingsButton>
            {configured && (
              <SettingsButton block variant="danger" icon={<Trash2 size={15} />} onClick={() => setConfirmClear(true)}>
                清除凭据
              </SettingsButton>
            )}
          </div>
          {formMessage && <p className="text-meta leading-relaxed text-paper-muted">{formMessage}</p>}
        </div>
        <SettingsHint>
          坚果云：服务器填 <span className="font-body">https://dav.jianguoyun.com/dav/newsnook/</span>（根目录不允许直接放文件，会自动创建子目录），用户名填注册邮箱，密码需在坚果云网页端「账户信息 → 安全选项 → 添加应用」生成的应用密码（不是登录密码）。凭据只存在本机安全存储，不会上传。
        </SettingsHint>
      </SettingsSection>

      <SettingsSection title="同步范围">
        <div className="page-x space-y-3 py-4">
          <ul className="divide-y divide-haze/40">
            {SYNC_SCOPES.map((scope) => (
              <li key={scope} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-ui text-paper">{SYNC_SCOPE_LABELS[scope]}</p>
                  <p className="mt-0.5 text-meta leading-relaxed text-paper-faint">
                    {SYNC_SCOPE_HINTS[scope]}
                  </p>
                </div>
                <ToggleSwitch
                  checked={scopes.includes(scope)}
                  label={SYNC_SCOPE_LABELS[scope]}
                  onChange={() => toggleScope(scope)}
                />
              </li>
            ))}
          </ul>
          <Field
            label="设备备注（可选）"
            value={deviceName}
            placeholder="例如：主力手机"
            onChange={setDeviceName}
            onBlur={() => saveDeviceName(deviceName)}
          />
          <p className="text-meta leading-relaxed text-paper-faint">
            只同步勾选的分类；未勾选的分区不会被云端覆盖，也不会被本机上传。更改范围后下次同步生效。
          </p>
        </div>
        <SettingsHint>
          默认同步「订阅与分组 / 应用设置 / 场景预设 / 收藏」。收藏只上传条目元数据，正文仍由各设备自行缓存；稍后读、已读与阅读位置属于阅读痕迹，默认留在本机，需要跨设备续读时再打开。
        </SettingsHint>
      </SettingsSection>

      <SettingsSection title="同步">
        <div className="page-x space-y-3 py-4">
          <SettingsButton
            block
            variant="primary"
            disabled={!configured || state.phase === 'syncing' || !supported}
            icon={statusIcon}
            onClick={() => void sync()}
          >
            {state.phase === 'syncing' ? '同步中…' : '立即同步'}
          </SettingsButton>
          {state.message && (
            <p className={`text-meta leading-relaxed ${state.phase === 'error' ? 'text-cinnabar' : 'text-paper-muted'}`}>
              {state.message}
            </p>
          )}
          {state.lastSyncedAt != null && (
            <p className="text-meta text-paper-faint">
              上次同步：{relativeTime(state.lastSyncedAt)}
            </p>
          )}
          {!supported && (
            <p className="text-meta leading-relaxed text-paper-faint">
              同步功能仅在 Android 客户端可用。
            </p>
          )}
        </div>
      </SettingsSection>

      {state.conflict && (
        <SettingsSection title="发现冲突">
          <div className="page-x space-y-3 py-4">
            <p className="text-meta leading-relaxed text-paper-muted">
              本地与云端都有改动，请保留其中一份。选择只影响「{describeSyncScopes(state.conflict.scopes)}」；覆盖前建议先导出本地备份留底。
            </p>
            <div className="rounded-xl border border-haze bg-ink px-3.5 py-3 text-meta leading-relaxed text-paper-muted">
              <p className="mb-1 font-medium text-paper">云端数据</p>
              <p>标题/分组 {state.conflict.remoteSummary.presetCount} · 信源 {state.conflict.remoteSummary.enabledSourceCount} · 收藏 {state.conflict.remoteSummary.favoriteCount} · 稍后读 {state.conflict.remoteSummary.laterCount} · 已读 {state.conflict.remoteSummary.readCount}</p>
            </div>
            <div className="rounded-xl border border-haze bg-ink px-3.5 py-3 text-meta leading-relaxed text-paper-muted">
              <p className="mb-1 font-medium text-paper">本地数据</p>
              <p>标题/分组 {state.conflict.localSummary.presetCount} · 信源 {state.conflict.localSummary.enabledSourceCount} · 收藏 {state.conflict.localSummary.favoriteCount} · 稍后读 {state.conflict.localSummary.laterCount} · 已读 {state.conflict.localSummary.readCount}</p>
            </div>
            <div className="settings-btn-row">
              <SettingsButton
                variant="primary"
                disabled={state.phase === 'syncing'}
                onClick={() => void resolveConflict('local')}
              >
                用本地覆盖云端
              </SettingsButton>
              <SettingsButton
                disabled={state.phase === 'syncing'}
                onClick={() => void resolveConflict('remote')}
              >
                用云端覆盖本地
              </SettingsButton>
            </div>
          </div>
        </SettingsSection>
      )}

      <ConfirmDialog
        open={confirmClear}
        title="清除 WebDAV 凭据？"
        message="清除后需要重新填写才能同步；云端文件不会被删除。"
        confirmLabel="清除"
        cancelLabel="取消"
        onConfirm={() => void handleClear()}
        onCancel={() => setConfirmClear(false)}
      />
    </SettingsShell>
  )
}
