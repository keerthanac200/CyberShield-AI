"""Deterministic, explainable incident guidance for 'What If I Already Clicked?'."""

from app.models.schemas import (
    IncidentHelpRequest,
    IncidentHelpResponse,
    IncidentType,
    RiskLevel,
    SeverityLevel,
)
from app.services.emergency_service import get_verified_contacts, get_verified_resources

INCIDENT_DISCLAIMER = (
    "These priorities are initial safety guidance based on the details provided, "
    "not a definitive assessment of device or account compromise. "
    "Reporting does not guarantee recovery of money or account restoration. "
    "Never share passwords, OTPs, PINs, CVVs, or complete card details with CyberShield AI."
)

_SEVERITY_RANK: dict[SeverityLevel, int] = {
    SeverityLevel.LOW: 1,
    SeverityLevel.MEDIUM: 2,
    SeverityLevel.HIGH: 3,
    SeverityLevel.CRITICAL: 4,
}

_SEVERITY_TO_RISK: dict[SeverityLevel, RiskLevel] = {
    SeverityLevel.LOW: RiskLevel.LOW,
    SeverityLevel.MEDIUM: RiskLevel.MEDIUM,
    SeverityLevel.HIGH: RiskLevel.HIGH,
    SeverityLevel.CRITICAL: RiskLevel.CRITICAL,
}

