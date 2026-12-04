import { useState } from 'react'
import { Trash2 } from 'lucide-react'

import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ConfirmDialog, OptionPickerDialog, type OptionPickerItem } from '../../components/ConfirmDialog'
import { ListRow } from '../../components/ListRow'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { clearBodyCache, type BodyCacheStats } from '../../lib/bodyCache'
import { clearListCache } from '../../lib/storage'
import { relativeTime } from '../../lib/time'
import { clearFeedTranslations } from '../../features/translation/feedTranslationStorage'
import type { PrestoreProgress } from '../../features/prestore/service'
import type { PrestoreStats } from '../../features/prestore/store'
import { PRESTORE_PER_SOURCE_OPTIONS } from '../../sources/preferences'
import { ToggleSwitch } from '../../components/ToggleSwitch'

const PRESTORE_LIMIT_OPTIONS: OptionPickerItem[] = PRESTORE_PER_SOURCE_OPTIONS.map((count) => ({
  id: String(count),
  label: `${count} 篇`,
}))

interface Usage {
  bodies: BodyCacheStats
  lists: { count: number; bytes: number }
}

interface PrestoreStorageState {
  enabled: boolean
  perSourceLimit: number
  sourceCount: number
  presetName: string
  stats: PrestoreStats
  syncing: boolean
  progress: PrestoreProgress | null
  error: string | null
  onEnabledChange: (enabled: boolean) => void
  onPerSourceLimitChange: (limit: number) => void
  onSync: () => void
  onClear: () => Promise<void>
}

