import { useEffect, useMemo, useState } from 'react'
import { ListRestart, LoaderCircle, Trash2 } from 'lucide-react'

import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ConfirmDialog, OptionPickerDialog, type OptionPickerItem } from '../../components/ConfirmDialog'
import { ListRow } from '../../components/ListRow'
import { SettingsField, SettingsFieldStack } from '../../components/SettingsField'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import {
  aiProviderById,
  resolveAiFeatureConfig,
  withLegacyOpenAiMirror,
  type AiFeatureId,
} from '../../features/translation/aiConfig'
import { listOpenAiModels } from '../../features/translation/openai'
import { createTranslationProvider } from '../../features/translation/providers'
import type { AiPrefs, AiProviderConfig, TranslationPrefs } from '../../features/translation/types'

interface Props {
  prefs: TranslationPrefs
  onChange: (prefs: TranslationPrefs) => void
  providerId?: string
  feature?: AiFeatureId
  onBack: () => void
}

type AsyncState = 'idle' | 'working' | 'success' | 'error'

const FEATURE_TITLE: Record<AiFeatureId, string> = {
  translation: 'AI 翻译',
  speedRead: 'AI 速读',
}

/**
 * AI 服务 › 提供商编辑 / 功能模型。
 * 开关与字段都在这一页完成，AI 服务首页只保留列表行。
 */
