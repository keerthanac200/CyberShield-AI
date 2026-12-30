import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Database,
  EyeOff,
  FileBarChart2,
  Fingerprint,
  Image as ImageIcon,
  Link2,
  Lock,
  MessageSquareText,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import SectionCard from '../components/SectionCard.jsx';

const OVERVIEW_POINTS = [
  {
    title: 'Voluntary submissions only',
    description:
      'CyberShield AI processes messages, screenshots, URLs, and chatbot questions only when you actively paste, type, or upload them.',
  },
  {
    title: 'Why data is processed',
    description:
      'Submitted content is inspected to identify potential scam indicators, estimate risk levels, explain warning signs, and provide safety guidance.',
  },
  {
    title: 'What may be saved',
    description:
      'Completed message, screenshot, and URL analyses can be saved as reports containing redacted summaries, scores, timestamps, language, and anonymous screenshot metadata.',
  },
  {
    title: 'Automated limits',
    description:
      'Automated checks assist your judgment and cannot guarantee that any message, link, or screenshot is completely safe or definitively fraudulent.',
  },
];

function CardHeader({ id, icon: Icon, title, subtitle }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D4DFEC] bg-[#EEF4FA] text-[#315E91]">
        <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <h3 id={id} className="text-[16px] font-semibold text-[#202938]">
          {title}
        </h3>
        {subtitle && (
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#5B6678]">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}

function BulletList({ items }) {
  return (
    <ul className="mt-4 space-y-2.5 text-[13.5px] leading-relaxed text-[#334155]">
      {items.map((item) => (
        <li key={typeof item === 'string' ? item : item.key} className="flex items-start gap-2.5">
          <span
            className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#315E91]"
            aria-hidden="true"
          />
          <span>{typeof item === 'string' ? item : item.content}</span>
        </li>
      ))}
    </ul>
  );
}

export default function PrivacyCentrePage() {
  return (
    <div className="space-y-6 rounded-2xl bg-[#F8F7F3] p-4 text-[#202938] sm:p-6">
      <PageHeaderBanner
        icon={ShieldCheck}
        title="Privacy Centre"
        description="Clear information about what CyberShield AI processes, what gets stored, how third-party AI analysis works, and how to manage your saved reports."
        badges={[
          { label: 'Plain-Language Disclosure', tone: 'blue' },
          { label: 'Browser-Scoped Reports', tone: 'slate' },
        ]}
        actions={
          <Link
            to="/reports"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#315E91] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[#274C75] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40"
          >
            <FileBarChart2 className="h-4 w-4" aria-hidden="true" />
            <span>Manage Saved Reports</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        }
      />

      {/* 1. Privacy Overview */}
      <SectionCard className="!rounded-xl !border-[#E6E5DF] !bg-white p-5 sm:p-6">
        <section aria-labelledby="privacy-overview-heading">
          <CardHeader
            id="privacy-overview-heading"
            icon={EyeOff}
            title="Privacy Overview"
            subtitle="How CyberShield AI handles information you choose to check."
          />

          <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {OVERVIEW_POINTS.map((point) => (
              <div
                key={point.title}
                className="rounded-lg border border-[#E6E5DF] bg-[#F8F7F3] p-4"
              >
                <h4 className="text-[13.5px] font-semibold text-[#202938]">
                  {point.title}
                </h4>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[#475569]">
                  {point.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </SectionCard>

      {/* 2, 3, 4. Feature-specific Disclosures */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 2. Message Analysis */}
        <SectionCard className="!rounded-xl !border-[#E6E5DF] !bg-white p-5 sm:p-6">
          <section aria-labelledby="message-analysis-heading" className="flex h-full flex-col">
            <CardHeader
              id="message-analysis-heading"
              icon={MessageSquareText}
              title="Message Analysis"
              subtitle="Text pasted into message, regional, and college scam analyzers."
            />

            <BulletList
              items={[
                'Messages are analyzed only when you explicitly submit them.',
                'The frontend does not monitor your clipboard, WhatsApp, SMS, or other apps.',
                'Requests are sent over HTTPS.',
                'Known sensitive patterns are redacted before Google Gemini processing.',
                'Never submit OTPs, passwords, PINs, CVVs, or card numbers.',
              ]}
            />

            <div
              role="note"
              aria-label="Message analysis privacy reminder"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-[#E8D7A7] bg-[#FCF8EC] p-3.5 text-[12.5px] leading-relaxed text-[#6E5111]"
            >
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#9A7119]" aria-hidden="true" />
              <p>
                Privacy reminder: Never paste OTPs, passwords, PINs, CVVs, or card numbers.
                Submitted text is redacted for known patterns and may be sent to Google Gemini
                for analysis.
              </p>
            </div>
          </section>
        </SectionCard>

        {/* 3. Screenshot Analysis */}
        <SectionCard className="!rounded-xl !border-[#E6E5DF] !bg-white p-5 sm:p-6">
          <section aria-labelledby="screenshot-analysis-heading" className="flex h-full flex-col">
            <CardHeader
              id="screenshot-analysis-heading"
              icon={ImageIcon}
              title="Screenshot Analysis"
              subtitle="In-memory OCR extraction and threat inspection for uploaded images."
            />

            <BulletList
              items={[
                'Screenshots are processed only when you select and upload them.',
                'Supported formats: JPG, JPEG, and PNG (maximum file size: 5 MB).',
                'Images are processed in memory and are not written to disk or the database.',
                'Uploaded filenames are replaced with anonymous screenshot filenames.',
                'OCR-extracted text is returned to you and redacted before Gemini processing or report storage.',
                'Crop or blur personal information (names, phone numbers, account details, or codes) before uploading.',
              ]}
            />
          </section>
        </SectionCard>

        {/* 4. URL Analysis */}
        <SectionCard className="!rounded-xl !border-[#E6E5DF] !bg-white p-5 sm:p-6 lg:col-span-2">
          <section aria-labelledby="url-analysis-heading">
            <CardHeader
              id="url-analysis-heading"
              icon={Link2}
              title="URL Analysis"
              subtitle="Static link inspection without opening the submitted destination."
            />

            <BulletList
              items={[
                'The backend performs static URL inspection and does not visit or fetch submitted URLs.',
                'Sensitive URL components—such as query strings, fragments, user information, and certain path tokens—are redacted before further processing or storage.',
                'Redaction is pattern-based and cannot guarantee that every sensitive value embedded in a URL is removed. Avoid pasting URLs that contain private credentials, reset tokens, or personal data.',
              ]}
            />
          </section>
        </SectionCard>
      </div>

      {/* 5. AI Chatbot and Google Gemini */}
      <SectionCard className="!rounded-xl !border-[#E6E5DF] !bg-white p-5 sm:p-6">
        <section aria-labelledby="ai-gemini-heading">
          <CardHeader
            id="ai-gemini-heading"
            icon={Bot}
            title="AI Chatbot & Google Gemini"
            subtitle="How live AI responses and fallback guidance work."
          />

          <BulletList
            items={[
              'Your question and up to 10 recent conversation turns may be sent for AI processing after pattern-based redaction.',
              'Chatbot conversations are not saved to PostgreSQL.',
              'A rule-based fallback may be used automatically when Google Gemini is unavailable.',
            ]}
          />

          <div
            role="note"
            aria-label="Google Gemini data processing disclosure"
            className="mt-5 rounded-lg border border-[#D4DFEC] bg-[#EEF4FA]/70 p-4 text-[13px] leading-relaxed text-[#202938]"
          >
            <p className="font-semibold text-[#315E91]">Third-Party AI Processing Notice</p>
            <p className="mt-1 text-[#334155]">
              When live AI analysis is enabled, redacted text and OCR-extracted text may be sent
              to Google Gemini (a Google-operated AI service). CyberShield AI does not control
              Google&apos;s data retention or processing policies, and pattern-based redaction may
              not catch every personal detail.
            </p>
          </div>
        </section>
      </SectionCard>

      {/* 6 & 7. Storage and Client Identifier */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 6. Saved Reports and Storage */}
        <SectionCard className="!rounded-xl !border-[#E6E5DF] !bg-white p-5 sm:p-6">
          <section aria-labelledby="saved-reports-heading" className="flex h-full flex-col">
            <CardHeader
              id="saved-reports-heading"
              icon={Database}
              title="Saved Reports & Storage"
              subtitle="What PostgreSQL stores and how report expiry works."
            />

            <BulletList
              items={[
                'PostgreSQL stores redacted report summaries, risk scores, risk levels, timestamps, language, and relevant anonymous screenshot metadata.',
                'Reports are associated with a browser-scoped anonymous client identifier.',
              ]}
            />

            <div className="mt-5 rounded-lg border border-[#E6E5DF] bg-[#F8F7F3] p-3.5 text-[13px] leading-relaxed text-[#334155]">
              <p className="font-semibold text-[#202938]">Report Retention</p>
              <p className="mt-1">
                Automatic report expiry is controlled server-side by{' '}
                <code className="rounded border border-[#E6E5DF] bg-white px-1.5 py-0.5 font-mono text-[12px] text-[#315E91]">
                  REPORT_RETENTION_DAYS
                </code>{' '}
                (disabled by default when set to 0). Contact the project team or delete your
                reports manually below.
              </p>
            </div>
          </section>
        </SectionCard>

        {/* 7. Browser Client Identifier */}
        <SectionCard className="!rounded-xl !border-[#E6E5DF] !bg-white p-5 sm:p-6">
          <section aria-labelledby="client-id-heading">
            <CardHeader
              id="client-id-heading"
              icon={Fingerprint}
              title="Browser Client Identifier"
              subtitle="How reports are separated between browsers without an account."
            />

            <BulletList
              items={[
                {
                  key: 'uuid',
                  content: (
                    <>
                      Your browser stores a random anonymous UUID in{' '}
                      <code className="rounded border border-[#E6E5DF] bg-[#F8F7F3] px-1.5 py-0.5 font-mono text-[12px] text-[#202938]">
                        localStorage
                      </code>{' '}
                      under the key{' '}
                      <code className="rounded border border-[#E6E5DF] bg-[#F8F7F3] px-1.5 py-0.5 font-mono text-[12px] text-[#315E91]">
                        cybershield_client_id
                      </code>
                      .
                    </>
                  ),
                },
                {
                  key: 'header',
                  content: (
                    <>
                      It is sent with report requests using the{' '}
                      <code className="rounded border border-[#E6E5DF] bg-[#F8F7F3] px-1.5 py-0.5 font-mono text-[12px] text-[#315E91]">
                        X-Client-Id
                      </code>{' '}
                      HTTP header.
                    </>
                  ),
                },
                'It is used only to separate saved reports between browsers.',
                'It is not an authenticated login or a user account.',
                'Anyone who obtains this browser UUID could read or delete the reports associated with it.',
              ]}
            />
          </section>
        </SectionCard>
      </div>

      {/* 8. User Privacy Controls */}
      <SectionCard className="!rounded-xl !border-[#E6E5DF] !bg-white p-5 sm:p-6">
        <section aria-labelledby="privacy-controls-heading">
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl">
              <CardHeader
                id="privacy-controls-heading"
                icon={Trash2}
                title="User Privacy Controls"
                subtitle="Review and remove saved reports tied to this browser."
              />

              <BulletList
                items={[
                  'Individual deletion: Open the Reports page to inspect saved entries and permanently delete any single report.',
                  'Bulk deletion: Use "Delete All My Reports" on the Reports page to permanently remove every saved report associated with this browser.',
                ]}
              />
            </div>

            <div className="shrink-0">
              <Link
                to="/reports"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#315E91] bg-[#315E91] px-5 text-[13.5px] font-medium text-white transition-colors hover:bg-[#274C75] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315E91]/40"
              >
                <FileBarChart2 className="h-4 w-4" aria-hidden="true" />
                <span>Go to Reports</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </SectionCard>

      {/* 9. Important Privacy Reminder */}
      <section
        aria-labelledby="important-reminder-heading"
        role="alert"
        className="rounded-xl border border-[#E8D7A7] bg-[#FCF8EC] p-5 sm:p-6"
      >
        <div className="flex items-start gap-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5CE90] bg-white text-[#9A7119]">
            <AlertTriangle className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h3
              id="important-reminder-heading"
              className="text-[15.5px] font-semibold text-[#5C430E]"
            >
              Important Privacy Reminder
            </h3>
            <p className="text-[13.5px] leading-relaxed text-[#6E5111]">
              Do not submit confidential information such as OTPs, passwords, banking PINs,
              CVVs, full card numbers, private access tokens, or unredacted personal identity
              documents. Always crop or blur sensitive details before uploading screenshots, and
              treat CyberShield AI results as guidance rather than a guarantee of safety.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
