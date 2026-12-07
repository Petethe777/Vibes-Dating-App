import { useEffect, useState } from 'react';
import { Check, Lock, ShieldCheck, X } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import { ALL_INTERESTS, DEMO_PERSONAS, INTENTION_LABELS } from '../lib/constants';
import type { RelationshipIntention, UniversityDomain, UserAccount } from '../types/vibes';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthOnboardingModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserAccount) => void;
  canClose: boolean;
  initialMode?: 'register' | 'login' | 'demo';
}

export function AuthOnboardingModal({
  open,
  onClose,
  onAuthenticated,
  canClose,
  initialMode = 'register',
}: AuthOnboardingModalProps) {
  const [mode, setMode] = useState<'demo' | 'register' | 'login'>(initialMode);
  const [universities, setUniversities] = useState<UniversityDomain[]>([]);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Registration state
  const [email, setEmail] = useState('');
  const [otpRequested, setOtpRequested] = useState(false);
  const [previewOtp, setPreviewOtp] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('2004-06-15');
  const [gender, setGender] = useState('Woman');
  const [selectedUni, setSelectedUni] = useState<UniversityDomain | null>(null);
  const [campus, setCampus] = useState('');
  const [degree, setDegree] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState('2nd Year');
  const [bio, setBio] = useState('');
  const [intentions, setIntentions] = useState<RelationshipIntention[]>(['dating', 'social_connections']);
  const [interests, setInterests] = useState<string[]>(['Music', 'Food', 'Travel']);
  const [ageAttestation, setAgeAttestation] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPopia, setAcceptedPopia] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    api
      .getUniversities()
      .then((res) => setUniversities(res.universities))
      .catch(() => {});
  }, [open, initialMode]);

  if (!open) return null;

  async function handleDemoSwitch(userId: string) {
    setLoading(true);
    setError('');
    try {
      const res = await api.demoSwitch(userId);
      setAuthToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch demo account.');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await api.login(loginEmail, loginPassword);
      setAuthToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestOtp() {
    setLoading(true);
    setError('');
    try {
      const res = await api.requestOtp(email);
      setOtpRequested(true);
      setPreviewOtp(res.previewVerificationCode);
      setSelectedUni(res.university);
      setCampus(res.university.campuses[0] ?? 'Main Campus');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify university domain.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await api.register({
        email,
        otpCode,
        password,
        displayName,
        dateOfBirth,
        gender,
        universityId: selectedUni?.id,
        campus,
        degree,
        yearOfStudy,
        bio,
        intentions,
        interests,
        ageAttestation,
        acceptedTerms,
        acceptedPopia,
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  function toggleIntention(item: RelationshipIntention) {
    setIntentions((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]));
  }

  function toggleInterest(item: string) {
    setInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : prev.length < 6 ? [...prev, item] : prev
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#121216] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-2xl overflow-hidden sm:my-auto pb-safe">
        <div className="w-10 h-1 rounded-full bg-zinc-700 mx-auto mt-2.5 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-semibold text-white">Vibes Campus Verification</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              18+ university students only · POPIA compliant privacy controls
            </p>
          </div>
          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
            {canClose && (
              <button
                onClick={onClose}
                aria-label="Close verification dialog"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        <div className="px-6 pt-4">
          <div className="flex items-center gap-1 p-1 bg-[#1A1A20] rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'register' ? 'bg-[#E85D75] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Sign Up
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'login' ? 'bg-[#E85D75] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('demo');
                setError('');
              }}
              className={`flex-1 py-2 px-3 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                mode === 'demo' ? 'bg-[#E85D75] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              Demo Personas
            </button>
          </div>
        </div>

        <div className="p-6 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {error}
            </div>
          )}

          {mode === 'demo' && (
            <div className="space-y-4">
              <div className="text-xs text-zinc-400 leading-relaxed">
                Select a clearly labelled fictional demo persona below to explore student dating, date planning,
                brand advertising, or trust and safety administration.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {DEMO_PERSONAS.map((persona) => (
                  <button
                    key={persona.id}
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemoSwitch(persona.id)}
                    className="text-left p-4 rounded-xl bg-[#1A1A20] border border-white/10 hover:border-[#E85D75]/60 transition-colors min-h-[68px]"
                  >
                    <div className="text-sm font-semibold text-white">{persona.label}</div>
                    <div className="text-xs text-zinc-400 mt-1">{persona.subtitle}</div>
                    <div className="text-[11px] text-zinc-500 mt-2">Fictional sandbox profile</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">University Email</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="name@myuct.ac.za"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white focus:outline-none focus:border-[#E85D75]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white focus:outline-none focus:border-[#E85D75]"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#E85D75] hover:bg-[#d84c65] text-white text-sm font-semibold transition-colors"
              >
                {loading ? 'Signing in...' : 'Sign In to Vibes'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-5">
              <div className="flex items-center justify-between text-xs text-zinc-400 border-b border-white/10 pb-3">
                <span className={step === 1 ? 'text-[#E85D75] font-semibold' : ''}>1. University Email & OTP</span>
                <span className={step === 2 ? 'text-[#E85D75] font-semibold' : ''}>2. 18+ Eligibility & Campus</span>
                <span className={step === 3 ? 'text-[#E85D75] font-semibold' : ''}>3. Intentions & POPIA</span>
              </div>

              {step === 1 && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Approved University Email
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@myuct.ac.za"
                        className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white focus:outline-none focus:border-[#E85D75]"
                      />
                      <button
                        type="button"
                        disabled={loading || !email.includes('@')}
                        onClick={handleRequestOtp}
                        className="px-4 py-2.5 rounded-xl bg-white text-[#09090B] text-xs font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap"
                      >
                        Send Code
                      </button>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-1.5">
                      Active domains: {universities.map((u) => `@${u.domain}`).join(' · ')}
                    </p>
                  </div>

                  {otpRequested && (
                    <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-2">
                      <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium">
                        <ShieldCheck className="w-4 h-4" />
                        <span>Verified domain for {selectedUni?.name}</span>
                      </div>
                      <p className="text-xs text-zinc-300">
                        Preview OTP Code: <span className="font-mono-num font-bold text-white">{previewOtp}</span>
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <input
                          type="text"
                          required
                          value={otpCode}
                          onChange={(e) => setOtpCode(e.target.value)}
                          placeholder="Enter 6-digit code"
                          className="px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-sm text-white font-mono-num"
                        />
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Create password (8+ chars)"
                          className="px-3.5 py-2.5 rounded-xl bg-[#121216] border border-white/15 text-sm text-white"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!otpRequested || otpCode.length < 6 || password.length < 8}
                      onClick={() => setStep(2)}
                      className="px-5 py-2.5 rounded-xl bg-[#E85D75] disabled:opacity-40 text-white text-xs font-semibold"
                    >
                      Continue to Age & Campus
                    </button>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Display Name</label>
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="First name + initial"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                        Date of Birth (Independent 18+ Check)
                      </label>
                      <input
                        type="date"
                        required
                        value={dateOfBirth}
                        onChange={(e) => setDateOfBirth(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Campus</label>
                      <select
                        value={campus}
                        onChange={(e) => setCampus(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white"
                      >
                        {(selectedUni?.campuses ?? ['Main Campus']).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Gender</label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white"
                      >
                        <option value="Woman">Woman</option>
                        <option value="Man">Man</option>
                        <option value="Non-binary">Non-binary</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Degree / Faculty</label>
                      <input
                        type="text"
                        value={degree}
                        onChange={(e) => setDegree(e.target.value)}
                        placeholder="e.g. BSc Computer Science"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1.5">Year of Study</label>
                      <select
                        value={yearOfStudy}
                        onChange={(e) => setYearOfStudy(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white"
                      >
                        <option value="1st Year">1st Year</option>
                        <option value="2nd Year">2nd Year</option>
                        <option value="3rd Year">3rd Year</option>
                        <option value="Honours">Honours</option>
                        <option value="Masters / PhD">Masters / PhD</option>
                      </select>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-zinc-400 flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-[#D99B52] shrink-0 mt-0.5" />
                    <span>
                      Possessing a university email alone does not confirm age or enrolment. Your date of birth is
                      verified independently and never displayed publicly.
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <button
                      type="button"
                      onClick={() => setStep(1)}
                      className="px-4 py-2.5 rounded-xl border border-white/10 text-xs text-zinc-300"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={!displayName.trim()}
                      onClick={() => setStep(3)}
                      className="px-5 py-2.5 rounded-xl bg-[#E85D75] disabled:opacity-40 text-white text-xs font-semibold"
                    >
                      Continue to Intentions
                    </button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-2">
                      Relationship Intentions (you control profile visibility later)
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {(Object.keys(INTENTION_LABELS) as RelationshipIntention[]).map((key) => {
                        const active = intentions.includes(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => toggleIntention(key)}
                            className={`px-3 py-2 rounded-xl text-xs text-left border transition-colors ${
                              active
                                ? 'bg-[#E85D75]/15 border-[#E85D75] text-white'
                                : 'bg-[#1A1A20] border-white/10 text-zinc-400'
                            }`}
                          >
                            {INTENTION_LABELS[key]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-2">Interests (up to 6)</label>
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_INTERESTS.map((interest) => {
                        const active = interests.includes(interest);
                        return (
                          <button
                            key={interest}
                            type="button"
                            onClick={() => toggleInterest(interest)}
                            className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                              active
                                ? 'bg-white text-[#09090B] border-white font-medium'
                                : 'bg-[#1A1A20] border-white/10 text-zinc-400'
                            }`}
                          >
                            {interest}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">Short Bio</label>
                    <textarea
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="What makes a great weekend or first date for you?"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white"
                    />
                  </div>

                  <div className="space-y-2 pt-1 text-xs text-zinc-300">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ageAttestation}
                        onChange={(e) => setAgeAttestation(e.target.checked)}
                        className="mt-0.5 accent-[#E85D75]"
                      />
                      <span>I confirm I am at least 18 years old and currently enrolled at my selected university.</span>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="mt-0.5 accent-[#E85D75]"
                      />
                      <span>
                        I accept Vibes Terms & Community Guidelines (strictly prohibiting nudity, explicit images, or
                        harassment).
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedPopia}
                        onChange={(e) => setAcceptedPopia(e.target.checked)}
                        className="mt-0.5 accent-[#E85D75]"
                      />
                      <span>
                        I consent to POPIA-compliant processing of my profile with approximate distance only and no
                        public email/phone exposure.
                      </span>
                    </label>
                  </div>

                  <div className="flex justify-between pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="px-4 py-2.5 rounded-xl border border-white/10 text-xs text-zinc-300"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={loading || !ageAttestation || !acceptedTerms || !acceptedPopia}
                      className="px-5 py-2.5 rounded-xl bg-[#E85D75] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-2"
                    >
                      <Check className="w-4 h-4" />
                      <span>{loading ? 'Verifying...' : 'Complete Verification'}</span>
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
