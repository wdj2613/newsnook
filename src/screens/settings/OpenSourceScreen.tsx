import { ExternalLink } from 'lucide-react'
import { openContentLink } from '../../features/browser/browserOpen'

import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { SettingsSection, SettingsShell } from '../../components/SettingsShell'
import {
  APP_LICENSE,
  NATIVE_OSS_LICENSES,
  RUNTIME_OSS_LICENSES,
  type OssLicenseEntry,
} from '../../features/oss/licenses'

interface Props {
  onBack: () => void
}

function LicenseRow({ entry }: { entry: OssLicenseEntry }) {
  const description = [entry.license, entry.note].filter(Boolean).join(' · ')
  return (
    <ListRow
      title={entry.name}
      description={description}
      trailing={entry.url ? <ExternalLink size={16} strokeWidth={1.7} aria-hidden /> : undefined}
      onClick={entry.url ? () => openContentLink(entry.url!) : undefined}
    />
  )
}

/** 关于 → 开源许可：本软件协议与直接依赖清单 */
export function OpenSourceScreen({ onBack }: Props) {
  return (
    <SettingsShell title="开源许可" onBack={onBack}>
      <SettingsSection variant="plain" title="本软件">
        <p className="page-x pt-4 pb-2 font-body text-meta leading-relaxed text-secondary">
          本软件与第三方组件的许可清单。
        </p>
        <Card>
          <LicenseRow
            entry={{
              name: APP_LICENSE.name,
              license: APP_LICENSE.license,
              note: APP_LICENSE.notice,
              url: APP_LICENSE.url,
            }}
          />
        </Card>
      </SettingsSection>

      <SettingsSection variant="plain" title="运行时依赖">
        <Card>
          {RUNTIME_OSS_LICENSES.map((entry) => (
            <LicenseRow key={entry.name} entry={entry} />
          ))}
        </Card>
      </SettingsSection>

      <SettingsSection variant="plain" title="原生组件">
        <Card>
          {NATIVE_OSS_LICENSES.map((entry) => (
            <LicenseRow key={entry.name} entry={entry} />
          ))}
        </Card>
      </SettingsSection>
    </SettingsShell>
  )
}
