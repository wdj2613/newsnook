import { useMemo } from 'react'

import { SettingsShell } from '../../components/SettingsShell'
import { aiProviderById } from '../../features/translation/aiConfig'
import type { TranslationPrefs } from '../../features/translation/types'
import { AiProviderSettings } from './AiProviderSettings'

interface Props {
  prefs: TranslationPrefs
  onChange: (prefs: TranslationPrefs) => void
  onBack: () => void
}

export function AiSettingsScreen({ prefs, onChange, onBack }: Props) {
  const summary = useMemo(() => {
    const { providers, translation, speedRead } = prefs.ai
    const translationProvider = aiProviderById(prefs.ai, translation.providerId)
    const speedReadProvider = aiProviderById(prefs.ai, speedRead.providerId)
    return `${providers.length} 个提供商 · 翻译 ${translationProvider.name} · 速读 ${speedReadProvider.name}`
  }, [prefs.ai])

  return (
    <SettingsShell title="AI" meta={summary} onBack={onBack}>
      <AiProviderSettings prefs={prefs} onChange={onChange} />
    </SettingsShell>
  )
}
