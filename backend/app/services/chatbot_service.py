"""Student-focused AI Cyber Safety Chatbot service for CyberShield AI.

Design guarantees:
- Reuses the single shared Gemini integration (`chat_with_gemini` in gemini_service.py).
- Reuses `detect_language` for English and Indian regional-language awareness.
- Reuses verified Indian cybercrime resources (1930 & cybercrime.gov.in) from emergency_service.py.
- Never guarantees that any link, offer, scholarship, or message is safe without verification.
- Never logs raw user messages or conversation history (privacy-safe logging).
- Falls back gracefully to beginner-friendly, topic-specific safety guidance when Gemini
  is unconfigured, rate-limited, times out, or returns malformed JSON.
"""

import logging
import os
import re
from dataclasses import dataclass

import httpx

from app.models.schemas import (
    AnalysisProvider,
    ChatHistoryItem,
    ChatResponse,
    ChatTopic,
    LanguageCode,
    OfficialResource,
)
from app.services.emergency_service import get_verified_contacts, get_verified_resources
from app.services.gemini_service import (
    GeminiServiceError,
    chat_with_gemini,
    load_gemini_config,
)
from app.services.language_detector import detect_language, normalize_text_nfc
from app.utils.redaction import redact_for_ai

logger = logging.getLogger(__name__)

CHATBOT_DISCLAIMER = (
    "CyberShield AI provides educational cyber-safety guidance and cannot verify live links, "
    "recruiters, scholarships, or messages as guaranteed safe. Never share OTPs, passwords, "
    "PINs, CVVs, or full card details with this chatbot or anyone else."
)

_VALID_PROVIDERS = frozenset({"auto", "gemini", "rule_based"})

_FINANCIAL_LOSS_PATTERN = re.compile(
    r"\b(?:lost money|money (?:was )?(?:lost|deducted|stolen|debited|gone|taken)|"
    r"transferred money|already paid|paid (?:a |the |some )?(?:scammer|fraudster|fake|them|him|her|fee)|"
    r"sent money(?: to (?:a |the )?(?:scammer|fraudster|unknown|stranger|them|him|her))?|"
    r"took my money|debited fraudulently|deducted fraudulently|fraudulent(?:ly)? (?:deducted|debited|charged|transaction)|"
    r"lost (?:money|rs\.?|inr|₹|\d+)[^.!?\n]{0,30}(?:scam|fraud|online)|"
    r"upi fraud|bank fraud|financial fraud|cyber ?crime|unauthorized (?:payment|transaction|debit)|"
    r"scammed|cheated|defrauded|report (?:a )?(?:scam|fraud)|chargeback|refund scam|1930|cybercrime\.gov\.in)\b"
    # Native-script financial fraud / loss terms (no \b for Indic scripts)
    r"|(?:पैसे कट|पैसे चले|ठगी|धोखाधड़ी|साइबर क्राइम)"
    r"|(?:ಹಣ ಕಡಿತ|ಹಣ ಹೋಯಿತು|ಮೋಸ|ವಂಚನೆ|ಸೈಬರ್ ಕ್ರೈಂ)"
    r"|(?:பணம் போய்விட்டது|பணம் போய்|மோசடி|சைபர் கிரைம்)"
    r"|(?:డబ్బు పోయింది|డబ్బు పోయి|మోసం|సైబర్ క్రైమ్)",
    re.IGNORECASE,
)

