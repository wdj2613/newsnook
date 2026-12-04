import { useEffect, useState } from 'react'
import { Check, Eye, EyeOff, LoaderCircle, Wifi } from 'lucide-react'

import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { OptionPickerDialog } from '../../components/ConfirmDialog'
import { SettingsField, SettingsFieldStack } from '../../components/SettingsField'
import { SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { TRANSLATION_PROVIDERS } from '../../features/translation/config'
import { createTranslationProvider } from '../../features/translation/providers'
import { listOpenAiModels } from '../../features/translation/openai'
import type {
  CloudTranslationConfig,
  TranslationPrefs,
} from '../../features/translation/types'

interface Props {
  prefs: TranslationPrefs
  onChange: (prefs: TranslationPrefs) => void
  onBack: () => void
}

type AsyncState = 'idle' | 'working' | 'success' | 'error'

function ConcurrencyField({
  value,
  max,
  onCommit,
}: {
  value: number
  max: number
  onCommit: (value: number) => void
}) {
  const [draft, setDraft] = useState(() => String(value))

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  const commitIfValid = (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) return false
    const parsed = Number(trimmed)
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) return false
    onCommit(parsed)
    return true
  }

  return (
    <SettingsField
      label="最大并发"
      type="number"
      min={1}
      max={max}
      value={draft}
      placeholder="2"
      onChange={(raw) => {
        setDraft(raw)
        void commitIfValid(raw)
      }}
      onBlur={() => {
        if (!commitIfValid(draft)) setDraft(String(value))
      }}
    />
  )
}

/**
 * 翻译服务子页：提供商选择与云端凭据。
 * 译文呈现、语言与自动翻译开关留在「翻译与百科」一级页。
 */
