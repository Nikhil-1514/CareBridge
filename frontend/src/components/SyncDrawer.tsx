import { useState, useEffect } from 'react'
import {
  X,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  RotateCw,
  FileEdit,
  ArrowRight,
  Database,
  Loader2,
} from 'lucide-react'
import {
  getSyncQueue,
  getReferralDrafts,
  processSyncQueue,
  retryQueueItem,
  deleteQueueItem,
  clearSyncedQueueItems,
  deleteReferralDraft,
  subscribeSync,
  type SyncProcessResult,
} from '../sync/syncManager'
import type { SyncQueueItem, LocalReferralDraft, SyncItemStatus } from '../db/careBridgeDb'

interface SyncDrawerProps {
  isOpen: boolean
  onClose: () => void
  onResumeDraft?: (draft: LocalReferralDraft) => void
}

const statusBadges: Record<
  SyncItemStatus,
  { label: string; bg: string; text: string; icon: React.ComponentType<{ className?: string }> }
> = {
  pending: {
    label: 'Pending Sync',
    bg: 'bg-amber-50 border-amber-200',
    text: 'text-amber-800',
    icon: Clock,
  },
  syncing: {
    label: 'Syncing...',
    bg: 'bg-blue-50 border-blue-200',
    text: 'text-blue-800',
    icon: Loader2,
  },
  synced: {
    label: 'Confirmed Synced',
    bg: 'bg-emerald-50 border-emerald-200',
    text: 'text-emerald-800',
    icon: CheckCircle2,
  },
  failed: {
    label: 'Sync Failed',
    bg: 'bg-rose-50 border-rose-200',
    text: 'text-rose-800',
    icon: AlertTriangle,
  },
  conflict: {
    label: 'Conflict Detected',
    bg: 'bg-purple-50 border-purple-200',
    text: 'text-purple-800',
    icon: AlertTriangle,
  },
}

