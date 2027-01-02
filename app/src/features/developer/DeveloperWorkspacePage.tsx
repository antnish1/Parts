import './DeveloperWorkspacePage.css';
import { FormEvent, useMemo, useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, Building2, CheckCircle2, ClipboardList, Code2, FileText, MessageSquare, Mail, LockKeyhole, Package, Plus, RefreshCw, Search, ShieldCheck, Users, UserRoundPlus, ChevronLeft, ChevronRight, Clock, Zap, X, UserRoundX, UserRoundCheck, AlertTriangle, Power, UserRound } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { PageCard } from '../../components/ui/PageCard';
import { StatusBadge } from '../../components/tables/StatusBadge';
import { getOrderList } from '../../services/orderList.service';
import { getTestParts } from '../../services/testPart.service';
import { getTestBranches } from '../../services/testBranch.service';
import { createPortalUser, getTestApprovers, getTestProfiles, setTestProfileActive, updateTestProfile } from '../../services/testProfile.service';
import { getDeveloperCommentsInbox } from '../../services/developerComments.service';

const roles = ['branch', 'admin', 'super', 'manager', 'director', 'viewer', 'developer', 'hq', 'accounts'];
const inputClass = 'min-w-0 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-slate-700 outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100';

export function DeveloperWorkspacePage() {
  const navigate = useNavigate();
  const createDialog = useRef<HTMLDialogElement>(null);
  const editDialog = useRef<HTMLDialogElement>(null);
  const statusDialog = useRef<HTMLDialogElement>(null);
  const [statusTargetId, setStatusTargetId] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const [creating, setCreating] = useState(false);
  const [createMessage, setCreateMessage] = useState('');
  function closeCreate() { if (!creating) { createDialog.current?.close(); setPassword(''); setCreateMessage(''); } }
  const [showComments, setShowComments] = useState(false);
  const [fullName, setFullName] = useState('');
  const [branch, setBranch] = useState('');
  const [role, setRole] = useState('branch');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginId, setLoginId] = useState('');
  const [message, setMessage] = useState('');
  const [editId, setEditId] = useState('');
  const [editName, setEditName] = useState('');
  const [editBranch, setEditBranch] = useState('');
  const [editRole, setEditRole] = useState('branch');
  const [editLoginId, setEditLoginId] = useState('');
  const [profileSearch, setProfileSearch] = useState('');
  const [profileBranchFilter, setProfileBranchFilter] = useState('all');
  const [profileRoleFilter, setProfileRoleFilter] = useState('all');
  const [profileActiveFilter, setProfileActiveFilter] = useState('all');
  const [profilePage, setProfilePage] = useState(1);

  const { data: orders = [] } = useQuery({ queryKey: ['order-list-paged', 'developer-workspace'], queryFn: getOrderList });
  const { data: parts = [] } = useQuery({ queryKey: ['test-parts'], queryFn: getTestParts });
  const { data: approvers = [] } = useQuery({ queryKey: ['test-approvers'], queryFn: getTestApprovers });
  const { data: branches = [] } = useQuery({ queryKey: ['test-branches'], queryFn: getTestBranches });
  const { data: profiles = [], refetch, isLoading: profilesLoading, isError: profilesIsError, error: profilesError } =
    useQuery({ queryKey: ['test-profiles'], queryFn: getTestProfiles });
  const { data: comments = [], isLoading: commentsLoading } = useQuery({ queryKey: ['developer-comments-inbox'], queryFn: getDeveloperCommentsInbox });

  async function addUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    if (!branch) return setCreateMessage('Please select a branch or All Branches.');
    setCreating(true); setCreateMessage('Creating user...');
    try {
      await createPortalUser({ email, password, fullName, branch, role, loginId });
      setFullName(''); setBranch(''); setRole('branch'); setEmail(''); setPassword(''); setLoginId('');
      setMessage('Supabase Auth user and portal profile created.');
      createDialog.current?.close(); setCreateMessage('');
      await refetch();
    } catch (error) { setCreateMessage(error instanceof Error ? error.message : 'Failed to create user.'); } finally { setCreating(false); }
  }

  function startEdit(profile: (typeof profiles)[number]) {
    setEditId(profile.id); setEditName(profile.full_name); setEditBranch(profile.branch); setEditRole(profile.role); setEditLoginId(profile.login_id ?? ''); setEditError(''); editDialog.current?.showModal();
  }

  async function saveEdit(profile: (typeof profiles)[number]) {
    if (savingEdit) return;
    if (!editBranch) return setEditError('Please select a branch or All Branches.');
    setSavingEdit(true); setEditError('');
    try {
      await updateTestProfile(profile.id, { fullName: editName, branch: editBranch, role: editRole, loginId: editLoginId, isActive: profile.is_active });
      editDialog.current?.close(); setEditId(''); setMessage('Profile updated.'); await refetch();
    } catch (error) { setEditError(error instanceof Error ? error.message : 'Profile update failed.'); }
    finally { setSavingEdit(false); }
  }

  function closeEdit() { if (!savingEdit) { editDialog.current?.close(); setEditId(''); setEditError(''); } }
  const selectedProfile = profiles.find((profile) => profile.id === editId);

  function requestStatusChange(profile: (typeof profiles)[number]) {
    setStatusTargetId(profile.id);
    setStatusError('');
    statusDialog.current?.showModal();
  }
  function closeStatusDialog() {
    if (updatingStatus) return;
    statusDialog.current?.close();
    setStatusTargetId('');
    setStatusError('');
  }
  async function confirmStatusChange() {
    if (updatingStatus) return;
    const profile = profiles.find((item) => item.id === statusTargetId);
    if (!profile) return;
    setUpdatingStatus(true); setStatusError('');
    try {
      await setTestProfileActive(profile.id, !profile.is_active);
      statusDialog.current?.close(); setStatusTargetId('');
      setMessage(profile.is_active ? 'Profile deactivated.' : 'Profile activated.');
      await refetch();
    } catch (error) {
      setStatusError(error instanceof Error ? error.message : 'Profile status update failed.');
    } finally { setUpdatingStatus(false); }
  }
  const statusTarget = profiles.find((profile) => profile.id === statusTargetId);

  // Search and filter the entire dataset before paginating: hidden or older users
  // must remain discoverable, and the displayed total must not be a slice count.
  const profileBranchOptions = useMemo(
    () => [...new Set(profiles.map((profile) => profile.branch).filter(Boolean))].sort(),
    [profiles],
  );
  const profileRoleOptions = useMemo(
    // Show supported roles even before any account has been assigned to them.
    () => [...new Set([...roles, ...profiles.map((profile) => profile.role).filter(Boolean)])].sort(),
    [profiles],
  );
  const matchingProfiles = useMemo(() => {
    const term = profileSearch.trim().toLowerCase();
    return profiles.filter((profile) =>
      (profileBranchFilter === 'all' || profile.branch === profileBranchFilter) &&
      (profileRoleFilter === 'all' || profile.role === profileRoleFilter) &&
      (profileActiveFilter === 'all' || (profileActiveFilter === 'active' ? profile.is_active : !profile.is_active)) &&
      (!term || [profile.login_id, profile.full_name, profile.branch, profile.role]
        .some((value) => String(value ?? '').toLowerCase().includes(term))),
    );
  }, [profiles, profileSearch, profileBranchFilter, profileRoleFilter, profileActiveFilter]);
  const profileLimit = 20;
  const totalProfilePages = Math.max(1, Math.ceil(matchingProfiles.length / profileLimit));
  const visibleProfilePage = Math.min(profilePage, totalProfilePages);
  const visibleProfiles = matchingProfiles.slice(
    (visibleProfilePage - 1) * profileLimit,
    visibleProfilePage * profileLimit,
  );
  function resetProfilePage() { setProfilePage(1); }

  const branchOptions = branches.map((item) => <option key={item.id} value={item.branch_name}>{item.display_name ?? item.branch_name}</option>);

  const checks = [
    { label: 'Orders', value: orders.length, Icon: Package, color: '#1d4ed8', bg: '#eff6ff', iconSrc: '/dashboard-kpi-icons/orders.png' },
    { label: 'Active branches', value: branches.length, Icon: Zap, color: '#7c3aed', bg: '#f5f3ff', iconSrc: '/dashboard-kpi-icons/active_branches.png' },
    { label: 'Loaded parts', value: parts.length, Icon: ClipboardList, color: '#7c3aed', bg: '#f5f3ff', iconSrc: '/dashboard-kpi-icons/loaded_parts.png' },
    { label: 'Approvers', value: approvers.length, Icon: ShieldCheck, color: '#b45309', bg: '#fffbeb', iconSrc: '/dashboard-kpi-icons/approvers.png' },
    { label: 'User profiles', value: profilesIsError ? 'Error' : profiles.length, Icon: Users, color: '#0f766e', bg: '#f0fdfa', iconSrc: '/dashboard-kpi-icons/user_profiles.png' },
    { label: 'Comments', value: comments.length, Icon: MessageSquare, color: '#2563eb', bg: '#eff6ff', iconSrc: '/dashboard-kpi-icons/comments.png' },
    { label: 'Pending orders', value: orders.filter((order) => order.status.includes('pending')).length, Icon: Clock, color: '#2563eb', bg: '#eff6ff', iconSrc: '/dashboard-kpi-icons/pending_orders.png' },
    { label: 'Processed orders', value: orders.filter((order) => order.status === 'processed').length, Icon: CheckCircle2, color: '#15803d', bg: '#f0fdf4', iconSrc: '/dashboard-kpi-icons/processed_orders.png' },
  ];

  return (
    <PageCard description="" eyebrow="" title="Developer Workspace" headerAction={<button type="button" onClick={() => { setCreateMessage(""); createDialog.current?.showModal(); }} className="developer-create-user-button inline-flex items-center gap-2 rounded-lg bg-[#0866c6] px-3 py-2 text-xs font-semibold !text-white"><UserRoundPlus className="h-4 w-4 !text-white" /> Create Portal User</button>}>
      <div className="developer-kpis grid grid-cols-2 gap-2 sm:grid-cols-4">{checks.map(({ label, value, iconSrc, color }) => <div key={label} className="developer-kpi-card relative flex min-w-0 items-center justify-between gap-2 overflow-hidden rounded-xl border border-slate-200 px-3 py-2 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md" ><span className="developer-kpi-icon shrink-0 rounded-none p-0" style={{ color, background: "transparent", "--pc-kpi-icon-bg": "transparent" } as import("react").CSSProperties}><img src={iconSrc} alt="" aria-hidden="true" className="h-5 w-5 object-contain" loading="eager" /></span><p className="min-w-0 flex-1 text-xs font-medium text-[#102b4c]">{label}</p><p className="shrink-0 text-right text-2xl font-extrabold tabular-nums text-[#102b4c]">{value}</p></div>)}</div>
      <div className="developer-quick-nav mt-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"><p className="developer-quick-title mb-2 text-xs font-bold text-slate-800">Quick navigation</p><div className="grid gap-2 text-xs sm:grid-cols-3 xl:grid-cols-7"><Link className="developer-quick-link" to="/orders/new">New Order</Link><Link className="developer-quick-link" to="/orders/track">Track Orders</Link><Link className="developer-quick-link" to="/approvals/pending">Approvals</Link><Link className="developer-quick-link" to="/admin/approved">Admin</Link><Link className="developer-quick-link" to="/inventory/upload">Inventory</Link><Link className="developer-quick-link" to="/docket-scanner">Docket</Link><Link className="developer-quick-link" to="/ta-da">TA/DA Bills</Link></div></div>
      <dialog ref={createDialog} onCancel={(event) => { event.preventDefault(); closeCreate(); }} className="developer-create-dialog m-auto w-[calc(100%-2rem)] max-w-[900px] rounded-[22px] border border-slate-200 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-950/50">
        <div className="developer-dialog-header flex items-center justify-between px-6 py-5 !text-white">
          <h2 className="flex items-center gap-3 text-xl font-bold !text-white"><UserRoundPlus className="h-8 w-8" /> Create Portal User</h2>
          <button type="button" disabled={creating} onClick={closeCreate} aria-label="Close" className="developer-dialog-close !text-white"><X className="h-7 w-7" /></button>
        </div>
        <form onSubmit={addUser} className="developer-create-form grid gap-4 p-6 sm:grid-cols-2">
          <label className="developer-create-field"><UserRoundPlus aria-hidden="true" /><input aria-label="User ID" className={inputClass} placeholder="User ID e.g. DAMOH01" value={loginId} onChange={(event) => setLoginId(event.target.value.toUpperCase())} /></label>
          <label className="developer-create-field"><Mail aria-hidden="true" /><input aria-label="Email" className={inputClass} placeholder="Email optional if User ID used" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label className="developer-create-field"><LockKeyhole aria-hidden="true" /><input aria-label="Password" type="password" className={inputClass} placeholder="Password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <label className="developer-create-field"><UserRoundPlus aria-hidden="true" /><input aria-label="Full name" className={inputClass} placeholder="Full name" value={fullName} onChange={(event) => setFullName(event.target.value)} /></label>
          <label className="developer-create-field developer-create-select"><UserRoundPlus aria-hidden="true" /><select aria-label="Select Branch" className={inputClass} value={branch} onChange={(event) => setBranch(event.target.value)}><option value="">Select Branch</option>{role === "director" ? <option value="ALL_BRANCHES">All Branches</option> : null}{branchOptions}</select></label>
          <label className="developer-create-field developer-create-select"><ShieldCheck aria-hidden="true" /><select aria-label="Role" className={inputClass} value={role} onChange={(event) => setRole(event.target.value)}>{roles.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
          {createMessage && <p role="status" className="developer-create-message text-xs text-slate-700 sm:col-span-2">{createMessage}</p>}
          <div className="developer-create-actions flex justify-end gap-4 sm:col-span-2">
            <button type="button" disabled={creating} onClick={closeCreate} className="developer-create-cancel" data-adaptive-ignore>Cancel</button>
            <button type="submit" disabled={creating} className="developer-dialog-submit inline-flex items-center justify-center gap-2 font-semibold" data-adaptive-ignore><Plus className="h-5 w-5" />{creating ? "Creating..." : "Create User"}</button>
          </div>
        </form>
      </dialog>


      <dialog ref={statusDialog} aria-labelledby="developer-status-title" className="developer-status-confirm-dialog" onCancel={(event) => { if (updatingStatus) event.preventDefault(); else closeStatusDialog(); }}>
        <div className="developer-status-confirm-header">
          <div className="developer-status-confirm-heading"><AlertTriangle aria-hidden="true" size={27} className="developer-status-confirm-warning-icon" /><h2 id="developer-status-title">{statusTarget?.is_active ? 'Confirm Deactivation' : 'Confirm Activation'}</h2></div>
          <button type="button" aria-label="Close confirmation" onClick={closeStatusDialog} disabled={updatingStatus} className="developer-status-confirm-close"><X size={21} /></button>
        </div>
        {statusTarget && <div className="developer-status-confirm-body">
          <p className="developer-status-confirm-question">Are you sure you want to {statusTarget.is_active ? 'deactivate' : 'activate'} this user?</p>
          <div className="developer-status-confirm-profile">
            <UserRound size={38} aria-hidden="true" className="developer-status-confirm-avatar" />
            <dl>
              <div><dt>User ID</dt><dd>{statusTarget.login_id || '—'}</dd></div>
              <div><dt>Name</dt><dd>{statusTarget.full_name}</dd></div>
              <div><dt>Role</dt><dd>{statusTarget.role}</dd></div>
              <div><dt>Branch</dt><dd>{statusTarget.branch}</dd></div>
            </dl>
          </div>
          <p className="developer-status-confirm-notice">{statusTarget.is_active ? 'This user profile will be deactivated. You can reactivate it later.' : 'This user profile will be activated again.'}</p>
          {statusError && <p role="alert" className="developer-status-confirm-error">{statusError}</p>}
          <div className="developer-status-confirm-actions">
            <button type="button" disabled={updatingStatus} onClick={closeStatusDialog} className="developer-status-confirm-cancel" data-adaptive-ignore>Cancel</button>
            <button type="button" disabled={updatingStatus} onClick={() => void confirmStatusChange()} className="developer-status-confirm-submit" data-adaptive-ignore><Power size={17} aria-hidden="true" />{updatingStatus ? 'Updating…' : statusTarget.is_active ? 'Confirm Deactivation' : 'Confirm Activation'}</button>
          </div>
        </div>}
      </dialog>
      <dialog ref={editDialog} aria-labelledby="developer-edit-title" className="developer-profile-edit-dialog developer-edit-v2" onCancel={(event) => { if (savingEdit) event.preventDefault(); else closeEdit(); }}>
        <div className="developer-edit-v2-header">
          <h2 id="developer-edit-title" className="!text-white" style={{ color: "#FFFFFF", WebkitTextFillColor: "#FFFFFF" }}><UserRoundPlus size={23} aria-hidden="true" /> <span className="developer-edit-white-label">Edit User Profile</span></h2>
          <button type="button" onClick={closeEdit} disabled={savingEdit} aria-label="Close edit profile" className="developer-edit-v2-close"><X size={22} /></button>
        </div>
        {selectedProfile && <form className="developer-edit-v2-form" onSubmit={(event) => { event.preventDefault(); void saveEdit(selectedProfile); }}>
          <label className="developer-edit-v2-field"><span><UserRound size={18} aria-hidden="true" /> User ID <b>*</b></span><input className={inputClass} value={editLoginId} onChange={(event) => setEditLoginId(event.target.value.toUpperCase())} disabled={savingEdit} required /></label>
          <label className="developer-edit-v2-field"><span><UserRound size={18} aria-hidden="true" /> Name <b>*</b></span><input className={inputClass} value={editName} onChange={(event) => setEditName(event.target.value)} disabled={savingEdit} required /></label>
          <label className="developer-edit-v2-field"><span><ShieldCheck size={18} aria-hidden="true" /> Role <b>*</b></span><select className={inputClass} value={editRole} onChange={(event) => setEditRole(event.target.value)} disabled={savingEdit} required>{roles.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
          <label className="developer-edit-v2-field"><span><Building2 size={18} aria-hidden="true" /> Branch <b>*</b></span><select className={inputClass} value={editBranch} onChange={(event) => setEditBranch(event.target.value)} disabled={savingEdit} required><option value="">Select Branch</option>{editRole === 'director' ? <option value="ALL_BRANCHES">All Branches</option> : null}{branchOptions}</select></label>
          {editError && <p role="alert" className="developer-edit-v2-error">{editError}</p>}
          <div className="developer-edit-v2-actions">
            <button type="button" onClick={closeEdit} disabled={savingEdit} className="developer-edit-v2-cancel !text-white" style={{ color: "#FFFFFF", WebkitTextFillColor: "#FFFFFF" }}><span className="developer-edit-white-label">Cancel</span></button>
            <button type="submit" disabled={savingEdit} className="developer-edit-v2-save !text-white" style={{ color: "#FFFFFF", WebkitTextFillColor: "#FFFFFF" }}><span className="developer-edit-white-label">{savingEdit ? 'Saving…' : 'Save Changes'}</span></button>
          </div>
        </form>}
      </dialog>
      {message ? <p role="status" className="mb-2 text-xs text-slate-700">{message}</p> : null}
      <div role="group" aria-label="Developer workspace view" className="developer-view-tabs mt-2 flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1">
        <button type="button" aria-pressed={!showComments} style={{ color: !showComments ? "#ffffff" : "#334155" }} onClick={() => setShowComments(false)} className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold ${!showComments ? "bg-[#123a68] !text-white" : "!text-slate-700 hover:bg-slate-100"}`}><Users className="h-4 w-4" style={{ color: !showComments ? "#ffffff" : "#334155" }} /> <span style={{ color: !showComments ? "#ffffff" : "#334155" }}>All User Profiles</span></button>
        <button type="button" aria-pressed={showComments} style={{ color: showComments ? "#ffffff" : "#334155" }} onClick={() => setShowComments(true)} className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold ${showComments ? "bg-[#123a68] !text-white" : "!text-slate-700 hover:bg-slate-100"}`}><MessageSquare className="h-4 w-4" style={{ color: showComments ? "#ffffff" : "#334155" }} /> <span style={{ color: showComments ? "#ffffff" : "#334155" }}>Comments Inbox <span className="tabular-nums" style={{ color: "inherit" }}>({comments.length})</span></span></button>
        {!showComments && (<div className="developer-profile-filters flex flex-wrap items-center justify-end gap-2"><div className="developer-profile-search"><input aria-label="Search users" className="developer-header-search rounded-md bg-white px-3 py-1.5 text-[11px] !text-slate-800" placeholder="Search ID, name, branch or role..." value={profileSearch} onChange={(event) => { setProfileSearch(event.target.value); resetProfilePage(); }} /><button type="button" aria-label="Refresh users" title="Refresh users" className="developer-refresh p-1" onClick={() => void refetch()}><RefreshCw className="h-4 w-4" /></button></div>
          <select aria-label="Filter users by branch" className={inputClass} value={profileBranchFilter}
            onChange={(event) => { setProfileBranchFilter(event.target.value); resetProfilePage(); }}>
            <option value="all">All Branches</option>
            {profileBranchOptions.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <select aria-label="Filter users by role" className={inputClass} value={profileRoleFilter}
            onChange={(event) => { setProfileRoleFilter(event.target.value); resetProfilePage(); }}>
            <option value="all">All Roles</option>
            {profileRoleOptions.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
          <select aria-label="Filter users by active status" className={inputClass} value={profileActiveFilter}
            onChange={(event) => { setProfileActiveFilter(event.target.value); resetProfilePage(); }}>
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>)}
      </div>
      {!showComments ? <div className="developer-profiles-panel rounded-lg border border-slate-200 bg-white p-2">

        {profilesLoading && <p className="mb-2 text-xs text-slate-600">Loading user profiles...</p>}
        {profilesIsError && <p role="alert" className="mb-2 rounded-md bg-red-950/40 p-3 text-xs text-[#fda4af]">
          Failed to load user profiles: {profilesError instanceof Error ? profilesError.message : 'Unknown error'}. Please retry.
        </p>}
        <div className="developer-profiles-table overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[960px] border-collapse text-left text-[11px]">
            <thead className="bg-[#eaf2fa] text-[10px] uppercase tracking-[0.08em] text-[#173c70]"><tr><th className="px-2.5 py-2">User ID</th><th className="px-2.5 py-2">Name</th><th className="px-2.5 py-2">Branch</th><th className="px-2.5 py-2">Role</th><th className="px-2.5 py-2">Active</th><th className="px-2.5 py-2 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{visibleProfiles.map((profile) => {
              return <tr key={profile.id} className="developer-profile-row" role="button" tabIndex={0} aria-label={`Edit user ${profile.login_id || profile.full_name}`} onClick={(event) => { if (!(event.target as HTMLElement).closest("button,input,select,a")) startEdit(profile); }} onKeyDown={(event) => { if ((event.key === "Enter" || event.key === " ") && !(event.target as HTMLElement).closest("button,input,select,a")) { event.preventDefault(); startEdit(profile); } }}>
                <td className="px-2.5 py-1 font-semibold text-slate-800">{profile.login_id || '-'}</td>
                <td className="px-2.5 py-1 font-semibold text-slate-800">{profile.full_name}</td>
                <td className="px-2.5 py-1 text-slate-600">{profile.branch}</td>
                <td className="px-2.5 py-1 text-slate-600">{profile.role}</td>
                <td className="px-2.5 py-1 text-slate-600"><span className={`rounded-full px-2 py-0.5 font-bold ${profile.is_active ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-700'}`}>{profile.is_active ? 'Yes' : 'No'}</span></td>
                <td className="px-2.5 py-1 text-right"><div className="flex justify-end gap-3"><button type="button" title="Change user status" aria-label={`Change status for ${profile.full_name}`} className={`inline-flex h-8 w-8 items-center justify-center rounded-md focus-visible:ring-2 ${profile.is_active ? "!text-rose-600 hover:bg-rose-50 focus-visible:ring-rose-500" : "!text-emerald-700 hover:bg-emerald-50 focus-visible:ring-emerald-500"}`} onClick={(event) => { event.stopPropagation(); requestStatusChange(profile); }}>{profile.is_active ? <UserRoundX aria-hidden="true" className="h-4 w-4" /> : <UserRoundCheck aria-hidden="true" className="h-4 w-4" />}</button></div></td>
              </tr>;
            })}</tbody>
          </table>
          {!profilesLoading && !profilesIsError && matchingProfiles.length === 0 &&
            <p className="p-3 text-xs text-slate-600">No users match the current search or filters.</p>}
        {!profilesLoading && !profilesIsError && matchingProfiles.length > 0 && (
          <div data-page-pagination className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
            <span>
              Showing {(visibleProfilePage - 1) * profileLimit + 1}–{Math.min(visibleProfilePage * profileLimit, matchingProfiles.length)}
              {' '}of {matchingProfiles.length} matching profiles · {profiles.length} total
            </span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={visibleProfilePage <= 1}
                onClick={() => setProfilePage(visibleProfilePage - 1)}
                className="rounded-md border border-slate-200 px-2 py-1 text-[11px] disabled:opacity-40" aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
              {Array.from({ length: totalProfilePages }, (_, i) => i + 1).filter((n) => n === 1 || n === totalProfilePages || Math.abs(n - visibleProfilePage) <= 2).map((n) => <button key={n} type="button" aria-current={n === visibleProfilePage ? "page" : undefined} onClick={() => setProfilePage(n)} className={`rounded-md px-2 py-1 font-semibold ${n === visibleProfilePage ? "bg-blue-700 !text-white" : "bg-white text-slate-700"}`}>{n}</button>)}
              <button type="button" disabled={visibleProfilePage >= totalProfilePages}
                onClick={() => setProfilePage(visibleProfilePage + 1)}
                className="rounded-md border border-slate-200 px-2 py-1 text-[11px] disabled:opacity-40" aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
        )}
        </div>
      </div> : <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2"><div>
        {commentsLoading ? <p className="text-xs text-slate-600">Loading comments...</p> : null}
        <div className="overflow-x-auto rounded-md border border-slate-200"><table className="developer-comments-table w-full min-w-[900px] table-fixed border-collapse text-left text-xs"><colgroup><col style={{ width: "20%" }} /><col style={{ width: "13%" }} /><col style={{ width: "17%" }} /><col style={{ width: "30%" }} /><col style={{ width: "20%" }} /></colgroup><thead className="bg-[#eaf2fa] text-[10px] uppercase tracking-[0.08em] text-[#173c70]"><tr><th className="px-2 py-1.5">Order</th><th className="px-2 py-1.5">Branch</th><th className="px-2 py-1.5">Status</th><th className="px-2 py-1.5">Comment</th><th className="px-2 py-1.5">By</th></tr></thead><tbody className="divide-y divide-slate-100">{comments.map((item) => <tr key={item.id} className="developer-comment-clickable-row" role="link" tabIndex={0} aria-label={`Open order ${item.final_order_no || item.order_no}`} onClick={() => navigate(`/orders/${item.order_id}`)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); navigate(`/orders/${item.order_id}`); } }}><td className="px-2 py-1 font-semibold text-slate-800 break-words">{item.final_order_no || item.order_no}</td><td className="px-2 py-1 text-slate-600 break-words">{item.branch}</td><td className="px-2 py-1"><span className="developer-comment-status" data-status={item.status.toLowerCase().replace(/[^a-z0-9]+/g,"-")}><StatusBadge status={item.status} /></span></td><td className="px-2 py-1 text-slate-600 break-words">{item.comment}</td><td className="px-2 py-1 text-slate-600 break-words">{item.created_by || '-'} • {item.created_at.slice(0, 10)}</td></tr>)}</tbody></table>{comments.length === 0 ? <p className="p-2.5 text-xs text-slate-600">No recent comments.</p> : null}</div>
      </div>
      </div>}

    </PageCard>
  );
}
