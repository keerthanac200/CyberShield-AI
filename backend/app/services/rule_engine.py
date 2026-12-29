"""Explainable rule-based scam detection fallback for CyberShield AI."""

import re
from dataclasses import dataclass

from app.models.schemas import AnalysisProvider, RiskLevel, ScamAnalysisResult

UNCERTAINTY_DISCLAIMER = (
    "Automated analysis is probabilistic and cannot guarantee that a message is "
    "safe or fraudulent. Always verify senders, links, and payment requests independently."
)

_MAX_RISK_SCORE = 100
_MIN_RISK_SCORE = 0


@dataclass(frozen=True)
class _Rule:
    """Weighted regex detection rule with user-facing explanation and advice."""

    indicator: str
    weight: int
    pattern: re.Pattern[str]
    recommendation: str


SHORT_URL_DOMAINS: tuple[str, ...] = (
    "bit.ly",
    "tinyurl.com",
    "t.co",
    "rb.gy",
    "shorturl.at",
    "is.gd",
    "cutt.ly",
    "goo.gl",
    "ow.ly",
    "tiny.cc",
    "bitly.com",
    "rebrand.ly",
    "lnkd.in",
    "buff.ly",
    "bl.ink",
    "short.io",
    "s.id",
    "v.gd",
    "clck.ru",
)
SUSPICIOUS_TLDS: tuple[str, ...] = (
    "xyz",
    "top",
    "tk",
    "ml",
    "ga",
    "cf",
    "gq",
    "click",
    "zip",
    "shop",
    "online",
    "live",
    "vip",
)

_SHORT_URL_EXACT = "(?:" + "|".join(re.escape(domain) for domain in SHORT_URL_DOMAINS) + ")"
_SUSPICIOUS_TLD_PATTERN = "(?:" + "|".join(re.escape(tld) for tld in SUSPICIOUS_TLDS) + ")"
_SHORT_URL_OCR_PREFIX = (
    r"(?:bit[\s.,:]+ly|tiny\s*url[\s.,:]+com|short\s*url[\s.,:]+at|"
    r"rebrand[\s.,:]+ly|cutt[\s.,:]+ly|rb[\s.,:]+gy|is[\s.,:]+gd|"
    r"goo[\s.,:]+gl|ow[\s.,:]+ly|tiny[\s.,:]+cc|lnkd[\s.,:]+in|clck[\s.,:]+ru)"
)
_SUSPICIOUS_LINK_INDICATOR = "Contains a suspicious, shortened, IP-based, or unencrypted link"
_CASHBACK_INDICATOR = "Promotes a cashback, reward, or promotional claim offer"
_URGENCY_INDICATOR = "Uses urgent threats or high-pressure language"
_CLICK_CTA_INDICATOR = "Urgently prompts you to click or tap a link"
_COMBO_INDICATOR = (
    "Combines a cashback/reward offer, shortened URL, and urgent or click-now pressure"
)

