import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  Briefcase,
  CheckCircle2,
  CreditCard,
  FileText,
  GraduationCap,
  Info,
  Languages,
  Lock,
  RotateCcw,
  Send,
  UserCheck,
  Users,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import BackendStatusBadge from '../components/BackendStatusBadge.jsx';
import BrandedLoader from '../components/BrandedLoader.jsx';
import StatePanel from '../components/StatePanel.jsx';
import AnalysisResultCard from '../components/AnalysisResultCard.jsx';
import { analyzeMessage } from '../services/cybershieldApi.js';
import { VALIDATION_LIMITS } from '../services/apiConstants.js';

const COLLEGE_SCAM_CATEGORIES = [
  {
    title: 'Fake Internships & Job Offers',
    description: 'Guaranteed placements, unsolicited offers, or registration fees.',
    icon: Briefcase,
  },
  {
    title: 'Placement-Related Scams',
    description: 'Urgent interview shortlists asking for deposits or personal IDs.',
    icon: Users,
  },
  {
    title: 'Fake Scholarships',
    description: 'Unexpected scholarship awards demanding processing payments or OTPs.',
    icon: GraduationCap,
  },
  {
    title: 'Examination Notifications',
    description: 'Unofficial exam fee alerts, leaked-paper offers, or fake hall-ticket links.',
    icon: FileText,
  },
  {
    title: 'Suspicious Fee-Payment Requests',
    description: 'Last-minute UPI/bank links claiming tuition or library dues.',
    icon: CreditCard,
  },
  {
    title: 'Fake Certificates & Training',
    description: 'Paid workshops or certificates claiming official accreditation without proof.',
    icon: Award,
  },
  {
    title: 'Staff / Institution Impersonation',
    description: 'Messages posing as HODs, faculty, placement officers, or college admins.',
    icon: UserCheck,
  },
];

const LANGUAGE_OPTIONS = [
  { value: '', label: 'Auto-detect language (default)' },
  { value: 'en', label: 'English' },
  { value: 'te', label: 'Telugu (తెలుగు)' },
  { value: 'kn', label: 'Kannada (ಕನ್ನಡ)' },
  { value: 'hi', label: 'Hindi (हिन्दी)' },
  { value: 'ta', label: 'Tamil (தமிழ்)' },
];

const VERIFICATION_REMINDERS = [
  'Confirm notices on your college’s official website, noticeboard, or institutional email domain',
  'Contact the placement cell, accounts office, or faculty member through a known phone number',
  'Never pay registration, security-deposit, or scholarship processing fees via personal UPI IDs',
  'Do not share OTPs, Aadhaar/PAN scans, or login passwords from unsolicited links',
];

