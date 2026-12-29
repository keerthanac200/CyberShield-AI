import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  LifeBuoy,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import BackendStatusBadge from '../components/BackendStatusBadge.jsx';
import OfficialResourcesList from '../components/OfficialResourcesList.jsx';
import { sendChatMessage } from '../services/cybershieldApi.js';

const MAX_MESSAGE_LENGTH = 1500;
const MAX_HISTORY_ITEMS = 10;

const LANGUAGE_OPTIONS = [
  { value: '', label: 'Auto-detect language' },
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi' },
  { value: 'kn', label: 'Kannada' },
  { value: 'ta', label: 'Tamil' },
  { value: 'te', label: 'Telugu' },
];

const TOPIC_LABELS = {
  scams_phishing: 'Scams & Phishing',
  internship_job: 'Internship & Job Safety',
  scholarship_fraud: 'Scholarship Fraud',
  otp_banking: 'OTP & Banking Safety',
  suspicious_links: 'Suspicious Links',
  social_media_security: 'Social Media Security',
  financial_cybercrime: 'Financial Cybercrime',
  general_safety: 'General Cyber Safety',
};

const SUPPORTED_TOPICS = Object.values(TOPIC_LABELS);

function buildBoundedHistory(messages) {
  return messages
    .filter((msg) => msg.role === 'user' || msg.role === 'assistant')
    .slice(-MAX_HISTORY_ITEMS)
    .map((msg) => ({
      role: msg.role,
      content: String(msg.content || '').trim().slice(0, MAX_MESSAGE_LENGTH),
    }))
    .filter((msg) => msg.content.length > 0);
}

function formatTopic(topic) {
  if (!topic) return '';
  return (
    TOPIC_LABELS[topic] ||
    String(topic)
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
  );
}

