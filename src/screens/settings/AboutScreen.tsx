import { useState } from 'react'
import { Compass, ExternalLink, RefreshCw, Scale, ScrollText } from 'lucide-react'

import { openContentLink } from '../../features/browser/browserOpen'
import { Card } from '../../components/Card'
import { ListRow } from '../../components/ListRow'
import { OptionPickerDialog, type OptionPickerItem } from '../../components/ConfirmDialog'
import { SettingsSection, SettingsShell } from '../../components/SettingsShell'
import { BrandLogo } from '../../components/BrandLogo'
import { channelName, formatBuildLabel } from '../../features/appUpdate/channel'
import type { UpdateTrack } from '../../features/appUpdate/types'
import type { ResolvedTheme } from '../../lib/theme'

interface Props {
  onBack: () => void
  resolvedTheme: ResolvedTheme
  updateSupported?: boolean
  updateCaption?: string
  hasUpdate?: boolean
  availableVersion?: string
  onCheckUpdate?: () => void
  onOpenChangelog?: () => void
  onOpenLicenses?: () => void
  /** 重新播放功能引导（回到「速闻」页开播，不清「看过」标记） */
  onReplayTour?: () => void
  /** 当前订阅的更新渠道；缺省跟随安装包构建渠道 */
  channel?: UpdateTrack
  /** 本机安装包的构建渠道，用于区分「订阅渠道」与「装的是什么」 */
  buildChannel?: UpdateTrack
  onSelectChannel?: (track: UpdateTrack) => void
  /** 调试版的 5 位提交 hash；正式版为空 */
  localCommit?: string
}

const CHANNEL_OPTIONS: OptionPickerItem<UpdateTrack>[] = [
  { id: 'stable', label: '正式版', description: '跟随最新正式发布' },
  { id: 'debug', label: '调试版', description: '与正式版同版本号，带 5 位提交，走 GitHub 预发布' },
]

const ABOUT_CONFIG = {
  appName: '有所闻X',
  appEnName: 'NewsNook',
  version: __APP_VERSION__,
  build: __APP_BUILD__,
  subtitle: '本地优先的新闻阅读客户端',
  repoUrl: 'https://github.com/wdj2613/newsnook',
}

function GithubIcon({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  )
}

/** S-9 关于：版本、更新、帮助、项目与声明。 */
export function AboutScreen({
  onBack,
  resolvedTheme,
  updateSupported = false,
  updateCaption,
  hasUpdate = false,
  onCheckUpdate,
  onOpenChangelog,
  onOpenLicenses,
  onReplayTour,
  channel,
  buildChannel,
  onSelectChannel,
  localCommit,
}: Props) {
  const [openError, setOpenError] = useState('')
  const [channelPickerOpen, setChannelPickerOpen] = useState(false)
  const versionLabel = formatBuildLabel(ABOUT_CONFIG.version, localCommit)
  const buildTrack: UpdateTrack = buildChannel ?? (localCommit ? 'debug' : 'stable')
  // 订阅渠道可以与本机安装包不同：切到调试版后，本机仍是正式包，直到更新安装完成。
  const subscriptionTrack: UpdateTrack = channel ?? buildTrack

  const openRepo = async () => {
    const opened = openContentLink(ABOUT_CONFIG.repoUrl)
    if (!opened) {
      try {
        await navigator.clipboard.writeText(ABOUT_CONFIG.repoUrl)
        setOpenError('链接已复制')
      } catch {
        setOpenError(ABOUT_CONFIG.repoUrl)
      }
    }
  }

  return (
    <SettingsShell title="关于" onBack={onBack}>
      <SettingsSection variant="plain" title="版本">
        <Card>
          <div className="flex items-center gap-4 px-4 py-4">
            <BrandLogo resolvedTheme={resolvedTheme} size={56} className="h-14 w-14 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-title font-semibold text-primary">
                {ABOUT_CONFIG.appName}
                <span className="ml-2 text-ui font-normal text-secondary">{ABOUT_CONFIG.appEnName}</span>
              </p>
              <p className="mt-0.5 text-ui text-secondary">{ABOUT_CONFIG.subtitle}</p>
              <p className="mt-1 text-label text-secondary">
                {`v${versionLabel}`} · {channelName(buildTrack)} · 构建 {ABOUT_CONFIG.build}
              </p>
            </div>
          </div>
        </Card>
      </SettingsSection>

      <SettingsSection variant="plain" title="更新">
        <Card>
          {updateSupported ? (
            <ListRow
              icon={<RefreshCw size={20} strokeWidth={1.7} />}
              title="检查更新"
              value={hasUpdate ? '有新版本' : updateCaption ?? `当前 v${versionLabel}`}
              onClick={() => onCheckUpdate?.()}
            />
          ) : null}
          {updateSupported ? (
            <ListRow
              title="更新渠道"
              description={`本机安装包：${channelName(buildTrack)}`}
              value={channelName(subscriptionTrack)}
              onClick={() => setChannelPickerOpen(true)}
            />
          ) : null}
          <ListRow
            icon={<ScrollText size={20} strokeWidth={1.7} />}
            title="更新日志"
            value={`v${ABOUT_CONFIG.version}`}
            onClick={() => onOpenChangelog?.()}
          />
        </Card>
      </SettingsSection>

      {onReplayTour ? (
        <SettingsSection variant="plain" title="使用帮助">
          <Card>
            <ListRow
              icon={<Compass size={20} strokeWidth={1.7} />}
              title="重看功能引导"
              description="回到「速闻」页，重新过一遍常用功能"
              onClick={onReplayTour}
            />
          </Card>
        </SettingsSection>
      ) : null}

      <SettingsSection variant="plain" title="项目与文档">
        <Card>
          <ListRow
            icon={<GithubIcon size={20} />}
            title="GitHub 仓库"
            value={ABOUT_CONFIG.repoUrl.replace(/^https?:\/\//, '')}
            trailing={<ExternalLink size={16} strokeWidth={1.7} aria-hidden />}
            onClick={() => void openRepo()}
          />
          <ListRow
            icon={<Scale size={20} strokeWidth={1.7} />}
            title="开源许可"
            value="AGPL 3.0"
            onClick={() => onOpenLicenses?.()}
          />
        </Card>
        {openError ? <p className="px-4 pt-2 text-ui text-secondary">{openError}</p> : null}
      </SettingsSection>

      <SettingsSection variant="plain" title="声明">
        <Card>
          <ListRow
            title="内容与数据"
            description="内容版权归原发布方，本应用只做本地阅读；阅读痕迹默认只存本机，可在 WebDAV 同步中按需开启。"
          />
        </Card>
      </SettingsSection>

      <OptionPickerDialog
        open={channelPickerOpen}
        title="更新渠道"
        value={subscriptionTrack}
        options={CHANNEL_OPTIONS}
        onChange={(next) => {
          setChannelPickerOpen(false)
          if (next !== subscriptionTrack) onSelectChannel?.(next)
        }}
        onCancel={() => setChannelPickerOpen(false)}
      />
    </SettingsShell>
  )
}
