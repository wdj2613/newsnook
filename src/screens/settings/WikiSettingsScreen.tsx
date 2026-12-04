/**
 * 划词百科设置。
 *
 * 页面本身在「翻译与百科」的百科标签内渲染（`WikiSettingsPanel`）；
 * `WikiSettingsScreen` 保留为独立二级页包装，阅读器齿轮与旧入口都能直进。
 */

import { useState } from 'react'
import { ChevronRight } from 'lucide-react'

import { OptionPickerDialog } from '../../components/ConfirmDialog'
import { ListRow } from '../../components/ListRow'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import {
  encyclopediaProviders,
  getEncyclopediaProvider,
  loadWikiSettings,
  saveWikiSettings,
  type WikiSettings,
} from '../../features/wiki/encyclopedia'

export function WikiSettingsPanel() {
  const [settings, setSettings] = useState<WikiSettings>(loadWikiSettings)
  const [providerPickerOpen, setProviderPickerOpen] = useState(false)

  const update = (patch: Partial<WikiSettings>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    saveWikiSettings(next)
  }

  const providers = encyclopediaProviders()

  return (
    <>
      <SettingsSection variant="plain" title="划词查询">
        <ul className="divide-y divide-rule overflow-hidden rounded-card bg-raised">
          <li>
            <ListRow
              title="启用划词百科"
              description="关闭后保留系统选词菜单"
              trailing={(
                <ToggleSwitch
                  checked={settings.enabled}
                  label="启用划词百科"
                  onChange={() => update({ enabled: !settings.enabled })}
                />
              )}
            />
          </li>
          <li>
            <ListRow
              title="默认百科源"
              value={getEncyclopediaProvider(settings.providerId).name}
              trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
              onClick={() => setProviderPickerOpen(true)}
              ariaLabel={`默认百科源：${getEncyclopediaProvider(settings.providerId).name}`}
            />
          </li>
          <li>
            <ListRow
              title="选中文字后直接打开词条"
              description="关闭时先显示划词工具栏，由你决定是否查询"
              trailing={(
                <ToggleSwitch
                  checked={settings.directLookup}
                  label="选中文字后直接打开词条"
                  onChange={() => update({ directLookup: !settings.directLookup })}
                />
              )}
            />
          </li>
          <li>
            <ListRow
              title="中文维基未收录时尝试英文维基"
              trailing={(
                <ToggleSwitch
                  checked={settings.fallbackEnglish}
                  label="中文维基未收录时尝试英文维基"
                  onChange={() => update({ fallbackEnglish: !settings.fallbackEnglish })}
                />
              )}
            />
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
    </>
  )
}

export function WikiSettingsScreen({ onBack }: { onBack: () => void }) {
  return (
    <SettingsShell title="划词百科" onBack={onBack}>
      <WikiSettingsPanel />
    </SettingsShell>
  )
}
