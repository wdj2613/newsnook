/**
 * 偏好里 API Key 等 Secret 字段的读写与迁移。
 * 来自上游同步投影模块中与同步协议无关、但偏好持久化必须复用的部分：
 * 同步改为 WebDAV 后不再需要实体投影，但 SecureStore 迁移/回填仍依赖这些字段描述。
 */
import type { Preferences } from '../../sources/preferences'
import type { CloudTranslationProviderId } from '../translation/types'

export const CLOUD_TRANSLATION_PROVIDER_IDS: CloudTranslationProviderId[] = [
  'google',
  'azure',
  'deepl',
  'deeplx',
  'openai',
]

export const PROXY_URL_SECRET_KEY = 'proxy.url'

export function translationSecretKey(provider: CloudTranslationProviderId): string {
  return `translation.${provider}.apiKey`
}

export const LEGACY_OPENAI_SECRET_KEY = translationSecretKey('openai')

export function aiProviderSecretKey(providerId: string): string {
  return `ai.provider.${providerId}.apiKey`
}

/**
 * Secret 在 `Preferences` 里的落点。
 *
 * 同步、Keystore 迁移与运行时回填共用字段描述。AI Provider 是动态列表，
 * 因此通过 `secretFieldsFor` 在运行时补入，不把 Provider id 写死在存储层。
 */
export interface SecretField {
  key: string
  read: (prefs: Preferences) => string
  write: (prefs: Preferences, value: string) => Preferences
}

export const SECRET_FIELDS: readonly SecretField[] = [
  ...CLOUD_TRANSLATION_PROVIDER_IDS.map((provider) => ({
    key: translationSecretKey(provider),
    read: (prefs: Preferences) => prefs.translation.cloud[provider]?.apiKey ?? '',
    write: (prefs: Preferences, value: string): Preferences => ({
      ...prefs,
      translation: {
        ...prefs.translation,
        cloud: {
          ...prefs.translation.cloud,
          [provider]: { ...prefs.translation.cloud[provider], apiKey: value },
        },
      },
    }),
  })),
  {
    key: PROXY_URL_SECRET_KEY,
    read: (prefs: Preferences) => prefs.proxy.proxyUrl ?? '',
    write: (prefs: Preferences, value: string): Preferences => ({
      ...prefs,
      proxy: { ...prefs.proxy, proxyUrl: value },
    }),
  },
]

function aiSecretField(providerId: string): SecretField {
  return {
    key: aiProviderSecretKey(providerId),
    read: (prefs) =>
      prefs.translation.ai.providers.find((provider) => provider.id === providerId)?.apiKey ?? '',
    write: (prefs, value) => ({
      ...prefs,
      translation: {
        ...prefs.translation,
        ai: {
          ...prefs.translation.ai,
          providers: prefs.translation.ai.providers.map((provider) =>
            provider.id === providerId ? { ...provider, apiKey: value } : provider,
          ),
        },
      },
    }),
  }
}

export function secretFieldsFor(prefs: Preferences): readonly SecretField[] {
  return [
    ...SECRET_FIELDS,
    ...prefs.translation.ai.providers.map((provider) => aiSecretField(provider.id)),
  ]
}

/** 当前偏好里所有非空 Secret；空值不出现在结果里 */
export function collectSecrets(prefs: Preferences): Record<string, string> {
  const values: Record<string, string> = {}
  for (const field of secretFieldsFor(prefs)) {
    const value = field.read(prefs)
    if (value) values[field.key] = value
  }
  return values
}

/** 把 Secret 字段清空，用于落盘前的净化（明文只留在内存与 Keystore） */
export function stripSecrets(prefs: Preferences): Preferences {
  let next = prefs
  for (const field of secretFieldsFor(prefs)) {
    if (field.read(next)) next = field.write(next, '')
  }
  return next
}

/** 把安全存储里的明文回填到运行时偏好；缺失的键保持原值不动 */
export function applySecrets(prefs: Preferences, values: Record<string, string>): Preferences {
  let next = prefs
  for (const field of secretFieldsFor(prefs)) {
    const value = values[field.key]
    if (typeof value === 'string' && value !== field.read(next)) next = field.write(next, value)
  }
  return next
}

/** 旧客户端只有 translation.openai.apiKey；新动态 Secret 缺失时再定向补到当前 AI 翻译 Provider。 */
export function applyLegacyOpenAiSecretFallback(
  prefs: Preferences,
  values: Record<string, string>,
): Preferences {
  const selectedId = prefs.translation.ai.translation.providerId
  const selectedKey = aiProviderSecretKey(selectedId)
  const legacyValue = values[LEGACY_OPENAI_SECRET_KEY]
  if (typeof legacyValue !== 'string' || !legacyValue || typeof values[selectedKey] === 'string') {
    return prefs
  }
  return aiSecretField(selectedId).write(prefs, legacyValue)
}
