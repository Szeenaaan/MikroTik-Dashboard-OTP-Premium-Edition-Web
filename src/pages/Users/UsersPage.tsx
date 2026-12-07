import { useCallback, useEffect, useState } from 'react'
import { Download, Lock, LockOpen, Pencil, ShieldCheck, ShieldOff, UserMinus, UsersRound } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { AppButton } from '../../components/common/AppButton'
import { ByteValue } from '../../components/common/ByteValue'
import { AppCard } from '../../components/common/AppCard'
import { ActionMenu } from '../../components/common/ActionMenu'
import type { ActionItem } from '../../components/common/ActionMenu'
import { ConfirmDialog } from '../../components/common/ConfirmDialog'
import { Pagination } from '../../components/common/Pagination'
import { StatusBadge } from '../../components/common/StatusBadge'
import { FilterBar } from '../../components/form/FilterBar'
import { AppInput } from '../../components/form/AppInput'
import { LoadingState } from '../../components/feedback/LoadingState'
import { useToast } from '../../components/feedback/Toast'
import { usersApi } from '../../api/usersApi'
import { downloadBlob } from '../../services/downloadService'
import { formatDate } from '../../utils/formatDate'
import { errorMessage, errorStatus } from '../../utils/errorMessage'
import type { Filters, LaravelPagination } from '../../types/api.types'
import { initialFilters } from '../../types/api.types'
import type { WifiUser } from '../../types/user.types'

type Operation = 'block' | 'unblock' | 'bypass' | 'remove-bypass' | 'save-name' | 'remove-name'
interface Pending { user: WifiUser; operation: Operation; label: string }

function phoneNumber(user: WifiUser) {
  if (user.registered_phone_number !== undefined) return user.registered_phone_number?.trim()
  return user.phone_number?.trim()
}

function UserContact({ user }: { user: WifiUser }) {
  const displayName = user.name?.trim() || phoneNumber(user)
  return displayName ? <strong>{displayName}</strong> : <small>No phone number</small>
}

