import { useState, useEffect } from 'react'
import Layout from './components/Layout'
import type { NavPage } from './components/Sidebar'
import type { DemoRole } from './api/types'
import Dashboard from './components/Dashboard'
import PatientsPage from './components/PatientsPage'
import FacilitiesPage from './components/FacilitiesPage'
import ReferralsPage from './components/ReferralsPage'
import SpecialistWorkspace from './components/SpecialistWorkspace'
import DiagnosticsWorkspace from './components/DiagnosticsWorkspace'
import FollowUpTasksWorkspace from './components/FollowUpTasksWorkspace'
import CreateReferralModal from './components/CreateReferralModal'
import SyncDrawer from './components/SyncDrawer'
import type { LocalReferralDraft } from './db/careBridgeDb'

export default function App() {
  // Sync page state with URL hash
  const getInitialPage = (): NavPage => {
    const hash = window.location.hash.replace('#', '') as NavPage
    if (['dashboard', 'patients', 'facilities', 'referrals', 'tasks', 'specialist', 'diagnostics'].includes(hash)) {
      return hash
    }
    return 'dashboard'
  }

  const [activePage, setActivePage] = useState<NavPage>(getInitialPage)
  const [demoRole, setDemoRole] = useState<DemoRole>('receiving_facility')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isSyncDrawerOpen, setIsSyncDrawerOpen] = useState(false)
  const [initialDraft, setInitialDraft] = useState<LocalReferralDraft | null>(null)
  const [preselectedPatientId, setPreselectedPatientId] = useState<string | undefined>()
  const [refreshKey, setRefreshKey] = useState(0)

  // Listen to browser hash changes (back/forward)
  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.replace('#', '') as NavPage
      if (['dashboard', 'patients', 'facilities', 'referrals', 'tasks', 'specialist', 'diagnostics'].includes(hash)) {
        setActivePage(hash)
      }
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const handleNavigate = (page: NavPage) => {
    setActivePage(page)
    window.location.hash = page
  }

  const handleOpenCreateReferral = (patientId?: string) => {
    setPreselectedPatientId(patientId)
    setInitialDraft(null)
    setIsCreateModalOpen(true)
  }

  const handleResumeDraft = (draft: LocalReferralDraft) => {
    setInitialDraft(draft)
    setPreselectedPatientId(undefined)
    setIsCreateModalOpen(true)
  }

  const handleReferralCreated = () => {
    // Increment refreshKey to trigger re-fetches in active view
    setRefreshKey((prev) => prev + 1)
    setInitialDraft(null)
    // If not already on referrals page, navigate there to see the new referral
    handleNavigate('referrals')
  }

  return (
    <Layout
      activePage={activePage}
      demoRole={demoRole}
      onRoleChange={setDemoRole}
      onNavigate={handleNavigate}
      onOpenCreateReferral={() => handleOpenCreateReferral()}
      onOpenSyncManager={() => setIsSyncDrawerOpen(true)}
    >
      {activePage === 'dashboard' && (
        <Dashboard
          key={refreshKey}
          onNavigate={handleNavigate}
          onOpenCreateReferral={() => handleOpenCreateReferral()}
        />
      )}
      {activePage === 'patients' && (
        <PatientsPage
          key={refreshKey}
          onInitiateReferral={(pid) => handleOpenCreateReferral(pid)}
        />
      )}
      {activePage === 'facilities' && <FacilitiesPage key={refreshKey} />}
      {activePage === 'referrals' && (
        <ReferralsPage
          key={refreshKey}
          demoRole={demoRole}
          onOpenCreateReferral={() => handleOpenCreateReferral()}
        />
      )}
      {activePage === 'tasks' && (
        <FollowUpTasksWorkspace
          key={refreshKey}
          onNavigateToReferral={() => handleNavigate('referrals')}
        />
      )}
      {activePage === 'specialist' && <SpecialistWorkspace key={refreshKey} />}
      {activePage === 'diagnostics' && <DiagnosticsWorkspace key={refreshKey} />}

      {/* Global Create Referral Modal */}
      <CreateReferralModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false)
          setPreselectedPatientId(undefined)
          setInitialDraft(null)
        }}
        onSuccess={handleReferralCreated}
        preselectedPatientId={preselectedPatientId}
        initialDraft={initialDraft}
      />

      {/* Offline Storage & Sync Drawer */}
      <SyncDrawer
        isOpen={isSyncDrawerOpen}
        onClose={() => setIsSyncDrawerOpen(false)}
        onResumeDraft={handleResumeDraft}
      />
    </Layout>
  )
}
