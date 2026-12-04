import { useEffect, useState } from 'react'
import { ChevronRight, CloudUpload, Database, ServerCog } from 'lucide-react'

import { BackupPanel } from '../../components/BackupPanel'
import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { isWebDavSupported, readCredentials } from '../../features/webdav/config'

interface Props {
  /** 预存 + 正文 + 列表缓存的当前占用摘要 */
  cacheSummary: string
  onOpenWebDavSync: () => void
  onOpenWebDavServer: () => void
  onOpenOfflineCache: () => void
  onBack: () => void
}

/** S-8 数据与同步：WebDAV 同步、服务器凭据、离线缓存与配置备份的入口页。 */
export function DataSyncScreen({
  cacheSummary,
  onOpenWebDavSync,
  onOpenWebDavServer,
  onOpenOfflineCache,
  onBack,
}: Props) {
  const supported = isWebDavSupported()
  const [configured, setConfigured] = useState<boolean | null>(null)

  useEffect(() => {
    if (!supported) return
    let alive = true
    void readCredentials().then((credentials) => {
      if (alive) setConfigured(Boolean(credentials?.url))
    })
    return () => { alive = false }
  }, [supported])

  const syncValue = !supported
    ? '仅 Android'
    : configured === null
      ? '读取中…'
      : configured
        ? '已配置'
        : '未配置'

  return (
    <SettingsShell title="数据与同步" onBack={onBack}>
      <SettingsSection variant="plain" title="同步">
        <Card>
          <ListRow
            icon={<CloudUpload size={20} strokeWidth={1.7} />}
            title="WebDAV 同步"
            value={syncValue}
            trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
            onClick={onOpenWebDavSync}
          />
          <ListRow
            icon={<ServerCog size={20} strokeWidth={1.7} />}
            title="服务器与凭据"
            value={supported ? '地址 · 用户名 · 应用密码' : '仅 Android'}
            trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
            onClick={onOpenWebDavServer}
          />
        </Card>
      </SettingsSection>

      <SettingsSection variant="plain" title="本机数据">
        <Card>
          <ListRow
            icon={<Database size={20} strokeWidth={1.7} />}
            title="离线与缓存"
            value={cacheSummary}
            trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
            onClick={onOpenOfflineCache}
          />
        </Card>
      </SettingsSection>

      <BackupPanel />

      <SettingsHint>
        本机数据仍是运行时真相，WebDAV 只是同步域的投影。备份文件只落本机，不上传；
        正文与列表缓存可再生，不进入备份。
      </SettingsHint>
    </SettingsShell>
  )
}
