import { useMemo } from 'react'
import { RotateCcw } from 'lucide-react'

import { SettingsButton } from '../../components/SettingsButton'
import { SettingsHint, SettingsShell } from '../../components/SettingsShell'
import { SourcePicker } from '../../components/SourcePicker'
import type { CategoryId } from '../../sources/categories'
import {
  allRegisteredSources,
  categorySourceIds,
  hasSourceOverride,
  resolveCategory,
  sourceUsageByOtherCategories,
  type Preferences,
} from '../../sources/preferences'

interface Props {
  categoryId: CategoryId
  prefs: Preferences
  onToggleSource: (categoryId: CategoryId, sourceId: string) => void
  onReset: (categoryId: CategoryId) => void
  onBack: () => void
}

export function CategorySourcesScreen({
  categoryId,
  prefs,
  onToggleSource,
  onReset,
  onBack,
}: Props) {
  const category = resolveCategory(categoryId, prefs)
  const selected = categorySourceIds(categoryId, prefs)
  const customized = hasSourceOverride(categoryId, prefs)
  const allSources = allRegisteredSources(prefs)
  const usageBySourceId = useMemo(
    () => sourceUsageByOtherCategories(prefs, categoryId),
    [prefs, categoryId],
  )

  const disabledIds = selected.length === 1 ? selected : undefined

  const handleToggleGroup = (groupSourceIds: string[]) => {
    const allSelected = groupSourceIds.every((id) => selected.includes(id))
    if (allSelected) {
      // 取消全选本组（确保不把所有已选项全部取消至 0 个）
      for (const id of groupSourceIds) {
        if (selected.includes(id) && selected.length > 1) {
          onToggleSource(categoryId, id)
        }
      }
    } else {
      // 全选本组
      for (const id of groupSourceIds) {
        if (!selected.includes(id)) {
          onToggleSource(categoryId, id)
        }
      }
    }
  }

  return (
    <SettingsShell
      title={category.label}
      meta={`已选 ${selected.length} 个信源`}
      onBack={onBack}
    >
      <div className="pt-2">
        <SourcePicker
          sources={allSources}
          selectedIds={selected}
          disabledIds={disabledIds}
          usageBySourceId={usageBySourceId}
          onToggleSource={(sourceId) => onToggleSource(categoryId, sourceId)}
          onToggleGroup={handleToggleGroup}
        />
      </div>

      {customized && (
        <div className="page-x pt-3">
          <SettingsButton
            icon={<RotateCcw size={13} strokeWidth={1.8} aria-hidden />}
            onClick={() => onReset(categoryId)}
          >
            恢复默认
          </SettingsButton>
        </div>
      )}

      <SettingsHint>至少保留一个信源。</SettingsHint>
    </SettingsShell>
  )
}
