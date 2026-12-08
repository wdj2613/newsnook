import { RotateCcw } from 'lucide-react'

import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { SegmentedControl } from '../../components/SegmentedControl'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import {
  FONT_FAMILY_OPTIONS,
  FONT_SCALE_OPTIONS,
  LINE_HEIGHT_OPTIONS,
  PARAGRAPH_GAP_OPTIONS,
  type FontFamilyId,
  type TypographyPrefs,
} from '../../sources/preferences'

interface Props {
  typography: TypographyPrefs
  /** 整条滑出屏幕上方并停留超过 1 秒后自动归入「历史」 */
  autoArchiveOnScroll: boolean
  onTypographyChange: (patch: Partial<TypographyPrefs>) => void
  onResetTypography: () => void
  onAutoArchiveChange: (enabled: boolean) => void
  onBack: () => void
}

const PREVIEW_TEXT = '灯下翻页，字要立得住，行要走得开，眼睛才不至于先累了。'

function SegmentedField({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div>
      <p className="mb-2 text-ui text-secondary">{label}</p>
      {children}
    </div>
  )
}

/**
 * S-3 阅读设置：排版（字号 / 字体 / 行高 / 段距）与信息流阅读行为。
 * 主题、强调色与首页布局在「外观」页，不重复放在这里。
 */
export function ReadingSettingsScreen({
  typography,
  autoArchiveOnScroll,
  onTypographyChange,
  onResetTypography,
  onAutoArchiveChange,
  onBack,
}: Props) {
  const { fontScale, lineHeight, paragraphGap, fontFamily, firstLineIndent } = typography
  const family = FONT_FAMILY_OPTIONS.find((option) => option.id === fontFamily)

  return (
    <SettingsShell title="阅读设置" onBack={onBack}>
      <SettingsSection variant="plain" title="预览">
        <Card>
          <div className="px-4 py-3">
            <p
              className="text-primary"
              style={{
                fontFamily: family?.cssVar,
                fontSize: `${Math.max(13, Math.round(16 * fontScale))}px`,
                lineHeight,
                textIndent: firstLineIndent ? '2em' : 0,
              }}
            >
              {PREVIEW_TEXT}
            </p>
          </div>
        </Card>
      </SettingsSection>

      <SettingsSection variant="plain" title="排版">
        <Card>
          <div className="space-y-4 px-4 py-4">
            <SegmentedField label="正文字号">
              <SegmentedControl
                label="正文字号"
                options={FONT_SCALE_OPTIONS}
                value={fontScale}
                onChange={(value) => onTypographyChange({ fontScale: value })}
              />
            </SegmentedField>
            <SegmentedField label="阅读字体">
              <SegmentedControl
                label="阅读字体"
                options={FONT_FAMILY_OPTIONS.map((option) => ({ label: option.label, value: option.id }))}
                value={fontFamily}
                onChange={(value) => onTypographyChange({ fontFamily: value as FontFamilyId })}
              />
            </SegmentedField>
            <SegmentedField label="行高">
              <SegmentedControl
                label="正文行高"
                options={LINE_HEIGHT_OPTIONS}
                value={lineHeight}
                onChange={(value) => onTypographyChange({ lineHeight: value })}
              />
            </SegmentedField>
            <SegmentedField label="段落间距">
              <SegmentedControl
                label="段落间距"
                options={PARAGRAPH_GAP_OPTIONS}
                value={paragraphGap}
                onChange={(value) => onTypographyChange({ paragraphGap: value })}
              />
            </SegmentedField>
          </div>
          <ListRow
            title="首行缩进"
            description="中文段落空两字；英文与列表顶格"
            trailing={(
              <ToggleSwitch
                checked={firstLineIndent}
                label={firstLineIndent ? '关闭首行缩进' : '开启首行缩进'}
                onChange={() => onTypographyChange({ firstLineIndent: !firstLineIndent })}
              />
            )}
          />
          <ListRow
            icon={<RotateCcw size={20} strokeWidth={1.7} />}
            title="恢复默认字号与行距"
            onClick={onResetTypography}
          />
        </Card>
      </SettingsSection>

      <SettingsSection variant="plain" title="阅读行为">
        <Card>
          <ListRow
            title="滑出屏幕自动移入历史"
            description="整条滑出屏幕上方并停留超过 1 秒后归入历史；关闭后只保留手动忽略"
            trailing={(
              <ToggleSwitch
                checked={autoArchiveOnScroll}
                label={autoArchiveOnScroll ? '关闭滑出屏幕自动移入历史' : '开启滑出屏幕自动移入历史'}
                onChange={() => onAutoArchiveChange(!autoArchiveOnScroll)}
              />
            )}
          />
        </Card>
        <SettingsHint>
          关闭后不再自动归档任何条目；滑到列表底部的「忽略全部」仍然可用。
        </SettingsHint>
      </SettingsSection>
    </SettingsShell>
  )
}
