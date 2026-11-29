import { useCallback, useEffect, useState } from 'react'
import { isDesktop } from '../services/desktopUtils'
import Button from './ui/Button'

function formatSyncTime(iso) {
  if (!iso) return 'Never'
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return 'Unknown'
  }
}

function SyncStatus() {
  const desktop = isDesktop()

  const [status, setStatus] = useState(null)
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [feedback, setFeedback] = useState('')

  const refreshStatus = useCallback(async () => {
    if (!desktop) return
    try {
      const next = await window.protrackerDesktop.sync.getStatus()
      setStatus(next)
      if (typeof next?.online === 'boolean') {
        setOnline(next.online)
      }
    } catch {
      // ignore if unauthenticated
    }
  }, [desktop])

  const handleSync = useCallback(
    async ({ retryFailed = false } = {}) => {
      if (!desktop) return
      setFeedback('')
      try {
        const result = retryFailed
          ? await window.protrackerDesktop.sync.retryFailed()
          : await window.protrackerDesktop.sync.runNow()
        setStatus(result)
        if (result?.status === 'synced') {
          setFeedback('All changes synced.')
        } else if (result?.status === 'offline') {
          setFeedback('Offline. Changes will sync when connected.')
        } else if (result?.status === 'auth_expired') {
          setFeedback('Session expired. Please sign in again.')
        } else if (result?.lastError) {
          setFeedback(result.lastError)
        }
      } catch {
        setFeedback('Unable to synchronize right now.')
      }
    },
    [desktop]
  )

  useEffect(() => {
    if (!desktop) return undefined

    let active = true
    window.protrackerDesktop.sync
      .getStatus()
      .then((next) => {
        if (!active) return
        setStatus(next)
        if (typeof next?.online === 'boolean') {
          setOnline(next.online)
        }
      })
      .catch(() => {})

    const unsubscribe = window.protrackerDesktop.sync.onStatusChange((next) => {
      if (!active) return
      setStatus(next)
      if (typeof next?.online === 'boolean') {
        setOnline(next.online)
      }
    })

    const onOnline = () => {
      setOnline(true)
      handleSync()
    }
    const onOffline = () => {
      setOnline(false)
      refreshStatus()
    }

    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    return () => {
      active = false
      unsubscribe?.()
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [desktop, handleSync, refreshStatus])

  if (!desktop) {
    return null
  }

  const isSyncing = Boolean(status?.syncing)
  const pendingCount = status?.pendingCount ?? 0
  const failedCount = status?.failedCount ?? 0
  const lastSyncedAt = status?.lastSyncedAt || null

  return (
    <div className="border-b border-neutral-200 bg-neutral-50 px-4 py-2 text-xs dark:border-neutral-800 dark:bg-neutral-900 sm:px-6">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-neutral-600 dark:text-neutral-400">
          <span className="inline-flex items-center gap-1.5 font-medium text-neutral-900 dark:text-neutral-100">
            <span
              className={`h-2 w-2 rounded-full ${
                online ? 'bg-emerald-500' : 'bg-red-500'
              }`}
              aria-hidden="true"
            />
            {online ? 'Online' : 'Offline'}
          </span>

          <span>
            Last synced:{' '}
            <span className="font-medium text-neutral-900 dark:text-neutral-100">
              {formatSyncTime(lastSyncedAt)}
            </span>
          </span>

          <span>
            Pending:{' '}
            <span className="font-medium text-neutral-900 dark:text-neutral-100">
              {pendingCount}
            </span>
          </span>

          {failedCount > 0 && (
            <span className="font-medium text-red-600 dark:text-red-400">
              Failed: {failedCount}
            </span>
          )}

          {feedback && (
            <span className="text-neutral-700 dark:text-neutral-300">
              {feedback}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {failedCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              disabled={isSyncing || !online}
              onClick={() => handleSync({ retryFailed: true })}
            >
              Retry Failed
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={isSyncing || !online}
            onClick={() => handleSync()}
          >
            {isSyncing ? 'Syncing...' : 'Sync'}
          </Button>
        </div>
      </div>
    </div>
  )
}

export default SyncStatus