export default function SyncDrawer({ isOpen, onClose, onResumeDraft }: SyncDrawerProps) {
  const [activeTab, setActiveTab] = useState<'queue' | 'drafts'>('queue')
  const [queue, setQueue] = useState<SyncQueueItem[]>([])
  const [drafts, setDrafts] = useState<LocalReferralDraft[]>([])
  const [isSyncing, setIsSyncing] = useState(false)
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null)
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true)

  const loadData = async () => {
    try {
      const [qItems, dItems] = await Promise.all([getSyncQueue(), getReferralDrafts()])
      setQueue(qItems)
      setDrafts(dItems)
    } catch (e) {
      console.error('Error loading sync queue:', e)
    }
  }

  useEffect(() => {
    if (isOpen) {
      loadData()
    }
  }, [isOpen])

  // Subscribe to changes in IndexedDB
  useEffect(() => {
    const unsub = subscribeSync(() => {
      loadData()
    })
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)

    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)

    return () => {
      unsub()
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  if (!isOpen) return null

  const handleManualSync = async () => {
    setIsSyncing(true)
    setSyncFeedback(null)
    try {
      const res: SyncProcessResult = await processSyncQueue()
      if (res.networkUnavailable) {
        setSyncFeedback('Device is currently offline. Connect to a network to sync.')
      } else if (res.totalProcessed === 0) {
        setSyncFeedback('All items are already synchronized.')
      } else {
        setSyncFeedback(
          `Sync completed: ${res.syncedCount} synchronized, ${res.failedCount} failed.`
        )
      }
      await loadData()
    } catch (err) {
      setSyncFeedback(err instanceof Error ? err.message : 'Sync encountered an error.')
    } finally {
      setIsSyncing(false)
    }
  }

  const handleRetryItem = async (id: string) => {
    try {
      await retryQueueItem(id)
      await loadData()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to retry item')
    }
  }

  const handleDeleteItem = async (id: string) => {
    if (window.confirm('Delete this queued referral from local storage?')) {
      await deleteQueueItem(id)
      await loadData()
    }
  }

  const handleClearSynced = async () => {
    await clearSyncedQueueItems()
    await loadData()
  }

  const handleDeleteDraft = async (id: string) => {
    if (window.confirm('Delete this local draft?')) {
      await deleteReferralDraft(id)
      await loadData()
    }
  }

  const pendingCount = queue.filter((i) => i.status === 'pending' || i.status === 'failed').length
  const syncedCount = queue.filter((i) => i.status === 'synced').length

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gray-900">Offline Storage & Sync Manager</h2>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${
                    online ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span className="text-gray-500">{online ? 'Network Online' : 'Network Offline (Local Only)'}</span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Informational Offline Notice */}
        <div className="border-b border-teal-100 bg-teal-50/60 px-5 py-2.5 text-xs text-teal-900">
          <span className="font-semibold">Local-First Assurance:</span> Referrals captured offline are
          stored permanently in IndexedDB. Once online, they synchronize idempotently with server deduplication.
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-gray-200 px-5 pt-2">
          <button
            onClick={() => setActiveTab('queue')}
            className={`flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'queue'
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync Queue
            <span className="rounded-full bg-gray-100 px-1.5 py-0.2 text-[10px] text-gray-600">
              {queue.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('drafts')}
            className={`ml-4 flex items-center gap-1.5 border-b-2 pb-2.5 text-xs font-semibold transition-colors ${
              activeTab === 'drafts'
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <FileEdit className="h-3.5 w-3.5" />
            Local Drafts
            <span className="rounded-full bg-gray-100 px-1.5 py-0.2 text-[10px] text-gray-600">
              {drafts.length}
            </span>
          </button>
        </div>

        {/* Main Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {syncFeedback && (
            <div className="rounded-lg border border-teal-200 bg-teal-50 p-2.5 text-xs text-teal-900">
              {syncFeedback}
            </div>
          )}

          {activeTab === 'queue' ? (
            queue.length === 0 ? (
              <div className="py-12 text-center text-xs text-gray-500">
                <Database className="mx-auto h-8 w-8 text-gray-300 mb-2" />
                <p className="font-medium text-gray-700">Sync queue is empty</p>
                <p className="mt-1 text-gray-400">
                  Referrals created while offline will automatically appear here until synchronized.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {queue.map((item) => {
                  const statusConf = statusBadges[item.status] || statusBadges.pending
                  const StatusIcon = statusConf.icon

                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-gray-200 bg-white p-3.5 shadow-xs space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="font-bold text-gray-900 line-clamp-1">
                            {item.payload.reason}
                          </span>
                          <span className="text-[11px] text-gray-500 block">
                            Patient: <strong className="text-gray-700">{item.patient_name}</strong>
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium border shrink-0 ${statusConf.bg} ${statusConf.text}`}
                        >
                          <StatusIcon className={`h-3 w-3 ${item.status === 'syncing' ? 'animate-spin' : ''}`} />
                          {statusConf.label}
                        </span>
                      </div>

                      {/* Route */}
                      <div className="flex items-center gap-1.5 text-[11px] text-gray-600 bg-gray-50 p-1.5 rounded">
                        <span className="truncate">{item.source_facility_name}</span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-gray-400" />
                        <span className="truncate font-medium">{item.dest_facility_name}</span>
                      </div>

                      {/* Identifiers & Details */}
                      <div className="text-[10px] text-gray-400 font-mono space-y-0.5 pt-1 border-t border-gray-100">
                        <div>Client Ref ID: {item.id.slice(0, 18)}...</div>
                        <div>Event ID: {item.event_id.slice(0, 18)}...</div>
                        {item.server_referral_id && (
                          <div className="text-emerald-700 font-semibold">
                            Server Confirmed ID: {item.server_referral_id.slice(0, 18)}...
                          </div>
                        )}
                      </div>

                      {/* Error Banner */}
                      {item.last_error && (
                        <div className="rounded bg-rose-50 p-2 text-[11px] text-rose-800 border border-rose-200">
                          <strong>Failure:</strong> {item.last_error}
                        </div>
                      )}

                      {/* Item Actions */}
                      <div className="flex items-center justify-between pt-1 text-[11px]">
                        <span className="text-gray-400 text-[10px]">
                          Created: {new Date(item.created_at).toLocaleTimeString()}
                          {item.attempt_count > 0 && ` • Attempts: ${item.attempt_count}`}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {item.status === 'failed' && (
                            <button
                              onClick={() => handleRetryItem(item.id)}
                              className="flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 font-medium text-amber-700 hover:bg-amber-100 border border-amber-200"
                            >
                              <RotateCw className="h-3 w-3" />
                              Retry
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteItem(item.id)}
                            className="rounded p-1 text-gray-400 hover:text-rose-600"
                            title="Remove from local queue"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )
          ) : (
            /* TAB 2: LOCAL DRAFTS */
            drafts.length === 0 ? (
              <div className="py-12 text-center text-xs text-gray-500">
                <FileEdit className="mx-auto h-8 w-8 text-gray-300 mb-2" />
                <p className="font-medium text-gray-700">No saved drafts</p>
                <p className="mt-1 text-gray-400">
                  Use "Save Draft" in the referral creation form to store in-progress referrals locally.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {drafts.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-xl border border-gray-200 bg-white p-3.5 shadow-xs space-y-2 text-xs"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="font-bold text-gray-900 block">{d.reason || 'Untitled Draft'}</span>
                        <span className="text-[11px] text-gray-500">
                          Patient: {d.patient_name || 'Not selected'}
                        </span>
                      </div>
                      <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600 uppercase">
                        {d.priority}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                      <span className="text-[10px] text-gray-400">
                        Saved: {new Date(d.updated_at).toLocaleDateString()}
                      </span>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleDeleteDraft(d.id)}
                          className="text-gray-400 hover:text-rose-600"
                          title="Delete draft"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        {onResumeDraft && (
                          <button
                            onClick={() => {
                              onResumeDraft(d)
                              onClose()
                            }}
                            className="rounded bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-700"
                          >
                            Resume
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
        </div>

        {/* Footer Actions */}
        <div className="border-t border-gray-200 bg-gray-50 p-4 space-y-2">
          {activeTab === 'queue' && (
            <div className="flex items-center gap-2">
              <button
                onClick={handleManualSync}
                disabled={isSyncing || pendingCount === 0 || !online}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-40 transition-colors shadow-xs"
              >
                {isSyncing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
                <span>{isSyncing ? 'Synchronizing...' : `Sync Queue (${pendingCount})`}</span>
              </button>

              {syncedCount > 0 && (
                <button
                  onClick={handleClearSynced}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-100"
                  title="Remove confirmed synced items from local view"
                >
                  Clear Synced
                </button>
              )}
            </div>
          )}

          <div className="text-center">
            <span className="text-[11px] text-gray-500">
              Intermittent Connectivity Mode: Automatic sync fires on reconnection
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