# Matches actual or attempted credential/OTP/banking fraud — intentionally does NOT
# trigger for ordinary educational questions like "What is an OTP?" or "How do I keep banking safe?".
_EMERGENCY_PATTERN = re.compile(
    _FINANCIAL_LOSS_PATTERN.pattern
    + r"|\b(?:asking|asked|asks|demand(?:ing|ed|s)?|request(?:ing|ed|s)?|want(?:s|ed)?|told me to)\b"
    r"[^.!?\n]{0,40}\b(?:otp|one[- ]time password|upi pin|mpin|atm pin|cvv|pin|password|banking (?:details|credentials)|card details|bank details)\b"
    r"|\b(?:shared|gave|entered|sent|revealed|disclosed|leaked|told)\b"
    r"[^.!?\n]{0,35}\b(?:otp|one[- ]time password|upi pin|mpin|atm pin|cvv|pin|password|banking (?:details|credentials)|bank details|card details)\b"
    r"|\b(?:account (?:hacked|compromised|drained|blocked)|helpline|police complaint|report fraud)\b"
    # Native-script OTP sharing / request / account hacked terms (no \b for Indic scripts)
    r"|(?:ओटीपी[^.!?\n।]{0,25}(?:दे|बता|भेज|शेयर|साझा|मांग)|खाता हैक)"
    r"|(?:ಒಟಿಪಿ[^.!?\n।]{0,25}(?:ಕೊಟ್ಟ|ಕೊಡಿ|ಹೇಳ|ಕಳುಹ|ಶೇರ್|ಕೇಳ)|ಖಾತೆ ಹ್ಯಾಕ್)"
    r"|(?:ஓடிபி[^.!?\n।]{0,25}(?:கொடு|அனுப்|பகிர்|சொல்ல|கேட்)|கணக்கு ஹேக்)"
    r"|(?:ఓటీపీ[^.!?\n।]{0,25}(?:ఇచ్చ|పంప|చెప్ప|షేర్|అడుగు)|ఖాతా హ్యాక్)",
    re.IGNORECASE,
)

_SENSITIVE_SHARE_FOLLOWUP_PATTERN = re.compile(
    r"\b(?:shared|gave|entered|sent|submitted|told)\b[^.!?\n]{0,25}\b(?:my )?(?:details|info|information|credentials|code|number|otp|pin|cvv|mpin|password)\b",
    re.IGNORECASE,
)

_SHORT_FOLLOWUP_PATTERN = re.compile(
    r"^\s*(?:what (?:should|do|can) i do(?: now| next)?|what if i [^?]{1,60}|"
    r"i (?:already )?(?:shared|gave|entered|paid|sent|clicked)[^.?!]{0,60}|"
    r"they (?:took|asked|blocked|called)[^.?!]{0,60}|now what|help me|please help|"
    r"what next|is it safe|is that safe|is this safe)\s*[?.!]*\s*$",
    re.IGNORECASE,
)

