/**
 * CareBridge Sync Manager (Stage 7 Offline-First Synchronization)
 *
 * Coordinates offline persistence, synchronization queues, retry-safe submission,
 * conflict and failure handling, and network connectivity events.
 */

import { localDb, type LocalReferralDraft, type SyncQueueItem, type SyncErrorType } from '../db/careBridgeDb'
import { syncReferralsBatch, generateEventId, ApiError } from '../api/client'
import type { ReferralCreatePayload, Patient, Facility } from '../api/types'

type SyncListener = () => void
const listeners = new Set<SyncListener>()

function notifyListeners() {
  listeners.forEach((cb) => {
    try {
      cb()
    } catch (e) {
      console.error('Error notifying sync listener:', e)
    }
  })
}

export function subscribeSync(listener: SyncListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// ---------------------------------------------------------------------------
// 1. Referral Drafts
// ---------------------------------------------------------------------------
export async function saveReferralDraft(draft: Omit<LocalReferralDraft, 'id' | 'created_at' | 'updated_at'> & { id?: string }): Promise<LocalReferralDraft> {
  const now = new Date().toISOString()
  const id = draft.id || generateEventId()
  const fullDraft: LocalReferralDraft = {
    id,
    patient_id: draft.patient_id,
    patient_name: draft.patient_name,
    source_facility_id: draft.source_facility_id,
    destination_facility_id: draft.destination_facility_id,
    reason: draft.reason,
    priority: draft.priority,
    created_at: now,
    updated_at: now,
  }
  await localDb.drafts.put(fullDraft)
  notifyListeners()
  return fullDraft
}

export async function getReferralDrafts(): Promise<LocalReferralDraft[]> {
  return localDb.drafts.orderBy('updated_at').reverse().toArray()
}

export async function deleteReferralDraft(id: string): Promise<void> {
  await localDb.drafts.delete(id)
  notifyListeners()
}

// ---------------------------------------------------------------------------
// 2. Queue Offline Referral for Synchronization
// ---------------------------------------------------------------------------
export async function queueReferralForSync(
  payload: ReferralCreatePayload,
  meta: {
    patientName: string
    patientSyntheticId?: string
    sourceFacilityName: string
    destFacilityName: string
  }
): Promise<SyncQueueItem> {
  const now = new Date().toISOString()
  const referralId = payload.id || generateEventId()
  const eventId = payload.event_id || generateEventId()

  const item: SyncQueueItem = {
    id: referralId,
    event_id: eventId,
    operation: 'create_referral',
    payload: {
      ...payload,
      id: referralId,
      event_id: eventId,
      device_timestamp: payload.device_timestamp || now,
    },
    patient_name: meta.patientName,
    patient_synthetic_id: meta.patientSyntheticId,
    source_facility_name: meta.sourceFacilityName,
    dest_facility_name: meta.destFacilityName,
    status: 'pending',
    attempt_count: 0,
    created_at: now,
  }

  await localDb.syncQueue.put(item)
  notifyListeners()

  // If online, immediately attempt background sync
  if (typeof navigator !== 'undefined' && navigator.onLine) {
    // Non-blocking trigger
    setTimeout(() => {
      processSyncQueue().catch((err) => console.warn('Background sync attempt failed:', err))
    }, 100)
  }

  return item
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  return localDb.syncQueue.orderBy('created_at').reverse().toArray()
}

export async function getPendingSyncCount(): Promise<number> {
  return localDb.syncQueue.where('status').anyOf('pending', 'failed', 'syncing').count()
}

// ---------------------------------------------------------------------------
// 3. Process Sync Queue (Safe Batch Synchronization)
// ---------------------------------------------------------------------------
export interface SyncProcessResult {
  totalProcessed: number
  syncedCount: number
  failedCount: number
  networkUnavailable: boolean
}

export async function processSyncQueue(): Promise<SyncProcessResult> {
  // Check connectivity first
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      totalProcessed: 0,
      syncedCount: 0,
      failedCount: 0,
      networkUnavailable: true,
    }
  }

  // Find all pending or failed items
  const items = await localDb.syncQueue
    .where('status')
    .anyOf('pending', 'failed')
    .toArray()

  if (items.length === 0) {
    return {
      totalProcessed: 0,
      syncedCount: 0,
      failedCount: 0,
      networkUnavailable: false,
    }
  }

  // Mark all as syncing
  const now = new Date().toISOString()
  for (const it of items) {
    it.status = 'syncing'
    it.attempt_count = (it.attempt_count || 0) + 1
    it.last_attempt_at = now
    await localDb.syncQueue.put(it)
  }
  notifyListeners()

  let syncedCount = 0
  let failedCount = 0

  try {
    const batchPayload = {
      sync_id: generateEventId(),
      items: items.map((it) => ({
        client_referral_id: it.id,
        event_id: it.event_id,
        operation: it.operation,
        payload: it.payload,
        client_timestamp: it.created_at,
      })),
    }

    const response = await syncReferralsBatch(batchPayload)

    // Match each result back to local queue
    for (const res of response.results) {
      const match = items.find((it) => it.event_id === res.event_id || it.id === res.client_referral_id)
      if (!match) continue

      if (res.status === 'synced' || res.status === 'duplicate') {
        match.status = 'synced'
        match.synced_at = new Date().toISOString()
        match.server_referral_id = res.server_referral_id || match.id
        match.last_error = undefined
        match.error_type = undefined
        syncedCount++
      } else {
        // Validation / Business logic error on server (e.g. unknown patient)
        match.status = 'failed'
        match.last_error = res.detail || 'Server validation failed during sync.'
        match.error_type = 'validation'
        failedCount++
      }
      await localDb.syncQueue.put(match)
    }
  } catch (err) {
    // Entire network request failed (e.g. server offline, network timeout)
    const errorMsg = err instanceof ApiError ? err.detail : err instanceof Error ? err.message : 'Network connection failed'
    const errorType: SyncErrorType = err instanceof ApiError ? 'server' : 'network'

    for (const it of items) {
      it.status = 'failed'
      it.last_error = `Sync interrupted: ${errorMsg}`
      it.error_type = errorType
      await localDb.syncQueue.put(it)
    }
    failedCount = items.length
  } finally {
    notifyListeners()
  }

  return {
    totalProcessed: items.length,
    syncedCount,
    failedCount,
    networkUnavailable: false,
  }
}

