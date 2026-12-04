/**
 * WebDAV 同步 › 同步范围：选择哪些分区参与同步，并设置设备备注。
 * 主同步页只保留状态、范围入口、立即同步与冲突处理。
 */

import { useCallback, useState } from 'react'

import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { SettingsField } from '../../components/SettingsField'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import {
  readDeviceName,
  readSyncScopes,
  saveDeviceName,
  saveSyncScopes,
} from '../../features/webdav/config'
import {
  SYNC_SCOPES,
  SYNC_SCOPE_HINTS,
  SYNC_SCOPE_LABELS,
  type SyncScope,
} from '../../features/webdav/scopes'

export function WebDavScopeScreen({ onBack }: { onBack: () => void }) {
  const [scopes, setScopes] = useState<SyncScope[]>(readSyncScopes)
  const [deviceName, setDeviceName] = useState(() => readDeviceName() ?? '')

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

  return (
    <SettingsShell title="同步范围" onBack={onBack}>
      <SettingsSection variant="plain" title="同步分区">
        <Card>
          {SYNC_SCOPES.map((scope) => (
            <ListRow
              key={scope}
              title={SYNC_SCOPE_LABELS[scope]}
              description={scope === 'favorites' || scope === 'laterItems' ? SYNC_SCOPE_HINTS[scope] : undefined}
              trailing={(
                <ToggleSwitch
                  checked={scopes.includes(scope)}
                  label={SYNC_SCOPE_LABELS[scope]}
                  onChange={() => toggleScope(scope)}
                />
              )}
            />
          ))}
        </Card>
        <SettingsHint>
          只同步勾选的分区；未勾选的分区不会被云端覆盖，也不会被本机上传。至少保留一项。
        </SettingsHint>
      </SettingsSection>

      <SettingsSection variant="plain" title="设备">
        <Card>
          <div className="px-4 py-3">
            <SettingsField
              label="设备备注（可选）"
              value={deviceName}
              placeholder="例如：主力手机"
              onChange={setDeviceName}
              onBlur={() => saveDeviceName(deviceName)}
            />
          </div>
        </Card>
      </SettingsSection>
    </SettingsShell>
  )
}