_RULES: tuple[_Rule, ...] = (
    _Rule(
        indicator="Requests an OTP or one-time verification code",
        weight=35,
        pattern=re.compile(
            r"\b(?:share|send|enter|provide|tell|forward|verify)\b[^.!?\n]{0,30}\b(?:otp|one[- ]time password|verification code|security code)\b"
            r"|\b(?:otp|one[- ]time password)\b[^.!?\n]{0,20}\b(?:required|urgent|share|send|code)\b",
            re.IGNORECASE,
        ),
        recommendation="Never share OTPs or verification codes with anyone.",
    ),
    _Rule(
        indicator="Requests a password, PIN, or login credentials",
        weight=35,
        pattern=re.compile(
            r"\b(?:share|send|enter|confirm|update|reset|verify)\b[^.!?\n]{0,25}\b(?:password|passcode|mpin|upi pin|atm pin|cvv|login credentials)\b",
            re.IGNORECASE,
        ),
        recommendation="Do not enter or share passwords, PINs, or CVVs via links or messages.",
    ),
    _Rule(
        indicator="Requests sensitive banking or card details",
        weight=30,
        pattern=re.compile(
            r"\b(?:card number|bank account|account number|ifsc|credit card|debit card|net ?banking)\b[^.!?\n]{0,30}\b(?:details|number|verify|update|share|confirm|submit)\b"
            r"|\b(?:share|send|enter|submit|verify|update)\b[^.!?\n]{0,25}\b(?:card details|card number|bank details|banking details|account number|ifsc|upi id|cvv)\b",
            re.IGNORECASE,
        ),
        recommendation="Never share bank account, card, or UPI credentials through unverified messages.",
    ),
    _Rule(
        indicator="Requests to install an unknown app or remote-access tool",
        weight=35,
        pattern=re.compile(
            r"\b(?:download|install)\b[^.!?\n]{0,30}\b(?:apk|app|application|anydesk|teamviewer|quicksupport|rustdesk)\b",
            re.IGNORECASE,
        ),
        recommendation="Do not install APK files or remote-access apps requested by strangers.",
    ),
    _Rule(
        indicator="Fake account-blocking, KYC, or suspension warning",
        weight=25,
        pattern=re.compile(
            r"\b(?:account|card|upi|wallet|sim|pan|kyc)\b[^.!?\n]{0,35}\b(?:blocked|suspended|deactivated|frozen|expired|terminated|closed)\b"
            r"|\bkyc\b[^.!?\n]{0,25}\b(?:update|pending|expired|verify)\b",
            re.IGNORECASE,
        ),
        recommendation="Verify account or KYC alerts directly inside the official app or website.",
    ),
    _Rule(
        indicator="Requests advance payment or urgent money transfer",
        weight=28,
        pattern=re.compile(
            r"\b(?:pay|send|transfer)\b[^.!?\n]{0,30}\b(?:registration fee|processing fee|security deposit|advance fee|money|amount|rs\.?|inr|₹|\$)\b"
            r"|\b(?:registration fee|processing fee|advance payment|security deposit)\b",
            re.IGNORECASE,
        ),
        recommendation="Do not transfer money or pay advance fees to unverified contacts or recruiters.",
    ),
    _Rule(
        indicator="Prize, lottery, or unrealistic reward claim",
        weight=25,
        pattern=re.compile(
            r"\b(?:congratulations|you have won|winner|lottery|lucky draw|jackpot|claim your prize|free gift|cash prize)\b",
            re.IGNORECASE,
        ),
        recommendation="Be skeptical of unexpected prize or lottery wins; never pay to claim a reward.",
    ),
    _Rule(
        indicator=_CASHBACK_INDICATOR,
        weight=16,
        pattern=re.compile(
            r"\b(?:cash\s*back|reward\s*(?:points?|offer|cash|bonus)|upi\s+cash\s*back|"
            r"scratch\s+card|free\s+(?:recharge|voucher|coupon|data)|"
            r"claim\s+(?:your\s+)?(?:reward|bonus|voucher|offer|rs\.?|inr|₹))\b",
            re.IGNORECASE,
        ),
        recommendation="Check cashback or reward offers directly inside the official app instead of following message links.",
    ),
    _Rule(
        indicator=_URGENCY_INDICATOR,
        weight=18,
        pattern=re.compile(
            r"\b(?:immediately|urgent|act now|within \d+ ?(?:hours?|hrs?|minutes?|mins?)|"
            r"final warning|last chance|legal action|arrest|police case|"
            r"limited[- ]time|hurry|expires?\s+(?:today|soon|in\s+\d+)|"
            r"(?:only\s+)?today\s+only|offer\s+ends|ending\s+soon|don'?t\s+miss|"
            r"claim\s+(?:fast|now|before)|few\s+(?:hours?|minutes?|mins?)\s+left)\b",
            re.IGNORECASE,
        ),
        recommendation="Pause and verify independently instead of reacting to urgent deadlines, limited-time offers, or threats.",
    ),
    _Rule(
        indicator=_CLICK_CTA_INDICATOR,
        weight=14,
        pattern=re.compile(
            r"\b(?:click|tap|open)\s+(?:here|now|fast|immediately|below|the\s+link|this\s+link|link\s+(?:below|now|here))\b",
            re.IGNORECASE,
        ),
        recommendation="Avoid clicking or tapping urgent link prompts; navigate to official websites or apps manually.",
    ),
    _Rule(
        indicator=_SUSPICIOUS_LINK_INDICATOR,
        weight=22,
        pattern=re.compile(
            r"https?://(?:\d{1,3}\.){3}\d{1,3}(?:[:/]|$)"
            rf"|\b{_SHORT_URL_EXACT}(?:\s*[/\\]\s*\S+|\b)"
            rf"|\b{_SHORT_URL_OCR_PREFIX}(?:\s*[/\\|]\s*[A-Za-z0-9_-]+|l[A-Za-z0-9_-]+)"
            r"|\bhttp\s*[:;]?\s*[/\\lI|]{2}\s*[A-Za-z0-9]\S*"
            rf"|\b[a-z0-9-]+\.{_SUSPICIOUS_TLD_PATTERN}\b",
            re.IGNORECASE,
        ),
        recommendation="Avoid opening shortened, obfuscated, unencrypted (HTTP), IP-based, or unfamiliar links.",
    ),
    _Rule(
        indicator="Contains a generic web link (not proof of a scam by itself)",
        weight=5,
        pattern=re.compile(r"https://\S+", re.IGNORECASE),
        recommendation="Check the link domain carefully and visit official sites by typing the address manually.",
    ),
    _Rule(
        indicator="Mentions a guaranteed return, task job, or easy-money offer",
        weight=18,
        pattern=re.compile(
            r"\b(?:guaranteed returns?|double your money|earn\s+(?:rs\.?|inr|₹|\$)?\s*\d+[^.!?\n]{0,20}(?:daily|per day)|work from home[^.!?\n]{0,25}no experience|part[- ]time job[^.!?\n]{0,25}daily)\b",
            re.IGNORECASE,
        ),
        recommendation="Independently verify job or investment offers promising unusually high or guaranteed returns.",
    ),
)


