import { useState, useEffect } from 'react'
import {
  Search,
  MapPin,
  Phone,
  AlertCircle,
  Loader2,
  CheckCircle,
  RefreshCw,
} from 'lucide-react'
import { getFacilities } from '../api/client'
import type { Facility } from '../api/types'

const facilityTypeMeta: Record<string, { label: string; bg: string; text: string; desc: string }> = {
  PHC: {
    label: 'Primary Health Centre (PHC)',
    bg: 'bg-emerald-50 border-emerald-200',
    text: 'text-emerald-800',
    desc: 'First contact secondary triage point',
  },
  HSC: {
    label: 'Health Sub-Centre (HSC)',
    bg: 'bg-teal-50 border-teal-200',
    text: 'text-teal-800',
    desc: 'Village-level outreach & screening',
  },
  CHC: {
    label: 'Community Health Centre (CHC)',
    bg: 'bg-blue-50 border-blue-200',
    text: 'text-blue-800',
    desc: 'Block-level secondary inpatient care',
  },
  SDH: {
    label: 'Sub-District Hospital (SDH)',
    bg: 'bg-indigo-50 border-indigo-200',
    text: 'text-indigo-800',
    desc: 'Specialist inpatient and surgery',
  },
  DH: {
    label: 'District Hospital (DH)',
    bg: 'bg-purple-50 border-purple-200',
    text: 'text-purple-800',
    desc: 'Tertiary-linked secondary apex facility',
  },
}

export default function FacilitiesPage() {
  const [facilities, setFacilities] = useState<Facility[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedType, setSelectedType] = useState<string>('ALL')

  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getFacilities()
      setFacilities(data)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch facility network')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const filteredFacilities = facilities.filter((f) => {
    const q = searchQuery.toLowerCase().trim()
    const matchesSearch =
      !q ||
      f.name.toLowerCase().includes(q) ||
      (f.district && f.district.toLowerCase().includes(q)) ||
      (f.capabilities && f.capabilities.toLowerCase().includes(q))

    const matchesType = selectedType === 'ALL' || f.facility_type === selectedType

    return matchesSearch && matchesType
  })

  // Types list for filter pills
  const availableTypes = ['ALL', ...Array.from(new Set(facilities.map((f) => f.facility_type)))]

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header and Context */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Health Facility Network</h2>
          <p className="text-xs text-gray-500">
            Registered referral endpoints across primary, secondary, and district tiers
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 transition-colors"
        >
          <RefreshCw className="h-3.5 w-3.5 text-gray-500" />
          <span>Reload Network</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search facility by name, district, or diagnostic capability..."
            className="w-full rounded-lg border border-gray-300 bg-white py-2 pl-9 pr-3 text-xs text-gray-900 placeholder-gray-400 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 focus:outline-hidden"
          />
        </div>

        {/* Type pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {availableTypes.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSelectedType(t)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                selectedType === t
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {t === 'ALL' ? 'All Types' : t}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="flex min-h-[300px] flex-col items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-teal-600" />
          <p className="mt-2 text-xs text-gray-500">Retrieving participating facilities...</p>
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-xs text-red-800">
          <AlertCircle className="mx-auto h-6 w-6 text-red-600" />
          <p className="mt-2 font-semibold">Failed to load facilities</p>
          <p className="mt-1">{error}</p>
          <button
            type="button"
            onClick={loadData}
            className="mt-3 rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      ) : filteredFacilities.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-12 text-center text-xs text-gray-400">
          No facilities found matching your criteria.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredFacilities.map((f) => {
            const meta = facilityTypeMeta[f.facility_type] || {
              label: f.facility_type,
              bg: 'bg-gray-50 border-gray-200',
              text: 'text-gray-800',
              desc: 'Healthcare establishment',
            }

            return (
              <div
                key={f.id}
                className="flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-5 shadow-xs hover:border-teal-300 hover:shadow-sm transition-all"
              >
                <div>
                  {/* Top Badge */}
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${meta.bg} ${meta.text}`}
                    >
                      {f.facility_type}
                    </span>
                    <span className="text-[10px] text-gray-400">{meta.desc}</span>
                  </div>

                  {/* Facility Name */}
                  <h3 className="mt-3 text-sm font-bold text-gray-900 leading-snug">
                    {f.name}
                  </h3>

                  {/* Location & Contact */}
                  <div className="mt-2.5 space-y-1 text-xs text-gray-600">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                      <span>{f.district ? `${f.district} District` : 'Rural Jurisdiction'}</span>
                    </div>
                    {f.contact && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                        <span>{f.contact}</span>
                      </div>
                    )}
                  </div>

                  {/* Capabilities */}
                  <div className="mt-4 border-t border-gray-100 pt-3">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                      Operational Capabilities
                    </span>
                    <p className="mt-1 text-xs text-gray-700 leading-relaxed">
                      {f.capabilities || 'Standard primary care & triage'}
                    </p>
                  </div>
                </div>

                {/* Footer Status */}
                <div className="mt-4 flex items-center justify-between border-t border-gray-50 pt-3 text-[11px] text-gray-400">
                  <span className="flex items-center gap-1 text-emerald-600 font-medium">
                    <CheckCircle className="h-3 w-3" />
                    <span>Active In Network</span>
                  </span>
                  <span className="text-[10px] text-amber-700 font-medium">Synthetic</span>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
