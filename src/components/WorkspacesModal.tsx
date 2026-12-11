import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Download,
  Lock,
  LogOut,
  Megaphone,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCog,
  Video,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { AD_PLACEMENT_LABELS, ALL_INTERESTS, INTENTION_LABELS } from '../lib/constants';
import type { AdCampaign, RelationshipIntention, UserAccount } from '../types/vibes';
import { PostVideoModal } from './PostVideoModal';
import { PWAInstallButton } from './PWAInstallButton';

interface WorkspacesModalProps {
  open: boolean;
  onClose: () => void;
  currentUser: UserAccount;
  onUserUpdated: (user: UserAccount) => void;
  onSwitchAccount: () => void;
  onLoggedOut: () => void;
  onOpenMyProfile?: () => void;
}

export function WorkspacesModal({
  open,
  onClose,
  currentUser,
  onUserUpdated,
  onSwitchAccount,
  onLoggedOut,
  onOpenMyProfile,
}: WorkspacesModalProps) {
  const [section, setSection] = useState<'profile' | 'advertiser' | 'admin'>(
    currentUser.role === 'admin'
      ? 'admin'
      : currentUser.role === 'advertiser'
        ? 'advertiser'
        : 'profile'
  );
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [postVideoOpen, setPostVideoOpen] = useState(false);

  // Profile & POPIA state
  const [bio, setBio] = useState(currentUser.bio);
  const [discoverable, setDiscoverable] = useState(currentUser.preferences.discoverable);
  const [incognitoMode, setIncognitoMode] = useState(currentUser.preferences.incognitoMode);
  const [visibleIntentions, setVisibleIntentions] = useState<RelationshipIntention[]>(
    currentUser.visibleIntentions
  );

  // Advertiser state
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [adHeadline, setAdHeadline] = useState('');
  const [adBody, setAdBody] = useState('');
  const [adCta, setAdCta] = useState('Claim Student Offer');
  const [adPlacement, setAdPlacement] = useState<AdCampaign['placement']>('social_feed');
  const [adInterests, setAdInterests] = useState<string[]>(['Music', 'Food']);

  // Admin state
  const [adminData, setAdminData] = useState<Awaited<ReturnType<typeof api.getAdminOverview>> | null>(null);
  const [newUniName, setNewUniName] = useState('');
  const [newUniShort, setNewUniShort] = useState('');
  const [newUniDomain, setNewUniDomain] = useState('');
  const [newUniCountry, setNewUniCountry] = useState('South Africa');
  const [uniSearch, setUniSearch] = useState('');
  const [addDomainFlags, setAddDomainFlags] = useState<Record<string, boolean>>({});
  const [rejectionNotes, setRejectionNotes] = useState<Record<string, string>>({});

  const loadAdvertiser = useCallback(async () => {
    try {
      const res = await api.getAdsDashboard();
      setCampaigns(res.campaigns);
    } catch {
      // ignore if user has no campaigns
    }
  }, []);

  const loadAdmin = useCallback(async () => {
    if (currentUser.role !== 'admin') return;
    try {
      const res = await api.getAdminOverview();
      setAdminData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    }
  }, [currentUser.role]);

  useEffect(() => {
    if (!open) return;
    setBio(currentUser.bio);
    setDiscoverable(currentUser.preferences.discoverable);
    setIncognitoMode(currentUser.preferences.incognitoMode);
    setVisibleIntentions(currentUser.visibleIntentions);
    if (section === 'advertiser') loadAdvertiser();
    if (section === 'admin') loadAdmin();
  }, [open, section, currentUser, loadAdvertiser, loadAdmin]);

  if (!open) return null;

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await api.updateMe({
        bio,
        visibleIntentions,
        preferences: {
          ...currentUser.preferences,
          discoverable,
          incognitoMode,
          visibleIntentions,
        },
      });
      onUserUpdated(res.user);
      setNotice('Profile & POPIA visibility settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    }
  }

  async function handleExportPopia() {
    try {
      const data = await api.exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `vibes-popia-export-${currentUser.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('POPIA data export downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    }
  }

  async function handleDeleteAccount() {
    try {
      await api.deleteMyAccount();
      onLoggedOut();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account deletion failed.');
    }
  }

  async function handleCreateCampaign(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await api.createCampaign({
        businessName: currentUser.displayName,
        headline: adHeadline,
        bodyCopy: adBody,
        ctaLabel: adCta,
        placement: adPlacement,
        targetUniversityIds: ['uct', 'stellenbosch', 'wits'],
        targetInterests: adInterests,
      });
      setAdHeadline('');
      setAdBody('');
      setNotice('7-day Proof-to-Commit trial campaign submitted for admin review.');
      await loadAdvertiser();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create campaign.');
    }
  }

  async function handleUpgradeCampaign(campaignId: string) {
    try {
      await api.upgradeCampaign(campaignId);
      setNotice('Upgraded to 4-Month Campus Partnership (upfront fixed contract, zero CPC/CPM fees).');
      await loadAdvertiser();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upgrade failed.');
    }
  }

  async function handleAddUniversity(e: React.FormEvent) {
    e.preventDefault();
    if (!newUniName || !newUniDomain) return;
    try {
      await api.addUniversity({
        name: newUniName,
        shortName: newUniShort || newUniName,
        domain: newUniDomain,
        country: newUniCountry,
        campuses: ['Main Campus'],
      });
      setNewUniName('');
      setNewUniShort('');
      setNewUniDomain('');
      setNotice('University domain added to verification registry.');
      await loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add university domain.');
    }
  }

  async function handleReviewVerification(
    reqId: string,
    decision: 'approve' | 'reject',
    hasRequestedDomain: boolean
  ) {
    setError('');
    setNotice('');
    try {
      const addDomainToAllowlist =
        decision === 'approve' && hasRequestedDomain ? (addDomainFlags[reqId] ?? true) : false;
      await api.reviewVerification(reqId, {
        decision,
        addDomainToAllowlist,
        rejectionReason: decision === 'reject' ? rejectionNotes[reqId] : undefined,
      });
      setNotice(
        decision === 'approve'
          ? 'Student card approved — account activated for Vibes!'
          : 'Verification request rejected and logged.'
      );
      await loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit verification decision.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-5xl bg-[#121216] border border-white/10 rounded-3xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl text-white">{currentUser.displayName}</h2>
            <p className="text-xs text-zinc-400">
              {currentUser.universityName} · Role: <span className="text-zinc-200">{currentUser.role}</span> ·
              Participation <span className="font-mono-num text-[#D99B52]">{currentUser.participationScore} pts</span>
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => {
                onClose();
                onSwitchAccount();
              }}
              className="px-3.5 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-zinc-200 hover:border-white/25"
            >
              Switch Role / Persona
            </button>
            <button
              type="button"
              onClick={async () => {
                await api.logout().catch(() => {});
                onLoggedOut();
                onClose();
              }}
              className="px-3 py-2 rounded-xl border border-white/10 text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close account hub"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Workspace Switcher */}
        <div className="px-6 pt-4">
          <div className="flex items-center gap-1 p-1 bg-[#1A1A20] rounded-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => setSection('profile')}
              className={`px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                section === 'profile' ? 'bg-[#E85D75] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <UserCog className="w-4 h-4" />
              <span>Profile & POPIA Privacy</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('advertiser')}
              className={`px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                section === 'advertiser' ? 'bg-[#E85D75] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Megaphone className="w-4 h-4" />
              <span>Advertiser Portal (Proof-to-Commit)</span>
            </button>
            {currentUser.role === 'admin' && (
              <button
                type="button"
                onClick={() => setSection('admin')}
                className={`px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap ${
                  section === 'admin' ? 'bg-[#E85D75] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Admin & Moderation Console</span>
              </button>
            )}
          </div>
        </div>

        <div className="p-6 max-h-[72vh] overflow-y-auto space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">{error}</div>
          )}
          {notice && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
              {notice}
            </div>
          )}

          {/* PROFILE & POPIA PRIVACY */}
          {section === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">Public Biography</label>
                    <textarea
                      rows={4}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white"
                    />
                  </div>
                  <div className="space-y-2.5">
                    <label className="flex items-center justify-between p-3 rounded-xl bg-[#1A1A20] border border-white/10 cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-white">Discoverable in Dating Pool</div>
                        <div className="text-[11px] text-zinc-400">Opt in to appear in Discover & AI suggestions</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={discoverable}
                        onChange={(e) => setDiscoverable(e.target.checked)}
                        className="accent-[#E85D75] w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between p-3 rounded-xl bg-[#1A1A20] border border-white/10 cursor-pointer">
                      <div>
                        <div className="text-xs font-semibold text-white">Incognito Mode</div>
                        <div className="text-[11px] text-zinc-400">Hide profile from discovery while keeping active chats</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={incognitoMode}
                        onChange={(e) => setIncognitoMode(e.target.checked)}
                        className="accent-[#E85D75] w-4 h-4"
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-2">
                      Visible Intentions on Profile
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(Object.keys(INTENTION_LABELS) as RelationshipIntention[]).map((k) => {
                        const active = visibleIntentions.includes(k);
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() =>
                              setVisibleIntentions((prev) =>
                                prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]
                              )
                            }
                            className={`px-3 py-2 rounded-xl text-xs text-left border ${
                              active
                                ? 'bg-[#E85D75]/15 border-[#E85D75] text-white'
                                : 'bg-[#1A1A20] border-white/10 text-zinc-400'
                            }`}
                          >
                            {INTENTION_LABELS[k]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#1A1A20] border border-white/10 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Lock className="w-4 h-4 text-emerald-400" />
                      <span>POPIA Privacy & Data Controls</span>
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Your email, date of birth, and private messages are never shown to other members or used for
                      advertising targeting. Only approximate distance in km is shared.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleExportPopia}
                        className="px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-zinc-200 inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export My Data</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteAccount}
                        className="px-3 py-2 rounded-lg border border-red-500/40 text-xs text-red-300 inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Account</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPostVideoOpen(true)}
                    className="px-4 py-2.5 rounded-xl bg-white text-[#09090B] hover:bg-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Video className="w-4 h-4" />
                    <span>Post a Video</span>
                  </button>
                  {onOpenMyProfile && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenMyProfile();
                      }}
                      className="px-4 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-zinc-200 hover:border-white/25"
                    >
                      View My Video Profile
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#E85D75] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Save Privacy & Profile</span>
                </button>
              </div>
            </form>
          )}

          {/* ADVERTISER PORTAL: PROOF-TO-COMMIT */}
          {section === 'advertiser' && (
            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-[#1A1A20] border border-[#D99B52]/30 text-xs text-zinc-300 leading-relaxed">
                <strong className="text-[#D99B52]">Proof-to-Commit Advertising Model:</strong> New brands start with a
                free 7-day trial, inspect real impressions, reach, CTR, enquiries, and conversions, then lock in an
                upfront 4-month partnership with zero CPC/CPM surprises—subject to placement inventory, frequency caps,
                and fair-use policies. Private chats and sensitive intentions are never used for targeting.
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form
                  onSubmit={handleCreateCampaign}
                  className="lg:col-span-5 p-5 rounded-2xl bg-[#1A1A20] border border-white/10 space-y-3"
                >
                  <h3 className="font-display text-lg text-white">Launch 7-Day Free Trial Campaign</h3>
                  <input
                    type="text"
                    required
                    value={adHeadline}
                    onChange={(e) => setAdHeadline(e.target.value)}
                    placeholder="Campaign headline (e.g. 20% Off Student Date Nights)"
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/10 text-xs text-white"
                  />
                  <textarea
                    rows={3}
                    required
                    value={adBody}
                    onChange={(e) => setAdBody(e.target.value)}
                    placeholder="Offer details & student verification instructions..."
                    className="w-full px-3 py-2 rounded-xl bg-[#121216] border border-white/10 text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={adCta}
                      onChange={(e) => setAdCta(e.target.value)}
                      placeholder="CTA label"
                      className="px-3 py-2 rounded-xl bg-[#121216] border border-white/10 text-xs text-white"
                    />
                    <select
                      value={adPlacement}
                      onChange={(e) => setAdPlacement(e.target.value as AdCampaign['placement'])}
                      className="px-3 py-2 rounded-xl bg-[#121216] border border-white/10 text-xs text-white"
                    >
                      {(Object.keys(AD_PLACEMENT_LABELS) as AdCampaign['placement'][]).map((p) => (
                        <option key={p} value={p}>
                          {AD_PLACEMENT_LABELS[p]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_INTERESTS.slice(0, 6).map((i) => {
                      const active = adInterests.includes(i);
                      return (
                        <button
                          key={i}
                          type="button"
                          onClick={() =>
                            setAdInterests((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]))
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] border ${
                            active ? 'bg-white text-[#09090B] border-white' : 'bg-[#121216] border-white/10 text-zinc-400'
                          }`}
                        >
                          {i}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-[#D99B52] text-[#09090B] text-xs font-semibold"
                  >
                    Submit 7-Day Trial Campaign
                  </button>
                </form>

                <div className="lg:col-span-7 space-y-3">
                  <h3 className="font-display text-lg text-white">Active Campaigns & Performance Reports</h3>
                  {campaigns.map((camp) => {
                    const ctr = camp.impressions > 0 ? ((camp.clicks / camp.impressions) * 100).toFixed(2) : '0.00';
                    return (
                      <div key={camp.id} className="p-4 rounded-2xl bg-[#1A1A20] border border-white/10 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-white">{camp.headline}</div>
                            <div className="text-xs text-zinc-400">
                              {AD_PLACEMENT_LABELS[camp.placement]} · Status:{' '}
                              <span className="text-[#D99B52]">{camp.status}</span>
                            </div>
                          </div>
                          {camp.planType === 'seven_day_trial' && camp.status !== 'pending_approval' && (
                            <button
                              type="button"
                              onClick={() => handleUpgradeCampaign(camp.id)}
                              className="px-3 py-1.5 rounded-lg bg-[#E85D75] text-white text-xs font-semibold"
                            >
                              Commit to 4-Month Contract (R14,500)
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center border-t border-white/10 pt-3">
                          <div>
                            <div className="font-mono-num text-sm font-semibold text-white">
                              {camp.impressions.toLocaleString()}
                            </div>
                            <div className="text-[10px] text-zinc-400">Impressions</div>
                          </div>
                          <div>
                            <div className="font-mono-num text-sm font-semibold text-white">
                              {camp.uniqueReach.toLocaleString()}
                            </div>
                            <div className="text-[10px] text-zinc-400">Reach</div>
                          </div>
                          <div>
                            <div className="font-mono-num text-sm font-semibold text-white">{camp.clicks}</div>
                            <div className="text-[10px] text-zinc-400">Clicks</div>
                          </div>
                          <div>
                            <div className="font-mono-num text-sm font-semibold text-[#D99B52]">{ctr}%</div>
                            <div className="text-[10px] text-zinc-400">CTR</div>
                          </div>
                          <div>
                            <div className="font-mono-num text-sm font-semibold text-white">{camp.verifiedEnquiries}</div>
                            <div className="text-[10px] text-zinc-400">Enquiries</div>
                          </div>
                          <div>
                            <div className="font-mono-num text-sm font-semibold text-emerald-400">
                              {camp.attributablePurchases}
                            </div>
                            <div className="text-[10px] text-zinc-400">Bookings</div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ADMIN & MODERATION CONSOLE */}
          {section === 'admin' && currentUser.role === 'admin' && adminData && (
            <div className="space-y-6">
              {/* Top KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-4 rounded-2xl bg-[#1A1A20] border border-white/10">
                  <div className="font-mono-num text-2xl font-semibold text-white">
                    {adminData.metrics.totalStudents}
                  </div>
                  <div className="text-xs text-zinc-400">Active Students</div>
                </div>
                <div className="p-4 rounded-2xl bg-[#1A1A20] border border-[#D99B52]/30">
                  <div className="font-mono-num text-2xl font-semibold text-[#D99B52]">
                    {adminData.metrics.pendingVerifications}
                  </div>
                  <div className="text-xs text-zinc-400">Pending Student Cards</div>
                </div>
                <div className="p-4 rounded-2xl bg-[#1A1A20] border border-white/10">
                  <div className="font-mono-num text-2xl font-semibold text-white">
                    {adminData.metrics.activeMatches}
                  </div>
                  <div className="text-xs text-zinc-400">Active Matches</div>
                </div>
                <div className="p-4 rounded-2xl bg-[#1A1A20] border border-white/10">
                  <div className="font-mono-num text-2xl font-semibold text-[#E85D75]">
                    {adminData.metrics.openReports}
                  </div>
                  <div className="text-xs text-zinc-400">Open Safety Reports</div>
                </div>
                <div className="p-4 rounded-2xl bg-[#1A1A20] border border-white/10 col-span-2 sm:col-span-1">
                  <div className="font-mono-num text-2xl font-semibold text-emerald-400">
                    R{adminData.metrics.platformCommissionZar.toLocaleString()}
                  </div>
                  <div className="text-xs text-zinc-400">30% Commission</div>
                </div>
              </div>

              {/* Manual Admin Student-Card Verification Queue ($0 Fallback) */}
              <div className="p-5 rounded-2xl bg-[#1A1A20] border border-white/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg text-white">Student-Card Verification Queue</h3>
                    <p className="text-xs text-zinc-400">
                      Free manual fallback when a student&apos;s campus email domain isn&apos;t in the allowlist yet
                    </p>
                  </div>
                  <span className="text-xs text-[#D99B52] font-mono-num">
                    {adminData.verificationRequests.filter((v) => v.status === 'pending').length} pending review
                  </span>
                </div>

                {adminData.verificationRequests.length === 0 ? (
                  <div className="text-xs text-zinc-500 py-3">No student card submissions yet.</div>
                ) : (
                  <div className="space-y-3">
                    {adminData.verificationRequests.map((ver) => {
                      const addDomain = addDomainFlags[ver.id] ?? true;
                      return (
                        <div
                          key={ver.id}
                          className="p-4 rounded-xl bg-[#121216] border border-white/10 flex flex-col md:flex-row gap-4"
                        >
                          <img
                            src={ver.studentCardImageDataUrl}
                            alt={`${ver.displayName} student verification document`}
                            className="w-full md:w-44 h-32 object-cover rounded-xl border border-white/15 shrink-0 bg-black"
                          />
                          <div className="flex-1 space-y-2 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-semibold text-white text-sm">
                                {ver.displayName} · {ver.age} yrs (18+ checked)
                              </div>
                              <span
                                className={`px-2.5 py-0.5 rounded-lg font-medium ${
                                  ver.status === 'pending'
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : ver.status === 'approved'
                                      ? 'bg-emerald-500/15 text-emerald-300'
                                      : 'bg-red-500/15 text-red-300'
                                }`}
                              >
                                {ver.status}
                              </span>
                            </div>
                            <div className="text-zinc-300">
                              <strong>{ver.institutionName}</strong> ({ver.country}) · Campus: {ver.campus}
                            </div>
                            <div className="text-zinc-400">
                              Email OTP verified: <span className="text-zinc-200">{ver.email}</span> · Document:{' '}
                              <span className="text-zinc-200">
                                {ver.documentType === 'proof_of_registration'
                                  ? 'Proof of Registration'
                                  : 'Student ID Card'}
                              </span>
                            </div>
                            {ver.requestedDomain && (
                              <div className="text-zinc-400">
                                Requested school domain:{' '}
                                <span className="font-mono-num text-[#D99B52]">@{ver.requestedDomain}</span>
                              </div>
                            )}

                            {ver.status === 'pending' ? (
                              <div className="pt-2 space-y-2.5 border-t border-white/5">
                                {ver.requestedDomain && (
                                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={addDomain}
                                      onChange={(e) =>
                                        setAddDomainFlags((prev) => ({ ...prev, [ver.id]: e.target.checked }))
                                      }
                                      className="accent-[#E85D75]"
                                    />
                                    <span>
                                      Also add <strong className="text-white">@{ver.requestedDomain}</strong> to the
                                      instant free Global Allowlist on approval
                                    </span>
                                  </label>
                                )}
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleReviewVerification(ver.id, 'approve', Boolean(ver.requestedDomain))
                                    }
                                    className="px-3.5 py-1.5 rounded-lg bg-emerald-500 text-[#09090B] font-semibold hover:bg-emerald-400 transition-colors"
                                  >
                                    Approve Student
                                  </button>
                                  <input
                                    type="text"
                                    value={rejectionNotes[ver.id] ?? ''}
                                    onChange={(e) =>
                                      setRejectionNotes((prev) => ({ ...prev, [ver.id]: e.target.value }))
                                    }
                                    placeholder="Optional rejection reason..."
                                    className="flex-1 min-w-[160px] px-3 py-1.5 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-white"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleReviewVerification(ver.id, 'reject', false)}
                                    className="px-3.5 py-1.5 rounded-lg bg-red-500/20 border border-red-500/30 text-red-200 font-semibold hover:bg-red-500/30 transition-colors"
                                  >
                                    Reject
                                  </button>
                                </div>
                              </div>
                            ) : (
                              ver.rejectionReason && (
                                <div className="text-red-300">Reason: {ver.rejectionReason}</div>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* University Domain Registry */}
              <div className="p-5 rounded-2xl bg-[#1A1A20] border border-white/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg text-white">Global University Domain Allowlist</h3>
                    <span className="text-xs text-zinc-400">
                      {adminData.universities.filter((u) => u.active).length} active domains · Alumni domains
                      auto-blocked
                    </span>
                  </div>
                  <input
                    type="text"
                    value={uniSearch}
                    onChange={(e) => setUniSearch(e.target.value)}
                    placeholder="Filter domains or countries..."
                    className="px-3 py-1.5 rounded-xl bg-[#121216] border border-white/10 text-xs text-white w-full sm:w-56"
                  />
                </div>
                <form onSubmit={handleAddUniversity} className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                  <input
                    type="text"
                    required
                    value={newUniName}
                    onChange={(e) => setNewUniName(e.target.value)}
                    placeholder="University name"
                    className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#121216] border border-white/10 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={newUniShort}
                    onChange={(e) => setNewUniShort(e.target.value)}
                    placeholder="Short name"
                    className="px-3 py-2 rounded-xl bg-[#121216] border border-white/10 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    value={newUniDomain}
                    onChange={(e) => setNewUniDomain(e.target.value)}
                    placeholder="domain.ac.za"
                    className="px-3 py-2 rounded-xl bg-[#121216] border border-white/10 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={newUniCountry}
                    onChange={(e) => setNewUniCountry(e.target.value)}
                    placeholder="Country"
                    className="px-3 py-2 rounded-xl bg-[#121216] border border-white/10 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-xl bg-white text-[#09090B] text-xs font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Domain</span>
                  </button>
                </form>
                <div className="divide-y divide-white/5 max-h-64 overflow-y-auto">
                  {adminData.universities
                    .filter((u) => {
                      const q = uniSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        u.name.toLowerCase().includes(q) ||
                        u.domain.toLowerCase().includes(q) ||
                        u.country.toLowerCase().includes(q)
                      );
                    })
                    .map((u) => (
                      <div key={u.id} className="py-2.5 flex items-center justify-between text-xs gap-2">
                        <div>
                          <span className="font-semibold text-white">{u.name}</span>{' '}
                          <span className="text-zinc-400 font-mono-num">@{u.domain}</span> · {u.country}
                          {u.launchTier === 'launch_campus' && (
                            <span className="ml-2 text-[10px] text-[#E85D75] font-semibold">Launch Campus</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.toggleUniversity(u.id);
                            loadAdmin();
                          }}
                          className={`px-2.5 py-1 rounded-lg font-medium shrink-0 ${
                            u.active ? 'bg-emerald-500/15 text-emerald-300' : 'bg-zinc-800 text-zinc-400'
                          }`}
                        >
                          {u.active ? 'Active' : 'Disabled'}
                        </button>
                      </div>
                    ))}
                </div>
              </div>

              {/* Reports & Campaign Approvals */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="p-5 rounded-2xl bg-[#1A1A20] border border-white/10 space-y-3">
                  <h3 className="font-display text-lg text-white">Safety Reports Queue</h3>
                  {adminData.reports.map((rep) => (
                    <div key={rep.id} className="p-3 rounded-xl bg-[#121216] border border-white/5 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="font-semibold text-white">
                          {rep.targetType} · {rep.reason}
                        </span>
                        <span className="text-[#D99B52]">{rep.status}</span>
                      </div>
                      <p className="text-zinc-400">{rep.details}</p>
                      {rep.status === 'open' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await api.resolveReport(rep.id, 'reviewed_action_taken', 'Moderator action applied');
                              loadAdmin();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#E85D75] text-white font-semibold"
                          >
                            Take Action
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.resolveReport(rep.id, 'dismissed', 'No policy breach');
                              loadAdmin();
                            }}
                            className="px-2.5 py-1 rounded-lg border border-white/10 text-zinc-300"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="p-5 rounded-2xl bg-[#1A1A20] border border-white/10 space-y-3">
                  <h3 className="font-display text-lg text-white">Advertiser Campaign Approvals</h3>
                  {adminData.campaigns.map((c) => (
                    <div key={c.id} className="p-3 rounded-xl bg-[#121216] border border-white/5 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="font-semibold text-white">{c.businessName}</span>
                        <span className="text-[#D99B52]">{c.status}</span>
                      </div>
                      <p className="text-zinc-300">{c.headline}</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.approveCampaign(c.id, 'active_trial');
                            loadAdmin();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-semibold"
                        >
                          Approve Trial
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.approveCampaign(c.id, 'paused');
                            loadAdmin();
                          }}
                          className="px-2.5 py-1 rounded-lg border border-white/10 text-zinc-300"
                        >
                          Pause
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* User Governance & Audit Log */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="p-5 rounded-2xl bg-[#1A1A20] border border-white/10 space-y-3">
                  <h3 className="font-display text-lg text-white">Member Verification & Moderation</h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {adminData.users.map((u) => (
                      <div
                        key={u.id}
                        className="py-2 border-b border-white/5 flex items-center justify-between text-xs gap-2"
                      >
                        <div>
                          <div className="font-semibold text-white flex items-center gap-1.5">
                            <span>{u.displayName}</span>
                            {u.ageVerified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />}
                          </div>
                          <div className="text-zinc-400">
                            {u.role} · {u.universityName} · {u.accountStatus}
                          </div>
                        </div>
                        {u.role !== 'admin' && (
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await api.moderateUser(
                                  u.id,
                                  u.accountStatus === 'active' ? 'suspended' : 'active',
                                  'Admin status toggle'
                                );
                                loadAdmin();
                              }}
                              className="px-2.5 py-1 rounded-lg border border-white/10 text-zinc-200"
                            >
                              {u.accountStatus === 'active' ? 'Suspend' : 'Restore'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-[#1A1A20] border border-white/10 space-y-3">
                  <h3 className="font-display text-lg text-white">Sensitive Action Audit Log</h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {adminData.auditLogs.map((log) => (
                      <div key={log.id} className="py-2 border-b border-white/5 text-xs">
                        <div className="font-mono-num text-[#D99B52]">
                          {log.action} · {log.targetType}:{log.targetId}
                        </div>
                        <div className="text-zinc-300 mt-0.5">{log.reason}</div>
                        <div className="text-[11px] text-zinc-500">
                          {log.actorName} · {new Date(log.createdAt).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <PostVideoModal
        open={postVideoOpen}
        onClose={() => setPostVideoOpen(false)}
        onPublished={async (score) => {
          setNotice(`Video published to your profile! Participation score: ${score} pts`);
          const me = await api.getMe().catch(() => null);
          if (me) onUserUpdated(me.user);
        }}
      />
    </div>
  );
}
