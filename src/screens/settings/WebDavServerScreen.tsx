import { useCallback, useEffect, useState } from 'react'
import { Check, Eye, EyeOff, Trash2, Wifi } from 'lucide-react'

import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SettingsField, SettingsFieldStack } from '../../components/SettingsField'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { testConnection } from '../../features/webdav/client'
import {
  DEFAULT_WEBDAV_URL,
  clearCredentials,
  readCredentials,
  saveCredentials,
} from '../../features/webdav/config'

/** 数据与同步 › WebDAV 服务器：地址、用户名与应用密码只存本机安全存储。 */
export function WebDavServerScreen({ onBack }: { onBack: () => void }) {
  const [url, setUrl] = useState(DEFAULT_WEBDAV_URL)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [configured, setConfigured] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  useEffect(() => {
    void readCredentials().then((credentials) => {
      if (!credentials) return
      if (credentials.url) setUrl(credentials.url)
      if (credentials.username) setUsername(credentials.username)
      if (credentials.password) setPassword(credentials.password)
      setConfigured(true)
    })
  }, [])

  const handleSave = useCallback(async () => {
    setBusy(true)
    setMessage('')
    try {
      await saveCredentials({ url, username, password })
      setConfigured(true)
      setMessage('凭据已保存到本机安全存储')
    } catch {
      setMessage('保存失败：当前设备不支持安全存储')
    } finally {
      setBusy(false)
    }
  }, [url, username, password])

  const handleTest = useCallback(async () => {
    setBusy(true)
    setMessage('正在连接…')
    try {
      const result = await testConnection({ url, username, password })
      setMessage(result.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '连接失败')
    } finally {
      setBusy(false)
    }
  }, [url, username, password])

  const handleClear = useCallback(async () => {
    await clearCredentials()
    setUrl(DEFAULT_WEBDAV_URL)
    setUsername('')
    setPassword('')
    setConfigured(false)
    setConfirmClear(false)
    setMessage('已清除本机 WebDAV 凭据')
  }, [])

  return (
    <SettingsShell title="WebDAV 服务器" onBack={onBack}>
      <SettingsSection variant="plain" title="服务器配置">
        <Card>
          <SettingsFieldStack>
            <SettingsField label="服务器地址" value={url} placeholder={DEFAULT_WEBDAV_URL} onChange={setUrl} />
            <SettingsField label="用户名" value={username} placeholder="注册邮箱" onChange={setUsername} />
            <SettingsField
              label="应用密码"
              type={showPassword ? 'text' : 'password'}
              value={password}
              placeholder="不是登录密码"
              onChange={setPassword}
              suffix={(
                <Button
                  variant="icon"
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  onClick={() => setShowPassword((value) => !value)}
                >
                  {showPassword
                    ? <EyeOff size={20} strokeWidth={1.7} aria-hidden />
                    : <Eye size={20} strokeWidth={1.7} aria-hidden />}
                </Button>
              )}
            />
            <Button block disabled={busy} icon={<Check size={18} strokeWidth={1.8} />} onClick={() => void handleSave()}>
              保存凭据
            </Button>
            <Button block disabled={busy} icon={<Wifi size={18} strokeWidth={1.8} />} onClick={() => void handleTest()}>
              测试连接
            </Button>
            {configured ? (
              <Button block variant="danger" icon={<Trash2 size={18} strokeWidth={1.7} />} onClick={() => setConfirmClear(true)}>
                清除凭据
              </Button>
            ) : null}
            {message ? <p className="text-ui leading-relaxed text-secondary">{message}</p> : null}
          </SettingsFieldStack>
        </Card>
      </SettingsSection>

      <SettingsHint>
        坚果云：服务器填 https://dav.jianguoyun.com/dav/newsnook/ ，用户名填注册邮箱，
        密码需在坚果云网页端「账户信息 → 安全选项 → 添加应用」生成的应用密码（不是登录密码）。
        凭据只存在本机安全存储，不会上传。
      </SettingsHint>

      <ConfirmDialog
        open={confirmClear}
        title="清除 WebDAV 凭据？"
        message="清除后需要重新填写才能同步；云端文件不会被删除。"
        confirmLabel="清除"
        danger
        onConfirm={() => void handleClear()}
        onCancel={() => setConfirmClear(false)}
      />
    </SettingsShell>
  )
}
