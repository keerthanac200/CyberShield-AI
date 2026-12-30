"""Pydantic request and response schemas for CyberShield AI API v1."""

from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field, field_validator

MAX_MESSAGE_LENGTH = 5000
MAX_INCIDENT_DETAILS_LENGTH = 2000
MAX_URL_LENGTH = 2048
MAX_CHAT_MESSAGE_LENGTH = 1500
MAX_CHAT_HISTORY_ITEMS = 10
_BIDI_CONTROL_CHARS = frozenset(
    "\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069"
)


class UrlAction(str, Enum):
    """Recommended browser navigation action returned by URL scanning."""

    ALLOW = "allow"
    WARN = "warn"
    BLOCK = "block"


class RiskLevel(str, Enum):
    """Risk severity classification for message and screenshot analysis."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class SeverityLevel(str, Enum):
    """Severity guidance level for emergency and incident responses."""

    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class EmergencyCategory(str, Enum):
    """Supported cybercrime emergency assistance categories."""

    FINANCIAL_FRAUD = "financial_fraud"
    PHISHING = "phishing"
    OTP_SHARED = "otp_shared"
    ACCOUNT_HACKED = "account_hacked"
    IDENTITY_THEFT = "identity_theft"
    ONLINE_SHOPPING_SCAM = "online_shopping_scam"
    CYBERBULLYING = "cyberbullying"
    SUSPICIOUS_APP = "suspicious_app"


class IncidentType(str, Enum):
    """Supported user incident situations for 'What If I Already Clicked?'."""

    CLICKED_LINK = "clicked_link"
    ENTERED_PERSONAL_INFO = "entered_personal_info"
    SHARED_PASSWORD = "shared_password"
    SHARED_OTP = "shared_otp"
    SHARED_BANK_DETAILS = "shared_bank_details"
    DOWNLOADED_FILE = "downloaded_file"
    DOWNLOADED_APP = "downloaded_app"
    GRANTED_REMOTE_ACCESS = "granted_remote_access"
    TRANSFERRED_MONEY = "transferred_money"
    UNSURE = "unsure"


class OfficialResource(BaseModel):
    """Verified official cybercrime reporting resource."""

    name: str
    resource_type: str = Field(..., description="helpline or portal")
    value: str = Field(..., description="Official helpline number or URL")
    description: str
    verified: bool = True


class MessageAnalysisRequest(BaseModel):
    """Request payload for scam message analysis."""

    message: str = Field(
        ...,
        min_length=1,
        max_length=MAX_MESSAGE_LENGTH,
        description=(
            "Suspicious SMS, WhatsApp, email, job offer, or URL text in English, "
            "Kannada, Hindi, Tamil, Telugu, Romanised regional, or code-mixed form."
        ),
    )
    language_hint: LanguageCode | None = Field(
        default=None,
        description="Optional client hint for the message language (e.g., en, kn, hi, ta, te).",
    )

    @field_validator("message")
    @classmethod
    def validate_non_blank_message(cls, value: str) -> str:
        """Trim surrounding whitespace and reject blank-only messages."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Message text must not be empty or whitespace only.")
        return cleaned


class AnalysisProvider(str, Enum):
    """Engine that produced a scam analysis result."""

    GEMINI = "gemini"
    RULE_BASED = "rule_based"


class LanguageCode(str, Enum):
    """Supported primary/detected language classifications for scam analysis."""

    EN = "en"
    KN = "kn"
    HI = "hi"
    TA = "ta"
    TE = "te"
    MIXED = "mixed"
    UNKNOWN = "unknown"


class ScamAnalysisResult(BaseModel):
    """Normalized output returned by the centralized AI analysis service."""

    risk_level: RiskLevel
    risk_score: int = Field(..., ge=0, le=100)
    suspicious_indicators: list[str]
    explanation: str = Field(..., min_length=1)
    recommended_actions: list[str]
    analysis_provider: AnalysisProvider
    is_fallback: bool
    disclaimer: str
    detected_language: LanguageCode | None = Field(
        default=None,
        description="Detected primary language (en, kn, hi, ta, te, mixed, or unknown).",
    )
    is_romanized: bool = Field(
        default=False,
        description="True when a regional language was detected in Roman/Latin script.",
    )
    detected_languages: list[LanguageCode] = Field(
        default_factory=list,
        description="All detected languages present in the message (useful for code-mixed text).",
    )
    confirmed_threats: list[str] = Field(
        default_factory=list,
        description="High-confidence malicious indicators directly observed in the input.",
    )
    suspicious_characteristics: list[str] = Field(
        default_factory=list,
        description="Risk patterns that warrant caution or independent verification.",
    )
    informational_observations: list[str] = Field(
        default_factory=list,
        description="Benign or weak observations that are not proof of a scam by themselves.",
    )


