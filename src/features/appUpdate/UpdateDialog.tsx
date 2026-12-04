import { MarkdownBody } from '../../components/MarkdownBody'
import { useHardwareBackLayer } from '../../hooks/useHardwareBackLayer'

import { channelName, formatVersionString, releaseLabel } from './channel'
import { isChannelSwitch } from './identity'
import type { LatestReleaseInfo } from './types'

const DIALOG_CANCEL_CLASS =
  'rounded-full border border-rule bg-transparent px-4 py-1.5 font-mono text-meta text-secondary transition-colors hover:text-primary'

const DIALOG_CONFIRM_CLASS =
  'rounded-full bg-accent-strong px-4 py-1.5 font-mono text-meta font-semibold text-accent-on transition-opacity hover:opacity-90 disabled:opacity-35'

type Props = {
  open: boolean
  release: LatestReleaseInfo | null
  localVersion: string
  onUpdate: () => void
  onLater: () => void
  onSkip: () => void
  allowPermanentSkip?: boolean
}

/** 发现新版本弹框：立即更新 / 稍后 / 跳过此版本；同版本换渠道时改为「切换渠道」 */
export function UpdateDialog({ open, release, localVersion, onUpdate, onLater, onSkip, allowPermanentSkip = false }: Props) {
  useHardwareBackLayer(open && Boolean(release), () => {
    onLater()
    return true
  })
  if (!open || !release) return null

  const switching = isChannelSwitch(localVersion, release.version)
  const targetChannel = channelName(release.track)

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-canvas/60 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={onLater}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-update-title"
        className="w-full max-w-sm rounded-card border border-rule bg-raised p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id="app-update-title" className="font-display text-heading font-normal text-primary">
          {switching ? `切换到${targetChannel}` : `发现新版本 v${releaseLabel(release)}`}
        </h3>
        <div className="mt-2 text-meta leading-relaxed text-secondary">
          <p>
            当前 v{formatVersionString(localVersion)} → {targetChannel} v{releaseLabel(release)}
          </p>
          {release.notes ? (
            <MarkdownBody markdown={release.notes} className="mt-2 max-h-40 overflow-y-auto text-meta" />
          ) : null}
        </div>
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button type="button" onClick={onLater} className={DIALOG_CANCEL_CLASS}>
            稍后提醒
          </button>
          <button type="button" onClick={onUpdate} className={DIALOG_CONFIRM_CLASS}>
            {switching ? '开始切换' : '立即更新'}
          </button>
        </div>
        {allowPermanentSkip ? (
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={onSkip}
              className="font-body text-meta text-secondary transition-colors hover:text-secondary"
            >
              不再提醒此版本
            </button>
          </div>
        ) : (
          <p className="mt-3 text-center font-body text-label leading-relaxed text-secondary">
            稍后仍可从“我的 → 关于 → 检查更新”继续更新
          </p>
        )}
      </div>
    </div>
  )
}