export default function ChatbotPage() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [languageHint, setLanguageHint] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastFailedText, setLastFailedText] = useState('');

  const endRef = useRef(null);
  const abortRef = useRef(null);
  const nextIdRef = useRef(1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isLoading]);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  const charCount = input.length;
  const trimmed = input.trim();
  const overLimit = charCount > MAX_MESSAGE_LENGTH;

  async function submitText(rawText, baseMessages = messages) {
    const cleaned = String(rawText || '').trim();
    if (!cleaned || isLoading) return;

    if (cleaned.length > MAX_MESSAGE_LENGTH) {
      setError(`Message cannot exceed ${MAX_MESSAGE_LENGTH.toLocaleString()} characters.`);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const historyPayload = buildBoundedHistory(baseMessages);
    const userMessage = {
      id: `msg-${nextIdRef.current++}`,
      role: 'user',
      content: cleaned,
    };

    setMessages([...baseMessages, userMessage]);
    setInput('');
    setError('');
    setLastFailedText('');
    setIsLoading(true);

    try {
      const response = await sendChatMessage({
        message: cleaned,
        history: historyPayload,
        languageHint: languageHint || undefined,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      const assistantMessage = {
        id: `msg-${nextIdRef.current++}`,
        role: 'assistant',
        content: response?.reply || 'No response text was returned by the backend.',
        topic: response?.topic || '',
        next_steps: Array.isArray(response?.next_steps) ? response.next_steps : [],
        official_contacts: Array.isArray(response?.official_contacts)
          ? response.official_contacts
          : [],
        official_resources: Array.isArray(response?.official_resources)
          ? response.official_resources
          : [],
        suggested_questions: Array.isArray(response?.suggested_questions)
          ? response.suggested_questions
          : [],
        emergency_guidance_included: Boolean(response?.emergency_guidance_included),
        analysis_provider: response?.analysis_provider || '',
        is_fallback: Boolean(response?.is_fallback),
        disclaimer: response?.disclaimer || '',
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      if (controller.signal.aborted || err?.code === 'aborted') return;
      setError(err?.message || 'Unable to reach the AI chatbot right now.');
      setLastFailedText(cleaned);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsLoading(false);
    }
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    submitText(input);
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (trimmed && !overLimit && !isLoading) {
        submitText(input);
      }
    }
  }

  function handleRetry() {
    if (!lastFailedText || isLoading) return;
    // Remove the failed trailing user message before re-sending so it is not duplicated in history
    const trimmedMessages = [...messages];
    const last = trimmedMessages[trimmedMessages.length - 1];
    if (last && last.role === 'user' && last.content === lastFailedText) {
      trimmedMessages.pop();
    }
    const textToRetry = lastFailedText;
    setLastFailedText('');
    setError('');
    submitText(textToRetry, trimmedMessages);
  }

  function handleNewChat() {
    if (abortRef.current) abortRef.current.abort();
    setMessages([]);
    setInput('');
    setError('');
    setLastFailedText('');
    setIsLoading(false);
  }

  return (
    <div className="space-y-5">
      <PageHeaderBanner
        icon={MessageCircle}
        title="AI Cyber Safety Chatbot"
        description="Ask questions about online scams, internship or scholarship fraud, OTP safety, suspicious links, and account security."
        badges={[{ label: 'Live API Connected', tone: 'green' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <BackendStatusBadge showRetry />
            <select
              value={languageHint}
              onChange={(event) => setLanguageHint(event.target.value)}
              aria-label="Optional language hint"
              className="cs-input h-8 px-2.5 text-xs font-medium"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value || 'auto'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleNewChat}
                className="cs-btn-secondary h-8 px-3 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New Chat</span>
              </button>
            )}
          </div>
        }
      />

      {/* Chat workspace */}
      <section className="cs-card flex h-[calc(100vh-270px)] min-h-[520px] flex-col overflow-hidden">
        {/* Messages area */}
        <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#D2E2F2] bg-[#EDF4FB] text-[#2E5E96]">
                <Bot className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
              </div>

              <h3 className="mt-4 text-[17px] font-semibold text-[#1E2430]">
                Ask a cyber safety question
              </h3>
              <p className="mt-1.5 max-w-lg text-[13px] leading-relaxed text-[#64748B]">
                Every reply comes directly from the CyberShield AI backend. Up to the last{' '}
                {MAX_HISTORY_ITEMS} conversation turns are kept as context for follow-up questions.
              </p>

              <div className="mt-6 flex max-w-2xl flex-wrap items-center justify-center gap-2">
                {SUPPORTED_TOPICS.map((topic) => (
                  <span
                    key={topic}
                    className="rounded-md border border-[#E5E9F0] bg-[#F8F9FB] px-2.5 py-1 text-[11.5px] font-medium text-[#475569]"
                  >
                    {topic}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex items-start justify-end gap-2.5">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-[#D2E2F2] bg-[#EDF4FB] px-4 py-3 text-[13.5px] leading-relaxed text-[#1E2430] sm:max-w-[75%]">
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </div>
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#D2E2F2] bg-white text-[#2E5E96]">
                      <User className="h-4 w-4" aria-hidden="true" />
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex items-start gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]">
                    <Bot className="h-4 w-4" aria-hidden="true" />
                  </div>

                  <div className="max-w-[90%] space-y-3 rounded-2xl rounded-tl-sm border border-[#E5E9F0] bg-[#F8F9FB] px-4 py-3.5 sm:max-w-[82%]">
                    {/* Metadata badges */}
                    {(msg.topic || msg.analysis_provider) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {msg.topic && (
                          <span className="inline-flex items-center rounded-md border border-[#E4DFF2] bg-[#F4F2FA] px-2 py-0.5 text-[10.5px] font-medium text-[#564D7C]">
                            {formatTopic(msg.topic)}
                          </span>
                        )}
                        {msg.analysis_provider && (
                          <span className="inline-flex items-center rounded-md border border-[#E5E9F0] bg-white px-2 py-0.5 text-[10.5px] font-medium text-[#64748B]">
                            {msg.analysis_provider === 'gemini'
                              ? 'Gemini AI'
                              : msg.is_fallback
                              ? 'Rule-Based Fallback'
                              : 'Rule-Based'}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Reply text */}
                    <p className="whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-[#1E2430]">
                      {msg.content}
                    </p>

                    {/* Emergency notice */}
                    {msg.emergency_guidance_included && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E6C2C2] bg-[#FAEDED]/80 px-3 py-2 text-xs text-[#872B2B]">
                        <span className="flex items-center gap-1.5 font-medium">
                          <LifeBuoy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Emergency assistance information included in this response.
                        </span>
                        <Link
                          to="/emergency"
                          className="font-semibold underline underline-offset-2"
                        >
                          Open Emergency Help
                        </Link>
                      </div>
                    )}

                    {/* Next steps */}
                    {msg.next_steps.length > 0 && (
                      <div className="space-y-2 rounded-lg border border-[#D2E2F2] bg-white p-3.5">
                        <p className="text-[11px] font-semibold tracking-[0.05em] text-[#2E5E96] uppercase">
                          Recommended Next Steps
                        </p>
                        <ul className="space-y-1.5">
                          {msg.next_steps.map((step, idx) => (
                            <li
                              key={`${msg.id}-step-${idx}`}
                              className="flex items-start gap-2 text-xs leading-relaxed text-[#334155]"
                            >
                              <CheckCircle2
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2E5E96]"
                                aria-hidden="true"
                              />
                              <span className="break-words">{step}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Official contacts & resources */}
                    {msg.official_contacts.length > 0 && (
                      <OfficialResourcesList
                        resources={msg.official_contacts}
                        heading="Official Helplines & Contacts"
                      />
                    )}

                    {msg.official_resources.length > 0 && (
                      <OfficialResourcesList
                        resources={msg.official_resources}
                        heading="Official Resources"
                      />
                    )}

                    {/* Suggested follow-up questions returned by backend */}
                    {msg.suggested_questions.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B]">
                          <Sparkles className="h-3 w-3 text-[#2E5E96]" aria-hidden="true" />
                          Suggested follow-up questions
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {msg.suggested_questions.map((question, idx) => (
                            <button
                              key={`${msg.id}-sq-${idx}`}
                              type="button"
                              disabled={isLoading}
                              onClick={() => submitText(question)}
                              className="rounded-lg border border-[#D2E2F2] bg-white px-3 py-1.5 text-left text-xs font-medium text-[#2E5E96] transition-colors hover:bg-[#EDF4FB] disabled:opacity-50"
                            >
                              {question}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {msg.disclaimer && (
                      <p className="border-t border-[#E5E9F0] pt-2 text-[11px] leading-relaxed text-[#64748B]">
                        {msg.disclaimer}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Loading indicator */}
          {isLoading && (
            <div className="flex items-start gap-2.5" role="status" aria-live="polite">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E4DFF2] bg-[#F4F2FA] text-[#564D7C]">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-[#E5E9F0] bg-[#F8F9FB] px-4 py-3 text-xs font-medium text-[#475569]">
                <Loader2 className="h-4 w-4 animate-spin text-[#2E5E96]" aria-hidden="true" />
                <span>Waiting for CyberShield AI response...</span>
              </div>
            </div>
          )}

          {/* Error state */}
          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6C2C2] bg-[#FAEDED] px-4 py-3 text-xs text-[#872B2B]"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
              {lastFailedText && (
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={isLoading}
                  className="cs-btn-secondary h-8 px-3 text-xs"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleFormSubmit}
          className="border-t border-[#E5E9F0] bg-[#F8F9FB] p-3.5 sm:p-4"
        >
          <div className="flex items-end gap-2.5">
            <div className="flex-1 space-y-1.5">
              <textarea
                rows={2}
                value={input}
                onChange={(event) => {
                  setInput(event.target.value);
                  if (error && !lastFailedText) setError('');
                }}
                onKeyDown={handleKeyDown}
                placeholder="Ask about a suspicious message, internship offer, OTP request, or link..."
                aria-label="Chat message input"
                disabled={isLoading}
                className="cs-input w-full resize-none bg-white px-3.5 py-2.5 text-[13.5px] leading-relaxed"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                <span className="flex items-center gap-1">
                  <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Do not share passwords, OTPs, PINs, or bank card numbers.
                </span>
                <span
                  className={`font-mono tabular-nums ${
                    overLimit ? 'font-semibold text-[#872B2B]' : ''
                  }`}
                >
                  {charCount} / {MAX_MESSAGE_LENGTH}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading || !trimmed || overLimit}
              className="cs-btn-primary mb-6 h-10 shrink-0 px-4 text-[13px]"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
