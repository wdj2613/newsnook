import { useState } from 'react'
import {
  Check,
  Compass,
  Copy,
  ExternalLink,
  HardDrive,
  Languages,
  Layers,
  RefreshCw,
  Scale,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { openContentLink } from '../../features/browser/browserOpen'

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
  /** 当前订阅的更新渠道 */
  channel?: UpdateTrack
  /** 调试版的 5 位提交 hash；正式版为空 */
  localCommit?: string
  onSelectChannel?: (track: UpdateTrack) => void
}

const CHANNEL_OPTIONS: OptionPickerItem<UpdateTrack>[] = [
  { id: 'stable', label: '正式版', description: '跟随最新正式发布' },
  { id: 'debug', label: '调试版', description: '与正式版同版本号，附带 5 位提交标识' },
]

const ABOUT_CONFIG = {
  appName: '有所闻X',
  appEnName: 'News Nook',
  version: __APP_VERSION__,
  build: __APP_BUILD__,
  subtitle: '静态源新闻阅读客户端',
  repoUrl: 'https://github.com/wdj2613/newsnook',
}

function GithubIcon({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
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

export function AboutScreen({
  onBack,
  resolvedTheme,
  updateSupported = false,
  updateCaption,
  hasUpdate = false,
  availableVersion: _availableVersion,
  onCheckUpdate,
  onOpenChangelog,
  onOpenLicenses,
  onReplayTour,
  channel = 'stable',
  localCommit,
  onSelectChannel,
}: Props) {
  const [copiedRepo, setCopiedRepo] = useState(false)
  const [channelPickerOpen, setChannelPickerOpen] = useState(false)
  const debug = channel === 'debug'
  const versionLabel = formatBuildLabel(ABOUT_CONFIG.version, localCommit)

  const copyRepo = async (e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(ABOUT_CONFIG.repoUrl)
      setCopiedRepo(true)
      setTimeout(() => setCopiedRepo(false), 2000)
    } catch {
      // 忽略剪贴板写入异常
    }
  }

  return (
    <SettingsShell
      title="关于"
      meta={`v${versionLabel}`}
      onBack={onBack}
    >
      {/* 顶部概览卡片：内边距、标题与说明间距均按 φ 递进 */}
      <div className="page-x gr-pt-5 gr-pb-3">
        <div className="relative overflow-hidden rounded-2xl border border-haze bg-gradient-to-b from-ink-raised/70 to-ink gr-p-4 text-center shadow-xs">
          <BrandLogo
            resolvedTheme={resolvedTheme}
            size={96}
            className="mx-auto gr-mb-3 h-24 w-24"
          />
          <h2 className="font-display text-title font-medium text-paper">
            {ABOUT_CONFIG.appName}
            <span className="ml-2 font-mono text-meta font-normal tracking-widest text-paper-faint">
              {ABOUT_CONFIG.appEnName}
            </span>
          </h2>

          <p className="gr-mt-2 font-mono text-meta tracking-[0.12em] text-cinnabar">
            {ABOUT_CONFIG.subtitle}
          </p>

          <p className="gr-mt-3 text-meta leading-relaxed text-paper-muted">
            客户端直接请求各媒体源站 RSS / JSON 并解析全文。阅读记录及偏好设置均保存在本地设备。
          </p>

          <p className="gr-mt-2 font-mono text-label text-paper-faint">
            构建 {ABOUT_CONFIG.build}
            {debug ? ' · 调试版' : ''}
          </p>
        </div>
      </div>

      <SettingsSection variant="plain" title="更新">
        <ul className="divide-y divide-haze border-y border-haze bg-ink">
          <li className="transition-colors hover:bg-ink-raised/30 active:bg-ink-raised/50">
            <button
              type="button"
              onClick={() => setChannelPickerOpen(true)}
              className="page-x flex w-full items-center gr-gap-3 gr-py-3 text-left"
              data-tour="about-update-channel"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-raised/60 text-paper">
                <SlidersHorizontal size={18} strokeWidth={1.75} />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-ui font-medium text-paper">更新渠道</span>
                <p className="gr-mt-2 truncate font-mono text-meta text-paper-faint">
                  {channelName(channel)}
                  {debug ? ` · ${versionLabel}` : ''}
                </p>
              </div>
              <span className="shrink-0 font-mono text-meta text-paper-muted">
                {channelName(channel)}
              </span>
            </button>
          </li>
          {updateSupported ? (
            <li className="transition-colors hover:bg-ink-raised/30 active:bg-ink-raised/50">
              <button
                type="button"
                onClick={() => onCheckUpdate?.()}
                className="page-x flex w-full items-center gr-gap-3 gr-py-3 text-left"
              >
                <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-raised/60 text-paper">
                  <RefreshCw size={18} strokeWidth={1.75} />
                  {hasUpdate && (
                    <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-cinnabar ring-2 ring-ink" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gr-gap-2">
                    <span className="text-ui font-medium text-paper">检查更新</span>
                    {hasUpdate && (
                      <span className="inline-flex h-4 items-center justify-center rounded-full bg-cinnabar px-1.5 font-mono text-label font-semibold leading-none text-white shadow-xs">
                        NEW
                      </span>
                    )}
                  </div>
                  <p className="gr-mt-2 truncate font-mono text-meta text-paper-faint">
                    {updateCaption ?? `当前 v${versionLabel}`}
                  </p>
                </div>
              </button>
            </li>
          ) : null}
          <li className="transition-colors hover:bg-ink-raised/30 active:bg-ink-raised/50">
            <button
              type="button"
              onClick={() => onOpenChangelog?.()}
              className="page-x flex w-full items-center gr-gap-3 gr-py-3 text-left"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-raised/60 text-paper">
                <ScrollText size={18} strokeWidth={1.75} />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-ui font-medium text-paper">更新日志</span>
                <p className="gr-mt-2 truncate font-mono text-meta text-paper-faint">
                  查看 v{ABOUT_CONFIG.version} 发布说明
                </p>
              </div>
            </button>
          </li>
        </ul>
      </SettingsSection>

      {onReplayTour ? (
        <SettingsSection variant="plain" title="使用帮助">
          <ul className="divide-y divide-haze border-y border-haze bg-ink">
            <li className="transition-colors hover:bg-ink-raised/30 active:bg-ink-raised/50">
              <button
                type="button"
                onClick={onReplayTour}
                className="page-x flex w-full items-center gr-gap-3 gr-py-3 text-left"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-raised/60 text-paper">
                  <Compass size={18} strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-ui font-medium text-paper">重看功能引导</span>
                  <p className="gr-mt-2 truncate font-body text-meta text-paper-faint">
                    回到「速闻」页，重新过一遍常用功能
                  </p>
                </div>
              </button>
            </li>
          </ul>
        </SettingsSection>
      ) : null}

      <SettingsSection variant="plain" title="项目与文档">
        <ul className="divide-y divide-haze border-y border-haze bg-ink">
          {/* 自有开源仓库 */}
          <li className="transition-colors hover:bg-ink-raised/30 active:bg-ink-raised/50">
            <div
              role="button"
              tabIndex={0}
              onClick={() => openContentLink(ABOUT_CONFIG.repoUrl)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') openContentLink(ABOUT_CONFIG.repoUrl)
              }}
              className="page-x flex w-full cursor-pointer items-center gr-gap-3 gr-py-3 text-left"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-raised/60 text-paper">
                <GithubIcon size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gr-gap-2">
                  <span className="text-ui font-medium text-paper">Github仓库</span>
                  <span className="inline-flex items-center rounded bg-ink-raised px-1.5 py-0.5 font-mono text-label text-paper-muted">
                    GitHub
                  </span>
                </div>
                <p className="gr-mt-2 truncate font-mono text-meta text-paper-faint">
                  {ABOUT_CONFIG.repoUrl.replace(/^https?:\/\//, '')}
                </p>
              </div>

              {/* 复制按钮 */}
              <button
                type="button"
                onClick={copyRepo}
                title="复制仓库链接"
                aria-label="复制仓库链接"
                className="shrink-0 rounded-lg p-2 text-paper-faint transition-colors hover:bg-ink-raised hover:text-paper"
              >
                {copiedRepo ? (
                  <Check size={14} strokeWidth={2} className="text-cinnabar" />
                ) : (
                  <Copy size={14} strokeWidth={1.6} />
                )}
              </button>

              <ExternalLink size={14} strokeWidth={1.5} className="shrink-0 text-paper-faint" />
            </div>
          </li>

          {/* 开源许可 */}
          <li className="transition-colors hover:bg-ink-raised/30 active:bg-ink-raised/50">
            <button
              type="button"
              onClick={() => onOpenLicenses?.()}
              className="page-x flex w-full items-center gr-gap-3 gr-py-3 text-left"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink-raised/60 text-paper">
                <Scale size={18} strokeWidth={1.75} />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-ui font-medium text-paper">开源许可</span>
                <p className="gr-mt-2 truncate font-body text-meta text-paper-faint">
                  AGPL 3.0 · 第三方组件清单
                </p>
              </div>
            </button>
          </li>
        </ul>
      </SettingsSection>

      {/* 架构特性：卡片间距与内边距按 φ 递进 */}
      <SettingsSection variant="plain" title="架构特性">
        <div className="page-x grid grid-cols-2 gr-gap-2 pt-1">
          <div className="rounded-xl border border-haze bg-ink/60 gr-p-3">
            <div className="flex items-center gr-gap-2 text-cinnabar">
              <ShieldCheck size={15} strokeWidth={1.75} />
              <span className="font-body text-label tracking-wider">本地存储 / LOCAL</span>
            </div>
            <p className="gr-mt-2 font-display text-ui text-paper">数据本地化</p>
            <p className="gr-mt-2 text-label leading-relaxed text-paper-faint">
              阅读痕迹与配置默认只保存在本机；收藏可按需随 WebDAV 同步。
            </p>
          </div>

          <div className="rounded-xl border border-haze bg-ink/60 gr-p-3">
            <div className="flex items-center gr-gap-2 text-cinnabar">
              <HardDrive size={15} strokeWidth={1.75} />
              <span className="font-body text-label tracking-wider">离线优先 / OFFLINE</span>
            </div>
            <p className="gr-mt-2 font-display text-ui text-paper">离线正文</p>
            <p className="gr-mt-2 text-label leading-relaxed text-paper-faint">
              打开过的文章可无网回看。
            </p>
          </div>

          <div className="rounded-xl border border-haze bg-ink/60 gr-p-3">
            <div className="flex items-center gr-gap-2 text-cinnabar">
              <Layers size={15} strokeWidth={1.75} />
              <span className="font-body text-label tracking-wider">静态源表 / REGISTRY</span>
            </div>
            <p className="gr-mt-2 font-display text-ui text-paper">多源聚合</p>
            <p className="gr-mt-2 text-label leading-relaxed text-paper-faint">
              内置与自建源，按分类浏览。
            </p>
          </div>

          <div className="rounded-xl border border-haze bg-ink/60 gr-p-3">
            <div className="flex items-center gr-gap-2 text-cinnabar">
              <Languages size={15} strokeWidth={1.75} />
              <span className="font-body text-label tracking-wider">双语翻译 / TRANSLATION</span>
            </div>
            <p className="gr-mt-2 font-display text-ui text-paper">双语翻译</p>
            <p className="gr-mt-2 text-label leading-relaxed text-paper-faint">
              本地或云端，对照阅读。
            </p>
          </div>
        </div>
      </SettingsSection>

      <OptionPickerDialog
        open={channelPickerOpen}
        title="更新渠道"
        value={channel}
        options={CHANNEL_OPTIONS}
        onCancel={() => setChannelPickerOpen(false)}
        onChange={(value) => {
          setChannelPickerOpen(false)
          onSelectChannel?.(value)
        }}
      />

      {/* 底部版权信息 */}
      <footer className="page-x gr-pt-5 gr-pb-3 text-center">
        <p className="font-mono text-label tracking-widest text-paper-faint">
          NEWSNOOK X
        </p>
        <p className="gr-mt-2 font-mono text-label text-paper-faint/60">
          Open Sourced under AGPL-3.0
        </p>
      </footer>
    </SettingsShell>
  )
}
