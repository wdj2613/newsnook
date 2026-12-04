import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { openContentLink } from '../../features/browser/browserOpen'

import { MarkdownBody } from '../../components/MarkdownBody'
import { Button } from '../../components/Button'
import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { SettingsHint, SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { fetchReleaseNotes, releaseTagUrl } from '../../features/appUpdate/github'

interface Props {
  onBack: () => void
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ok'; body: string; tagName: string }
  | { status: 'empty'; tagName: string }
  | { status: 'error'; message: string }

/** 展示当前安装版本对应的 GitHub Release 说明 */
export function ChangelogScreen({ onBack }: Props) {
  const version = __APP_VERSION__
  const [state, setState] = useState<LoadState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    void fetchReleaseNotes(version).then((result) => {
      if (cancelled) return
      if (result.status === 'ok') {
        setState({ status: 'ok', body: result.body, tagName: result.tagName })
        return
      }
      if (result.status === 'empty') {
        setState({ status: 'empty', tagName: result.tagName })
        return
      }
      setState({ status: 'error', message: result.message })
    })
    return () => {
      cancelled = true
    }
  }, [version])

  const releaseUrl = releaseTagUrl(version)

  return (
    <SettingsShell title="更新日志" onBack={onBack}>
      <SettingsSection variant="plain">
        <Card>
          <ListRow title="当前版本" value={`v${version}`} />
        </Card>
      </SettingsSection>
      <div className="page-x pt-2 pb-2">
        {state.status === 'loading' ? (
          <p className="font-body text-meta text-secondary">正在加载…</p>
        ) : null}

        {state.status === 'ok' ? <MarkdownBody markdown={state.body} /> : null}

        {state.status === 'empty' ? (
          <p className="text-ui leading-relaxed text-secondary">该版本暂无发布说明。</p>
        ) : null}

        {state.status === 'error' ? (
          <div className="space-y-3">
            <p className="text-ui leading-relaxed text-secondary">{state.message}</p>
            <Button
              onClick={() => {
                setState({ status: 'loading' })
                void fetchReleaseNotes(version).then((result) => {
                  if (result.status === 'ok') {
                    setState({ status: 'ok', body: result.body, tagName: result.tagName })
                    return
                  }
                  if (result.status === 'empty') {
                    setState({ status: 'empty', tagName: result.tagName })
                    return
                  }
                  setState({ status: 'error', message: result.message })
                })
              }}
            >
              重试
            </Button>
          </div>
        ) : null}
      </div>

      <SettingsHint>
        <button
          type="button"
          onClick={() => openContentLink(releaseUrl)}
          className="inline-flex items-center gap-1.5 text-left text-secondary transition-colors hover:text-secondary"
        >
          <ExternalLink size={12} strokeWidth={1.6} />
          <span>在 GitHub 查看完整 Release</span>
        </button>
      </SettingsHint>
    </SettingsShell>
  )
}
