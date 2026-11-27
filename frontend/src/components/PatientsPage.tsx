import { useState, useEffect } from 'react'
import {
  Search,
  Users,
  AlertCircle,
  Loader2,
  FileText,
  X,
  Phone,
  MapPin,
  Calendar,
  FileCheck,
  RefreshCw,
} from 'lucide-react'
import { getPatients, getReferrals } from '../api/client'
import type { Patient, Referral } from '../api/types'

interface PatientsPageProps {
  onInitiateReferral?: (patientId: string) => void
}

export default function PatientsPage({ onInitiateReferral }: PatientsPageProps) {
  const [patients, setPatients] = useState<Patient[]>([])
  const [referrals, setReferrals] = useState<Referral[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null)

  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const [pts, refs] = await Promise.all([getPatients(), getReferrals()])
      setPatients(pts)
      setReferrals(refs)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch patients from server')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Filter patients by name, synthetic ID, village
  const filteredPatients = patients.filter((p) => {
    const q = searchQuery.toLowerCase().trim()
    if (!q) return true
    return (
      p.name.toLowerCase().includes(q) ||
      p.synthetic_id.toLowerCase().includes(q) ||
      (p.village && p.village.toLowerCase().includes(q)) ||
      (p.clinical_notes && p.clinical_notes.toLowerCase().includes(q))
    )
  })

  // Get active referrals for selected patient
  const patientReferrals = selectedPatient
    ? referrals.filter((r) => r.patient_id === selectedPatient.id)
    : []

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Synthetic Data Alert Banner */}
      <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-900 shadow-xs">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            <strong>Synthetic Demonstration Records:</strong> All patient identities, demographics, and clinical contexts are generated placeholders. No real Protected Health Information (PHI) is present.
          </span>
        </div>
        <button
          type="button"
          onClick={loadData}
          title="Refresh patient list"
          className="flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:text-amber-950"
        >
          <RefreshCw className="h-3 w-3" />
          <span>Reload</span>
        </button>
      </div>

      {/* Control bar: Search + Summary */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, synthetic ID (e.g. SYN-PAT-0001), or village..."
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-xs text-gray-900 placeholder-gray-400 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-hidden"
          />
        </div>
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <Users className="h-4 w-4 text-gray-400" />
          <span>Showing {filteredPatients.length} of {patients.length} synthetic patients</span>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="flex min-h-[300px] flex-col items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-teal-600" />
          <p className="mt-2 text-xs text-gray-500">Loading synthetic patient directory...</p>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-xs text-red-800">
          <AlertCircle className="mx-auto h-6 w-6 text-red-600" />
          <p className="mt-2 font-semibold">Error loading patients</p>
          <p className="mt-1">{error}</p>
          <button
            type="button"
            onClick={loadData}
            className="mt-3 rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-gray-200 bg-gray-50/70 text-[11px] font-semibold text-gray-600 uppercase tracking-wider">
                <tr>
                  <th className="px-5 py-3">Synthetic ID</th>
                  <th className="px-5 py-3">Patient Name</th>
                  <th className="px-5 py-3">Age / Sex</th>
                  <th className="px-5 py-3">Village / Location</th>
                  <th className="px-5 py-3">Clinical Context</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredPatients.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-gray-400">
                      No synthetic patients match &quot;{searchQuery}&quot;
                    </td>
                  </tr>
                ) : (
                  filteredPatients.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedPatient(p)}
                      className={`cursor-pointer transition-colors hover:bg-teal-50/40 ${
                        selectedPatient?.id === p.id ? 'bg-teal-50/70' : ''
                      }`}
                    >
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-teal-700">
                        {p.synthetic_id}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-gray-900">
                        {p.name}
                      </td>
                      <td className="px-5 py-3.5 text-gray-600">
                        {p.age} yrs · {p.sex}
                      </td>
                      <td className="px-5 py-3.5 text-gray-600">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-gray-400" />
                          {p.village || 'Rural cluster'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-gray-600 max-w-[280px] truncate" title={p.clinical_notes}>
                        {p.clinical_notes || 'No primary notes'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedPatient(p)
                          }}
                          className="rounded-md border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:border-teal-500 hover:text-teal-700 transition-colors"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Patient Detail Modal */}
      {selectedPatient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-lg rounded-xl border border-gray-200 bg-white p-6 shadow-xl">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-gray-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-teal-100 px-2 py-0.5 font-mono text-xs font-bold text-teal-800">
                    {selectedPatient.synthetic_id}
                  </span>
                  <span className="rounded-sm bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    SYNTHETIC
                  </span>
                </div>
                <h3 className="mt-1.5 text-lg font-bold text-gray-900">{selectedPatient.name}</h3>
                <p className="text-xs text-gray-500">
                  {selectedPatient.age} years old · {selectedPatient.sex === 'M' ? 'Male' : selectedPatient.sex === 'F' ? 'Female' : selectedPatient.sex}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Demographics & Clinical Information */}
            <div className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-gray-50 p-3">
                <div className="flex items-center gap-2 text-gray-700">
                  <MapPin className="h-4 w-4 text-gray-400 shrink-0" />
                  <div>
                    <span className="block text-[10px] text-gray-400">Village / Hamlet</span>
                    <span className="font-medium text-gray-900">{selectedPatient.village || 'Rural area'}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-gray-700">
                  <Phone className="h-4 w-4 text-gray-400 shrink-0" />
                  <div>
                    <span className="block text-[10px] text-gray-400">Contact (Synthetic)</span>
                    <span className="font-medium text-gray-900">{selectedPatient.phone || 'N/A'}</span>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="font-semibold text-gray-800 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-teal-600" />
                  <span>Clinical Summary & Context</span>
                </h4>
                <div className="mt-1 rounded-lg border border-gray-200 bg-white p-3 text-gray-700 leading-relaxed">
                  {selectedPatient.clinical_notes || 'No preliminary notes recorded.'}
                </div>
              </div>

              {/* Patient's Referrals */}
              <div>
                <h4 className="font-semibold text-gray-800 flex items-center gap-1.5">
                  <FileCheck className="h-3.5 w-3.5 text-teal-600" />
                  <span>Referrals Associated with this Patient ({patientReferrals.length})</span>
                </h4>
                <div className="mt-1.5 space-y-2 max-h-40 overflow-y-auto">
                  {patientReferrals.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-gray-200 p-3 text-center text-[11px] text-gray-400">
                      No active referrals logged for this patient yet.
                    </p>
                  ) : (
                    patientReferrals.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-lg border border-gray-200 bg-gray-50/60 p-2.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-gray-900 truncate max-w-[200px]" title={r.reason}>
                            {r.reason}
                          </span>
                          <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800 uppercase">
                            {r.status}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-gray-500">
                          <Calendar className="h-3 w-3" />
                          <span>Priority: {r.priority}</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-gray-100 pt-4">
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                className="rounded-lg border border-gray-300 bg-white px-3.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                Close
              </button>
              {onInitiateReferral && (
                <button
                  type="button"
                  onClick={() => {
                    const pid = selectedPatient.id
                    setSelectedPatient(null)
                    onInitiateReferral(pid)
                  }}
                  className="rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-teal-700"
                >
                  Create Referral for Patient
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
