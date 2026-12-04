import { useState } from 'react'
import { Check, RotateCcw } from 'lucide-react'

import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { SegmentedControl } from '../../components/SegmentedControl'
import { SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import { ACCENTS, THEME_MODES, type AccentId, type ResolvedTheme, type ThemeMode } from '../../lib/theme'
import {
  FONT_FAMILY_OPTIONS,
  FONT_SCALE_OPTIONS,
  LINE_HEIGHT_OPTIONS,
  PARAGRAPH_GAP_OPTIONS,
  type FontFamilyId,
  type HomeFeedLayout,
  type TypographyPrefs,
} from '../../sources/preferences'

interface Props {
  typography: TypographyPrefs
  theme: ThemeMode
  resolved: ResolvedTheme
  accent: AccentId
  homeFeedLayout: HomeFeedLayout
  onTypographyChange: (patch: Partial<TypographyPrefs>) => void
  onResetTypography: () => void
  onThemeChange: (theme: ThemeMode) => void
  onAccentChange: (accent: AccentId) => void
  onHomeFeedLayoutChange: (layout: HomeFeedLayout) => void
  onBack: () => void
}

type Tab = 'typography' | 'appearance'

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
 * S-3 阅读与外观：排版 / 外观两个分段标签共用一页。
 * 风格方案与自定义配色已下线，主题、强调色与首页布局是唯一可选项。
 */
export function ReadingAppearanceScreen({
  typography,
  theme,
  resolved,
  accent,
  homeFeedLayout,
  onTypographyChange,
  onResetTypography,
  onThemeChange,
  onAccentChange,
  onHomeFeedLayoutChange,
  onBack,
}: Props) {
  const [tab, setTab] = useState<Tab>('typography')
  const { fontScale, lineHeight, paragraphGap, fontFamily, firstLineIndent } = typography
  const family = FONT_FAMILY_OPTIONS.find((option) => option.id === fontFamily)

  return (
    <SettingsShell
      title="阅读与外观"
      onBack={onBack}
      toolbar={(
        <div className="page-x py-2">
          <SegmentedControl
            label="阅读与外观分区"
            options={[
              { label: '排版', value: 'typography' },
              { label: '外观', value: 'appearance' },
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>
      )}
    >
      {tab === 'typography' ? (
        <>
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
        </>
      ) : (
        <>
          <SettingsSection variant="plain" title="主题">
            <Card>
              <div className="px-4 py-3">
                <SegmentedControl
                  label="选择明暗主题"
                  options={THEME_MODES.map((mode) => ({ label: mode.label, value: mode.id }))}
                  value={theme}
                  onChange={onThemeChange}
                />
              </div>
            </Card>
          </SettingsSection>

          <SettingsSection variant="plain" title="强调色">
            <Card>
              <ul aria-label="选择强调色" className="flex items-center justify-between px-3 py-2">
                {ACCENTS.map((item) => {
                  const checked = item.id === accent
                  const color = resolved === 'dark' ? item.dark.accent : item.light.accent
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-label={`强调色：${item.label}`}
                        aria-pressed={checked}
                        onClick={() => onAccentChange(item.id)}
                        className="grid h-11 w-11 place-items-center rounded-full"
                      >
                        <span
                          className="grid h-6 w-6 place-items-center rounded-full"
                          style={{ backgroundColor: color }}
                          aria-hidden="true"
                        >
                          {checked ? <Check size={14} strokeWidth={2.4} style={{ color: 'var(--accent-on)' }} /> : null}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              <p className="px-4 pb-3 text-ui leading-relaxed text-secondary">
                强调色只改变开关、选中与图形；背景、卡片和正文颜色保持不变。
                切换后部分手机桌面会移除旧图标；如图标消失，请从应用抽屉重新添加。
              </p>
            </Card>
          </SettingsSection>

          <SettingsSection variant="plain" title="首页布局">
            <Card>
              <div className="px-4 py-3">
                <SegmentedControl
                  label="选择首页布局"
                  options={[
                    { label: '经典列表', value: 'classic' },
                    { label: '双栏卡片', value: 'cards' },
                  ]}
                  value={homeFeedLayout}
                  onChange={onHomeFeedLayoutChange}
                />
              </div>
            </Card>
          </SettingsSection>
        </>
      )}
    </SettingsShell>
  )
}