export function TranslationProviderScreen({ prefs, onChange, onBack }: Props) {
  const [showKey, setShowKey] = useState(false)
  const [testState, setTestState] = useState<AsyncState>('idle')
  const [testMessage, setTestMessage] = useState('')
  const [modelListState, setModelListState] = useState<AsyncState>('idle')
  const [modelListMessage, setModelListMessage] = useState('')
  const [modelPickerOpen, setModelPickerOpen] = useState(false)
  const [remoteModels, setRemoteModels] = useState<string[]>([])

  const activeCloud = prefs.provider === 'openai' ? null : prefs.cloud[prefs.provider]
  const apiKeyOptional = prefs.provider === 'deeplx'

  const updateCloud = (patch: Partial<CloudTranslationConfig>) => {
    onChange({
      ...prefs,
      cloud: {
        ...prefs.cloud,
        [prefs.provider]: { ...prefs.cloud[prefs.provider], ...patch },
      },
    })
    setTestState('idle')
    setTestMessage('')
  }

  const testCloud = async () => {
    setTestState('working')
    setTestMessage('正在连接…')
    try {
      const provider = createTranslationProvider(prefs.provider, prefs.cloud[prefs.provider])
      const [translated] = await provider.translate({
        texts: ['The world is full of stories.'],
        sourceLanguage: prefs.sourceLanguage,
        targetLanguage: prefs.targetLanguage,
      })
      setTestState('success')
      setTestMessage(`连接成功 · ${translated}`)
    } catch (error) {
      setTestState('error')
      setTestMessage(error instanceof Error ? error.message : '连接失败')
    }
  }

  const fetchOpenAiModels = async () => {
    if (!activeCloud) return
    setModelListState('working')
    setModelListMessage('正在拉取模型列表…')
    try {
      const models = await listOpenAiModels(activeCloud)
      setRemoteModels(models)
      setModelPickerOpen(true)
      setModelListState('success')
      setModelListMessage(models.length ? `已获取 ${models.length} 个模型` : '列表为空，请手填 Model')
    } catch (error) {
      setModelListState('error')
      setModelListMessage(error instanceof Error ? error.message : '拉取模型失败')
    }
  }

  return (
    <SettingsShell title="翻译服务" onBack={onBack}>
      <SettingsSection variant="plain">
        <Card>
          {TRANSLATION_PROVIDERS.map((provider) => {
            const checked = prefs.provider === provider.id
            return (
              <ListRow
                key={provider.id}
                title={provider.label}
                description={provider.caption}
                onClick={() => {
                  onChange({ ...prefs, provider: provider.id })
                  setTestState('idle')
                  setTestMessage('')
                }}
                trailing={checked ? <Check size={16} strokeWidth={2.2} className="text-accent" aria-hidden /> : undefined}
                ariaLabel={`翻译服务：${provider.label}`}
              />
            )
          })}
        </Card>
      </SettingsSection>

      {activeCloud ? (
        <SettingsSection variant="plain" title="凭据">
          <Card>
            <SettingsFieldStack>
              <SettingsField
                label={prefs.provider === 'deeplx' ? 'DeepLX API URL' : prefs.provider === 'openai' ? 'Base URL' : 'API URL'}
                value={activeCloud.endpoint}
                placeholder={prefs.provider === 'deeplx' ? 'https://你的服务/translate' : 'https://api.example.com/v1'}
                onChange={(endpoint) => updateCloud({ endpoint })}
              />
              <SettingsField
                label={apiKeyOptional ? '访问令牌（可选）' : 'API Key'}
                value={activeCloud.apiKey}
                type={showKey ? 'text' : 'password'}
                placeholder={apiKeyOptional ? 'URL 已包含令牌时可留空' : '仅保存在这台设备'}
                onChange={(apiKey) => updateCloud({ apiKey })}
                suffix={(
                  <Button
                    variant="icon"
                    aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                    onClick={() => setShowKey((value) => !value)}
                  >
                    {showKey ? <EyeOff size={20} strokeWidth={1.7} aria-hidden /> : <Eye size={20} strokeWidth={1.7} aria-hidden />}
                  </Button>
                )}
              />
              {prefs.provider === 'deeplx' ? (
                <ConcurrencyField
                  value={activeCloud.concurrency ?? 2}
                  max={5}
                  onCommit={(concurrency) => updateCloud({ concurrency })}
                />
              ) : null}
              {prefs.provider === 'azure' ? (
                <SettingsField
                  label="Azure 区域（可选）"
                  value={activeCloud.region ?? ''}
                  placeholder="例如 eastasia"
                  onChange={(region) => updateCloud({ region })}
                />
              ) : null}
              {prefs.provider === 'openai' ? (
                <>
                  <SettingsField
                    label="模型"
                    value={activeCloud.model ?? ''}
                    placeholder="例如 gpt-4o-mini"
                    onChange={(model) => updateCloud({ model })}
                  />
                  <ConcurrencyField
                    value={activeCloud.concurrency ?? 2}
                    max={10}
                    onCommit={(concurrency) => updateCloud({ concurrency })}
                  />
                  <Button
                    block
                    disabled={
                      modelListState === 'working' ||
                      !activeCloud.endpoint.trim() ||
                      !activeCloud.apiKey.trim()
                    }
                    onClick={() => void fetchOpenAiModels()}
                  >
                    {modelListState === 'working' ? '拉取中…' : '拉取模型列表'}
                  </Button>
                  {modelListMessage ? (
                    <p className={`text-ui leading-relaxed ${modelListState === 'error' ? 'text-danger' : 'text-secondary'}`}>
                      {modelListMessage}
                    </p>
                  ) : null}
                </>
              ) : null}
              <Button
                block
                disabled={
                  testState === 'working' ||
                  !activeCloud.endpoint.trim() ||
                  (!apiKeyOptional && !activeCloud.apiKey.trim()) ||
                  (prefs.provider === 'openai' && !(activeCloud.model ?? '').trim())
                }
                icon={testState === 'working' ? <LoaderCircle size={18} className="animate-spin" /> : <Wifi size={18} />}
                onClick={() => void testCloud()}
              >
                测试连接
              </Button>
              {testMessage ? (
                <p className={`text-ui leading-relaxed ${testState === 'error' ? 'text-danger' : 'text-secondary'}`}>
                  {testMessage}
                </p>
              ) : null}
            </SettingsFieldStack>
          </Card>
        </SettingsSection>
      ) : null}

      <OptionPickerDialog
        open={modelPickerOpen && remoteModels.length > 0}
        title="选择模型"
        value={(activeCloud?.model && remoteModels.includes(activeCloud.model) ? activeCloud.model : remoteModels[0]) as string}
        options={remoteModels.map((id) => ({ id, label: id }))}
        onCancel={() => setModelPickerOpen(false)}
        onChange={(model) => {
          updateCloud({ model })
          setModelPickerOpen(false)
        }}
      />
    </SettingsShell>
  )
}