_INCIDENT_GUIDANCE: dict[IncidentType, dict] = {
    IncidentType.CLICKED_LINK: {
        "severity": SeverityLevel.LOW,
        "immediate_actions": [
            "Close the suspicious website or browser tab immediately.",
            "Do not interact further with the page or open any pop-ups.",
        ],
        "next_steps": [
            "Check your downloads folder and remove any unexpected file without opening it.",
            "Monitor relevant email, social, or banking accounts over the next few days if anything looked unusual.",
            "Clicking a link alone does not automatically mean your device or account is compromised.",
        ],
        "what_not_to_do": [
            "Do not enter personal information, passwords, OTPs, or payment details.",
            "Do not download files or install applications prompted by the page.",
            "Do not call phone numbers shown on the suspicious website.",
        ],
        "evidence_to_preserve": [
            "Screenshot of the original message and sender phone number or email address.",
            "Copy of the suspicious link URL (do not open it again).",
            "Date and time you clicked the link.",
        ],
        "contact_keys": [],
        "resource_keys": ["cybercrime_portal"],
    },
    IncidentType.ENTERED_PERSONAL_INFO: {
        "severity": SeverityLevel.MEDIUM,
        "immediate_actions": [
            "Close the suspicious website or form immediately and stop sharing additional details.",
            "If you entered identity document numbers or sensitive personal data, note exactly which fields were submitted.",
        ],
        "next_steps": [
            "Be alert for follow-up scam calls, SMS messages, or phishing emails referencing the details you entered.",
            "Monitor your email, phone, and linked accounts for unexpected verification codes or profile changes.",
            "Report suspected misuse on the official National Cyber Crime Reporting Portal (https://cybercrime.gov.in/).",
        ],
        "what_not_to_do": [
            "Do not share OTPs, passwords, or banking information with anyone calling about the form you filled out.",
            "Do not send photos of ID documents over unverified messaging links.",
            "Do not trust callers claiming you must pay a fee to delete your submitted data.",
        ],
        "evidence_to_preserve": [
            "Screenshots of the website or form showing what fields were requested.",
            "Original message, ad, or email that led to the form.",
            "Any follow-up suspicious messages, emails, or caller numbers.",
        ],
        "contact_keys": [],
        "resource_keys": ["cybercrime_portal"],
    },
    IncidentType.SHARED_PASSWORD: {
        "severity": SeverityLevel.HIGH,
        "immediate_actions": [
            "Change the affected password immediately using the official website or mobile app.",
            "Sign out of all active devices and sessions on that account.",
            "Enable two-factor authentication (2FA) right away if it is not already active.",
        ],
        "next_steps": [
            "Change passwords on every other service where you reused the same or a similar password.",
            "Verify recovery email addresses, phone numbers, and security alerts were not changed.",
            "Report unauthorized account access at https://cybercrime.gov.in/ if misuse occurs.",
        ],
        "what_not_to_do": [
            "Do not share your new password, OTP, or PIN with anyone — including CyberShield AI.",
            "Do not use links inside the suspicious message to reset your password; open the official app directly.",
            "Do not ignore unexpected login notification emails or SMS alerts.",
        ],
        "evidence_to_preserve": [
            "Screenshots of the fake login page URL and original phishing message.",
            "Unfamiliar login alert emails or SMS timestamps.",
            "Records of any unauthorized changes or messages sent from the account.",
        ],
        "contact_keys": ["helpline_1930"],
        "resource_keys": ["cybercrime_portal"],
    },
    IncidentType.SHARED_OTP: {
        "severity": SeverityLevel.CRITICAL,
        "immediate_actions": [
            "Contact your bank, UPI provider, or affected service provider immediately through its official app, website, or card number.",
            "Check recent account activity and transactions right away; if money was deducted, call 1930 immediately.",
            "Change the password or MPIN of the affected account from a trusted device.",
        ],
        "next_steps": [
            "Revoke active sessions or linked devices and verify 2FA/recovery settings remain under your control.",
            "File a complaint on the official National Cyber Crime Reporting Portal (https://cybercrime.gov.in/).",
            "Ask your bank to temporarily block affected cards or UPI access if unauthorized activity is suspected.",
        ],
        "what_not_to_do": [
            "Do not share any follow-up OTPs, PINs, or CVVs — even if someone claims they are reversing a transaction.",
            "Do not trust callers offering paid 'cyber recovery' or refund services.",
            "Never enter or submit OTPs or passwords into CyberShield AI.",
        ],
        "evidence_to_preserve": [
            "SMS alert showing the OTP/verification prompt (keep private; share only with official authorities).",
            "Call logs, caller numbers, or chat screenshots of the request.",
            "Transaction reference numbers / UTRs if any money moved.",
        ],
        "contact_keys": ["helpline_1930"],
        "resource_keys": ["cybercrime_portal"],
    },
    IncidentType.SHARED_BANK_DETAILS: {
        "severity": SeverityLevel.CRITICAL,
        "immediate_actions": [
            "Contact your bank or payment provider immediately using the official number on your card or inside its official app.",
            "Block or freeze affected debit/credit cards, net banking, or UPI access immediately.",
            "Call the National Cyber Crime Helpline 1930 immediately if any unauthorized debit occurred.",
        ],
        "next_steps": [
            "File a complaint on the official National Cyber Crime Reporting Portal (https://cybercrime.gov.in/).",
            "Change your net banking password, UPI PIN, and linked email password.",
            "Review recent statements and enable instant SMS and email transaction alerts.",
        ],
        "what_not_to_do": [
            "Do not share OTPs, CVVs, ATM PINs, or full card numbers with anyone calling about the incident.",
            "Do not submit sensitive banking credentials to CyberShield AI.",
            "Do not call customer support numbers found in random web ads or SMS replies.",
        ],
        "evidence_to_preserve": [
            "Screenshots of the suspicious payment page or message requesting banking details.",
            "Bank SMS alerts, transaction IDs, and UTR numbers for any unauthorized debits.",
            "Date, time, and contact details of the suspected sender or caller.",
        ],
        "contact_keys": ["helpline_1930"],
        "resource_keys": ["cybercrime_portal"],
    },
    IncidentType.DOWNLOADED_FILE: {
        "severity": SeverityLevel.MEDIUM,
        "immediate_actions": [
            "Do not open, extract, or run the downloaded file.",
            "Delete the suspicious file from your downloads folder and empty the recycle bin/trash if applicable.",
        ],
        "next_steps": [
            "Scan your device using a trusted built-in security tool or qualified technical support.",
            "If you are unsure whether the file was opened, monitor key accounts for unusual activity.",
            "Report the source message or link on https://cybercrime.gov.in/ if it appears malicious.",
        ],
        "what_not_to_do": [
            "Do not double-click or install the file out of curiosity.",
            "Do not download unknown 'cleaner' or 'antivirus' apps from third-party links.",
            "Do not forward the suspicious file to others.",
        ],
        "evidence_to_preserve": [
            "Screenshot of the sender message, website link, and download filename (without opening the file).",
            "Date and time the file was downloaded.",
        ],
        "contact_keys": [],
        "resource_keys": ["cybercrime_portal"],
    },
    IncidentType.DOWNLOADED_APP: {
        "severity": SeverityLevel.HIGH,
        "immediate_actions": [
            "Disconnect the device from the internet (turn on Airplane Mode) if you suspect malicious or remote-access activity.",
            "Uninstall the suspicious app or APK where safe to do so.",
            "Review and revoke sensitive app permissions such as SMS, Accessibility, Contacts, and Install Unknown Apps.",
        ],
        "next_steps": [
            "Run a trusted security solution or consult qualified technical support to verify the device is clean.",
            "From a separate clean device, change passwords for email, banking, and UPI accounts used after installation.",
            "If unauthorized payments occurred, call 1930 immediately and report on https://cybercrime.gov.in/.",
        ],
        "what_not_to_do": [
            "Do not log into banking or UPI apps on the suspected device until it is checked or reset.",
            "Do not install unknown security or 'repair' APKs sent via chat or SMS.",
            "Do not grant new accessibility or screen-sharing permissions.",
        ],
        "evidence_to_preserve": [
            "App name, source message/link, and screenshots of permissions requested by the app.",
            "Any unusual SMS alerts, pop-ups, or transaction records.",
        ],
        "contact_keys": ["helpline_1930"],
        "resource_keys": ["cybercrime_portal"],
    },
    IncidentType.GRANTED_REMOTE_ACCESS: {
        "severity": SeverityLevel.CRITICAL,
        "immediate_actions": [
            "Disconnect the device from Wi-Fi and mobile data (enable Airplane Mode) immediately to cut off the remote session.",
            "End any active screen-sharing session, revoke remote-access/accessibility permissions, and uninstall the remote-access app.",
            "Contact your bank immediately using a separate trusted phone if financial apps or accounts may have been exposed.",
        ],
        "next_steps": [
            "Call the National Cyber Crime Helpline 1930 immediately if any money moved or banking apps were opened during the session.",
            "Using a separate clean device, change passwords/PINs for banking, UPI, and email accounts.",
            "File a complaint on https://cybercrime.gov.in/ and consult qualified technical support before reusing the device for banking.",
        ],
        "what_not_to_do": [
            "Do not reconnect to the internet while the suspicious remote-access app is still installed.",
            "Do not open banking apps or type passwords while screen sharing or remote control may be active.",
            "Do not follow instructions from callers claiming they need remote access to fix your account or issue a refund.",
        ],
        "evidence_to_preserve": [
            "Name of the remote-access app, session IDs if visible, and screenshots of caller numbers/messages.",
            "Exact date and time remote access was granted.",
            "Bank SMS alerts and transaction IDs / UTRs if any funds were transferred.",
        ],
        "contact_keys": ["helpline_1930"],
        "resource_keys": ["cybercrime_portal"],
    },
    IncidentType.TRANSFERRED_MONEY: {
        "severity": SeverityLevel.CRITICAL,
        "immediate_actions": [
            "Call the National Cyber Crime Helpline 1930 immediately to report the fraudulent transfer.",
            "Contact your bank or UPI provider immediately via its official app, website, or card helpline to report the transaction and secure your account.",
            "File a complaint on the official National Cyber Crime Reporting Portal (https://cybercrime.gov.in/).",
        ],
        "next_steps": [
            "Request blocking or temporary restriction of affected cards, accounts, or UPI handles if further loss is possible.",
            "Change banking, UPI, and email passwords/PINs if credentials may also have been exposed.",
            "Follow up using the acknowledgement number from your official complaint.",
        ],
        "what_not_to_do": [
            "Do not send additional money for 'refund processing', 'tax', or 'verification' fees.",
            "Do not trust anyone on social media or phone calls claiming they can recover money for a fee.",
            "Never share OTPs, PINs, or CVVs with anyone — including CyberShield AI.",
        ],
        "evidence_to_preserve": [
            "Transaction IDs, UTR numbers, payment date/time, and exact amount transferred.",
            "Recipient UPI ID, bank account number, or merchant details shown in the receipt.",
            "Screenshots of payment receipts, bank SMS alerts, ads, and all chats or call logs.",
        ],
        "contact_keys": ["helpline_1930"],
        "resource_keys": ["cybercrime_portal"],
    },
    IncidentType.UNSURE: {
        "severity": SeverityLevel.MEDIUM,
        "immediate_actions": [
            "Close the suspicious website, message, or file immediately and stop interacting with it.",
            "Disconnect from the internet briefly if you see unexpected pop-ups, remote prompts, or unfamiliar app activity.",
        ],
        "next_steps": [
            "Check browser history, recent downloads, installed apps, and recent bank/UPI SMS alerts to identify what happened.",
            "If you find that passwords, OTPs, banking details, or money were involved, re-submit with that specific situation for urgent steps.",
            "Report suspected cybercrime on https://cybercrime.gov.in/; call 1930 immediately if you discover unauthorized money loss.",
        ],
        "what_not_to_do": [
            "Do not re-open the suspicious link or call contact numbers listed in the message.",
            "Do not enter passwords, OTPs, or banking details to 'check' if your account is safe.",
            "Do not install unverified apps to scan your device.",
        ],
        "evidence_to_preserve": [
            "Screenshots of the original suspicious message, sender contact, and URL (do not open it).",
            "Timestamps of when you interacted with the message or link.",
            "Any unusual notifications, SMS alerts, or newly downloaded filenames.",
        ],
        "contact_keys": ["helpline_1930"],
        "resource_keys": ["cybercrime_portal"],
    },
}