_TOPIC_PATTERNS: tuple[tuple[ChatTopic, re.Pattern[str]], ...] = (
    (
        ChatTopic.FINANCIAL_CYBERCRIME,
        _FINANCIAL_LOSS_PATTERN,
    ),
    (
        ChatTopic.SCHOLARSHIP_FRAUD,
        re.compile(
            r"\b(?:scholarship|fellowship|stipend|grant|nsp|merit award|tuition fee refund|"
            r"education grant)\b"
            r"|(?:छात्रवृत्ति|ಸ್ಕಾಲರ್‌ಶಿಪ್|ವಿದ್ಯಾರ್ಥಿವೇತನ|உதவித்தொகை|స్కాలర్‌షిప్|ఉపకారవేతనం)",
            re.IGNORECASE,
        ),
    ),
    (
        ChatTopic.INTERNSHIP_JOB,
        re.compile(
            r"\b(?:internship|job offer|part[- ]time job|work from home|wfh|recruiter|hr|"
            r"offer letter|task job|telegram job|registration fee|placement|resume|hiring|"
            r"stipend job|freelance scam)\b"
            r"|(?:इंटर्नशिप|नौकरी|ಇಂಟರ್ನ್‌ಶಿಪ್|ಕೆಲಸ|வேலை|இன்டர்ன்ஷிப்|ఇంటర్న్‌షిప్|ఉద్యోగం)",
            re.IGNORECASE,
        ),
    ),
    (
        ChatTopic.OTP_BANKING,
        re.compile(
            r"\b(?:otp|one[- ]time password|cvv|mpin|upi pin|atm pin|net ?banking|debit card|"
            r"credit card|kyc|bank account|bank sms|ifsc|account blocked|sim swap)\b"
            r"|(?:ओटीपी|केवाईसी|बैंक|ಒಟಿಪಿ|ಕೆವೈಸಿ|ಬ್ಯಾಂಕ್|ஓடிபி|வங்கி|ఓటీపీ|బ్యాంక్)",
            re.IGNORECASE,
        ),
    ),
    (
        ChatTopic.SUSPICIOUS_LINKS,
        re.compile(
            r"\b(?:link|url|website|shortened|bit\.ly|tinyurl|apk|download|redirect|domain|"
            r"https?://|qr code|fake site)\b"
            r"|(?:लिंक|वेबसाइट|ಲಿಂಕ್|ವೆಬ್‌ಸೈಟ್|இணைப்பு|லிங்க்|లింక్|వెబ్‌సైట్)",
            re.IGNORECASE,
        ),
    ),
    (
        ChatTopic.SOCIAL_MEDIA_SECURITY,
        re.compile(
            r"\b(?:instagram|whatsapp|facebook|telegram|snapchat|twitter|x account|youtube|"
            r"social media|hacked account|impersonat\w*|fake profile|2fa|two[- ]factor|"
            r"blackmail|sextortion|cyberbull\w*|harass\w*)\b"
            r"|(?:इंस्टाग्राम|व्हाट्सएप|ಇನ್‌ಸ್ಟಾಗ್ರಾಮ್|ವಾಟ್ಸಾಪ್|வாட்ஸ்அப்|వాట్సాప్)",
            re.IGNORECASE,
        ),
    ),
    (
        ChatTopic.SCAMS_PHISHING,
        re.compile(
            r"\b(?:scam\w*|phish\w*|fraud\w*|fake message|sms scam|email scam|lottery|prize|cashback|"
            r"reward|giveaway|winner|courier scam|digital arrest|loan app)\b"
            r"|(?:घोटाला|लॉटरी|ಇನಾಮು|ಮೋಸ|ವಂಚನೆ|மோசடி|பரிசு|మోసం|లాటరీ)",
            re.IGNORECASE,
        ),
    ),
)

_EMERGENCY_TOPICS = frozenset({ChatTopic.FINANCIAL_CYBERCRIME})


@dataclass(frozen=True)
class _TopicFallback:
    reply: str
    next_steps: list[str]
    suggested_questions: list[str]


