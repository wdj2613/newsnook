import { Check } from 'lucide-react'

import { Card } from '../../components/Card'
import { SegmentedControl } from '../../components/SegmentedControl'
import { SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ACCENTS, THEME_MODES, type AccentId, type ResolvedTheme, type ThemeMode } from '../../lib/theme'
import type { HomeFeedLayout } from '../../sources/preferences'

interface Props {
  theme: ThemeMode
  resolved: ResolvedTheme
  accent: AccentId
  homeFeedLayout: HomeFeedLayout
  onThemeChange: (theme: ThemeMode) => void
  onAccentChange: (accent: AccentId) => void
  onHomeFeedLayoutChange: (layout: HomeFeedLayout) => void
  onBack: () => void
}

/**
 * S-3 外观：主题、强调色与首页布局。
 * 字号、字体、行高、段距与阅读行为在「阅读设置」页，不重复放在这里。
 */
export function ReadingAppearanceScreen({
  theme,
  resolved,
  accent,
  homeFeedLayout,
  onThemeChange,
  onAccentChange,
  onHomeFeedLayoutChange,
  onBack,
}: Props) {
  return (
    <SettingsShell title="外观" onBack={onBack}>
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
    </SettingsShell>
  )
}
