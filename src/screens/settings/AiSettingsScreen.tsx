import { ChevronRight, Plus, ServerCog } from 'lucide-react'

import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import {
  aiProviderById,
  createAiProviderId,
  withLegacyOpenAiMirror,
} from '../../features/translation/aiConfig'
import type { TranslationPrefs } from '../../features/translation/types'

interface Props {
  prefs: TranslationPrefs
  onChange: (prefs: TranslationPrefs) => void
  onOpenEditor: (route: { providerId?: string; feature?: 'translation' | 'speedRead' }) => void
  onBack: () => void
}

/**
 * S-5 AI 服务：提供商与功能模型都用列表行，编辑/开关在「AI 提供商」子页。
 * 配置多个提供商后列表会变长，这是允许超过一屏的例外页。
 */
export function AiSettingsScreen({ prefs, onChange, onOpenEditor, onBack }: Props) {
  const { providers, translation, speedRead } = prefs.ai
  const translationProvider = aiProviderById(prefs.ai, translation.providerId)
  const speedReadProvider = aiProviderById(prefs.ai, speedRead.providerId)

  const addProvider = () => {
    const id = createAiProviderId(providers.map((provider) => provider.id))
    onChange(withLegacyOpenAiMirror({
      ...prefs,
      ai: {
        ...prefs.ai,
        providers: [
          ...providers,
          {
            id,
            name: `AI 提供商 ${providers.length + 1}`,
            endpoint: '',
            apiKey: '',
            capabilities: { tts: false },
          },
        ],
      },
    }))
    onOpenEditor({ providerId: id })
  }

  return (
    <SettingsShell title="AI 服务" onBack={onBack}>
      <SettingsSection variant="plain" title="AI 提供商">
        <Card>
          {providers.map((provider, index) => (
            <ListRow
              key={provider.id}
              icon={<ServerCog size={20} strokeWidth={1.7} />}
              title={provider.name || `AI 提供商 ${index + 1}`}
              value={provider.endpoint || '尚未填写 Base URL'}
              trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
              onClick={() => onOpenEditor({ providerId: provider.id })}
            />
          ))}
          <ListRow
            icon={<Plus size={20} strokeWidth={1.7} />}
            title="添加 AI 提供商"
            onClick={addProvider}
          />
        </Card>
      </SettingsSection>

      <SettingsSection variant="plain" title="功能模型">
        <Card>
          <ListRow
            title="AI 翻译"
            value={translation.model
              ? `${translationProvider.name} · ${translation.model}`
              : `${translationProvider.name} · 未选模型`}
            trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
            onClick={() => onOpenEditor({ feature: 'translation' })}
          />
          <ListRow
            title="AI 速读"
            value={speedRead.model
              ? `${speedReadProvider.name} · ${speedRead.model}`
              : `${speedReadProvider.name} · 未选模型`}
            trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
            onClick={() => onOpenEditor({ feature: 'speedRead' })}
          />
        </Card>
      </SettingsSection>

      <SettingsHint>
        AI 功能使用你自己的 OpenAI 兼容接口（BYOK）。密钥只保存在本机安全存储，
        翻译与速读共用提供商，但模型各自选择。朗读页的 AI 语音会读取这里的 TTS 能力开关。
      </SettingsHint>
    </SettingsShell>
  )
}
