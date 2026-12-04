/**
 * WebDAV 同步页：只保留同步状态、同步范围入口、立即同步与冲突裁决。
 *
 * 服务器凭据在「数据与同步 › WebDAV 服务器」，同步范围与设备备注在
 * 「同步范围」子页；本机数据始终是运行时真相。
 */

import { useState } from 'react'
import { ChevronRight, CloudOff, CloudUpload, LoaderCircle, RefreshCw } from 'lucide-react'

import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { readSyncScopes } from '../../features/webdav/config'
import { describeSyncScopes } from '../../features/webdav/scopes'
import { useWebDavSync } from '../../features/webdav/useWebDavSync'
import { relativeTime } from '../../lib/relativeTime'

const PHASE_LABEL: Record<string, string> = {
  idle: '待同步',
  syncing: '同步中',
  error: '同步失败',
  conflict: '发现冲突',
  done: '已同步',
}

interface Props {
  onOpenScopes: () => void
  onBack: () => void
}

export function WebDavSyncScreen({ onOpenScopes, onBack }: Props) {
  const { supported, configured, state, sync, resolveConflict } = useWebDavSync()
  const [scopeCount] = useState(() => readSyncScopes().length)

  const statusIcon =
    state.phase === 'syncing' ? <LoaderCircle size={18} className="animate-spin" aria-hidden /> :
    state.phase === 'error' ? <CloudOff size={18} strokeWidth={1.7} aria-hidden /> :
    state.phase === 'conflict' ? <RefreshCw size={18} strokeWidth={1.7} aria-hidden /> :
    <CloudUpload size={18} strokeWidth={1.7} aria-hidden />

  return (
    <SettingsShell title="WebDAV 同步" onBack={onBack}>
      {state.conflict ? (
        <SettingsSection variant="plain" title="发现冲突">
          <Card>
            <div className="space-y-3 px-4 py-3">
              <p className="text-ui leading-relaxed text-secondary">
                本地与云端都有改动，请保留其中一份。选择只影响「{describeSyncScopes(state.conflict.scopes)}」；
                覆盖前建议先导出本地备份留底。
              </p>
              <div className="rounded-control bg-sunken px-3 py-2.5 text-ui leading-relaxed text-secondary">
                <p className="mb-1 text-primary">云端数据</p>
                <p>标题/分组 {state.conflict.remoteSummary.presetCount} · 信源 {state.conflict.remoteSummary.enabledSourceCount} · 收藏 {state.conflict.remoteSummary.favoriteCount} · 稍后读 {state.conflict.remoteSummary.laterCount} · 已读 {state.conflict.remoteSummary.readCount}</p>
              </div>
              <div className="rounded-control bg-sunken px-3 py-2.5 text-ui leading-relaxed text-secondary">
                <p className="mb-1 text-primary">本地数据</p>
                <p>标题/分组 {state.conflict.localSummary.presetCount} · 信源 {state.conflict.localSummary.enabledSourceCount} · 收藏 {state.conflict.localSummary.favoriteCount} · 稍后读 {state.conflict.localSummary.laterCount} · 已读 {state.conflict.localSummary.readCount}</p>
              </div>
              <div className="ui-btn-row">
                <Button
                  variant="primary"
                  disabled={state.phase === 'syncing'}
                  onClick={() => void resolveConflict('local')}
                >
                  用本地覆盖云端
                </Button>
                <Button
                  disabled={state.phase === 'syncing'}
                  onClick={() => void resolveConflict('remote')}
                >
                  用云端覆盖本地
                </Button>
              </div>
            </div>
          </Card>
        </SettingsSection>
      ) : null}

      <SettingsSection variant="plain">
        <Card>
          <ListRow
            title="连接状态"
            description={
              state.message
                || (state.lastSyncedAt != null ? `上次同步 ${relativeTime(state.lastSyncedAt)}` : undefined)
            }
            value={supported ? (configured ? PHASE_LABEL[state.phase] ?? '待同步' : '未配置') : '仅 Android'}
          />
          <ListRow
            title="同步范围"
            value={`已选 ${scopeCount} 项`}
            trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
            onClick={onOpenScopes}
          />
          <div className="px-4 py-2">
            <Button
              block
              variant="primary"
              disabled={!configured || state.phase === 'syncing' || !supported}
              icon={statusIcon}
              onClick={() => void sync()}
            >
              {state.phase === 'syncing' ? '同步中…' : '立即同步'}
            </Button>
          </div>
        </Card>
      </SettingsSection>
    </SettingsShell>
  )
}