// ---------------------------------------------------------------------------
// 4. Retry and Queue Management
// ---------------------------------------------------------------------------
export async function retryQueueItem(id: string): Promise<void> {
  const item = await localDb.syncQueue.get(id)
  if (item) {
    item.status = 'pending'
    item.last_error = undefined
    await localDb.syncQueue.put(item)
    notifyListeners()
    await processSyncQueue()
  }
}

export async function deleteQueueItem(id: string): Promise<void> {
  await localDb.syncQueue.delete(id)
  notifyListeners()
}

export async function clearSyncedQueueItems(): Promise<void> {
  await localDb.syncQueue.where('status').equals('synced').delete()
  notifyListeners()
}

// ---------------------------------------------------------------------------
// 5. Reference Data Caching for Offline Forms
// ---------------------------------------------------------------------------
export async function cacheReferenceData(patients: Patient[], facilities: Facility[]): Promise<void> {
  const now = new Date().toISOString()
  if (patients && patients.length > 0) {
    await localDb.cachedPatients.bulkPut(
      patients.map((p) => ({
        id: p.id,
        synthetic_id: p.synthetic_id,
        name: p.name,
        age: p.age,
        sex: p.sex,
        village: p.village,
        cached_at: now,
      }))
    )
  }

  if (facilities && facilities.length > 0) {
    await localDb.cachedFacilities.bulkPut(
      facilities.map((f) => ({
        id: f.id,
        name: f.name,
        facility_type: f.facility_type,
        district: f.district,
        cached_at: now,
      }))
    )
  }
}

export async function getCachedPatients(): Promise<Patient[]> {
  const list = await localDb.cachedPatients.toArray()
  return list.map((p) => ({
    id: p.id,
    synthetic_id: p.synthetic_id,
    name: p.name,
    age: p.age,
    sex: p.sex,
    village: p.village,
    synthetic: 'true',
  }))
}

export async function getCachedFacilities(): Promise<Facility[]> {
  const list = await localDb.cachedFacilities.toArray()
  return list.map((f) => ({
    id: f.id,
    name: f.name,
    facility_type: f.facility_type,
    district: f.district,
    synthetic: 'true',
  }))
}

// ---------------------------------------------------------------------------
// 6. Global Online Listener
// ---------------------------------------------------------------------------
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    notifyListeners()
    processSyncQueue().catch((err) => console.warn('Online event sync failed:', err))
  })

  window.addEventListener('offline', () => {
    notifyListeners()
  })
}
