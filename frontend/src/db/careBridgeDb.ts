/**
 * CareBridge Local Database (Dexie.js / IndexedDB)
 * Provides offline-first local persistence for referral capture, drafts,
 * pending sync queues, and cached reference records.
 */

import Dexie, { type Table } from 'dexie'
import type { ReferralPriority, ReferralCreatePayload } from '../api/types'

export type SyncItemStatus = 'pending' | 'syncing' | 'synced' | 'failed' | 'conflict'
export type SyncErrorType = 'validation' | 'network' | 'conflict' | 'server'

export interface LocalReferralDraft {
  id: string
  patient_id: string
  patient_name: string
  source_facility_id: string
  destination_facility_id: string
  reason: string
  priority: ReferralPriority
  created_at: string
  updated_at: string
}

export interface SyncQueueItem {
  id: string // Client-generated stable referral UUID
  event_id: string // Client-generated stable event UUID
  operation: 'create_referral'
  payload: ReferralCreatePayload
  patient_name: string
  patient_synthetic_id?: string
  source_facility_name: string
  dest_facility_name: string
  status: SyncItemStatus
  attempt_count: number
  last_attempt_at?: string
  last_error?: string
  error_type?: SyncErrorType
  server_referral_id?: string
  created_at: string
  synced_at?: string
}

export interface CachedPatient {
  id: string
  synthetic_id: string
  name: string
  age: number
  sex: string
  village?: string
  cached_at: string
}

export interface CachedFacility {
  id: string
  name: string
  facility_type: string
  district?: string
  cached_at: string
}

export class CareBridgeLocalDatabase extends Dexie {
  drafts!: Table<LocalReferralDraft, string>
  syncQueue!: Table<SyncQueueItem, string>
  cachedPatients!: Table<CachedPatient, string>
  cachedFacilities!: Table<CachedFacility, string>

  constructor() {
    super('carebridge_local_db')
    this.version(1).stores({
      drafts: 'id, patient_id, created_at, updated_at',
      syncQueue: 'id, event_id, status, created_at, synced_at',
      cachedPatients: 'id, synthetic_id, name',
      cachedFacilities: 'id, name, facility_type',
    })
  }
}

export const localDb = new CareBridgeLocalDatabase()
