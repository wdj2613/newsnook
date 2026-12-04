import { Capacitor } from '@capacitor/core'
import { useMemo, useState } from 'react'
import { CheckCircle2, ChevronRight, LoaderCircle, XCircle } from 'lucide-react'

import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { OptionPickerDialog, type OptionPickerItem } from '../../components/ConfirmDialog'
import { ListRow } from '../../components/ListRow'
import { SettingsField } from '../../components/SettingsField'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import { proxyModeLabel, proxyProtocolLabel } from '../../features/proxy/config'
import { currentProxyRuntime } from '../../features/proxy/runtime'
import { parseProxyAddress } from '../../features/proxy/service'
import { testProxyConnection } from '../../features/proxy/testConnection'
import { browserTunnelUnsupportedReason } from '../../features/proxy/transport'
import type { ProxyMode, ProxyPrefs, ProxyTestResult } from '../../features/proxy/types'

interface Props {
  prefs: ProxyPrefs
  wifiOnlyAutoLoadMedia: boolean
  onChange: (prefs: ProxyPrefs) => void
  onWifiOnlyAutoLoadMediaChange: (enabled: boolean) => void
  onOpenDomains: () => void
  onBack: () => void
}

const MODES: { id: ProxyMode; label: string; caption: string }[] = [
  { id: 'auto', label: '智能分流', caption: '国际源代理，国内直连' },
  { id: 'always', label: '全局代理', caption: '信源与正文均经代理' },
  { id: 'off', label: '直连关闭', caption: '适合系统 VPN' },
]

export function ProxyScreen({
  prefs,
  wifiOnlyAutoLoadMedia,
  onChange,
  onWifiOnlyAutoLoadMediaChange,
  onOpenDomains,
  onBack,
}: Props) {
  const [testing, setTesting] = useState(false)
  const [testResults, setTestResults] = useState<ProxyTestResult[] | null>(null)
  const [modePickerOpen, setModePickerOpen] = useState(false)

  const parsedAddress = useMemo(() => parseProxyAddress(prefs.proxyUrl), [prefs.proxyUrl])
  const runtime = useMemo(() => currentProxyRuntime(), [])
  const tunnelUnsupportedHint = useMemo(
    () => browserTunnelUnsupportedReason(prefs, runtime),
    [prefs, runtime],
  )

  const modeLabel = proxyModeLabel(prefs.mode)
  const addressValue = !prefs.proxyUrl.trim()
    ? '未填写'
    : parsedAddress.isValid
      ? proxyProtocolLabel(parsedAddress.protocol)
      : '地址格式需检查'

  const modeOptions: OptionPickerItem<ProxyMode>[] = MODES.map((mode) => ({
    id: mode.id,
    label: mode.label,
    description: mode.caption,
  }))

  const runTest = async () => {
    setTesting(true)
    setTestResults(null)
    try {
      setTestResults(await testProxyConnection(prefs))
    } finally {
      setTesting(false)
    }
  }

  return (
    <SettingsShell title="网络与代理" onBack={onBack}>
      {Capacitor.isNativePlatform() ? (
        <SettingsSection variant="plain" title="流量">
          <Card>
            <ListRow
              title="仅 Wi-Fi 自动加载图片和视频"
              description="移动网络下显示占位，点一下再加载"
              trailing={(
                <ToggleSwitch
                  checked={wifiOnlyAutoLoadMedia}
                  label="仅 Wi-Fi 自动加载图片和视频"
                  onChange={() => onWifiOnlyAutoLoadMediaChange(!wifiOnlyAutoLoadMedia)}
                />
              )}
            />
          </Card>
        </SettingsSection>
      ) : null}

      <SettingsSection variant="plain" title="代理">
        <Card>
          <ListRow
            title="工作模式"
            value={modeLabel}
            onClick={() => setModePickerOpen(true)}
            ariaLabel={`工作模式：${modeLabel}`}
          />
          <ListRow title="代理地址" value={addressValue} />
          {prefs.mode === 'auto' ? (
            <ListRow
              title="自定义域名规则"
              value={prefs.customBypassDomains.length + prefs.customProxyDomains.length > 0
                ? `${prefs.customBypassDomains.length} 直连 · ${prefs.customProxyDomains.length} 代理`
                : '未设置'}
              trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
              onClick={onOpenDomains}
            />
          ) : null}
        </Card>
      </SettingsSection>

      {prefs.mode !== 'off' ? (
        <SettingsSection variant="plain" title="代理地址">
          <Card>
            <div className="space-y-3 px-4 py-3">
              <SettingsField
                label="Proxy URL"
                value={prefs.proxyUrl}
                placeholder="http://127.0.0.1:7890"
                onChange={(url) => {
                  onChange({ ...prefs, proxyUrl: url })
                  setTestResults(null)
                }}
              />
              {tunnelUnsupportedHint ? (
                <p className="text-ui leading-relaxed text-danger">{tunnelUnsupportedHint}</p>
              ) : null}
              <Button
                block
                disabled={testing || !prefs.proxyUrl.trim()}
                icon={testing ? <LoaderCircle size={18} className="animate-spin" /> : undefined}
                onClick={() => void runTest()}
              >
                {testing ? '测试中…' : '测试连通性'}
              </Button>
            </div>
          </Card>
        </SettingsSection>
      ) : null}

      {testResults ? (
        <SettingsSection variant="plain" title="测试结果">
          <Card>
            <ul>
              {testResults.map((res) => (
                <li
                  key={`${res.target}-${res.label}`}
                  className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2 text-ui"
                >
                  <span className="min-w-0 truncate text-secondary">{res.label}</span>
                  {res.success ? (
                    <span className="flex shrink-0 items-center gap-1.5 text-primary">
                      <CheckCircle2 size={16} strokeWidth={1.7} aria-hidden />
                      {res.latencyMs}ms
                    </span>
                  ) : (
                    <span className="flex max-w-[46%] shrink-0 items-center gap-1.5 truncate text-danger">
                      <XCircle size={16} strokeWidth={1.7} className="shrink-0" aria-hidden />
                      <span className="truncate">{res.errorMessage || '超时'}</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </SettingsSection>
      ) : null}

      <SettingsHint>
        智能分流只代理国际源；自定义规则可以强制某些域名直连或走代理。
        代理地址留空时无法启用代理，改用系统 VPN 时可关闭应用内代理。
      </SettingsHint>

      <OptionPickerDialog
        open={modePickerOpen}
        title="工作模式"
        value={prefs.mode}
        options={modeOptions}
        onCancel={() => setModePickerOpen(false)}
        onChange={(mode) => {
          onChange({ ...prefs, mode })
          setTestResults(null)
          setModePickerOpen(false)
        }}
      />
    </SettingsShell>
  )
}