export function AiEditorScreen({ prefs, onChange, providerId, feature, onBack }: Props) {
  const [showKey, setShowKey] = useState(false)
  const [providerPickerOpen, setProviderPickerOpen] = useState(false)
  const [modelPickerOpen, setModelPickerOpen] = useState(false)
  const [remoteModels, setRemoteModels] = useState<string[]>([])
  const [listState, setListState] = useState<AsyncState>('idle')
  const [listMessage, setListMessage] = useState('')
  const [testState, setTestState] = useState<AsyncState>('idle')
  const [testMessage, setTestMessage] = useState('')
  const [concurrencyDraft, setConcurrencyDraft] = useState(() =>
    String(prefs.ai.translation.concurrency),
  )
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    setConcurrencyDraft(String(prefs.ai.translation.concurrency))
  }, [prefs.ai.translation.concurrency])

  const provider = providerId
    ? prefs.ai.providers.find((item) => item.id === providerId)
    : undefined
  const selection = feature ? prefs.ai[feature] : null
  const featureProvider = selection ? aiProviderById(prefs.ai, selection.providerId) : undefined

  const providerOptions: OptionPickerItem[] = useMemo(
    () => prefs.ai.providers.map((item) => ({
      id: item.id,
      label: item.name,
      description: item.endpoint || '尚未填写 Base URL',
    })),
    [prefs.ai.providers],
  )

  const commitAi = (ai: AiPrefs) => {
    onChange(withLegacyOpenAiMirror({ ...prefs, ai }))
    setTestState('idle')
    setTestMessage('')
  }

  const updateProvider = (patch: Partial<AiProviderConfig>) => {
    if (!provider) return
    commitAi({
      ...prefs.ai,
      providers: prefs.ai.providers.map((item) =>
        item.id === provider.id ? { ...item, ...patch } : item,
      ),
    })
    setListState('idle')
    setListMessage('')
  }

  const updateFeature = (patch: { providerId?: string; model?: string; concurrency?: number }) => {
    if (!feature) return
    if (feature === 'translation') {
      commitAi({
        ...prefs.ai,
        translation: { ...prefs.ai.translation, ...patch },
      })
      return
    }
    commitAi({
      ...prefs.ai,
      speedRead: {
        ...prefs.ai.speedRead,
        ...(patch.providerId !== undefined ? { providerId: patch.providerId } : {}),
        ...(patch.model !== undefined ? { model: patch.model } : {}),
      },
    })
  }

  const fetchModels = async () => {
    if (!feature) return
    setListState('working')
    setListMessage('正在拉取模型列表…')
    try {
      const models = await listOpenAiModels(resolveAiFeatureConfig(prefs, feature))
      setRemoteModels(models)
      setModelPickerOpen(models.length > 0)
      setListState('success')
      setListMessage(models.length ? `已获取 ${models.length} 个模型` : '模型列表为空，可直接填写 Model')
    } catch (error) {
      setListState('error')
      setListMessage(error instanceof Error ? error.message : '拉取模型失败')
    }
  }

  const testTranslation = async () => {
    setTestState('working')
    setTestMessage('正在连接…')
    try {
      const providerInstance = createTranslationProvider(
        'openai',
        resolveAiFeatureConfig(prefs, 'translation'),
      )
      const [translated] = await providerInstance.translate({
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

  const deleteProvider = () => {
    if (!provider || prefs.ai.providers.length <= 1) return
    const providers = prefs.ai.providers.filter((item) => item.id !== provider.id)
    const fallbackId = providers[0].id
    commitAi({
      providers,
      translation:
        prefs.ai.translation.providerId === provider.id
          ? { ...prefs.ai.translation, providerId: fallbackId, model: '' }
          : prefs.ai.translation,
      speedRead:
        prefs.ai.speedRead.providerId === provider.id
          ? { ...prefs.ai.speedRead, providerId: fallbackId, model: '' }
          : prefs.ai.speedRead,
    })
    setConfirmDelete(false)
    onBack()
  }

  if (!feature && !provider) {
    return (
      <SettingsShell title="AI 提供商" onBack={onBack}>
        <SettingsHint>该提供商已不存在。</SettingsHint>
      </SettingsShell>
    )
  }

  const title = feature ? FEATURE_TITLE[feature] : 'AI 提供商'

  return (
    <SettingsShell title={title} onBack={onBack}>
      {feature && selection ? (
        <SettingsSection variant="plain" title="功能模型">
          <Card>
            <ListRow
              title="AI 提供商"
              value={featureProvider?.name ?? '未选择'}
              onClick={() => setProviderPickerOpen(true)}
            />
            <div className="px-4 py-3">
              <SettingsFieldStack>
                <SettingsField
                  label="Model"
                  value={selection.model}
                  placeholder="例如 gpt-4.1-mini"
                  onChange={(model) => updateFeature({ model })}
                />
                {feature === 'translation' ? (
                  <SettingsField
                    label="最大并发"
                    type="number"
                    min={1}
                    max={10}
                    value={concurrencyDraft}
                    onChange={(raw) => {
                      setConcurrencyDraft(raw)
                      if (!raw.trim()) return
                      const value = Number(raw)
                      if (!Number.isInteger(value) || value < 1 || value > 10) return
                      updateFeature({ concurrency: value })
                    }}
                    onBlur={() => {
                      const value = Number(concurrencyDraft)
                      if (
                        !concurrencyDraft.trim() ||
                        !Number.isInteger(value) ||
                        value < 1 ||
                        value > 10
                      ) {
                        setConcurrencyDraft(String(prefs.ai.translation.concurrency))
                      }
                    }}
                  />
                ) : null}
                <Button
                  block
                  disabled={listState === 'working' || !featureProvider?.endpoint.trim() || !featureProvider?.apiKey.trim()}
                  icon={listState === 'working' ? <LoaderCircle size={18} className="animate-spin" /> : <ListRestart size={18} />}
                  onClick={() => void fetchModels()}
                >
                  拉取模型列表
                </Button>
                {listMessage ? (
                  <p className={`text-ui leading-relaxed ${listState === 'error' ? 'text-danger' : 'text-secondary'}`}>
                    {listMessage}
                  </p>
                ) : null}
                {feature === 'translation' ? (
                  <>
                    <Button
                      block
                      variant="primary"
                      disabled={
                        testState === 'working' ||
                        !featureProvider?.endpoint.trim() ||
                        !featureProvider?.apiKey.trim() ||
                        !selection.model.trim()
                      }
                      icon={testState === 'working' ? <LoaderCircle size={18} className="animate-spin" /> : undefined}
                      onClick={() => void testTranslation()}
                    >
                      测试 AI 翻译
                    </Button>
                    {testMessage ? (
                      <p className={`text-ui leading-relaxed ${testState === 'error' ? 'text-danger' : 'text-secondary'}`}>
                        {testMessage}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </SettingsFieldStack>
            </div>
          </Card>
        </SettingsSection>
      ) : (
        <SettingsSection variant="plain" title="提供商">
          <Card>
            <SettingsFieldStack>
              <SettingsField label="名称" value={provider!.name} placeholder="例如 OpenAI、自建网关" onChange={(name) => updateProvider({ name })} />
              <SettingsField label="Base URL" value={provider!.endpoint} placeholder="https://api.example.com/v1" onChange={(endpoint) => updateProvider({ endpoint })} />
              <SettingsField
                label="API Key"
                value={provider!.apiKey}
                type={showKey ? 'text' : 'password'}
                placeholder="仅密钥使用安全存储与加密同步"
                onChange={(apiKey) => updateProvider({ apiKey })}
                suffix={(
                  <Button
                    variant="icon"
                    aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                    onClick={() => setShowKey((value) => !value)}
                  >
                    <span className="text-ui text-secondary">{showKey ? '隐藏' : '显示'}</span>
                  </Button>
                )}
              />
            </SettingsFieldStack>
            <ListRow
              title="允许明文 HTTP API"
              description="仅 Android 原生请求可用；密钥和内容未经加密，仅对可信的自建服务开启"
              trailing={(
                <ToggleSwitch
                  checked={provider!.allowInsecureHttp === true}
                  label="允许明文 HTTP API"
                  onChange={() => updateProvider({ allowInsecureHttp: !(provider!.allowInsecureHttp === true) })}
                />
              )}
            />
            <ListRow
              title="支持 AI TTS"
              description="仅在该接口明确兼容 /audio/speech 时开启"
              trailing={(
                <ToggleSwitch
                  checked={provider!.capabilities.tts}
                  label="支持 AI TTS"
                  onChange={() => updateProvider({
                    capabilities: { ...provider!.capabilities, tts: !provider!.capabilities.tts },
                  })}
                />
              )}
            />
          </Card>
          <div className="px-4 pt-3">
            <Button
              block
              variant="danger"
              disabled={prefs.ai.providers.length <= 1}
              icon={<Trash2 size={18} strokeWidth={1.7} />}
              onClick={() => setConfirmDelete(true)}
            >
              删除此提供商
            </Button>
          </div>
          <SettingsHint>
            删除后，使用它的翻译与速读功能会自动切换到首个剩余提供商并清空模型选择。
          </SettingsHint>
        </SettingsSection>
      )}

      <OptionPickerDialog
        open={providerPickerOpen}
        title="AI 提供商"
        value={featureProvider?.id ?? ''}
        options={providerOptions}
        onCancel={() => setProviderPickerOpen(false)}
        onChange={(id) => {
          updateFeature({ providerId: id, model: '' })
          setProviderPickerOpen(false)
        }}
      />

      <OptionPickerDialog
        open={modelPickerOpen && remoteModels.length > 0}
        title="选择模型"
        value={selection?.model && remoteModels.includes(selection.model) ? selection.model : remoteModels[0]}
        options={remoteModels.map((model) => ({ id: model, label: model }))}
        onCancel={() => {
          setModelPickerOpen(false)
          setRemoteModels([])
        }}
        onChange={(model) => {
          updateFeature({ model })
          setModelPickerOpen(false)
          setRemoteModels([])
        }}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="删除 AI 提供商？"
        message={provider
          ? `将删除「${provider.name}」及其 API Key。使用它的功能会自动切换到首个剩余提供商并清空模型选择。`
          : ''}
        confirmLabel="删除"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={deleteProvider}
      />
    </SettingsShell>
  )
}
