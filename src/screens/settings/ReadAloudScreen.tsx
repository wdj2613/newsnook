import { useEffect, useMemo, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { ChevronRight } from 'lucide-react'

import { Card } from '../../components/Card'
import {
  OptionPickerDialog,
  PromptDialog,
  type OptionPickerItem,
} from '../../components/ConfirmDialog'
import { ListRow } from '../../components/ListRow'
import { SegmentedControl } from '../../components/SegmentedControl'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { ToggleSwitch } from '../../components/ToggleSwitch'
import {
  DEFAULT_READ_ALOUD_PREFS,
  readAloudEngineLabel,
} from '../../features/readAloud/config'
import { getReadAloudService } from '../../features/readAloud/service'
import type {
  ReadAloudAudioFormat,
  ReadAloudPrefs,
  ReadAloudTtsProtocol,
  ReadAloudVoice,
} from '../../features/readAloud/types'
import type { AiPrefs } from '../../features/translation/types'

interface Props {
  prefs: ReadAloudPrefs
  ai: AiPrefs
  onChange: (prefs: ReadAloudPrefs) => void
  onBack: () => void
  onOpenAiSettings: () => void
}

const FORMATS: ReadAloudAudioFormat[] = ['mp3', 'opus', 'aac', 'flac', 'wav']

type PickerKind = 'system-voice' | 'provider' | 'protocol' | 'format' | null

function sameLanguage(left: string, right: string): number {
  const a = left.toLowerCase()
  const b = right.toLowerCase()
  if (a === b) return 0
  if (a.split('-')[0] === b.split('-')[0]) return 1
  return 2
}

function systemVoiceOptions(
  voices: ReadAloudVoice[],
  currentLanguage: string,
): OptionPickerItem[] {
  const ordered = [...voices].sort((left, right) => {
    const language =
      sameLanguage(left.lang, currentLanguage) - sameLanguage(right.lang, currentLanguage)
    if (language !== 0) return language
    if (left.local !== right.local) return left.local ? -1 : 1
    const locale = left.lang.localeCompare(right.lang)
    return locale || left.name.localeCompare(right.name)
  })

  return [
    {
      id: '',
      label: '跟随系统默认',
      description: '由系统 TTS 引擎自动选择当前语言 Voice',
    },
    ...ordered.map((voice) => ({
      id: voice.id,
      label: voice.name || voice.lang || '系统语音',
      description: [
        voice.lang || '未知语言',
        voice.local ? '本地' : '联网',
        voice.engineName,
      ]
        .filter(Boolean)
        .join(' · '),
    })),
  ]
}

function formatDescription(format: ReadAloudAudioFormat): string {
  if (format === 'mp3') return '兼容性最好，推荐默认使用'
  if (format === 'opus') return '体积较小，适合网络传输'
  if (format === 'aac') return '移动端兼容性较好'
  if (format === 'wav') return '无压缩，体积较大'
  return '无损压缩，体积较大'
}

export function ReadAloudScreen({
  prefs,
  ai,
  onChange,
  onBack,
  onOpenAiSettings,
}: Props) {
  const [voices, setVoices] = useState<ReadAloudVoice[]>([])
  const [voiceState, setVoiceState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [voiceMessage, setVoiceMessage] = useState('')
  const [picker, setPicker] = useState<PickerKind>(null)
  const [modelPromptOpen, setModelPromptOpen] = useState(false)
  const [customVoicePromptOpen, setCustomVoicePromptOpen] = useState(false)

  const ttsProviders = useMemo(
    () => ai.providers.filter((provider) => provider.capabilities.tts),
    [ai.providers],
  )
  const selectedAiProvider =
    ttsProviders.find((provider) => provider.id === prefs.ai.providerId) ?? ttsProviders[0]

  const currentLanguage =
    typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'zh-CN'

  const voiceOptions = useMemo(
    () => systemVoiceOptions(voices, currentLanguage),
    [currentLanguage, voices],
  )
  const selectedSystemVoice =
    voiceOptions.find((option) => option.id === prefs.systemVoiceId) ?? voiceOptions[0]

  const providerOptions = useMemo<OptionPickerItem[]>(
    () => ttsProviders.map((provider) => ({
      id: provider.id,
      label: provider.name,
      description: provider.endpoint || '尚未填写 Base URL',
    })),
    [ttsProviders],
  )

  const protocolOptions = useMemo<OptionPickerItem<ReadAloudTtsProtocol>[]>(
    () => [
      {
        id: 'audio-speech',
        label: 'Audio Speech',
        description: '/v1/audio/speech · OpenAI-compatible TTS',
      },
      {
        id: 'chat-completions',
        label: 'Chat Completions Audio',
        description: '/v1/chat/completions · MiMo V2.5 等',
      },
    ],
    [],
  )
  const selectedProtocol =
    protocolOptions.find((option) => option.id === prefs.ai.protocol) ?? protocolOptions[0]

  const formatOptions = useMemo<OptionPickerItem<ReadAloudAudioFormat>[]>(
    () => FORMATS.map((format) => ({
      id: format,
      label: format.toUpperCase(),
      description: formatDescription(format),
    })),
    [],
  )

  useEffect(() => {
    if (prefs.engine === 'ai') return
    let alive = true
    setVoiceState('loading')
    setVoiceMessage('')
    void getReadAloudService()
      .listVoices({ ...DEFAULT_READ_ALOUD_PREFS, engine: 'system' }, ai)
      .then((list) => {
        if (!alive) return
        setVoices(list)
        setVoiceState('ready')
      })
      .catch((error) => {
        if (!alive) return
        setVoices([])
        setVoiceState('error')
        setVoiceMessage(error instanceof Error ? error.message : '无法读取系统语音')
      })
    return () => { alive = false }
  }, [ai, prefs.engine])

  const engineCaption =
    prefs.engine === 'auto'
      ? `自动 · ${Capacitor.getPlatform() === 'android' ? 'Android 系统语音' : 'Web Speech'}`
      : readAloudEngineLabel(prefs.engine)

  return (
    <>
      <SettingsShell title="朗读" onBack={onBack}>
        <SettingsSection variant="plain" title="朗读引擎">
          <Card>
            <div className="px-4 py-3">
              <SegmentedControl
                label="朗读引擎"
                options={[
                  { label: '自动', value: 'auto' },
                  { label: '系统语音', value: 'system' },
                  { label: 'AI 语音', value: 'ai' },
                ]}
                value={prefs.engine}
                onChange={(engine) => onChange({ ...prefs, engine })}
              />
              <p className="mt-2 text-ui text-secondary">
                {engineCaption}。系统语音免费且优先本地；AI 高品质语音需要联网并使用你自己的 Provider。
              </p>
            </div>
          </Card>
        </SettingsSection>

        <SettingsSection variant="plain" title="播放">
          <Card>
            {prefs.engine === 'ai' && prefs.ai.protocol === 'chat-completions' ? (
              <ListRow
                title="语速"
                description="Chat Completions Audio 不发送 speed 参数，语速由模型或 Provider 决定"
              />
            ) : (
              <div className="px-4 py-3">
                <div className="flex items-center justify-between">
                  <span className="text-ui text-primary">语速</span>
                  <span className="text-ui text-secondary">{prefs.rate.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="2.5"
                  step="0.05"
                  value={prefs.rate}
                  aria-label="语速"
                  onChange={(event) => onChange({ ...prefs, rate: Number(event.target.value) })}
                  className="mt-2 w-full accent-[var(--accent)]"
                />
              </div>
            )}
            {prefs.engine !== 'ai' ? (
              <div className="px-4 py-3">
                <div className="flex items-center justify-between">
                  <span className="text-ui text-primary">音调</span>
                  <span className="text-ui text-secondary">{prefs.pitch.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="2"
                  step="0.05"
                  value={prefs.pitch}
                  aria-label="音调"
                  onChange={(event) => onChange({ ...prefs, pitch: Number(event.target.value) })}
                  className="mt-2 w-full accent-[var(--accent)]"
                />
              </div>
            ) : null}
            <ListRow
              title="自动连续朗读"
              description="当前段结束后自动进入下一段"
              trailing={(
                <ToggleSwitch
                  checked={prefs.autoContinue}
                  label="自动连续朗读"
                  onChange={() => onChange({ ...prefs, autoContinue: !prefs.autoContinue })}
                />
              )}
            />
          </Card>
        </SettingsSection>

        {prefs.engine !== 'ai' ? (
          <SettingsSection variant="plain" title="系统语音">
            <Card>
              <ListRow
                title="声音"
                value={selectedSystemVoice?.label ?? '跟随系统默认'}
                description={selectedSystemVoice?.description}
                trailing={<ChevronRight size={16} strokeWidth={1.7} aria-hidden />}
                onClick={() => setPicker('system-voice')}
                disabled={voiceState === 'loading'}
              />
            </Card>
            {voiceMessage ? <p className="px-4 pt-2 text-ui text-danger">{voiceMessage}</p> : null}
            <SettingsHint>
              Android 使用系统安装的 TTS 引擎；Web 使用浏览器暴露的 SpeechSynthesis 声音。
              列表按当前语言与本地 Voice 优先排序，也可以直接搜索语言或 Voice 名称。
            </SettingsHint>
          </SettingsSection>
        ) : (
          <SettingsSection variant="plain" title="AI 语音">
            <Card>
              {ttsProviders.length ? (
                <>
                  <ListRow
                    title="AI Provider"
                    value={selectedAiProvider?.name ?? '未选择'}
                    description={selectedAiProvider?.endpoint || '尚未填写 Base URL'}
                    onClick={() => setPicker('provider')}
                  />
                  <ListRow
                    title="TTS 接口协议"
                    value={selectedProtocol?.label ?? 'Audio Speech'}
                    onClick={() => setPicker('protocol')}
                  />
                  <ListRow
                    title="Model"
                    value={prefs.ai.model || '未填写'}
                    onClick={() => setModelPromptOpen(true)}
                  />
                  <ListRow
                    title="Voice"
                    value={prefs.ai.voice || '未填写'}
                    onClick={() => setCustomVoicePromptOpen(true)}
                  />
                  <ListRow
                    title="音频格式"
                    value={prefs.ai.format.toUpperCase()}
                    description={prefs.ai.protocol === 'chat-completions'
                      ? 'MiMo V2.5 非流式文档使用 WAV；其它 Provider 请按其文档选择'
                      : formatDescription(prefs.ai.format)}
                    onClick={() => setPicker('format')}
                  />
                  <ListRow
                    title="管理 AI 提供商与 TTS 能力"
                    value="去 AI 服务"
                    onClick={onOpenAiSettings}
                  />
                </>
              ) : (
                <ListRow
                  title="还没有启用 TTS 的 AI 提供商"
                  description="在 AI 服务中打开对应提供商的「支持 AI TTS」开关"
                  onClick={onOpenAiSettings}
                />
              )}
            </Card>
            <SettingsHint>
              AI 朗读会把当前朗读段落发送到你选择的第三方 Provider，并可能产生 API 费用；
              播放的是 AI 生成语音，不是真人录音。
            </SettingsHint>
          </SettingsSection>
        )}
      </SettingsShell>

      <OptionPickerDialog
        open={picker === 'system-voice'}
        title="系统语音"
        value={prefs.systemVoiceId}
        options={voiceOptions}
        searchPlaceholder="搜索语言、Voice 名称…"
        emptyLabel="没有匹配的系统语音"
        onCancel={() => setPicker(null)}
        onChange={(systemVoiceId) => {
          onChange({ ...prefs, systemVoiceId })
          setPicker(null)
        }}
      />
      <OptionPickerDialog
        open={picker === 'provider'}
        title="AI Provider"
        value={selectedAiProvider?.id ?? ''}
        options={providerOptions}
        searchPlaceholder="搜索 Provider…"
        onCancel={() => setPicker(null)}
        onChange={(providerId) => {
          onChange({ ...prefs, ai: { ...prefs.ai, providerId } })
          setPicker(null)
        }}
      />
      <OptionPickerDialog
        open={picker === 'protocol'}
        title="TTS 接口协议"
        value={prefs.ai.protocol}
        options={protocolOptions}
        onCancel={() => setPicker(null)}
        onChange={(protocol) => {
          onChange({ ...prefs, ai: { ...prefs.ai, protocol } })
          setPicker(null)
        }}
      />
      <OptionPickerDialog
        open={picker === 'format'}
        title="AI TTS 音频格式"
        value={prefs.ai.format}
        options={formatOptions}
        onCancel={() => setPicker(null)}
        onChange={(format) => {
          onChange({ ...prefs, ai: { ...prefs.ai, format } })
          setPicker(null)
        }}
      />
      <PromptDialog
        open={modelPromptOpen}
        title="AI TTS Model"
        label="MODEL"
        defaultValue={prefs.ai.model}
        message="填写所选 Provider 文档要求的 TTS 模型名。"
        onCancel={() => setModelPromptOpen(false)}
        onConfirm={(model) => {
          onChange({ ...prefs, ai: { ...prefs.ai, model } })
          setModelPromptOpen(false)
        }}
      />
      <PromptDialog
        open={customVoicePromptOpen}
        title="AI TTS Voice"
        label="VOICE"
        defaultValue={prefs.ai.voice}
        message="填写所选 Provider 文档要求的 Voice ID。NewsNook 不预设任何 Voice 名称。"
        onCancel={() => setCustomVoicePromptOpen(false)}
        onConfirm={(voice) => {
          onChange({ ...prefs, ai: { ...prefs.ai, voice } })
          setCustomVoicePromptOpen(false)
        }}
      />
    </>
  )
}