interface Props {
  usage: Usage
  prestore: PrestoreStorageState
  onCacheChange: () => void
  onBack: () => void
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 KB'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** 数据与同步 › 离线与缓存：预存、正文/列表缓存与翻译缓存都在这页清。 */
export function OfflineCacheScreen({ usage, prestore, onCacheChange, onBack }: Props) {
  const [limitPickerOpen, setLimitPickerOpen] = useState(false)
  const [confirmClearAll, setConfirmClearAll] = useState(false)
  const [clearedFeedCache, setClearedFeedCache] = useState(false)

  const total = usage.bodies.bytes + usage.lists.bytes + prestore.stats.bytes
  const progressText = prestore.syncing && prestore.progress
    ? `${prestore.progress.sourceName} · ${prestore.progress.storedInSource}/${prestore.progress.targetPerSource} 篇`
    : prestore.stats.updatedAt
      ? `上次完成于 ${relativeTime(prestore.stats.updatedAt)}`
      : '开启后联网自动补齐'
  const limitLabel =
    PRESTORE_LIMIT_OPTIONS.find((option) => option.id === String(prestore.perSourceLimit))?.label
    ?? `${prestore.perSourceLimit} 篇`

  return (
    <SettingsShell title="离线与缓存" onBack={onBack}>
      <SettingsSection variant="plain" title="预存阅读">
        <Card>
          <ListRow
            title="开启预存"
            description="按分类与信源顺序依次补齐正文，只维护当前配置"
            trailing={(
              <ToggleSwitch
                checked={prestore.enabled}
                label="开启预存"
                onChange={() => prestore.onEnabledChange(!prestore.enabled)}
              />
            )}
          />
          <ListRow
            title="每个信源预存"
            value={limitLabel}
            onClick={prestore.syncing ? undefined : () => setLimitPickerOpen(true)}
          />
          {prestore.enabled ? (
            <div className="px-4 py-3">
              <p className={`mb-2 text-ui leading-relaxed ${prestore.error ? 'text-danger' : 'text-secondary'}`}>
                {prestore.error ?? progressText}
              </p>
              <Button
                block
                disabled={prestore.syncing || prestore.sourceCount === 0}
                onClick={prestore.onSync}
              >
                {prestore.syncing ? '预存中…' : '立即补齐'}
              </Button>
            </div>
          ) : null}
        </Card>
      </SettingsSection>

      <SettingsSection variant="plain" title={`缓存用量 · ${formatBytes(total)}`}>
        <Card>
          <ListRow
            title="预存正文"
            description={prestore.stats.articleCount
              ? `${prestore.stats.articleCount} 篇 · ${prestore.stats.sourceCount} 个信源`
              : '当前没有预存正文'}
            value={formatBytes(prestore.stats.bytes)}
            trailing={(
              <Button
                variant="icon"
                aria-label="清除预存正文"
                disabled={prestore.stats.articleCount === 0}
                onClick={() => void prestore.onClear()}
              >
                <Trash2 size={20} strokeWidth={1.7} aria-hidden />
              </Button>
            )}
          />
          <ListRow
            title="正文缓存"
            description={usage.bodies.count
              ? `${usage.bodies.count} 篇已缓存${usage.bodies.pinned ? ` · ${usage.bodies.pinned} 篇随稍后读保留` : ''}`
              : '读过的文章会自动存下来'}
            value={formatBytes(usage.bodies.bytes)}
            trailing={(
              <Button
                variant="icon"
                aria-label="清除非稍后读正文"
                disabled={usage.bodies.count === usage.bodies.pinned}
                onClick={() => {
                  clearBodyCache({ includePinned: false })
                  onCacheChange()
                }}
              >
                <Trash2 size={20} strokeWidth={1.7} aria-hidden />
              </Button>
            )}
          />
          <ListRow
            title="列表缓存"
            description={usage.lists.count ? `${usage.lists.count} 个来源的最近条目` : '刷新后自动写入'}
            value={formatBytes(usage.lists.bytes)}
            trailing={(
              <Button
                variant="icon"
                aria-label="清除列表缓存"
                disabled={usage.lists.count === 0}
                onClick={() => {
                  clearListCache()
                  onCacheChange()
                }}
              >
                <Trash2 size={20} strokeWidth={1.7} aria-hidden />
              </Button>
            )}
          />
          <ListRow
            title="信息流翻译缓存"
            description="重置所有已缓存的标题译文"
            value={clearedFeedCache ? '已清空' : undefined}
            trailing={(
              <Button
                variant="icon"
                aria-label="清空信息流翻译缓存"
                onClick={() => {
                  clearFeedTranslations()
                  setClearedFeedCache(true)
                  window.setTimeout(() => setClearedFeedCache(false), 2000)
                }}
              >
                <Trash2 size={20} strokeWidth={1.7} aria-hidden />
              </Button>
            )}
          />
        </Card>
      </SettingsSection>

      <div className="px-4 pt-2">
        <Button
          block
          variant="danger"
          disabled={usage.bodies.count === 0 && usage.lists.count === 0 && prestore.stats.articleCount === 0}
          icon={<Trash2 size={18} strokeWidth={1.7} />}
          onClick={() => setConfirmClearAll(true)}
        >
          清除全部可管理缓存
        </Button>
      </div>

      <SettingsHint>
        关闭预存只停止后续自动补齐，不会删除已经预存的正文。收藏与稍后读的标题会保留，正文需联网重新获取。
      </SettingsHint>

      <OptionPickerDialog
        open={limitPickerOpen}
        title="每个信源预存"
        value={String(prestore.perSourceLimit)}
        options={PRESTORE_LIMIT_OPTIONS}
        onCancel={() => setLimitPickerOpen(false)}
        onChange={(value) => {
          prestore.onPerSourceLimitChange(Number(value))
          setLimitPickerOpen(false)
        }}
      />

      <ConfirmDialog
        open={confirmClearAll}
        title="清除全部缓存？"
        message="将清除预存正文、普通离线正文和列表缓存。收藏与稍后读的标题、已订阅 Feed 会保留，正文需联网重新获取。"
        confirmLabel="清除"
        danger
        onCancel={() => setConfirmClearAll(false)}
        onConfirm={() => {
          setConfirmClearAll(false)
          clearBodyCache({ includePinned: true })
          clearListCache()
          void prestore.onClear()
          onCacheChange()
        }}
      />
    </SettingsShell>
  )
}
