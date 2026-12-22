import './DeveloperWorkspacePage.css';
import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import { FormEvent, useMemo, useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, Building2, CheckCircle2, ClipboardList, Code2, FileText, MessageSquare, Package, Plus, RefreshCw, Search, ShieldCheck, Users, UserRoundPlus, Pencil, ChevronLeft, ChevronRight, Clock, Zap, X, UserRoundX, UserRoundCheck } from 'lucide-react';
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
  const [selectedKpi, setSelectedKpi] = useState('');
  const createDialog = useRef<HTMLDialogElement>(null);
  const editDialog = useRef<HTMLDialogElement>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editMessage, setEditMessage] = useState('');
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
  const [profilePageSize, setProfilePageSize] = useState('25');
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
    setEditId(profile.id); setEditName(profile.full_name); setEditBranch(profile.branch); setEditRole(profile.role); setEditLoginId(profile.login_id ?? ''); setEditMessage(''); editDialog.current?.showModal();
  }

  async function saveEdit(profile: (typeof profiles)[number]) {
    if (!editBranch) return setEditMessage('Please select a branch or All Branches.');
    if (savingEdit) return;
    setSavingEdit(true); setEditMessage('Saving profile...');
    try {
      await updateTestProfile(profile.id, { fullName: editName, branch: editBranch, role: editRole, loginId: editLoginId, isActive: profile.is_active });
      editDialog.current?.close(); setEditId(''); setMessage('Profile updated.'); await refetch();
    } catch (error) { setEditMessage(error instanceof Error ? error.message : 'Profile update failed.'); } finally { setSavingEdit(false); }
  }

  async function toggleActive(profile: (typeof profiles)[number]) {
    setMessage(profile.is_active ? 'Deactivating profile...' : 'Activating profile...');
    try { await setTestProfileActive(profile.id, !profile.is_active); setMessage(profile.is_active ? 'Profile deactivated.' : 'Profile activated.'); await refetch(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Profile status update failed.'); }
  }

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
  const fullscreenProfileLimit = useFullscreenPageSize(Number(profilePageSize) || 25);
  const profileLimit = profilePageSize === 'all' ? Math.max(1, matchingProfiles.length) : fullscreenProfileLimit;
  const totalProfilePages = Math.max(1, Math.ceil(matchingProfiles.length / profileLimit));
  const visibleProfilePage = Math.min(profilePage, totalProfilePages);
  const visibleProfiles = matchingProfiles.slice(
    (visibleProfilePage - 1) * profileLimit,
    visibleProfilePage * profileLimit,
  );
  function resetProfilePage() { setProfilePage(1); }

  const branchOptions = branches.map((item) => <option key={item.id} value={item.branch_name}>{item.display_name ?? item.branch_name}</option>);

  const checks = [
    { label: 'Orders', value: orders.length, Icon: Package, color: '#1d4ed8', bg: '#eff6ff' },
    { label: 'Active branches', value: branches.length, Icon: Zap, color: '#7c3aed', bg: '#f5f3ff' },
    { label: 'Loaded parts', value: parts.length, Icon: ClipboardList, color: '#7c3aed', bg: '#f5f3ff' },
    { label: 'Approvers', value: approvers.length, Icon: ShieldCheck, color: '#b45309', bg: '#fffbeb' },
    { label: 'User profiles', value: profilesIsError ? 'Error' : profiles.length, Icon: Users, color: '#0f766e', bg: '#f0fdfa' },
    { label: 'Comments', value: comments.length, Icon: MessageSquare, color: '#2563eb', bg: '#eff6ff' },
    { label: 'Pending orders', value: orders.filter((order) => order.status.includes('pending')).length, Icon: Clock, color: '#2563eb', bg: '#eff6ff' },
    { label: 'Processed orders', value: orders.filter((order) => order.status === 'processed').length, Icon: CheckCircle2, color: '#15803d', bg: '#f0fdf4' },
  ];

  return (
    <PageCard description="" eyebrow="" title="Developer Workspace" headerAction={<button type="button" onClick={() => { setCreateMessage(""); createDialog.current?.showModal(); }} className="developer-create-user-button inline-flex items-center gap-2 rounded-lg bg-[#0866c6] px-3 py-2 text-xs font-semibold !text-white"><UserRoundPlus className="h-4 w-4 !text-white" /> Create Portal User</button>}>
      <div className="developer-kpis grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">{checks.map(({ label, value, Icon, color, bg }) => <button type="button" key={label} title={`View ${label.toLowerCase()}`} aria-label={`View ${label.toLowerCase()}: ${value}`} onClick={() => {
        if (label === 'Orders' || label === 'Pending orders' || label === 'Processed orders') { navigate('/orders/track'); return; }
        if (label === 'Loaded parts') { navigate('/inventory/upload'); return; }
        if (label === 'Approvers') { navigate('/approvals/pending'); return; }
        if (label === 'User profiles') { setShowComments(false); document.getElementById('developer-profiles-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        if (label === 'Comments') { setShowComments(true); document.getElementById('developer-profiles-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        setSelectedKpi((current) => current === label ? '' : label);
      }} className="developer-kpi-card relative flex min-w-0 items-center justify-between gap-2 overflow-hidden rounded-xl border border-slate-200 px-3 py-2 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-400"><span className="developer-kpi-icon shrink-0 rounded-full p-2" style={{ color, background: bg, "--pc-kpi-icon-bg": bg } as import("react").CSSProperties}><Icon className="h-4 w-4" /></span><p className="min-w-0 flex-1 text-xs font-medium text-[#102b4c]">{label}</p><p className="developer-kpi-count shrink-0 text-right text-2xl font-medium tabular-nums text-[#102b4c]">{value}</p></button>)}</div>
      {selectedKpi === 'Active branches' ? <div role="region" aria-label="Active branches" className="developer-kpi-details mt-2 rounded-lg border p-3 text-xs"><div className="mb-2 flex items-center justify-between"><strong>Active branches ({branches.length})</strong><button type="button" onClick={() => setSelectedKpi('')} aria-label="Close active branches"><X className="h-4 w-4" /></button></div><div className="flex flex-wrap gap-2">{branches.map((item) => <span key={item.id} className="rounded-md border border-yellow-700/40 px-2 py-1">{item.display_name ?? item.branch_name}</span>)}</div></div> : null}
      <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"><p className="mb-2 text-xs font-bold text-slate-800">Quick navigation</p><div className="grid gap-2 text-xs sm:grid-cols-3 xl:grid-cols-7"><Link className="font-semibold text-blue-700 hover:underline" to="/orders/new">New Order</Link><Link className="font-semibold text-blue-700 hover:underline" to="/orders/track">Track Orders</Link><Link className="font-semibold text-blue-700 hover:underline" to="/approvals/pending">Approvals</Link><Link className="font-semibold text-blue-700 hover:underline" to="/admin/approved">Admin</Link><Link className="font-semibold text-blue-700 hover:underline" to="/inventory/upload">Inventory</Link><Link className="font-semibold text-blue-700 hover:underline" to="/docket-scanner">Docket</Link><Link className="font-semibold text-blue-700 hover:underline" to="/ta-da">TA/DA Bills</Link></div></div>
      <dialog ref={createDialog} onCancel={(event) => { event.preventDefault(); closeCreate(); }} className="developer-create-dialog m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl border border-slate-200 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-950/50"><div className="developer-dialog-header flex items-center justify-between rounded-t-xl px-4 py-3 !text-white"><h2 className="flex items-center gap-2 text-sm font-bold !text-white"><UserRoundPlus className="h-5 w-5" /> Create Portal User</h2><button type="button" disabled={creating} onClick={closeCreate} aria-label="Close" className="!text-white"><X className="h-5 w-5" /></button></div><form onSubmit={addUser} className="grid gap-3 p-4 sm:grid-cols-2">
          <input className={inputClass} placeholder="User ID e.g. DAMOH01" value={loginId} onChange={(event) => setLoginId(event.target.value.toUpperCase())} />
          <input className={inputClass} placeholder="Email optional if User ID used" value={email} onChange={(event) => setEmail(event.target.value)} />
          <input type="password" className={inputClass} placeholder="Password" value={password} onChange={(event) => setPassword(event.target.value)} />
          <input className={inputClass} placeholder="Full name" value={fullName} onChange={(event) => setFullName(event.target.value)} />
          <select className={inputClass} value={branch} onChange={(event) => setBranch(event.target.value)}><option value="">Select Branch</option>{role === "director" ? <option value="ALL_BRANCHES">All Branches</option> : null}{branchOptions}</select>
          <select className={inputClass} value={role} onChange={(event) => setRole(event.target.value)}>{roles.map((item) => <option key={item} value={item}>{item}</option>)}</select>
          {createMessage && <p role="status" className="text-xs text-slate-700 sm:col-span-2">{createMessage}</p>}<div className="flex justify-end gap-2 sm:col-span-2"><button type="button" disabled={creating} onClick={closeCreate} className="rounded-md border border-slate-300 px-3 py-2 text-xs">Cancel</button><button type="submit" disabled={creating} className="developer-dialog-submit inline-flex items-center gap-1 rounded-md px-3 py-2 text-xs font-semibold"><Plus className="h-4 w-4" />{creating ? "Creating..." : "Create User"}</button></div></form></dialog>
      <dialog ref={editDialog} onCancel={(event) => { if (savingEdit) event.preventDefault(); else { editDialog.current?.close(); setEditId(''); setEditMessage(''); } }} className="developer-create-dialog developer-edit-dialog m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl p-0 backdrop:bg-slate-950/60">
        <div className="developer-dialog-header flex items-center justify-between rounded-t-xl px-4 py-3"><h2 className="flex items-center gap-2 text-sm font-bold"><Pencil className="h-4 w-4" /> Edit Portal User</h2><button type="button" disabled={savingEdit} aria-label="Close edit popup" onClick={() => { editDialog.current?.close(); setEditId(''); setEditMessage(''); }}><X className="h-5 w-5" /></button></div>
        <form onSubmit={(event) => { event.preventDefault(); const selected = profiles.find((profile) => profile.id === editId); if (selected) void saveEdit(selected); }} className="grid gap-3 p-4 sm:grid-cols-2">
          <label className="text-xs">User ID<input className={inputClass} value={editLoginId} onChange={(event) => setEditLoginId(event.target.value.toUpperCase())} /></label>
          <label className="text-xs">Full Name<input className={inputClass} value={editName} onChange={(event) => setEditName(event.target.value)} /></label>
          <label className="text-xs">Branch<select className={inputClass} value={editBranch} onChange={(event) => setEditBranch(event.target.value)}><option value="">Select Branch</option>{editRole === 'director' ? <option value="ALL_BRANCHES">All Branches</option> : null}{branchOptions}</select></label>
          <label className="text-xs">Role<select className={inputClass} value={editRole} onChange={(event) => setEditRole(event.target.value)}>{roles.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
          {editMessage ? <p role="status" className="sm:col-span-2 text-xs">{editMessage}</p> : null}
          <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" disabled={savingEdit} className="rounded-md border border-slate-500 px-3 py-2 text-xs" onClick={() => { editDialog.current?.close(); setEditId(''); setEditMessage(''); }}>Cancel</button><button type="submit" disabled={savingEdit} className="developer-dialog-submit rounded-md px-3 py-2 text-xs font-semibold">{savingEdit ? 'Saving...' : 'Save Changes'}</button></div>
        </form>
      </dialog>
      {message ? <p role="status" className="mb-2 text-xs text-slate-700">{message}</p> : null}
      <div id="developer-profiles-section" role="group" aria-label="Developer workspace view" className="mt-2 flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
        <button type="button" aria-pressed={!showComments} style={{ color: !showComments ? "#ffffff" : "#334155" }} onClick={() => setShowComments(false)} className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold ${!showComments ? "bg-[#123a68] !text-white" : "!text-slate-700 hover:bg-slate-100"}`}><Users className="h-4 w-4" style={{ color: !showComments ? "#ffffff" : "#334155" }} /> <span style={{ color: !showComments ? "#ffffff" : "#334155" }}>All User Profiles</span></button>
        <button type="button" aria-pressed={showComments} style={{ color: showComments ? "#ffffff" : "#334155" }} onClick={() => setShowComments(true)} className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold ${showComments ? "bg-[#123a68] !text-white" : "!text-slate-700 hover:bg-slate-100"}`}><MessageSquare className="h-4 w-4" style={{ color: showComments ? "#ffffff" : "#334155" }} /> <span style={{ color: showComments ? "#ffffff" : "#334155" }}>Comments Inbox <span className="tabular-nums" style={{ color: "inherit" }}>({comments.length})</span></span></button>
      </div>
      {!showComments ? <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
        <div className="pc-contrast-dark -mx-2 -mt-2 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-t-lg bg-gradient-to-r from-[#08234a] to-[#124780] px-3 py-2.5">
          <h2 className="flex items-center gap-2 text-xs font-bold !text-white"><Users className="h-5 w-5 !text-white" /> Users ({profilesIsError ? "Error" : profiles.length} Users)</h2><div className="flex items-center gap-2"><input aria-label="Search users from header" className="developer-header-search rounded-md bg-white px-3 py-1.5 text-[11px] !text-slate-800" placeholder="Search ID, name, branch or role..." value={profileSearch} onChange={(event) => { setProfileSearch(event.target.value); resetProfilePage(); }} /><button type="button" aria-label="Refresh users" title="Refresh users" className="developer-refresh p-1 !text-white" onClick={() => void refetch()}><RefreshCw className="h-5 w-5 !text-white" /></button></div>
        </div>
        <div className="mb-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(180px,2fr)_repeat(3,minmax(110px,1fr))_100px]">
          <input aria-label="Search all user profiles" className={inputClass} placeholder="Search ID, name, branch or role"
            value={profileSearch} onChange={(event) => { setProfileSearch(event.target.value); resetProfilePage(); }} />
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
          <select aria-label="Users per page" className={inputClass} value={profilePageSize}
            onChange={(event) => { setProfilePageSize(event.target.value); resetProfilePage(); }}>
            <option value="25">25 / page</option>
            <option value="50">50 / page</option>
            <option value="all">Show all</option>
          </select>
        </div>
        {profilesLoading && <p className="mb-2 text-xs text-slate-600">Loading user profiles...</p>}
        {profilesIsError && <p role="alert" className="mb-2 rounded-md bg-red-950/40 p-3 text-xs text-[#fda4af]">
          Failed to load user profiles: {profilesError instanceof Error ? profilesError.message : 'Unknown error'}. Please retry.
        </p>}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[960px] border-collapse text-left text-[11px]">
            <thead className="bg-[#eaf2fa] text-[10px] uppercase tracking-[0.08em] text-[#173c70]"><tr><th className="px-2.5 py-2">User ID</th><th className="px-2.5 py-2">Name</th><th className="px-2.5 py-2">Branch</th><th className="px-2.5 py-2">Role</th><th className="px-2.5 py-2">Active</th><th className="px-2.5 py-1 text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{visibleProfiles.map((profile) => {
              return <tr key={profile.id}>
                <td className="px-2.5 py-1 font-semibold text-slate-800">{profile.login_id || '-'}</td>
                <td className="px-2.5 py-1 font-semibold text-slate-800">{profile.full_name}</td>
                <td className="px-2.5 py-1 text-slate-600">{profile.branch}</td>
                <td className="px-2.5 py-1 text-slate-600">{profile.role}</td>
                <td className="px-2.5 py-1 text-slate-600"><span className={`rounded-full px-2 py-0.5 font-medium ${profile.is_active ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-700'}`}>{profile.is_active ? 'Yes' : 'No'}</span></td>
                <td className="px-2.5 py-1 text-right"><div className="flex justify-end gap-3"><button type="button" title="Edit" aria-label="Edit" className="inline-flex h-8 w-8 items-center justify-center rounded-md !text-blue-700 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500" onClick={() => startEdit(profile)}><Pencil aria-hidden="true" className="h-4 w-4" /></button><button type="button" title={profile.is_active ? "Deactivate" : "Activate"} aria-label={profile.is_active ? "Deactivate" : "Activate"} className={`inline-flex h-8 w-8 items-center justify-center rounded-md focus-visible:ring-2 ${profile.is_active ? "!text-rose-600 hover:bg-rose-50 focus-visible:ring-rose-500" : "!text-emerald-700 hover:bg-emerald-50 focus-visible:ring-emerald-500"}`} onClick={() => void toggleActive(profile)}>{profile.is_active ? <UserRoundX aria-hidden="true" className="h-4 w-4" /> : <UserRoundCheck aria-hidden="true" className="h-4 w-4" />}</button></div></td>
              </tr>;
            })}</tbody>
          </table>
          {!profilesLoading && !profilesIsError && matchingProfiles.length === 0 &&
            <p className="p-3 text-xs text-slate-600">No users match the current search or filters.</p>}
        </div>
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
      </div> : <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2"><div className="pc-contrast-dark -mx-2 -mt-2 mb-2 rounded-t-lg bg-[#123a68] px-3 py-2.5 text-xs font-bold !text-white">Comments Inbox ({comments.length})</div><div>
        {commentsLoading ? <p className="text-xs text-slate-600">Loading comments...</p> : null}
        <div className="overflow-x-auto rounded-md border border-slate-200"><table className="w-full min-w-[900px] border-collapse text-left text-xs"><thead className="bg-[#eaf2fa] text-[10px] uppercase tracking-[0.12em] text-[#173c70]"><tr><th className="px-2.5 py-2">Order</th><th className="px-2.5 py-2">Branch</th><th className="px-2.5 py-2">Status</th><th className="px-2.5 py-2">Comment</th><th className="px-2.5 py-2">By</th><th className="px-2.5 py-1 text-right">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{comments.map((item) => <tr key={item.id}><td className="px-2.5 py-1 font-semibold text-slate-800">{item.final_order_no || item.order_no}</td><td className="px-2.5 py-1 text-slate-600">{item.branch}</td><td className="px-2.5 py-2"><StatusBadge status={item.status} /></td><td className="px-2.5 py-1 text-slate-600">{item.comment}</td><td className="px-2.5 py-1 text-slate-600">{item.created_by || '-'} • {item.created_at.slice(0, 10)}</td><td className="px-2.5 py-1 text-right"><Link className="font-semibold text-blue-700 hover:underline" to={`/orders/${item.order_id}`}>Open</Link></td></tr>)}</tbody></table>{comments.length === 0 ? <p className="p-2.5 text-xs text-slate-600">No recent comments.</p> : null}</div>
      </div>
      </div>}

    </PageCard>
  );
}
