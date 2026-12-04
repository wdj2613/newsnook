import { useEffect, useRef } from 'react'
import { ChevronRight } from 'lucide-react'

import { Card } from '../components/Card'
import { ListRow } from '../components/ListRow'
import { SettingsHint, SettingsSection, SettingsShell } from '../components/SettingsShell'
import { ToggleSwitch } from '../components/ToggleSwitch'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { revealItems } from '../lib/motion'
import type { SourceStatus } from '../lib/types'
import { SOURCES, SOURCE_GROUPS, SOURCE_GROUP_ORDER, type NewsSource } from '../sources/registry'

interface Props {
  enabledIds: string[]
  statuses: SourceStatus[]
  allSources?: NewsSource[]
  onToggle: (id: string) => void
  onInspect: (id: string) => void
  onBack: () => void
}

const STATE_TEXT: Record<SourceStatus['state'], string> = {
  idle: '待取回',
  loading: '取回中',
  ready: '正常',
  error: '未取回',
}

function StatusDot({ state }: { state: SourceStatus['state'] }) {
  const tone =
    state === 'ready'
      ? 'bg-primary/70'
      : state === 'error'
        ? 'bg-accent'
        : state === 'loading'
          ? 'bg-primary/40 animate-pulse'
          : 'bg-primary/20'
  return <span className={`h-[5px] w-[5px] shrink-0 rounded-full ${tone}`} aria-hidden />
}

/**
 * 综合分类的信源启用表：只影响「综合」Tab，也是点进单源列表的入口。
 */
export function ChannelsScreen({
  enabledIds,
  statuses,
  allSources = SOURCES,
  onToggle,
  onInspect,
  onBack,
}: Props) {
  const reduced = useReducedMotion()
  const rootRef = useRef<HTMLDivElement>(null)
  const statusMap = new Map(statuses.map((status) => [status.sourceId, status]))

  useEffect(() => {
    revealItems(rootRef.current, reduced)
  }, [reduced])

  return (
    <SettingsShell title="综合频道" onBack={onBack}>
      <SettingsSection variant="plain">
        <Card>
          <ListRow title="已启用来源" value={`${enabledIds.length} / ${allSources.length}`} />
        </Card>
      </SettingsSection>
      <div ref={rootRef}>
        {SOURCE_GROUP_ORDER.map((group) => {
          const groupSources = allSources.filter((source) => source.group === group)
          if (!groupSources.length) return null

          return (
            <SettingsSection key={group} variant="plain" title={SOURCE_GROUPS[group].title}>
              <Card>
                {groupSources.map((source) => {
                  const status = statusMap.get(source.id)
                  const enabled = enabledIds.includes(source.id)
                  return (
                    <div key={source.id} className="ui-row" data-reveal>
                      <button
                        type="button"
                        onClick={() => onInspect(source.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-heading text-primary">{source.name}</span>
                          <span className="mt-0.5 flex items-center gap-1.5 text-ui text-secondary">
                            <StatusDot state={status?.state ?? 'idle'} />
                            {STATE_TEXT[status?.state ?? 'idle']}
                            {status?.count ? ` · ${status.count} 条` : ''}
                          </span>
                          {status?.state === 'error' && status.error ? (
                            <span className="mt-0.5 block truncate text-label text-danger">
                              {status.error}
                            </span>
                          ) : null}
                        </span>
                        <ChevronRight size={16} strokeWidth={1.7} className="ml-auto text-secondary" aria-hidden />
                      </button>
                      <ToggleSwitch
                        checked={enabled}
                        label={`${enabled ? '停用' : '启用'} ${source.name}`}
                        onChange={() => onToggle(source.id)}
                      />
                    </div>
                  )
                })}
              </Card>
            </SettingsSection>
          )
        })}

        <SettingsHint>
          控制「综合」混读哪些源；点名称进入单源列表。
        </SettingsHint>
      </div>
    </SettingsShell>
  )
}
