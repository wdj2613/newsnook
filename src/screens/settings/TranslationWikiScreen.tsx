import { useState } from 'react'
import { ChevronRight } from 'lucide-react'

import { Card } from '../../components/Card'
import { OptionPickerDialog } from '../../components/ConfirmDialog'
import { ListRow } from '../../components/ListRow'
import { SegmentedControl } from '../../components/SegmentedControl'
import { SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import {
  TRANSLATION_LANGUAGES,
  TRANSLATION_SOURCE_LANGUAGES,
  translationLanguageLabel,
  translationProviderLabel,
} from '../../features/translation/config'
import type { TranslationPrefs } from '../../features/translation/types'
import { WikiSettingsPanel } from './WikiSettingsScreen'

interface Props {
  prefs: TranslationPrefs
  onChange: (prefs: TranslationPrefs) => void
  onOpenProvider: () => void
  onOpenAi: () => void
  onBack: () => void
}

type Tab = 'translation' | 'wiki'

/**
 * S-4 翻译与百科：译文呈现、语言、翻译方式两页合并为一个页面。
 * 翻译服务凭据与提供商选择在「翻译服务」子页；百科沿用原有开关与来源选择。
 */
export function TranslationWikiScreen({
  prefs,
  onChange,
  onOpenProvider,
  onOpenAi,
  onBack,
}: Props) {
  const [tab, setTab] = useState<Tab>('translation')
  const [languagePicker, setLanguagePicker] = useState<'source' | 'target' | null>(null)

  return (
    <SettingsShell
      title="翻译与百科"
      onBack={onBack}
      toolbar={(
        <div className="page-x py-2">
          <SegmentedControl
            label="翻译与百科分区"
            options={[
              { label: '翻译', value: 'translation' },
              { label: '百科', value: 'wiki' },
            ]}
            value={tab}
            onChange={setTab}
          />
        </div>
      )}
    >
      {tab === 'wiki' ? <WikiSettingsPanel /> : (
        <>
          <SettingsSection variant="plain" title="信息流">
            <Card>
              <ListRow
                title="自动翻译外文标题"
                description="仅翻译列表标题"
                trailing={(
                  <ToggleSwitch
                    checked={prefs.translateFeed !== false}
                    label={prefs.translateFeed !== false ? '关闭自动翻译外文标题' : '开启自动翻译外文标题'}
                    onChange={() => onChange({ ...prefs, translateFeed: prefs.translateFeed === false })}
                  />
                )}
              />
            </Card>
          </SettingsSection>

          <SettingsSection variant="plain" title="译文呈现">
            <Card>
              <div className="px-4 py-3">
                <SegmentedControl
                  label="译文呈现方式"
                  options={[
                    { label: '双语对照', value: 'compare' },
                    { label: '仅显示译文', value: 'replace' },
                  ]}
                  value={prefs.displayMode}
                  onChange={(displayMode) => onChange({ ...prefs, displayMode })}
                />
              </div>
            </Card>
          </SettingsSection>

          <SettingsSection variant="plain" title="语言与方式">
            <Card>
              <ListRow
                title="原文语言"
                value={translationLanguageLabel(prefs.sourceLanguage)}
                trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
                onClick={() => setLanguagePicker('source')}
              />
              <ListRow
                title="译文语言"
                value={translationLanguageLabel(prefs.targetLanguage)}
                trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
                onClick={() => setLanguagePicker('target')}
              />
              <ListRow
                title="翻译服务"
                value={translationProviderLabel(prefs.provider)}
                onClick={onOpenProvider}
              />
              {prefs.provider === 'openai' ? (
                <ListRow
                  title="AI 提供商与模型"
                  value="去 AI 服务配置"
                  onClick={onOpenAi}
                />
              ) : null}
            </Card>
          </SettingsSection>
        </>
      )}

      <OptionPickerDialog
        open={languagePicker === 'source'}
        title="选择原文语言"
        value={prefs.sourceLanguage}
        options={TRANSLATION_SOURCE_LANGUAGES}
        onCancel={() => setLanguagePicker(null)}
        onChange={(sourceLanguage) => {
          const targetLanguage =
            sourceLanguage !== 'auto' && sourceLanguage === prefs.targetLanguage
              ? sourceLanguage === 'en'
                ? 'zh-Hans'
                : 'en'
              : prefs.targetLanguage
          onChange({ ...prefs, sourceLanguage, targetLanguage })
          setLanguagePicker(null)
        }}
      />
      <OptionPickerDialog
        open={languagePicker === 'target'}
        title="选择译文语言"
        value={prefs.targetLanguage}
        options={TRANSLATION_LANGUAGES}
        onCancel={() => setLanguagePicker(null)}
        onChange={(targetLanguage) => {
          const sourceLanguage =
            prefs.sourceLanguage !== 'auto' && targetLanguage === prefs.sourceLanguage
              ? targetLanguage === 'en'
                ? 'zh-Hans'
                : 'en'
              : prefs.sourceLanguage
          onChange({ ...prefs, sourceLanguage, targetLanguage })
          setLanguagePicker(null)
        }}
      />
    </SettingsShell>
  )
}