def score_to_risk_level(score: int) -> RiskLevel:
    """Map a normalized 0–100 risk score to a RiskLevel enum."""
    clamped = max(_MIN_RISK_SCORE, min(_MAX_RISK_SCORE, int(score)))
    if clamped >= 75:
        return RiskLevel.CRITICAL
    if clamped >= 50:
        return RiskLevel.HIGH
    if clamped >= 25:
        return RiskLevel.MEDIUM
    return RiskLevel.LOW


def analyze_with_rules(text: str, *, is_fallback: bool = True) -> ScamAnalysisResult:
    """Analyze message text using explainable regex rules and weighted scoring."""
    matched_indicators: list[str] = []
    recommendations: list[str] = []
    total_score = 0
    has_suspicious_link = False

    for rule in _RULES:
        # Avoid double-counting the generic HTTPS link rule when a stronger link rule matched.
        if rule.weight == 5 and has_suspicious_link:
            continue
        if rule.pattern.search(text):
            matched_indicators.append(rule.indicator)
            total_score += rule.weight
            if rule.recommendation not in recommendations:
                recommendations.append(rule.recommendation)
            if rule.indicator == _SUSPICIOUS_LINK_INDICATOR:
                has_suspicious_link = True

    # Escalate when a cashback/reward lure, shortened/suspicious link, and urgency/click-CTA combine.
    indicator_set = set(matched_indicators)
    if (
        _CASHBACK_INDICATOR in indicator_set
        and _SUSPICIOUS_LINK_INDICATOR in indicator_set
        and (_URGENCY_INDICATOR in indicator_set or _CLICK_CTA_INDICATOR in indicator_set)
    ):
        matched_indicators.append(_COMBO_INDICATOR)
        total_score += 15
        combo_rec = "Do not claim UPI cashback through shortened or external links; verify offers inside your official payment app."
        if combo_rec not in recommendations:
            recommendations.append(combo_rec)

    score = max(_MIN_RISK_SCORE, min(_MAX_RISK_SCORE, total_score))
    risk_level = score_to_risk_level(score)

    if matched_indicators:
        count = len(matched_indicators)
        indicator_word = "indicator" if count == 1 else "indicators"
        explanation = (
            f"Rule-based analysis detected {count} potential scam {indicator_word} "
            f"(score {score}/100, {risk_level.value} risk). Review the listed patterns carefully."
        )
    else:
        explanation = (
            "Rule-based analysis did not detect common scam phrases in this message. "
            "No indicators found does not guarantee the message is safe."
        )
        recommendations.append(
            "Verify the sender through an official channel before clicking links, replying, or sharing information."
        )

    if score >= 50:
        recommendations.append(
            "If you have already lost money or shared banking/OTP details, call 1930 (India) immediately and report at https://cybercrime.gov.in/."
        )

    return ScamAnalysisResult(
        risk_level=risk_level,
        risk_score=score,
        suspicious_indicators=matched_indicators,
        explanation=explanation,
        recommended_actions=recommendations,
        analysis_provider=AnalysisProvider.RULE_BASED,
        is_fallback=is_fallback,
        disclaimer=UNCERTAINTY_DISCLAIMER,
    )