class MessageAnalysisResponse(BaseModel):
    """Response payload for scam message analysis."""

    success: bool = True
    is_placeholder: bool = Field(
        default=False,
        description="True only when response is a placeholder without analysis.",
    )
    risk_level: RiskLevel
    risk_score: int = Field(..., ge=0, le=100)
    suspicious_indicators: list[str]
    explanation: str
    recommended_actions: list[str]
    analysis_provider: AnalysisProvider
    is_fallback: bool
    disclaimer: str
    detected_language: LanguageCode | None = None
    is_romanized: bool = False
    detected_languages: list[LanguageCode] = Field(default_factory=list)
    confirmed_threats: list[str] = Field(default_factory=list)
    suspicious_characteristics: list[str] = Field(default_factory=list)
    informational_observations: list[str] = Field(default_factory=list)
    report_id: str | None = Field(
        default=None,
        description="UUID of the saved report when X-Client-Id is supplied and persistence succeeds.",
    )


class ScreenshotAnalysisResponse(BaseModel):
    """Response payload for screenshot-based scam detection."""

    success: bool = True
    is_placeholder: bool = Field(
        default=False,
        description="True only when response is a placeholder without OCR/AI analysis.",
    )
    filename: str
    content_type: str
    file_size_bytes: int = Field(..., ge=1)
    extracted_text: str
    risk_level: RiskLevel | None = Field(
        default=None,
        description="Null when no readable text could be extracted for analysis.",
    )
    risk_score: int | None = Field(
        default=None,
        ge=0,
        le=100,
        description="Null when no readable text could be extracted for analysis.",
    )
    suspicious_indicators: list[str]
    explanation: str
    recommended_actions: list[str]
    analysis_provider: AnalysisProvider | None = Field(
        default=None,
        description="Null when AI analysis did not run (e.g., no readable text).",
    )
    is_fallback: bool = False
    disclaimer: str
    detected_language: LanguageCode | None = None
    is_romanized: bool = False
    detected_languages: list[LanguageCode] = Field(default_factory=list)
    confirmed_threats: list[str] = Field(default_factory=list)
    suspicious_characteristics: list[str] = Field(default_factory=list)
    informational_observations: list[str] = Field(default_factory=list)
    report_id: str | None = Field(
        default=None,
        description="UUID of the saved report when X-Client-Id is supplied and persistence succeeds.",
    )


class EmergencyAssistanceResponse(BaseModel):
    """Response payload for emergency cybercrime assistance."""

    success: bool = True
    category: EmergencyCategory
    title: str
    severity: SeverityLevel
    immediate_actions: list[str]
    recommended_actions: list[str]
    official_contacts: list[OfficialResource]
    official_resources: list[OfficialResource]
    disclaimer: str


