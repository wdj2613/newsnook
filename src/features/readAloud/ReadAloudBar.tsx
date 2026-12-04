import { useEffect, useMemo, useState } from 'react'
import {
  LoaderCircle,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
} from 'lucide-react'

import { getReadAloudService } from './service'
import type { ReadAloudSnapshot } from './types'
import { shouldShowGlobalReadAloudBar } from './visibility'

interface GlobalProps {
  currentReaderArticleId: string | null
}

/**
 * Reader 关闭后仍订阅同一个 ReadAloudService。
 * 这是应用级控制面，不创建第二套播放状态，也不会接管 Provider 生命周期。
 */
export function GlobalReadAloudBar({ currentReaderArticleId }: GlobalProps) {
  const service = useMemo(() => getReadAloudService(), [])
  const [snapshot, setSnapshot] = useState<ReadAloudSnapshot>(() =>
    service.getSnapshot(),
  )

  useEffect(() => service.subscribe(setSnapshot), [service])

  const visible = shouldShowGlobalReadAloudBar(
    snapshot,
    currentReaderArticleId,
  )

  return (
    <ReadAloudBar
      snapshot={snapshot}
      activeForArticle={visible}
      onStart={() => {}}
      onPause={() => void service.pause()}
      onResume={() => void service.resume()}
      onPrevious={() => void service.previous()}
      onNext={() => void service.next()}
      onStop={() => void service.stop()}
    />
  )
}

interface Props {
  snapshot: ReadAloudSnapshot
  activeForArticle: boolean
  onStart: () => void
  onPause: () => void
  onResume: () => void
  onPrevious: () => void
  onNext: () => void
  onStop: () => void
}

export function ReadAloudBar({
  snapshot,
  activeForArticle,
  onStart,
  onPause,
  onResume,
  onPrevious,
  onNext,
  onStop,
}: Props) {
  if (!activeForArticle) return null

  const busy = snapshot.state === 'loading'
  const playing = snapshot.state === 'playing' || busy
  const segmentLabel = snapshot.segmentCount
    ? `${snapshot.segmentIndex + 1} / ${snapshot.segmentCount}`
    : ''

  return (
    <div
      role="region"
      aria-label="文章朗读控制"
      className="border-b border-rule bg-raised"
    >
      <div className="page-x mx-auto flex min-h-[52px] w-full max-w-4xl items-center gap-1 lg:px-8">
        <Volume2
          size={15}
          strokeWidth={1.7}
          className="shrink-0 text-accent"
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-heading text-primary">
            {snapshot.state === 'error'
              ? '朗读遇到问题'
              : snapshot.state === 'ended'
                ? '朗读完成'
                : busy
                  ? '正在准备语音…'
                  : playing
                    ? '正在朗读'
                    : '朗读已暂停'}
          </span>
          <span className="mt-0.5 block truncate text-label text-secondary">
            {snapshot.error ||
              `${segmentLabel}${snapshot.sourceName ? ` · ${snapshot.sourceName}` : ''}`}
          </span>
        </span>

        <button
          type="button"
          onClick={onPrevious}
          aria-label="上一段"
          disabled={busy}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary transition-colors active:bg-pressed disabled:opacity-35"
        >
          <SkipBack size={15} strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={
            snapshot.state === 'error' || snapshot.state === 'ended'
              ? onStart
              : playing
                ? onPause
                : onResume
          }
          aria-label={
            snapshot.state === 'error' || snapshot.state === 'ended'
              ? '重新朗读'
              : playing
                ? '暂停朗读'
                : '继续朗读'
          }
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-on transition-transform active:scale-95"
        >
          {busy ? (
            <LoaderCircle size={16} strokeWidth={1.8} className="animate-spin" />
          ) : snapshot.state === 'error' || snapshot.state === 'ended' ? (
            <Play size={16} strokeWidth={1.8} />
          ) : playing ? (
            <Pause size={16} strokeWidth={1.8} />
          ) : (
            <Play size={16} strokeWidth={1.8} />
          )}
        </button>

        <button
          type="button"
          onClick={onNext}
          aria-label="下一段"
          disabled={busy}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary transition-colors active:bg-pressed disabled:opacity-35"
        >
          <SkipForward size={15} strokeWidth={1.8} />
        </button>

        <button
          type="button"
          onClick={onStop}
          aria-label="停止朗读"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-secondary transition-colors active:bg-pressed"
        >
          <Square size={13} strokeWidth={1.8} />
        </button>
      </div>
    </div>
  )
}
