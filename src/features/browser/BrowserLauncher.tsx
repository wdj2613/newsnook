import { Suspense, lazy, useEffect, useLayoutEffect, useState } from 'react'
import { StartupPending } from '../../components/StartupReadiness'
import { takeBrowserRecoverySession } from './nativeBrowser'
import { BROWSER_OPEN_EVENT, type BrowserOpenDetail } from './browserOpen'

// Do not parse browser chrome, agents and video playback code on the home screen.
// The workspace only mounts when an explicit open request arrives.
const BrowserWorkspace = lazy(() =>
  Promise.all([
    import('./BrowserWorkspace'),
    import('./browser.css'),
    import('./agent/agent.css'),
  ]).then(([module]) => ({ default: module.BrowserWorkspace })),
)

// Consume the native recovery session once per JavaScript lifetime so a page left
// behind by an abnormal exit cannot reappear, and does not linger in native state.
// It is never opened automatically: links now default to the system browser, and this
// workspace is only reachable as the fallback when that is unavailable.
let startupRecovery: Promise<unknown> | null = null
function consumeStartupRecovery() {
  if (!startupRecovery) startupRecovery = takeBrowserRecoverySession().catch(() => null)
  return startupRecovery
}

interface WorkspaceState {
  initialUrl?: string
  returnToReader?: boolean
}

/** Native WebView site viewport and a themed NewsNook browser chrome. */
export function BrowserLauncher({ onVisibilityChange }: { onVisibilityChange?: (visible: boolean) => void }) {
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null)
  const visible = Boolean(workspace)
  useLayoutEffect(() => {
    onVisibilityChange?.(visible)
  }, [onVisibilityChange, visible])
  useEffect(() => {
    const enter = (event: Event) => {
      const detail = 'detail' in event ? (event as CustomEvent<BrowserOpenDetail>).detail : undefined
      const initialUrl = detail?.url && /^https?:\/\//i.test(detail.url) ? detail.url : undefined
      const returnToReader = Boolean(initialUrl && detail?.returnToReader)
      setWorkspace(current => {
        if (!current) return { initialUrl, returnToReader }
        return initialUrl ? { ...current, initialUrl } : current
      })
    }
    window.addEventListener(BROWSER_OPEN_EVENT, enter)
    void consumeStartupRecovery()
    return () => window.removeEventListener(BROWSER_OPEN_EVENT, enter)
  }, [])
  return workspace ? (
    <Suspense fallback={<StartupPending><div role="status" className="fixed inset-0 z-50 bg-canvas text-primary flex items-center justify-center">正在打开浏览器…</div></StartupPending>}>
      <BrowserWorkspace
        initialUrl={workspace.initialUrl}
        returnToReader={workspace.returnToReader}
        onExit={() => setWorkspace(null)}
      />
    </Suspense>
  ) : null
}
