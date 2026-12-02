/**
 * 划词百科设置页（二级页面）。
 *
 * 从「我的 → 划词百科」直接进入标准设置栈，不再用阅读浮层里的底部弹窗承载设置。
 * 阅读器内的设置齿轮也改为跳转到本页，保证设置入口只有一种页面风格。
 */

import { useState } from 'react'
import { ChevronRight } from 'lucide-react'

import { OptionPickerDialog } from '../../components/ConfirmDialog'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import {
  encyclopediaProviders,
  getEncyclopediaProvider,
  loadWikiSettings,
  saveWikiSettings,
  type WikiSettings,
} from '../../features/wiki/encyclopedia'

export function WikiSettingsScreen({ onBack }: { onBack: () => void }) {
  const [settings, setSettings] = useState<WikiSettings>(loadWikiSettings)
  const [providerPickerOpen, setProviderPickerOpen] = useState(false)

  const update = (patch: Partial<WikiSettings>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    saveWikiSettings(next)
  }

  const providers = encyclopediaProviders()

  return (
    <SettingsShell
      title="划词百科"
      onBack={onBack}
    >
      <SettingsSection title="查询设置">
        <p className="page-x pt-4 pb-1 text-meta leading-relaxed text-paper-muted">
          选中正文文字后查询词条与百科资料；关闭后保留系统选词菜单。
        </p>
        <ul className="divide-y divide-haze border-y border-haze">
          <li className="bg-ink">
            <div className="page-x flex min-h-[56px] items-center justify-between gap-3 py-3 text-left">
              <span className="min-w-0">
                <span className="block text-ui text-paper">启用划词百科</span>
                <span className="mt-0.5 block text-meta leading-relaxed text-paper-faint">关闭后保留系统选词菜单</span>
              </span>
              <ToggleSwitch
                checked={settings.enabled}
                label="启用划词百科"
                onChange={() => update({ enabled: !settings.enabled })}
              />
            </div>
          </li>
          <li className="bg-ink">
            <button
              type="button"
              aria-label={`默认百科源：${getEncyclopediaProvider(settings.providerId).name}`}
              onClick={() => setProviderPickerOpen(true)}
              className="page-x flex min-h-[56px] w-full items-center gap-3 py-3 text-left transition-colors hover:bg-ink-raised/30"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-ui text-paper">默认百科源</span>
                <span className="mt-0.5 block truncate font-mono text-label text-paper-faint">
                  {getEncyclopediaProvider(settings.providerId).name}
                </span>
              </span>
              <ChevronRight size={15} strokeWidth={1.6} className="shrink-0 text-paper-faint" aria-hidden />
            </button>
          </li>
          <li className="bg-ink">
            <div className="page-x flex min-h-[56px] items-center justify-between gap-3 py-3 text-left">
              <span className="min-w-0">
                <span className="block text-ui text-paper">选中文字后直接打开词条</span>
                <span className="mt-0.5 block text-meta leading-relaxed text-paper-faint">关闭时先显示划词工具栏，由你决定是否查询</span>
              </span>
              <ToggleSwitch
                checked={settings.directLookup}
                label="选中文字后直接打开词条"
                onChange={() => update({ directLookup: !settings.directLookup })}
              />
            </div>
          </li>
          <li className="bg-ink">
            <div className="page-x flex min-h-[56px] items-center justify-between gap-3 py-3 text-left">
              <span className="min-w-0">
                <span className="block text-ui text-paper">中文维基未收录时尝试英文维基</span>
              </span>
              <ToggleSwitch
                checked={settings.fallbackEnglish}
                label="中文维基未收录时尝试英文维基"
                onChange={() => update({ fallbackEnglish: !settings.fallbackEnglish })}
              />
            </div>
          </li>
        </ul>
        <SettingsHint>
          百科偏好保存在本机，不随云同步上传。可用词条源取决于当前平台：百度百科仅在 Android 客户端提供。
        </SettingsHint>
      </SettingsSection>

      <OptionPickerDialog
        open={providerPickerOpen}
        title="默认百科源"
        value={settings.providerId}
        options={providers.map((provider) => ({
          id: provider.id,
          label: provider.name,
          description: provider.language === 'zh' ? '中文' : provider.language,
        }))}
        onChange={(id) => {
          update({ providerId: id })
          setProviderPickerOpen(false)
        }}
        onCancel={() => setProviderPickerOpen(false)}
      />
    </SettingsShell>
  )
}