_FALLBACK_GUIDANCE: dict[ChatTopic, _TopicFallback] = {
    ChatTopic.SCAMS_PHISHING: _TopicFallback(
        reply=(
            "Scam and phishing messages try to rush or scare you into clicking a link, paying money, "
            "or sharing personal details. Even if a message looks official or mentions a known brand, "
            "its sender and links cannot be treated as safe until you verify them independently."
        ),
        next_steps=[
            "Do not click links or reply to unexpected messages asking for urgent action.",
            "Check the sender independently by opening the official app or typing the official website yourself.",
            "You can paste suspicious text into CyberShield AI's Message Analyzer or scan links in the URL Scanner.",
            "Block and report the sender if the request looks fake or pushes you to act quickly.",
        ],
        suggested_questions=[
            "How can I spot a phishing link?",
            "What should I do if I already clicked a scam link?",
            "How do I protect my WhatsApp account?",
        ],
    ),
    ChatTopic.INTERNSHIP_JOB: _TopicFallback(
        reply=(
            "Fake internship and job offers commonly promise high pay for simple tasks, contact students "
            "on WhatsApp or Telegram, or ask for a 'registration', 'training', or 'security deposit' fee. "
            "No legitimate internship or offer can be guaranteed safe without verifying the company directly."
        ),
        next_steps=[
            "Never pay registration, kit, deposit, or document-verification fees for an internship or job.",
            "Verify the recruiter's email domain and confirm the opening on the company's official careers page or college placement cell.",
            "Do not share Aadhaar/PAN copies, bank credentials, or OTPs before independent verification.",
            "If you already paid money, call 1930 (India) immediately and report at https://cybercrime.gov.in/.",
        ],
        suggested_questions=[
            "Is a Telegram part-time job asking for a deposit a scam?",
            "How do I check if an internship offer letter is real?",
            "What if I already sent money for a fake job?",
        ],
    ),
    ChatTopic.SCHOLARSHIP_FRAUD: _TopicFallback(
        reply=(
            "Scholarship fraudsters often send messages claiming you won a government or private scholarship "
            "and ask for a 'processing fee', bank OTP, or UPI PIN to release the money. Official scholarships "
            "never require you to share OTPs or pay money to receive funds, and unsolicited offers cannot be "
            "assumed safe without checking official portals."
        ),
        next_steps=[
            "Verify any government scholarship directly on official portals such as the National Scholarship Portal or your college office.",
            "Never pay a fee or approve a UPI collect request to 'claim' scholarship money.",
            "Never share OTPs, bank passwords, or ATM/UPI PINs to receive a deposit.",
            "If you lost money or shared banking details, call 1930 (India) and file a complaint at https://cybercrime.gov.in/.",
        ],
        suggested_questions=[
            "Can a scholarship ask for a UPI PIN to credit money?",
            "How do I verify an official student scholarship?",
            "What should I do if I shared my bank details?",
        ],
    ),
    ChatTopic.OTP_BANKING: _TopicFallback(
        reply=(
            "An OTP, UPI PIN, MPIN, CVV, or banking password works like a key to your account. "
            "Banks, UPI apps, and government agencies will never ask you to share these codes over SMS, "
            "WhatsApp, phone calls, or links. If you already shared an OTP or noticed a debit, act right away."
        ),
        next_steps=[
            "Never share any OTP, PIN, CVV, or password—even if the caller claims to be from your bank or police.",
            "If you shared an OTP or lost money, call the National Cyber Crime Helpline 1930 (India) immediately.",
            "Contact your bank through its official app or the number on the back of your card to freeze affected accounts/cards.",
            "Save SMS alerts, call logs, and transaction IDs, then report at https://cybercrime.gov.in/.",
        ],
        suggested_questions=[
            "I shared my OTP by mistake—what should I do right now?",
            "Do I need to enter my UPI PIN to receive cashback?",
            "How do I report bank fraud in India?",
        ],
    ),
    ChatTopic.SUSPICIOUS_LINKS: _TopicFallback(
        reply=(
            "Shortened URLs, misspelled brand names, unusual domain endings paired with login paths, "
            "and direct APK links can hide phishing or malware sites. Because static checks cannot confirm "
            "every live website, never treat an unfamiliar link as guaranteed safe."
        ),
        next_steps=[
            "Scan unfamiliar links using CyberShield AI's URL Scanner or Security Browser before opening them.",
            "Look closely at the full domain name (for example, fake subdomains like 'sbi.example.xyz' are not official).",
            "Do not install APK files sent over WhatsApp, Telegram, or SMS.",
            "When in doubt, close the link and type the official website address manually.",
        ],
        suggested_questions=[
            "Why are shortened links risky?",
            "Are APK files sent on WhatsApp safe to install?",
            "What if I accidentally opened a suspicious link?",
        ],
    ),
    ChatTopic.SOCIAL_MEDIA_SECURITY: _TopicFallback(
        reply=(
            "Hackers often take over student Instagram, WhatsApp, or email accounts using fake verification "
            "links or stolen OTPs, then message friends asking for urgent money. Strong passwords and "
            "two-factor authentication (2FA) stop most account takeovers."
        ),
        next_steps=[
            "Enable two-factor authentication (2FA) / Two-Step Verification on Instagram, WhatsApp, Google, and Telegram.",
            "Use a unique, strong password for each account and never reuse your college or banking password.",
            "If your account is hacked, reset your password via the official app, sign out of unknown devices, and warn friends not to send money.",
            "Keep screenshots of threats or impersonation and report at https://cybercrime.gov.in/ (call 1930 if money was lost).",
        ],
        suggested_questions=[
            "How do I secure my WhatsApp and Instagram accounts?",
            "A friend's account asked me for money—what should I do?",
            "What if someone created a fake profile using my photos?",
        ],
    ),
    ChatTopic.FINANCIAL_CYBERCRIME: _TopicFallback(
        reply=(
            "If you or someone you know has lost money to online fraud, acting quickly gives authorities "
            "and banks the best chance to freeze the payment trail. Do not trust recovery agents or unknown "
            "numbers found in comments or search ads."
        ),
        next_steps=[
            "Call the National Cyber Crime Helpline 1930 (India) immediately (24x7).",
            "Notify your bank or UPI app through its official customer support and ask to block affected cards/accounts.",
            "File an official complaint at https://cybercrime.gov.in/ as soon as possible.",
            "Preserve screenshots, UTR/transaction IDs, recipient UPI ID/account number, phone numbers, and chat history.",
        ],
        suggested_questions=[
            "What details should I keep ready before calling 1930?",
            "Where can I file an online cybercrime complaint in India?",
            "Can anyone guarantee recovery of scammed money?",
        ],
    ),
    ChatTopic.GENERAL_SAFETY: _TopicFallback(
        reply=(
            "Good online safety starts with pausing before clicking links, paying money, or sharing personal data. "
            "Be cautious with urgent messages, unfamiliar recruiters, free-reward offers, and unknown app downloads—"
            "no unsolicited message, link, or offer should be assumed safe without independent verification."
        ),
        next_steps=[
            "Turn on two-factor authentication (2FA) for email, banking, and social media accounts.",
            "Never share OTPs, UPI PINs, passwords, or CVVs with anyone.",
            "Check suspicious messages in CyberShield AI's Message Analyzer and links in the URL Scanner.",
            "For financial cyber fraud in India, call 1930 immediately and report at https://cybercrime.gov.in/.",
        ],
        suggested_questions=[
            "How do I spot a fake internship or scholarship offer?",
            "What should I do if I lose money to UPI fraud?",
            "How can I keep my phone and accounts safe?",
        ],
    ),
}