export default function CollegeScamDetectionPage() {
  const [message, setMessage] = useState('');
  const [languageHint, setLanguageHint] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const charCount = message.length;
  const trimmedLength = message.trim().length;
  const overLimit = charCount > VALIDATION_LIMITS.messageMaxLength;

  async function handleSubmit(event) {
    if (event) event.preventDefault();

    if (trimmedLength < VALIDATION_LIMITS.messageMinLength) {
      setError('Please paste a college-related message before analyzing.');
      setResult(null);
      return;
    }

    if (overLimit) {
      setError(
        `Message exceeds the maximum length of ${VALIDATION_LIMITS.messageMaxLength.toLocaleString()} characters.`
      );
      setResult(null);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const response = await analyzeMessage(message, {
        languageHint: languageHint || undefined,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setResult(response);
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setError(err?.message || 'Unable to analyze this message right now.');
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsLoading(false);
    }
  }

  function handleReset() {
    if (abortRef.current) abortRef.current.abort();
    setMessage('');
    setLanguageHint('');
    setError(null);
    setResult(null);
    setIsLoading(false);
  }

  return (
    <div className="space-y-6">
      <PageHeaderBanner
        icon={GraduationCap}
        title="College Scam Detection"
        description="Paste suspicious internship, placement, scholarship, exam, fee-payment, certificate, or impersonation messages for risk analysis."
        badges={[{ label: 'Live API Connected', tone: 'green' }]}
        actions={<BackendStatusBadge showRetry />}
      />

      {/* Explicit verification disclaimer */}
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-xl border border-[#EBD9AE] bg-[#FDF8EC]/80 px-4 py-3 text-xs leading-relaxed text-[#715312]"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#9B721D]" aria-hidden="true" />
        <div>
          <span className="font-semibold text-[#5E440C]">Important Disclaimer: </span>
          <span>
            This analysis evaluates only the text you provide using the existing CyberShield AI
            message-analysis backend. It does not independently verify the college, recruiter,
            sender identity, or official institution notices. Always confirm directly through
            official college channels.
          </span>
        </div>
      </div>

      {/* Main analyzer grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Input form */}
        <form onSubmit={handleSubmit} className="cs-card flex flex-col gap-4 p-5 lg:col-span-5">
          <div className="space-y-1.5">
            <label
              htmlFor="college-language-select"
              className="block text-[13px] font-semibold text-[#1E2430]"
            >
              Language (Optional)
            </label>
            <select
              id="college-language-select"
              value={languageHint}
              onChange={(event) => setLanguageHint(event.target.value)}
              disabled={isLoading}
              className="cs-input h-9 w-full bg-white px-3 text-[13px]"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value || 'auto'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="text-[11.5px] text-[#64748B]">
              {languageHint
                ? `Sending language hint "${languageHint}" to the backend analyzer.`
                : 'Auto-detects the language if left unselected.'}
            </p>
          </div>

          <div className="space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="college-message-input"
                className="text-[14px] font-semibold text-[#1E2430]"
              >
                College-Related Message
              </label>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  overLimit ? 'font-semibold text-[#872B2B]' : 'text-[#64748B]'
                }`}
              >
                {charCount.toLocaleString()} / {VALIDATION_LIMITS.messageMaxLength.toLocaleString()}
              </span>
            </div>
            <p className="text-xs text-[#64748B]">
              Paste the suspicious WhatsApp message, email, SMS, internship offer, or fee notice
              below.
            </p>
          </div>

          <textarea
            id="college-message-input"
            rows={9}
            value={message}
            onChange={(event) => {
              setMessage(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Paste a suspicious college notice, internship or placement offer, scholarship message, exam fee alert, or staff impersonation text..."
            disabled={isLoading}
            className="cs-input w-full flex-1 resize-y px-3.5 py-2.5 text-[13.5px] leading-relaxed"
          />

          <div className="flex items-start gap-2 rounded-lg border border-[#E5E9F0] bg-[#F8F9FB] px-3 py-2 text-[11.5px] leading-relaxed text-[#475569]">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#64748B]" aria-hidden="true" />
            <span>
              Privacy notice: Do not paste passwords, OTPs, PINs, card numbers, or sensitive ID
              numbers.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={isLoading || trimmedLength === 0 || overLimit}
                className="cs-btn-primary h-9 px-4 text-[13px]"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isLoading ? 'Analyzing...' : 'Analyze'}</span>
              </button>

              <button
                type="button"
                onClick={handleReset}
                disabled={isLoading && !message}
                className="cs-btn-secondary h-9 px-3.5 text-[13px]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            </div>

            <Link
              to="/regional-scam-detection"
              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#2E5E96] hover:underline"
            >
              <Languages className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Regional language?</span>
            </Link>
          </div>
        </form>

        {/* Results column */}
        <div className="space-y-4 lg:col-span-7">
          {isLoading && (
            <BrandedLoader
              variant="panel"
              label="Analyzing college-related message..."
              description="Checking the submitted message for scam indicators via the CyberShield AI backend."
              className="min-h-[340px]"
            />
          )}

          {!isLoading && error && (
            <StatePanel
              variant="error"
              title="Analysis failed"
              description={error}
              actionLabel={trimmedLength > 0 && !overLimit ? 'Retry analysis' : undefined}
              onAction={trimmedLength > 0 && !overLimit ? () => handleSubmit() : undefined}
            />
          )}

          {!isLoading && !error && result && (
            <>
              <AnalysisResultCard result={result} />

              <div className="flex items-start gap-2 rounded-lg border border-[#D2E2F2] bg-[#EDF4FB]/70 px-4 py-3 text-xs leading-relaxed text-[#334155]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2E5E96]" aria-hidden="true" />
                <span>
                  Remember: automated message analysis cannot confirm whether a recruiter,
                  scholarship portal, or sender truly represents your institution. Always verify
                  independently before paying fees or sharing documents.
                </span>
              </div>
            </>
          )}

          {!isLoading && !error && !result && (
            <div className="cs-card flex h-full flex-col justify-center p-6 sm:p-7">
              <p className="text-[11px] font-semibold tracking-[0.05em] text-[#2E5E96] uppercase">
                Ready to Analyze
              </p>
              <h3 className="mt-1.5 text-[17px] font-semibold text-[#1E2430]">
                Student &amp; campus scam check
              </h3>
              <p className="mt-1.5 max-w-lg text-[13px] leading-relaxed text-[#64748B]">
                Paste any suspicious campus-related message to inspect it for urgency tactics,
                unusual payment requests, suspicious links, and impersonation cues returned by
                the backend analyzer.
              </p>

              <ul className="mt-5 space-y-2.5 border-t border-[#EDF0F5] pt-4">
                {VERIFICATION_REMINDERS.map((point) => (
                  <li key={point} className="flex items-start gap-2.5 text-[13px] text-[#334155]">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#2E5E96]"
                      strokeWidth={1.85}
                      aria-hidden="true"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Supported message categories reference */}
      <section aria-labelledby="college-categories-heading" className="space-y-3">
        <div>
          <h3
            id="college-categories-heading"
            className="text-[15px] font-semibold tracking-[-0.01em] text-[#1E2430]"
          >
            Common College-Related Scenarios You Can Check
          </h3>
          <p className="text-xs text-[#64748B]">
            Paste messages matching any of these scenarios into the analyzer above.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {COLLEGE_SCAM_CATEGORIES.map((category) => {
            const Icon = category.icon;
            return (
              <div key={category.title} className="cs-card flex items-start gap-3 p-4">
                <div className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-lg border border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]">
                  <Icon className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <h4 className="text-[13px] font-semibold text-[#1E2430]">
                    {category.title}
                  </h4>
                  <p className="text-[11.5px] leading-relaxed text-[#64748B]">
                    {category.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