export function UsersPage() {
  const [filters, setFilters] = useState<Filters>(initialFilters)
  const [debounced, setDebounced] = useState('')
  const [result, setResult] = useState<LaravelPagination<WifiUser> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [name, setName] = useState('')
  const { notify } = useToast()
  const navigate = useNavigate()
  useEffect(() => { const timer = setTimeout(() => setDebounced(filters.search), 350); return () => clearTimeout(timer) }, [filters.search])
  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setResult(await usersApi.list({ ...filters, search: debounced })) }
    catch (cause) {
      const status = errorStatus(cause)
      if (status === 405) { navigate('/error/405'); return }
      if (status === 401 || status === 403) return
      const message = errorMessage(cause)
      setResult(null)
      setError(message)
      notify(message, 'error')
    } finally { setLoading(false) }
  }, [filters.status, filters.from_date, filters.to_date, filters.order, filters.page, debounced, navigate, notify])
  useEffect(() => { void load() }, [load])
  async function perform() {
    if (!pending || busy) return
    const { operation, user } = pending
    const trimmedName = name.trim()
    if (operation === 'save-name' && (!trimmedName || Array.from(trimmedName).length > 100)) {
      notify('Name must be between 1 and 100 characters.', 'error')
      return
    }
    setBusy(true)
    try {
      const response = operation === 'save-name'
        ? await usersApi.saveName(user.id, trimmedName)
        : operation === 'remove-name'
          ? await usersApi.removeName(user.id)
          : await usersApi.action(user.id, operation)
      notify(response.message, 'success')
      setPending(null)
      await load()
    }
    catch (cause) { if (errorStatus(cause) === 405) { navigate('/error/405'); return }; notify(errorMessage(cause), 'error') }
    finally { setBusy(false) }
  }
  async function exportUsers() {
    setExporting(true)
    try { const blob = await usersApi.export({ ...filters, search: debounced }); downloadBlob(blob, 'users.xlsx'); notify('Users exported successfully.', 'success') }
    catch (cause) { if (errorStatus(cause) === 405) { navigate('/error/405'); return }; notify(errorMessage(cause, 'Unable to export users.'), 'error') }
    finally { setExporting(false) }
  }
  function actions(user: WifiUser): ActionItem[] {
    const blocked = user.status?.toLowerCase() === 'blocked'
    const bypassed = Boolean(user.permanent_access)
    const accessActions = blocked
      ? [{ label: 'Unblock User', icon: LockOpen, onClick: () => setPending({user, operation:'unblock', label:'Unblock User'}) }]
      : [
        { label: 'Block User', icon: Lock, danger: true, onClick: () => setPending({user, operation:'block', label:'Block User'}) },
        bypassed ? { label:'Remove Permanent Access', icon: ShieldOff, onClick: () => setPending({user, operation:'remove-bypass', label:'Remove Permanent Access'}) } : { label:'Enable Permanent Access', icon: ShieldCheck, onClick: () => setPending({user, operation:'bypass', label:'Enable Permanent Access'}) },
      ]
    const savedName = user.name?.trim()
    const nameActions: ActionItem[] = [{
      label: savedName ? 'Update Name' : 'Set Name',
      icon: Pencil,
      onClick: () => {
        if (!phoneNumber(user)) {
          notify('A phone number is required to save a name.', 'error')
          return
        }
        setName(savedName || '')
        setPending({ user, operation: 'save-name', label: 'Save Name' })
      },
    }]
    if (savedName) {
      nameActions.push({
        label: 'Remove Name',
        icon: UserMinus,
        danger: true,
        onClick: () => {
          if (!phoneNumber(user)) {
            notify('A phone number is required to remove a name.', 'error')
            return
          }
          setPending({ user, operation: 'remove-name', label: 'Remove Name' })
        },
      })
    }
    return [...accessActions, ...nameActions]
  }
  const savingName = pending?.operation === 'save-name'
  const removingName = pending?.operation === 'remove-name'
  return <div className="page-stack records-page"><div className="page-heading"><div><span className="eyebrow">USER ACCESS</span><h1>Users Management</h1><p>Manage connected users and their Wi-Fi access.</p></div><AppButton onClick={() => { void exportUsers() }} busy={exporting}><Download size={16}/> Export Excel</AppButton></div>
    <AppCard><FilterBar filters={filters} setFilters={setFilters} placeholder="Search name, MAC, phone or IP address…" statuses={['active', 'blocked', 'bypassed']}/></AppCard>
    <AppCard className="table-card"><div className="card-header"><div><h2><UsersRound size={19}/> Wi-Fi Users</h2><p>10 records per page</p></div></div>
      <div className="table-scroll" role="region" aria-label="Users table" tabIndex={0}>
        <table className="data-table records-table users-records-table">
          <colgroup>
            <col className="users-record-id"/>
            <col span={4}/>
            <col className="users-record-sessions"/>
            <col span={3}/>
            <col className="users-record-actions"/>
          </colgroup>
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th>MAC / IP Address</th>
              <th>Phone / Name</th>
              <th>Download</th>
              <th>Upload</th>
              <th scope="col">Sessions</th>
              <th>Last Login</th>
              <th>Status</th>
              <th>Access</th>
              <th className="records-actions" scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && !result ? <tr><td colSpan={10}><LoadingState/></td></tr>
              : error ? (
                <tr><td colSpan={10} className="empty-table">
                  <div className="table-error">
                    <strong>Data is not loaded</strong>
                    <AppButton variant="outline" onClick={() => { void load() }}>Retry</AppButton>
                  </div>
                </td></tr>
              ) : result?.data.length ? result.data.map(user => {
                const mac = user.mac_address?.trim()
                const ip = user.ip_address?.trim()
                const lastLogin = user.last_login_at?.trim()
                const status = user.status?.trim()
                const access = user.permanent_access

                return <tr key={user.id}>
                  <td>{user.id}</td>
                  <td>
                    {mac ? <strong>{mac}</strong> : <small>No MAC address</small>}
                    <small>{ip || 'No IP address'}</small>
                  </td>
                  <td><UserContact user={user}/></td>
                  <td className="records-number"><ByteValue bytes={user.download_bytes}/></td>
                  <td className="records-number"><ByteValue bytes={user.upload_bytes}/></td>
                  <td className="records-number">{user.session_count ?? <small>Unknown</small>}</td>
                  <td>{lastLogin ? formatDate(lastLogin) : <small>No login recorded</small>}</td>
                  <td>{status ? <StatusBadge status={status}/> : <small>Unknown status</small>}</td>
                  <td>{access == null ? <small>Unknown access</small> : access ? 'Permanent' : 'Standard'}</td>
                  <td className="records-actions"><ActionMenu items={actions(user)}/></td>
                </tr>
              }) : <tr><td colSpan={10} className="empty-table">No users found.</td></tr>}
          </tbody>
        </table>
      </div>
      {!error && result && <Pagination data={result} onPage={page => setFilters(old => ({ ...old, page }))}/>}
    </AppCard>
    {pending && <ConfirmDialog
      title={savingName ? (pending.user.name?.trim() ? 'Update User Name' : 'Set User Name') : `${pending.label}?`}
      description={savingName || removingName
        ? `The name is shared by Wi-Fi users with the same phone number as ${pending.user.mac_address}.`
        : `Confirm ${pending.label.toLowerCase()} for ${pending.user.mac_address}. This change will affect MikroTik network access.`}
      confirmLabel={pending.label}
      danger={pending.operation === 'block' || removingName}
      busy={busy}
      onClose={() => setPending(null)}
      onConfirm={() => { void perform() }}
    >
      {savingName && <AppInput
        label="Name"
        value={name}
        onChange={event => setName(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) void perform() }}
        disabled={busy}
        autoFocus
        required
      />}
    </ConfirmDialog>}
  </div>
}