_LANGUAGE_FALLBACK_NOTE: dict[LanguageCode, str] = {
    LanguageCode.KN: (
        "Note: Live AI translation is temporarily unavailable, so this guidance is shown in simple English. "
    ),
    LanguageCode.HI: (
        "Note: Live AI translation is temporarily unavailable, so this guidance is shown in simple English. "
    ),
    LanguageCode.TA: (
        "Note: Live AI translation is temporarily unavailable, so this guidance is shown in simple English. "
    ),
    LanguageCode.TE: (
        "Note: Live AI translation is temporarily unavailable, so this guidance is shown in simple English. "
    ),
}


def _get_configured_provider() -> str:
    raw = os.getenv("AI_PROVIDER", "auto").strip().lower()
    if raw not in _VALID_PROVIDERS:
        logger.warning("Unsupported AI_PROVIDER value; defaulting to 'auto'.")
        return "auto"
    return raw


def _classify_topic(text: str) -> ChatTopic:
    for topic, pattern in _TOPIC_PATTERNS:
        if pattern.search(text):
            return topic
    return ChatTopic.GENERAL_SAFETY


def _recent_user_history_text(history: list[ChatHistoryItem] | None, max_turns: int = 4) -> str:
    if not history:
        return ""
    recent_user = [
        normalize_text_nfc(item.content)
        for item in history[-max_turns:]
        if item.role.value == "user"
    ]
    return " ".join(recent_user)


