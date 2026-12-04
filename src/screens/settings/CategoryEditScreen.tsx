import { useId, useMemo, useState } from 'react'
import { AlertCircle, PanelTop, Trash2 } from 'lucide-react'

import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ListRow } from '../../components/ListRow'
import { SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { SourcePicker } from '../../components/SourcePicker'
import {
  isReservedCategoryLabel,
  type CategoryId,
  type NewsCategory,
} from '../../sources/categories'
import {
  allRegisteredSources,
  describeSources,
  sourceUsageByOtherCategories,
  type Preferences,
} from '../../sources/preferences'

interface Props {
  categoryId?: CategoryId
  prefs: Preferences
  onSave: (draft: { label: string; short: string; sourceIds: string[] }) => void
  onDelete?: (categoryId: CategoryId) => void
  onBack: () => void
}

const PRESET_INSPIRATIONS = [
  { label: '海外精选', short: '海外' },
  { label: '极客深度', short: '深度' },
  { label: 'AI 前沿', short: 'AI精选' },
  { label: '财经观察', short: '财经' },
  { label: '每日读物', short: '阅读' },
  { label: '专栏周刊', short: '周刊' },
]

export function CategoryEditScreen({
  categoryId,
  prefs,
  onSave,
  onDelete,
  onBack,
}: Props) {
  const allSources = allRegisteredSources(prefs)
  const isEditing = Boolean(categoryId)
  const usageBySourceId = useMemo(
    () => sourceUsageByOtherCategories(prefs, categoryId),
    [prefs, categoryId],
  )
  const existingCategory = useMemo<NewsCategory | undefined>(() => {
    if (!categoryId) return undefined
    return prefs.customCategories?.find((category) => category.id === categoryId)
  }, [categoryId, prefs.customCategories])

  const [label, setLabel] = useState(existingCategory?.label ?? '')
  const [short, setShort] = useState(existingCategory?.short ?? '')
  const [shortManuallyEdited, setShortManuallyEdited] = useState(
    Boolean(existingCategory?.short && existingCategory.short !== existingCategory.label),
  )
  const [selectedIds, setSelectedIds] = useState<string[]>(
    existingCategory?.sourceIds ?? [],
  )
  const [confirmDelete, setConfirmDelete] = useState(false)

  const nameInputId = useId()
  const shortInputId = useId()

  const handleLabelChange = (text: string) => {
    setLabel(text)
    if (!shortManuallyEdited) {
      setShort(text.trim().slice(0, 4))
    }
  }

  const handleShortChange = (text: string) => {
    setShortManuallyEdited(true)
    setShort(text.trim().slice(0, 6))
  }

  const handleApplyPreset = (preset: { label: string; short: string }) => {
    setLabel(preset.label)
    setShort(preset.short)
    setShortManuallyEdited(true)
  }

  const toggleSource = (sourceId: string) => {
    setSelectedIds((prev) =>
      prev.includes(sourceId) ? prev.filter((id) => id !== sourceId) : [...prev, sourceId],
    )
  }

  const toggleGroup = (groupSourceIds: string[]) => {
    const allSelected = groupSourceIds.every((id) => selectedIds.includes(id))
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !groupSourceIds.includes(id)))
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...groupSourceIds])])
    }
  }

  const displayShort = short.trim() || label.trim().slice(0, 4) || '预览'
  // 「推荐」是阅读达标后自动出现的动态栏位，自建分类名称与短名都不得占用
  const reservedLabel = isReservedCategoryLabel(label)
  const reservedShort = !reservedLabel && isReservedCategoryLabel(displayShort)
  const isValid =
    label.trim().length > 0 && selectedIds.length > 0 && !reservedLabel && !reservedShort

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!isValid) return
    onSave({
      label: label.trim(),
      short: displayShort,
      sourceIds: selectedIds,
    })
  }

  const handleDelete = () => {
    if (!categoryId || !onDelete) return
    onDelete(categoryId)
  }

  return (
    <SettingsShell
      title={isEditing ? '编辑分类' : '新建分类'}
      onBack={onBack}
      action={
        <Button
          variant="primary"
          disabled={!isValid}
          onClick={() => handleSubmit()}
        >
          {isEditing ? '保存' : '创建'}
        </Button>
      }
    >
      <SettingsSection variant="plain">
        <Card>
          <ListRow
            title="已选信源"
            value={`${selectedIds.length} 个`}
            description={selectedIds.length
              ? describeSources(selectedIds, prefs.customSources)
              : '至少选择一个信源才能保存'}
          />
        </Card>
      </SettingsSection>
      {/* 首页 Tab 即时预览 */}
      <div className="page-x pt-3 pb-1">
        <div className="rounded-card border border-rule/80 bg-raised/60 p-3.5 backdrop-blur-sm">
          <div className="flex items-center gap-1.5 text-meta text-secondary">
            <PanelTop size={13} className="text-accent-strong" />
            <span className="font-body tracking-wider">顶栏预览</span>
          </div>

          <div className="mt-3 flex items-center justify-center gap-6 overflow-hidden rounded-card border border-rule/60 bg-canvas/70 py-3.5 px-4">
            <span className="font-display text-body text-secondary/40">要闻</span>
            <span className="font-display text-body text-secondary/40">国际</span>

            <div className="relative flex flex-col items-center">
              <span className="font-display text-heading font-normal text-primary transition-all duration-150">
                {displayShort}
              </span>
              <span className="mt-1 h-[2px] w-3.5 rounded-full bg-accent" />
            </div>

            <span className="font-display text-body text-secondary/40">科技</span>
            <span className="font-display text-body text-secondary/40">生活</span>
          </div>
        </div>
      </div>

      {/* 分类基本信息 */}
      <SettingsSection variant="plain" title="基本信息">
        <div className="page-x space-y-4 pt-1">
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor={nameInputId} className="block text-ui font-normal text-primary">
                分类名称
              </label>
              <span className="font-mono text-label text-secondary">
                {label.trim().length} / 16
              </span>
            </div>
            <input
              id={nameInputId}
              type="text"
              value={label}
              maxLength={16}
              onChange={(e) => handleLabelChange(e.target.value)}
              placeholder="例如：海外精选、深度阅读、我的专栏"
              className="mt-1.5 w-full rounded-card border border-rule bg-raised px-3.5 py-2.5 text-ui text-primary placeholder-paper-faint/45 transition-colors focus:border-accent focus:outline-none"
            />
            {reservedLabel && (
              <p className="mt-1.5 flex items-center gap-1 font-body text-meta text-danger">
                <AlertCircle size={12} />
                「推荐」留给自动出现的推荐栏了，请换一个名字。
              </p>
            )}
          </div>

          {/* 灵感快捷标签 */}
          <div>
            <span className="block font-body text-label tracking-wider text-secondary">
              快捷填入
            </span>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PRESET_INSPIRATIONS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className="ui-chip"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor={shortInputId} className="block text-ui font-normal text-primary">
                首页顶栏标签短名
              </label>
              <span className="font-body text-label text-secondary">建议 2~4 个字</span>
            </div>
            <input
              id={shortInputId}
              type="text"
              value={short}
              maxLength={6}
              onChange={(e) => handleShortChange(e.target.value)}
              placeholder={label.trim().slice(0, 4) || '自动截取前 4 字'}
              className="mt-1.5 w-full rounded-card border border-rule bg-raised px-3.5 py-2.5 text-ui text-primary placeholder-paper-faint/45 transition-colors focus:border-accent focus:outline-none"
            />
            {reservedShort && (
              <p className="mt-1.5 flex items-center gap-1 font-body text-meta text-danger">
                <AlertCircle size={12} />
                短名「推荐」留给自动出现的推荐栏了，请换一个短名。
              </p>
            )}
          </div>
        </div>
      </SettingsSection>

      {/* 信源选择与管理 */}
      <SettingsSection variant="plain" title="信源组合">
        <SourcePicker
          sources={allSources}
          selectedIds={selectedIds}
          usageBySourceId={usageBySourceId}
          onToggleSource={toggleSource}
          onToggleGroup={toggleGroup}
        />
      </SettingsSection>

      {/* 删除自建分类：破坏性动作放页尾，二次确认。 */}
      {isEditing && onDelete ? (
        <div className="px-4 pt-6 pb-4">
          <Button
            block
            variant="danger"
            icon={<Trash2 size={18} strokeWidth={1.7} />}
            onClick={() => setConfirmDelete(true)}
          >
            删除分类
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        title="删除此自定义分类？"
        message="将从首页顶栏移除，不影响信源本身。"
        confirmLabel="删除"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false)
          handleDelete()
        }}
      />
    </SettingsShell>
  )
}
