import { useState } from 'react'
import { RotateCcw } from 'lucide-react'

import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { SettingsTextArea } from '../../components/SettingsField'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import type { ProxyPrefs } from '../../features/proxy/types'

interface Props {
  prefs: ProxyPrefs
  onChange: (prefs: ProxyPrefs) => void
  onBack: () => void
}

function splitDomains(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\n,，;\s]+/)
        .map((domain) => domain.trim().toLowerCase())
        .filter(Boolean),
    ),
  ]
}

/** 智能分流的高级规则：直连白名单与强制代理域名。 */
export function ProxyDomainsScreen({ prefs, onChange, onBack }: Props) {
  const [bypassDraft, setBypassDraft] = useState(prefs.customBypassDomains.join('\n'))
  const [proxyDraft, setProxyDraft] = useState(prefs.customProxyDomains.join('\n'))

  const commit = (next: Partial<ProxyPrefs>) => onChange({ ...prefs, ...next })

  return (
    <SettingsShell title="域名规则" onBack={onBack}>
      <SettingsSection variant="plain" title="直连白名单">
        <Card>
          <div className="px-4 py-3">
            <SettingsTextArea
              label="这些域名始终直连"
              value={bypassDraft}
              placeholder="example.com, mycdn.org"
              rows={3}
              onChange={(text) => {
                setBypassDraft(text)
                commit({ customBypassDomains: splitDomains(text) })
              }}
            />
          </div>
        </Card>
      </SettingsSection>

      <SettingsSection variant="plain" title="强制代理">
        <Card>
          <div className="px-4 py-3">
            <SettingsTextArea
              label="这些域名始终走代理"
              value={proxyDraft}
              placeholder="blocked-site.com"
              rows={3}
              onChange={(text) => {
                setProxyDraft(text)
                commit({ customProxyDomains: splitDomains(text) })
              }}
            />
          </div>
        </Card>
      </SettingsSection>

      <SettingsSection variant="plain">
        <Card>
          <ListRow
            icon={<RotateCcw size={20} strokeWidth={1.7} />}
            title="恢复默认规则"
            onClick={() => {
              setBypassDraft('')
              setProxyDraft('')
              commit({ customBypassDomains: [], customProxyDomains: [] })
            }}
          />
        </Card>
      </SettingsSection>

      <SettingsHint>逗号或换行分隔；只对「智能分流」模式生效。</SettingsHint>
    </SettingsShell>
  )
}