def _resolve_context(
    message: str,
    history: list[ChatHistoryItem] | None = None,
) -> tuple[ChatTopic, bool]:
    """Classify topic and emergency need using recent user history for short follow-ups."""
    local_topic = _classify_topic(message)
    local_emergency = local_topic in _EMERGENCY_TOPICS or bool(_EMERGENCY_PATTERN.search(message))

    is_short_followup = bool(_SHORT_FOLLOWUP_PATTERN.match(message)) or len(message.split()) <= 8
    recent_user_text = _recent_user_history_text(history)

    if recent_user_text and is_short_followup:
        prior_topic = _classify_topic(recent_user_text)
        prior_emergency = prior_topic in _EMERGENCY_TOPICS or bool(_EMERGENCY_PATTERN.search(recent_user_text))

        # Preserve prior topic when the follow-up doesn't specify a clearer one (unless actual financial loss occurred).
        if local_topic == ChatTopic.GENERAL_SAFETY and prior_topic != ChatTopic.GENERAL_SAFETY:
            local_topic = prior_topic

        # Attach emergency guidance on follow-ups only when financial loss, sensitive sharing
        # in a fraud/risk context, or an already-emergency thread is present.
        if _SENSITIVE_SHARE_FOLLOWUP_PATTERN.search(message) and prior_topic != ChatTopic.GENERAL_SAFETY:
            local_emergency = True
        elif prior_emergency and not local_emergency:
            local_emergency = True

    return local_topic, local_emergency


def _needs_emergency_guidance(text: str, topic: ChatTopic) -> bool:
    return topic in _EMERGENCY_TOPICS or bool(_EMERGENCY_PATTERN.search(text))


def _format_history_text(history: list[ChatHistoryItem], *, redact: bool = False) -> str:
    if not history:
        return ""
    lines = []
    for item in history:
        content = normalize_text_nfc(item.content)
        if redact:
            content = redact_for_ai(content)
        lines.append(f"{item.role.value}: {content}")
    return "\n".join(lines)


def _ensure_emergency_info(
    include_emergency: bool,
    reply: str,
    next_steps: list[str],
) -> tuple[list[OfficialResource], list[OfficialResource], str, list[str]]:
    if not include_emergency:
        return [], [], reply, next_steps

    contacts = get_verified_contacts(["helpline_1930"])
    resources = get_verified_resources(["cybercrime_portal"])

    updated_reply = reply
    if "1930" not in updated_reply:
        updated_reply = (
            f"{updated_reply.rstrip()} "
            "For financial cyber fraud in India, call the official National Cyber Crime Helpline 1930 "
            "immediately and report at https://cybercrime.gov.in/."
        )

    updated_steps = list(next_steps)
    if not any("1930" in step for step in updated_steps):
        updated_steps.append(
            "Call 1930 (India, 24x7) immediately if money was transferred or banking/OTP details were shared."
        )
    if not any("cybercrime.gov.in" in step for step in updated_steps):
        updated_steps.append("Report the incident officially at https://cybercrime.gov.in/.")

    return contacts, resources, updated_reply, updated_steps


def _build_fallback_response(
    normalized_message: str,
    *,
    lang_primary: LanguageCode,
    is_romanized: bool,
    detected_languages: list[LanguageCode],
    is_fallback: bool,
    history: list[ChatHistoryItem] | None = None,
) -> ChatResponse:
    topic, include_emergency = _resolve_context(normalized_message, history)
    template = _FALLBACK_GUIDANCE[topic]

    prefix = _LANGUAGE_FALLBACK_NOTE.get(lang_primary, "") if not is_romanized else ""
    reply = prefix + template.reply
    contacts, resources, final_reply, final_steps = _ensure_emergency_info(
        include_emergency,
        reply,
        list(template.next_steps),
    )

    return ChatResponse(
        success=True,
        reply=final_reply,
        topic=topic,
        next_steps=final_steps,
        official_contacts=contacts,
        official_resources=resources,
        suggested_questions=list(template.suggested_questions),
        detected_language=lang_primary,
        is_romanized=is_romanized,
        detected_languages=list(detected_languages),
        emergency_guidance_included=include_emergency,
        analysis_provider=AnalysisProvider.RULE_BASED,
        is_fallback=is_fallback,
        disclaimer=CHATBOT_DISCLAIMER,
    )