def _dedupe_prepend(items: list[str], extra: list[str]) -> list[str]:
    """Prepend extra items while avoiding duplicate strings."""
    existing = set(items)
    return [item for item in extra if item not in existing] + items


def _dedupe_append(items: list[str], extra: list[str]) -> list[str]:
    """Append extra items while avoiding duplicate strings."""
    existing = set(items)
    return items + [item for item in extra if item not in existing]


def _resolve_incident_type(payload: IncidentHelpRequest) -> IncidentType:
    """Determine the primary incident situation when incident_type is omitted."""
    if payload.incident_type is not None:
        return payload.incident_type
    if payload.money_lost:
        return IncidentType.TRANSFERRED_MONEY
    if payload.granted_remote_access:
        return IncidentType.GRANTED_REMOTE_ACCESS
    if payload.entered_credentials:
        return IncidentType.SHARED_PASSWORD
    if payload.downloaded_or_installed_app:
        return IncidentType.DOWNLOADED_APP
    if payload.entered_sensitive_info:
        return IncidentType.ENTERED_PERSONAL_INFO
    return IncidentType.UNSURE


def build_incident_guidance(payload: IncidentHelpRequest) -> IncidentHelpResponse:
    """Build deterministic, prioritized incident guidance without calling external AI."""
    incident_type = _resolve_incident_type(payload)
    template = _INCIDENT_GUIDANCE[incident_type]

    severity: SeverityLevel = template["severity"]
    immediate_actions = list(template["immediate_actions"])
    next_steps = list(template["next_steps"])
    what_not_to_do = list(template["what_not_to_do"])
    evidence = list(template["evidence_to_preserve"])
    contact_keys = list(template["contact_keys"])
    resource_keys = list(template["resource_keys"])

    def escalate(target: SeverityLevel) -> None:
        nonlocal severity
        if _SEVERITY_RANK[target] > _SEVERITY_RANK[severity]:
            severity = target

    if payload.entered_sensitive_info and incident_type != IncidentType.ENTERED_PERSONAL_INFO:
        escalate(SeverityLevel.MEDIUM)
        next_steps = _dedupe_append(
            next_steps,
            ["Watch for follow-up scam calls or messages referencing the personal details you entered."],
        )

    if payload.downloaded_or_installed_app and incident_type not in {
        IncidentType.DOWNLOADED_APP,
        IncidentType.DOWNLOADED_FILE,
    }:
        escalate(SeverityLevel.HIGH)
        immediate_actions = _dedupe_prepend(
            immediate_actions,
            ["Do not open the suspicious file/app; uninstall it and revoke sensitive permissions if installed."],
        )

    if payload.entered_credentials and incident_type not in {
        IncidentType.SHARED_PASSWORD,
        IncidentType.SHARED_OTP,
    }:
        escalate(SeverityLevel.HIGH)
        immediate_actions = _dedupe_prepend(
            immediate_actions,
            ["Change any passwords you entered using the official app or website and enable 2FA."],
        )

    if payload.granted_remote_access and incident_type != IncidentType.GRANTED_REMOTE_ACCESS:
        escalate(SeverityLevel.CRITICAL)
        immediate_actions = _dedupe_prepend(
            immediate_actions,
            ["Disconnect from the internet immediately and uninstall any remote-access or screen-sharing app."],
        )
        if "helpline_1930" not in contact_keys:
            contact_keys.insert(0, "helpline_1930")

    if payload.money_lost and incident_type != IncidentType.TRANSFERRED_MONEY:
        escalate(SeverityLevel.CRITICAL)
        immediate_actions = _dedupe_prepend(
            immediate_actions,
            [
                "Call the National Cyber Crime Helpline 1930 immediately to report the financial loss.",
                "Contact your bank or payment provider through its official channel to block or secure payment instruments.",
            ],
        )
        evidence = _dedupe_prepend(
            evidence,
            ["Transaction IDs, UTR numbers, recipient details, and bank SMS alerts for the transfer."],
        )
        if "helpline_1930" not in contact_keys:
            contact_keys.insert(0, "helpline_1930")

    # Combine verified official contacts (e.g., 1930) and portal (cybercrime.gov.in) cleanly.
    official_contacts = get_verified_contacts(contact_keys) + get_verified_resources(resource_keys)

    return IncidentHelpResponse(
        success=True,
        incident_type=incident_type,
        severity=severity,
        risk_level=_SEVERITY_TO_RISK[severity],
        immediate_actions=immediate_actions,
        next_steps=next_steps,
        what_not_to_do=what_not_to_do,
        evidence_to_preserve=evidence,
        official_contacts=official_contacts,
        disclaimer=INCIDENT_DISCLAIMER,
    )
