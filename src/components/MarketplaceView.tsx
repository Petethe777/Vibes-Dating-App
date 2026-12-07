import { useCallback, useEffect, useState } from 'react';
import { CalendarHeart, Check, MapPin, Plus, Search, ShieldCheck, Star, X } from 'lucide-react';
import { api } from '../lib/api';
import { ALL_INTERESTS, MARKETPLACE_CATEGORY_LABELS } from '../lib/constants';
import type {
  AdCampaign,
  BookingRecord,
  DatePlanRequest,
  MarketplaceCategory,
  MarketplaceListing,
  MatchRecord,
  PlannerProposal,
  PublicProfile,
  UserAccount,
} from '../types/vibes';
import { MemberMedia } from './MemberMedia';

interface MarketplaceViewProps {
  currentUser: UserAccount;
  initialPlanContext?: { matchId: string; partnerName: string } | null;
  onClearPlanContext: () => void;
}

export function MarketplaceView({
  currentUser,
  initialPlanContext,
  onClearPlanContext,
}: MarketplaceViewProps) {
  const [category, setCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [dateRequests, setDateRequests] = useState<DatePlanRequest[]>([]);
  const [proposals, setProposals] = useState<PlannerProposal[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [sponsoredListing, setSponsoredListing] = useState<AdCampaign | null>(null);
  const [matches, setMatches] = useState<Array<{ match: MatchRecord; partner: PublicProfile }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Date planner request modal state
  const [planModalOpen, setPlanModalOpen] = useState(Boolean(initialPlanContext));
  const [selectedMatchId, setSelectedMatchId] = useState(initialPlanContext?.matchId ?? '');
  const [locationArea, setLocationArea] = useState(currentUser.approximateArea);
  const [budgetZar, setBudgetZar] = useState(950);
  const [preferredDate, setPreferredDate] = useState('2026-12-19');
  const [planInterests, setPlanInterests] = useState<string[]>(['Music', 'Food']);
  const [planNotes, setPlanNotes] = useState('');

  // Payment gateway selector (configurable for South Africa / international expansion)
  const [gateway, setGateway] = useState<BookingRecord['paymentGateway']>('paystack_za');

  // New listing modal
  const [listingModalOpen, setListingModalOpen] = useState(false);
  const [newBusiness, setNewBusiness] = useState('');
  const [newCategory, setNewCategory] = useState<MarketplaceCategory>('student_services');
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPrice, setNewPrice] = useState(350);

  // Planner custom proposal state (for provider role)
  const [proposalDraftRequestId, setProposalDraftRequestId] = useState<string | null>(null);
  const [propPackageTitle, setPropPackageTitle] = useState('');
  const [propSummary, setPropSummary] = useState('');
  const [propPrice, setPropPrice] = useState(900);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [mkt, conns] = await Promise.all([api.getMarketplace(category, search), api.getConnections()]);
      setListings(mkt.listings);
      setDateRequests(mkt.dateRequests);
      setProposals(mkt.proposals);
      setBookings(mkt.bookings);
      setSponsoredListing(mkt.sponsoredListing);
      setMatches(conns.activeMatches.map((m) => ({ match: m.match, partner: m.partner })));
      if (!selectedMatchId && conns.activeMatches.length > 0) {
        setSelectedMatchId(conns.activeMatches[0].match.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load marketplace.');
    } finally {
      setLoading(false);
    }
  }, [category, search, selectedMatchId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (initialPlanContext) {
      setSelectedMatchId(initialPlanContext.matchId);
      setPlanModalOpen(true);
    }
  }, [initialPlanContext]);

  async function handleSubmitDateRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMatchId) return;
    setError('');
    try {
      await api.createDateRequest({
        matchId: selectedMatchId,
        locationArea,
        budgetZar,
        preferredDate,
        interests: planInterests,
        notes: planNotes,
      });
      setPlanModalOpen(false);
      onClearPlanContext();
      setNotice('Date plan brief sent! Matched planners have submitted tailored proposals below.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit date request.');
    }
  }

  async function handleBookProposal(proposalId: string) {
    setError('');
    try {
      const res = await api.createBooking({ proposalId, paymentGateway: gateway });
      setNotice(
        `Booking confirmed via ${res.booking.paymentGateway}! Total R${res.booking.totalPriceZar} (Provider R${res.booking.providerPayoutZar} / Platform 30% R${res.booking.platformCommissionZar}).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete booking.');
    }
  }

  async function handleBookListing(listingId: string) {
    setError('');
    try {
      const res = await api.createBooking({ listingId, paymentGateway: gateway });
      setNotice(
        `Booked "${res.booking.title}"! Configurable escrow split: 70% provider (R${res.booking.providerPayoutZar}) / 30% Vibes (R${res.booking.platformCommissionZar}).`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking failed.');
    }
  }

  async function handleBookingAction(
    bookingId: string,
    action: 'complete' | 'review' | 'cancel_refund' | 'dispute'
  ) {
    try {
      await api.bookingAction(bookingId, {
        action,
        rating: 5,
        comment: 'Thoughtfully organised and smooth campus experience.',
        disputeReason: 'Requested mediation review',
      });
      setNotice(`Booking updated (${action}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update booking.');
    }
  }

  async function handleCreateListing(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.createListing({
        businessName: newBusiness || currentUser.displayName,
        category: newCategory,
        title: newTitle,
        description: newDesc,
        serviceAreas: [currentUser.approximateArea],
        priceZar: newPrice,
      });
      setListingModalOpen(false);
      setNewTitle('');
      setNewDesc('');
      setNotice('Marketplace listing published!');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish listing.');
    }
  }

  async function handleSubmitProposal(e: React.FormEvent) {
    e.preventDefault();
    if (!proposalDraftRequestId) return;
    try {
      await api.createProposal({
        requestId: proposalDraftRequestId,
        businessName: currentUser.displayName,
        packageTitle: propPackageTitle,
        itinerarySummary: propSummary,
        totalPriceZar: propPrice,
      });
      setProposalDraftRequestId(null);
      setPropPackageTitle('');
      setPropSummary('');
      setNotice('Planner proposal submitted to the matched couple!');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit proposal.');
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight">
            Date Planners & Campus Marketplace
          </h1>
          <p className="text-sm text-zinc-400 mt-1.5">
            Hire verified date planners, book student photographers, venues & activities · Configurable 70/30 payout
            splitting
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setListingModalOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#121216] border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>List a Service</span>
          </button>
          <button
            type="button"
            onClick={() => setPlanModalOpen(true)}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E85D75] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <CalendarHeart className="w-4 h-4" />
            <span>Plan Our Date</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">{error}</div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {/* Active Date Planner Requests, Proposals & Bookings */}
      {(dateRequests.length > 0 || bookings.length > 0) && (
        <section className="p-6 rounded-3xl bg-[#121216] border border-white/10 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl text-white">Your Date Planning & Bookings</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Compare planner proposals, verify the 70% provider / 30% platform split, and book via configurable
                gateways
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400">Payment gateway:</span>
              <select
                value={gateway}
                onChange={(e) => setGateway(e.target.value as BookingRecord['paymentGateway'])}
                className="px-3 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
              >
                <option value="paystack_za">Paystack ZA (Split-ready)</option>
                <option value="peach_payments">Peach Payments (SA)</option>
                <option value="ozow_eft">Ozow Instant EFT</option>
                <option value="card_configurable">Global Card Escrow</option>
              </select>
            </div>
          </div>

          {dateRequests.map((req) => {
            const reqProposals = proposals.filter((p) => p.requestId === req.id);
            return (
              <div key={req.id} className="p-4 rounded-2xl bg-[#18181E] border border-white/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">
                      Date Brief · {req.locationArea} · Preferred {req.preferredDate}
                    </div>
                    <div className="text-xs text-zinc-400 mt-0.5">
                      Budget <span className="font-mono-num text-white">R{req.budgetZar}</span> · Interests:{' '}
                      {req.interests.join(', ')} · Status: <span className="text-[#D99B52]">{req.status}</span>
                    </div>
                  </div>
                  {(currentUser.role === 'provider' || currentUser.role === 'admin') && (
                    <button
                      type="button"
                      onClick={() => setProposalDraftRequestId(req.id)}
                      className="px-3 py-1.5 rounded-lg bg-[#D99B52] text-[#09090B] text-xs font-semibold"
                    >
                      Submit Planner Proposal
                    </button>
                  )}
                </div>

                {reqProposals.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {reqProposals.map((prop) => (
                      <div key={prop.id} className="p-4 rounded-xl bg-[#121216] border border-white/10 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-white">{prop.packageTitle}</div>
                            <div className="text-xs text-zinc-400">
                              {prop.businessName} · Rating <span className="font-mono-num">{prop.rating}</span>
                            </div>
                          </div>
                          <div className="text-right font-mono-num text-sm font-semibold text-[#D99B52]">
                            R{prop.totalPriceZar}
                          </div>
                        </div>
                        <p className="text-xs text-zinc-300 leading-relaxed">{prop.itinerarySummary}</p>
                        <div className="text-[11px] text-zinc-500 font-mono-num">
                          Provider receives R{prop.providerPayoutZar} (70%) · Vibes fee R{prop.platformFeeZar} (30%)
                        </div>
                        <div className="pt-1">
                          {prop.status === 'selected' ? (
                            <span className="text-xs text-emerald-400 font-semibold inline-flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" /> Selected & Booked
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleBookProposal(prop.id)}
                              className="px-4 py-2 rounded-lg bg-[#E85D75] text-white text-xs font-semibold"
                            >
                              Choose Planner & Pay R{prop.totalPriceZar}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {bookings.length > 0 && (
            <div className="space-y-2.5 pt-2">
              <div className="text-xs font-semibold text-zinc-400">Confirmed & Completed Bookings</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {bookings.map((bk) => (
                  <div key={bk.id} className="p-4 rounded-xl bg-[#18181E] border border-white/10 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-white">{bk.title}</div>
                        <div className="text-xs text-zinc-400">
                          {bk.providerName} · {bk.scheduledDate}
                        </div>
                      </div>
                      <span className="font-mono-num text-sm font-semibold text-white">R{bk.totalPriceZar}</span>
                    </div>
                    <div className="text-xs text-zinc-400 font-mono-num">
                      Status: <span className="text-zinc-200">{bk.bookingStatus}</span> · Escrow:{' '}
                      <span className="text-zinc-200">{bk.paymentStatus}</span>
                    </div>
                    {bk.review && (
                      <div className="text-xs text-emerald-300">
                        Reviewed ({bk.review.rating}/5): “{bk.review.comment}”
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {bk.bookingStatus === 'confirmed' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleBookingAction(bk.id, 'review')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold"
                          >
                            Mark Done & Review
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBookingAction(bk.id, 'cancel_refund')}
                            className="px-3 py-1.5 rounded-lg border border-white/10 text-zinc-300 text-xs"
                          >
                            Cancel & Refund
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBookingAction(bk.id, 'dispute')}
                            className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-300 text-xs"
                          >
                            Open Dispute
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Search & 8 Marketplace Categories */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search date planners, photographers, venues, student specials..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#121216] border border-white/10 text-sm text-white focus:outline-none focus:border-[#E85D75]"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              category === 'all' ? 'bg-white text-[#09090B]' : 'bg-[#121216] text-zinc-400 hover:text-white border border-white/10'
            }`}
          >
            All Services
          </button>
          {(Object.keys(MARKETPLACE_CATEGORY_LABELS) as MarketplaceCategory[]).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                category === cat ? 'bg-white text-[#09090B]' : 'bg-[#121216] text-zinc-400 hover:text-white border border-white/10'
              }`}
            >
              {MARKETPLACE_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
      </div>

      {/* Marketplace Listings Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-80 rounded-2xl bg-[#121216] animate-pulse border border-white/10" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {listings.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl bg-[#121216] border border-white/10 overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="h-44 relative overflow-hidden">
                  <MemberMedia
                    src={item.imageUrl}
                    alt={item.title}
                    initials={item.businessName.slice(0, 2).toUpperCase()}
                    accentColor="#D99B52"
                    subtitle={MARKETPLACE_CATEGORY_LABELS[item.category]}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#121216] via-transparent to-transparent" />
                </div>
                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>{MARKETPLACE_CATEGORY_LABELS[item.category]}</span>
                    <span className="flex items-center gap-1 text-[#D99B52] font-mono-num">
                      <Star className="w-3.5 h-3.5 fill-current" />
                      {item.rating} ({item.reviewCount})
                    </span>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-white leading-snug">{item.title}</h3>
                  <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                    {item.verifiedProvider && <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                    <span>{item.businessName}</span>
                    <span>·</span>
                    <MapPin className="w-3 h-3" />
                    <span className="truncate">{item.serviceAreas.join(', ')}</span>
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">{item.description}</p>
                  <div className="text-[11px] text-zinc-500">{item.cancellationPolicy}</div>
                </div>
              </div>

              <div className="px-5 py-4 border-t border-white/10 flex items-center justify-between gap-3">
                <div>
                  <div className="font-mono-num text-lg font-semibold text-white">R{item.priceZar}</div>
                  <div className="text-[11px] text-zinc-500">{item.pricingModel}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleBookListing(item.id)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-white text-[#09090B] hover:bg-zinc-200 text-xs font-semibold whitespace-nowrap"
                >
                  Book Experience
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {sponsoredListing && (
        <div className="p-5 rounded-2xl bg-[#16151B] border border-[#D99B52]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-[#D99B52]">Sponsored Marketplace Partner</div>
            <div className="text-base font-semibold text-white">{sponsoredListing.headline}</div>
            <div className="text-xs text-zinc-400">{sponsoredListing.bodyCopy}</div>
          </div>
          <span className="text-xs text-zinc-400">{sponsoredListing.businessName}</span>
        </div>
      )}

      {/* Plan Our Date Modal */}
      {planModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitDateRequest}
            className="w-full max-w-lg bg-[#121216] border border-white/10 rounded-2xl p-6 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl text-white">Plan Our Date</h3>
              <button
                type="button"
                onClick={() => {
                  setPlanModalOpen(false);
                  onClearPlanContext();
                }}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Enter your area, budget, date, and interests. Verified Vibes Date Planners will send tailored packages for
              you and your match to review.
            </p>
            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">Matched Partner</label>
              {matches.length === 0 ? (
                <div className="p-3 rounded-xl bg-[#1A1A20] text-xs text-zinc-400">
                  Match with someone in Discover first to plan a shared date, or book any experience card directly.
                </div>
              ) : (
                <select
                  value={selectedMatchId}
                  onChange={(e) => setSelectedMatchId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white"
                >
                  {matches.map((m) => (
                    <option key={m.match.id} value={m.match.id}>
                      {m.partner.displayName} ({m.partner.universityName})
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-zinc-300 mb-1.5">Area</label>
                <input
                  type="text"
                  required
                  value={locationArea}
                  onChange={(e) => setLocationArea(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300 mb-1.5">Budget (ZAR)</label>
                <input
                  type="number"
                  min={250}
                  value={budgetZar}
                  onChange={(e) => setBudgetZar(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-300 mb-1.5">Preferred Date</label>
                <input
                  type="date"
                  value={preferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">Vibe & Interests</label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_INTERESTS.slice(0, 8).map((interest) => {
                  const active = planInterests.includes(interest);
                  return (
                    <button
                      key={interest}
                      type="button"
                      onClick={() =>
                        setPlanInterests((prev) =>
                          prev.includes(interest) ? prev.filter((x) => x !== interest) : [...prev, interest]
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs border ${
                        active ? 'bg-white text-[#09090B] border-white' : 'bg-[#1A1A20] border-white/10 text-zinc-400'
                      }`}
                    >
                      {interest}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">Special Notes (Dietary, surprise, etc.)</label>
              <textarea
                rows={2}
                value={planNotes}
                onChange={(e) => setPlanNotes(e.target.value)}
                placeholder="Sunset picnic, acoustic music, halal grazing options..."
                className="w-full px-3 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPlanModalOpen(false);
                  onClearPlanContext();
                }}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!selectedMatchId}
                className="px-5 py-2 rounded-xl bg-[#E85D75] disabled:opacity-40 text-white text-xs font-semibold"
              >
                Request Planner Proposals
              </button>
            </div>
          </form>
        </div>
      )}

      {/* List a Service Modal */}
      {listingModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateListing}
            className="w-full max-w-md bg-[#121216] border border-white/10 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl text-white">Create Marketplace Listing</h3>
              <button type="button" onClick={() => setListingModalOpen(false)} className="text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              required
              value={newBusiness}
              onChange={(e) => setNewBusiness(e.target.value)}
              placeholder="Business or student brand name"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as MarketplaceCategory)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
            >
              {(Object.keys(MARKETPLACE_CATEGORY_LABELS) as MarketplaceCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {MARKETPLACE_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Service or experience title"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
            />
            <textarea
              rows={3}
              required
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="Describe what students receive..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
            />
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Price (ZAR)</label>
              <input
                type="number"
                min={50}
                value={newPrice}
                onChange={(e) => setNewPrice(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white font-mono-num"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setListingModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#E85D75] text-white text-xs font-semibold">
                Publish Listing
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Planner Submit Proposal Modal */}
      {proposalDraftRequestId && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitProposal}
            className="w-full max-w-md bg-[#121216] border border-white/10 rounded-2xl p-6 space-y-4"
          >
            <h3 className="font-display text-xl text-white">Submit Date Planner Proposal</h3>
            <input
              type="text"
              required
              value={propPackageTitle}
              onChange={(e) => setPropPackageTitle(e.target.value)}
              placeholder="Package title (e.g. Adventure Coastal Sunset)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
            />
            <textarea
              rows={3}
              required
              value={propSummary}
              onChange={(e) => setPropSummary(e.target.value)}
              placeholder="Outline itinerary, reservations, and included touches..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
            />
            <input
              type="number"
              min={200}
              value={propPrice}
              onChange={(e) => setPropPrice(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white font-mono-num"
            />
            <div className="text-[11px] text-zinc-400 font-mono-num">
              70% payout: R{Math.round(propPrice * 0.7)} · 30% platform commission: R{Math.round(propPrice * 0.3)}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setProposalDraftRequestId(null)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#D99B52] text-[#09090B] text-xs font-semibold">
                Send Proposal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