class IncidentHelpRequest(BaseModel):
    """Request payload for 'What If I Already Clicked?' guidance.

    All fields are optional so users can seek help even with incomplete details.
    Do not submit passwords, OTPs, PINs, CVVs, or full card numbers.
    """

    incident_type: IncidentType | None = Field(
        default=None,
        description="Action performed after clicking a suspicious link, if known.",
    )
    details: str | None = Field(
        default=None,
        max_length=MAX_INCIDENT_DETAILS_LENGTH,
        description="Optional short description (do not include passwords, OTPs, PINs, or card numbers).",
    )
    money_lost: bool = Field(
        default=False,
        description="Set to true if any money was transferred or deducted.",
    )
    entered_credentials: bool = Field(
        default=False,
        description="Set to true if passwords, PINs, or login credentials were entered.",
    )
    entered_sensitive_info: bool = Field(
        default=False,
        description="Set to true if phone number, ID, or personal information was entered.",
    )
    downloaded_or_installed_app: bool = Field(
        default=False,
        description="Set to true if a suspicious file or app/APK was downloaded or installed.",
    )
    granted_remote_access: bool = Field(
        default=False,
        description="Set to true if screen-sharing or remote-access permissions were granted.",
    )

    @field_validator("details")
    @classmethod
    def clean_details(cls, value: str | None) -> str | None:
        """Trim optional details; convert whitespace-only text to None."""
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class UrlAnalysisRequest(BaseModel):
    """Request payload for real-time Android WebView URL safety analysis."""

    url: str = Field(
        ...,
        min_length=1,
        max_length=MAX_URL_LENGTH,
        description="URL candidate to inspect statically without fetching it.",
    )
    include_ai: bool = Field(
        default=False,
        description=(
            "When true, optionally escalate redacted URL metadata to Gemini "
            "with a tight timeout and automatic local-heuristic fallback."
        ),
    )

    @field_validator("url")
    @classmethod
    def validate_url_input(cls, value: str) -> str:
        """Trim surrounding whitespace and reject blank or control-character strings."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("URL must not be empty or whitespace only.")
        if any(ord(ch) < 32 or ord(ch) == 127 or ch in _BIDI_CONTROL_CHARS for ch in cleaned):
            raise ValueError("URL must not contain control or bidirectional override characters.")
        return cleaned


class UrlAnalysisResponse(BaseModel):
    """Response payload for static/hybrid URL safety analysis."""

    success: bool = True
    action: UrlAction
    risk_level: RiskLevel
    risk_score: int = Field(..., ge=0, le=100)
    scheme: str = Field(..., description="Lowercased URL scheme, or empty if missing.")
    normalized_host: str = Field(
        ...,
        description="Normalized ASCII/punycode hostname (empty for non-hierarchical schemes).",
    )
    sanitized_url: str = Field(
        ...,
        description="Normalized URL with query parameter values and fragments redacted.",
    )
    has_query_params: bool = False
    suspicious_indicators: list[str]
    explanation: str
    recommended_actions: list[str]
    analysis_provider: AnalysisProvider
    is_fallback: bool = False
    cached: bool = False
    disclaimer: str
    confirmed_threats: list[str] = Field(default_factory=list)
    suspicious_characteristics: list[str] = Field(default_factory=list)
    informational_observations: list[str] = Field(default_factory=list)
    report_id: str | None = Field(
        default=None,
        description="UUID of the saved report when X-Client-Id is supplied and persistence succeeds.",
    )


class IncidentHelpResponse(BaseModel):
    """Response payload for deterministic 'What If I Already Clicked?' guidance."""

    success: bool = True
    incident_type: IncidentType
    severity: SeverityLevel
    risk_level: RiskLevel
    immediate_actions: list[str]
    next_steps: list[str]
    what_not_to_do: list[str]
    evidence_to_preserve: list[str]
    official_contacts: list[OfficialResource]
    disclaimer: str


class ChatRole(str, Enum):
    """Allowed speaker roles in student chatbot conversation history."""

    USER = "user"
    ASSISTANT = "assistant"


class ChatTopic(str, Enum):
    """Supported student cyber safety chatbot topic categories."""

    SCAMS_PHISHING = "scams_phishing"
    INTERNSHIP_JOB = "internship_job"
    SCHOLARSHIP_FRAUD = "scholarship_fraud"
    OTP_BANKING = "otp_banking"
    SUSPICIOUS_LINKS = "suspicious_links"
    SOCIAL_MEDIA_SECURITY = "social_media_security"
    FINANCIAL_CYBERCRIME = "financial_cybercrime"
    GENERAL_SAFETY = "general_safety"


def _validate_safe_chat_text(value: str, field_label: str) -> str:
    """Trim chat text and reject blank, control, or Unicode BiDi override strings."""
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_label} must not be empty or whitespace only.")
    for ch in cleaned:
        code = ord(ch)
        if (code < 32 and ch not in {"\n", "\r", "\t"}) or code == 127 or ch in _BIDI_CONTROL_CHARS:
            raise ValueError(
                f"{field_label} must not contain unsafe control or bidirectional override characters."
            )
    return cleaned


class ChatHistoryItem(BaseModel):
    """Bounded prior conversation turn passed as untrusted context."""

    role: ChatRole
    content: str = Field(..., min_length=1, max_length=MAX_CHAT_MESSAGE_LENGTH)

    @field_validator("content")
    @classmethod
    def validate_content(cls, value: str) -> str:
        return _validate_safe_chat_text(value, "Chat history content")


class ChatRequest(BaseModel):
    """Request payload for the CyberShield AI student cyber safety chatbot."""

    message: str = Field(
        ...,
        min_length=1,
        max_length=MAX_CHAT_MESSAGE_LENGTH,
        description=(
            "Student question about online safety, scams, internships, scholarships, "
            "OTP/banking fraud, suspicious links, social media security, or cybercrime."
        ),
    )
    history: list[ChatHistoryItem] = Field(
        default_factory=list,
        max_length=MAX_CHAT_HISTORY_ITEMS,
        description="Optional recent conversation turns (up to 10 items).",
    )
    language_hint: LanguageCode | None = Field(
        default=None,
        description="Optional language hint (en, kn, hi, ta, te, mixed, or unknown).",
    )

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        return _validate_safe_chat_text(value, "Chat message")


class ChatResponse(BaseModel):
    """Response payload for the CyberShield AI student cyber safety chatbot."""

    success: bool = True
    reply: str
    topic: ChatTopic
    next_steps: list[str] = Field(default_factory=list)
    official_contacts: list[OfficialResource] = Field(default_factory=list)
    official_resources: list[OfficialResource] = Field(default_factory=list)
    suggested_questions: list[str] = Field(default_factory=list)
    detected_language: LanguageCode | None = None
    is_romanized: bool = False
    detected_languages: list[LanguageCode] = Field(default_factory=list)
    emergency_guidance_included: bool = False
    analysis_provider: AnalysisProvider
    is_fallback: bool = False
    disclaimer: str


class AnalysisType(str, Enum):
    """Supported persisted analysis report types."""

    MESSAGE = "message"
    SCREENSHOT = "screenshot"
    URL = "url"


class ReportSummaryItem(BaseModel):
    """Compact saved-report item returned by list endpoints."""

    id: str
    analysis_type: AnalysisType
    created_at: datetime
    risk_level: RiskLevel | None = None
    risk_score: int | None = Field(default=None, ge=0, le=100)
    url_action: UrlAction | None = None
    target_summary: str
    detected_language: LanguageCode | None = None
    analysis_provider: AnalysisProvider | None = None
    is_fallback: bool = False


class ReportDetailResponse(ReportSummaryItem):
    """Full redacted details for a single saved analysis report."""

    success: bool = True
    normalized_host: str | None = None
    scheme: str | None = None
    has_query_params: bool = False
    filename: str | None = None
    content_type: str | None = None
    file_size_bytes: int | None = None
    is_romanized: bool = False
    detected_languages: list[LanguageCode] = Field(default_factory=list)
    explanation: str
    suspicious_indicators: list[str] = Field(default_factory=list)
    confirmed_threats: list[str] = Field(default_factory=list)
    suspicious_characteristics: list[str] = Field(default_factory=list)
    informational_observations: list[str] = Field(default_factory=list)
    recommended_actions: list[str] = Field(default_factory=list)
    disclaimer: str


class ReportListResponse(BaseModel):
    """Paginated list of saved analysis reports scoped to a client UUID."""

    success: bool = True
    items: list[ReportSummaryItem]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class ReportSummaryResponse(BaseModel):
    """Aggregate report counts for the Reports dashboard."""

    success: bool = True
    total_reports: int = Field(..., ge=0)
    by_type: dict[str, int]
    by_risk_level: dict[str, int]
    average_risk_score: float | None = Field(
        default=None,
        ge=0.0,
        le=100.0,
        description="Mean risk score (rounded to 1 decimal place) across all non-null matching reports, or null if none exist.",
    )


class ReportDeleteResponse(BaseModel):
    """Confirmation payload after deleting a saved report."""

    success: bool = True
    deleted_id: str


class ReportBulkDeleteResponse(BaseModel):
    """Confirmation payload after deleting all saved reports for a client."""

    success: bool = True
    deleted_count: int = Field(..., ge=0)