async def answer_chat_question(
    message: str,
    *,
    history: list[ChatHistoryItem] | None = None,
    language_hint: LanguageCode | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> ChatResponse:
    """Answer a student cyber-safety question using Gemini with rule-based fallback."""
    normalized_message = normalize_text_nfc(message)
    lang_info = detect_language(normalized_message, language_hint=language_hint)
    local_topic, local_emergency = _resolve_context(normalized_message, history)

    provider = _get_configured_provider()
    if provider == "rule_based":
        resp = _build_fallback_response(
            normalized_message,
            lang_primary=lang_info.primary,
            is_romanized=lang_info.is_romanized,
            detected_languages=lang_info.detected_languages,
            is_fallback=False,
            history=history,
        )
        logger.info(
            "chat_reply topic=%s provider=rule_based fallback=false emergency=%s lang=%s",
            resp.topic.value,
            str(resp.emergency_guidance_included).lower(),
            resp.detected_language.value if resp.detected_language else "unknown",
        )
        return resp

    config = load_gemini_config()
    if config is None:
        logger.info("Gemini is not configured; using rule-based chatbot fallback.")
        resp = _build_fallback_response(
            normalized_message,
            lang_primary=lang_info.primary,
            is_romanized=lang_info.is_romanized,
            detected_languages=lang_info.detected_languages,
            is_fallback=True,
            history=history,
        )
        return resp

    safe_message = redact_for_ai(normalized_message)
    history_text = _format_history_text(history or [], redact=True)
    try:
        ai_result = await chat_with_gemini(
            safe_message,
            history_text=history_text,
            language_hint=language_hint or lang_info.primary,
            config=config,
            client=http_client,
        )
    except GeminiServiceError as exc:
        logger.warning("Gemini chat unavailable (%s); using rule-based fallback.", exc.reason)
        return _build_fallback_response(
            normalized_message,
            lang_primary=lang_info.primary,
            is_romanized=lang_info.is_romanized,
            detected_languages=lang_info.detected_languages,
            is_fallback=True,
            history=history,
        )
    except Exception:
        logger.warning("Unexpected error during Gemini chat; using rule-based fallback.")
        return _build_fallback_response(
            normalized_message,
            lang_primary=lang_info.primary,
            is_romanized=lang_info.is_romanized,
            detected_languages=lang_info.detected_languages,
            is_fallback=True,
            history=history,
        )

    effective_topic = (
        local_topic
        if ai_result.topic == ChatTopic.GENERAL_SAFETY and local_topic != ChatTopic.GENERAL_SAFETY
        else ai_result.topic
    )
    include_emergency = local_emergency or ai_result.include_emergency or (effective_topic in _EMERGENCY_TOPICS)
    contacts, resources, final_reply, final_steps = _ensure_emergency_info(
        include_emergency,
        ai_result.reply,
        ai_result.next_steps or _FALLBACK_GUIDANCE[effective_topic].next_steps,
    )

    gemini_refined = (
        ai_result.detected_language is not None
        and lang_info.primary in {LanguageCode.EN, LanguageCode.UNKNOWN}
        and ai_result.detected_language != lang_info.primary
    )
    effective_primary = ai_result.detected_language if gemini_refined else lang_info.primary
    if gemini_refined:
        effective_languages = (
            list(lang_info.detected_languages)
            if effective_primary in {LanguageCode.UNKNOWN, LanguageCode.MIXED}
            else [effective_primary]
        )
    else:
        effective_languages = list(lang_info.detected_languages)
        if not effective_languages and effective_primary not in {LanguageCode.UNKNOWN, LanguageCode.MIXED}:
            effective_languages = [effective_primary]

    suggested = ai_result.suggested_questions or list(_FALLBACK_GUIDANCE[effective_topic].suggested_questions)

    logger.info(
        "chat_reply topic=%s provider=gemini fallback=false emergency=%s lang=%s",
        effective_topic.value,
        str(include_emergency).lower(),
        effective_primary.value,
    )
    return ChatResponse(
        success=True,
        reply=final_reply,
        topic=effective_topic,
        next_steps=final_steps,
        official_contacts=contacts,
        official_resources=resources,
        suggested_questions=suggested,
        detected_language=effective_primary,
        is_romanized=lang_info.is_romanized,
        detected_languages=effective_languages,
        emergency_guidance_included=include_emergency,
        analysis_provider=AnalysisProvider.GEMINI,
        is_fallback=False,
        disclaimer=CHATBOT_DISCLAIMER,
    )
