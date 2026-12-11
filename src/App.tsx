import { useCallback, useEffect, useState } from 'react';
import { Compass, Flame, MessageCircle, Sparkles, Store, User } from 'lucide-react';
import { AiAssistantView } from './components/AiAssistantView';
import { AuthOnboardingModal } from './components/AuthOnboardingModal';
import { MarketplaceView } from './components/MarketplaceView';
import { MessagesView } from './components/MessagesView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SocialView } from './components/SocialView';
import { UserProfileModal } from './components/UserProfileModal';
import { VideoFeedView } from './components/VideoFeedView';
import { WorkspacesModal } from './components/WorkspacesModal';
import { api, setAuthToken } from './lib/api';
import { triggerHaptic } from './lib/haptics';
import type { PublicProfile, UserAccount } from './types/vibes';

type PrimaryTab = 'discover' | 'social' | 'ai' | 'marketplace' | 'messages';

const NAV_ITEMS: Array<{ id: PrimaryTab; label: string; icon: typeof Flame }> = [
  { id: 'discover', label: 'Discover', icon: Flame },
  { id: 'social', label: 'Social', icon: Compass },
  { id: 'ai', label: 'AI Assistant', icon: Sparkles },
  { id: 'marketplace', label: 'Marketplace', icon: Store },
  { id: 'messages', label: 'Messages', icon: MessageCircle },
];

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState<PrimaryTab>('discover');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'register' | 'login' | 'demo'>('register');
  const [workspacesOpen, setWorkspacesOpen] = useState(false);
  const [profileModalId, setProfileModalId] = useState<string | null>(null);
  const [aiFilter, setAiFilter] = useState<{
    query: string;
    memberIds: string[];
    reasonMap: Record<string, string>;
  } | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | undefined>(undefined);
  const [planDateContext, setPlanDateContext] = useState<{ matchId: string; partnerName: string } | null>(null);
  const [profileMatchBanner, setProfileMatchBanner] = useState<{
    matchId: string;
    partner: PublicProfile;
  } | null>(null);

  // Boot into a clearly marked fictional student demo session so the first thing seen is the vertical video reel
  useEffect(() => {
    api
      .demoSwitch('u_demo_student')
      .then((res) => {
        setAuthToken(res.token);
        setCurrentUser(res.user);
      })
      .catch(() => {
        setAuthModalOpen(true);
      })
      .finally(() => setBooting(false));
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const res = await api.getMe();
      setCurrentUser(res.user);
    } catch {
      // ignore if logged out
    }
  }, []);

  function handleNavClick(id: PrimaryTab) {
    triggerHaptic('light');
    setActiveTab(id);
  }

  function handleOpenMessages(matchId?: string) {
    setSelectedMatchId(matchId);
    setActiveTab('messages');
  }

  function handleOpenPlanDate(matchId: string, partnerName: string) {
    setPlanDateContext({ matchId, partnerName });
    setActiveTab('marketplace');
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F4F4F6] flex flex-col">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 pt-safe bg-[#09090B]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto h-14 md:h-16 px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Tilted cursive Vibes wordmark with red underline */}
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            className="inline-flex flex-col items-start -rotate-6 origin-center px-1 py-0.5 whitespace-nowrap shrink-0"
          >
            <span className="font-brand-cursive text-[28px] sm:text-[32px] font-bold leading-none text-white">
              Vibes
            </span>
            <span className="mt-0.5 h-[2.5px] w-full bg-red-500 rounded-full block" aria-hidden="true" />
          </button>

          {/* Zone 2: 5 single-line primary navigation destinations */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-[#E85D75] text-white'
                      : 'border-transparent text-zinc-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary contextual action */}
          <div className="shrink-0">
            {currentUser && currentUser.id !== 'u_demo_student' ? (
              <button
                type="button"
                onClick={() => setProfileModalId(currentUser.id)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#121216] border border-white/15 hover:border-white/30 text-xs font-medium text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <User className="w-3.5 h-3.5 text-[#E85D75]" />
                <span className="max-w-[140px] truncate">{currentUser.displayName}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthInitialMode('register');
                  setAuthModalOpen(true);
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E85D75] hover:bg-[#d64c64] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                Sign Up
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main
        className={
          activeTab === 'ai' && currentUser
            ? 'flex-1 w-full flex flex-col min-h-0 h-[calc(100dvh-3.5rem)] md:h-[calc(100dvh-4rem)] pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0'
            : 'flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 pb-24 md:pb-10'
        }
      >
        {profileMatchBanner && (
          <div className="mb-4 p-4 rounded-2xl bg-[#E85D75]/15 border border-[#E85D75]/40 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-white">
              You and <strong>{profileMatchBanner.partner.displayName}</strong> matched!
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const id = profileMatchBanner.matchId;
                  setProfileMatchBanner(null);
                  handleOpenMessages(id);
                }}
                className="px-3.5 py-2 rounded-xl bg-white text-[#09090B] text-xs font-semibold"
              >
                Message Now
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = profileMatchBanner.matchId;
                  const name = profileMatchBanner.partner.displayName;
                  setProfileMatchBanner(null);
                  handleOpenPlanDate(id, name);
                }}
                className="px-3.5 py-2 rounded-xl bg-[#E85D75] text-white text-xs font-semibold"
              >
                Plan Our Date
              </button>
            </div>
          </div>
        )}

        {booting ? (
          <div className="h-[70vh] flex items-center justify-center text-sm text-zinc-400">
            Loading Vibes Video Feed...
          </div>
        ) : !currentUser ? (
          <div className="max-w-xl mx-auto py-20 text-center space-y-5">
            <h1 className="font-display text-4xl sm:text-5xl font-semibold text-white tracking-tight">
              Watch stories, connect for real.
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Open to everyone 18+. Swipe through vertical video feeds, tell AI who you want to meet, and plan
              real-world dates.
            </p>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="px-6 py-3 rounded-xl bg-[#E85D75] text-white text-sm font-semibold"
            >
              Sign In or Create Account
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'discover' && (
              <VideoFeedView
                currentUser={currentUser}
                aiFilter={aiFilter}
                onClearAiFilter={() => setAiFilter(null)}
                onOpenAiPopup={() => setActiveTab('ai')}
                onOpenProfile={(id) => setProfileModalId(id)}
                onOpenMessages={handleOpenMessages}
                onOpenPlanDate={handleOpenPlanDate}
                onUserRefresh={refreshMe}
              />
            )}
            {activeTab === 'social' && (
              <SocialView
                currentUser={currentUser}
                onUserRefresh={refreshMe}
                onNavigateMarketplace={() => setActiveTab('marketplace')}
              />
            )}
            {activeTab === 'ai' && (
              <AiAssistantView
                currentUser={currentUser}
                onApplyVideoFilter={(query, memberIds, reasonMap) => {
                  setAiFilter({ query, memberIds, reasonMap });
                  setActiveTab('discover');
                }}
                onOpenProfile={(id) => setProfileModalId(id)}
                onNavigateMarketplace={() => setActiveTab('marketplace')}
              />
            )}
            {activeTab === 'marketplace' && (
              <MarketplaceView
                currentUser={currentUser}
                initialPlanContext={planDateContext}
                onClearPlanContext={() => setPlanDateContext(null)}
              />
            )}
            {activeTab === 'messages' && (
              <MessagesView
                currentUser={currentUser}
                initialMatchId={selectedMatchId}
                onOpenPlanDate={handleOpenPlanDate}
              />
            )}
          </>
        )}
      </main>

      {/* Desktop Quiet Footer (hidden on full-bleed ChatGPT AI Assistant view) */}
      {activeTab !== 'ai' && (
        <footer className="hidden md:block border-t border-white/10 py-5 text-xs text-zinc-500">
          <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4">
            <span>Vibes · Video-First 18+ Dating, Social Discovery & Experiences</span>
            <span>POPIA Compliant · Text-Only Private Messaging · Fictional Preview Profiles Marked</span>
          </div>
        </footer>
      )}

      {/* Mobile Fixed 5-Tab Bottom Bar (< 15% aggregate sticky height) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-safe bg-[#09090B]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5 items-center">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`min-h-[56px] flex flex-col items-center justify-center gap-1 transition-colors active:scale-95 ${
                active ? 'text-[#E85D75]' : 'text-zinc-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <OfflineIndicator />

      {/* Full Creator Video Profile Modal */}
      {currentUser && (
        <UserProfileModal
          profileId={profileModalId}
          currentUser={currentUser}
          onClose={() => setProfileModalId(null)}
          onUserRefresh={refreshMe}
          onOpenMessages={handleOpenMessages}
          onOpenPlanDate={handleOpenPlanDate}
          onMatched={(matchId, partner) => setProfileMatchBanner({ matchId, partner })}
          onOpenAccountSettings={() => setWorkspacesOpen(true)}
        />
      )}

      {/* Verification & Onboarding Modal */}
      <AuthOnboardingModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authInitialMode}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setActiveTab('discover');
        }}
        canClose={Boolean(currentUser)}
      />

      {/* Account, Advertiser & Admin Hub */}
      {currentUser && (
        <WorkspacesModal
          open={workspacesOpen}
          onClose={() => setWorkspacesOpen(false)}
          currentUser={currentUser}
          onUserUpdated={(user) => setCurrentUser(user)}
          onSwitchAccount={() => {
            setAuthInitialMode('demo');
            setAuthModalOpen(true);
          }}
          onLoggedOut={() => {
            setAuthToken(null);
            setCurrentUser(null);
            setAuthInitialMode('register');
            setAuthModalOpen(true);
          }}
          onOpenMyProfile={() => setProfileModalId(currentUser.id)}
        />
      )}
    </div>
  );
}
