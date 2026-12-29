"""Regional-language & Romanised scam detection rules for CyberShield AI.

Covers:
- Kannada (native script + Kanglish)
- Hindi (Devanagari + Hinglish)
- Tamil (native script + Tanglish)
- Telugu (native script + Teluglish)

Important regex invariant:
- Python's `\\b` treats Indic combining vowel signs/matras/virama as non-word
  characters (`\\W`), so native-script patterns NEVER use `\\b` boundaries.
- Every rule maps to the same canonical category IDs used in `rule_engine.py`
  so code-mixed messages (e.g., Kannada + English) deduplicate per category
  instead of double-counting the same scam indicator.
"""

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class MultilingualRule:
    """Weighted regional-language rule mapped to a canonical scam category."""

    category: str
    indicator: str
    weight: int
    pattern: re.Pattern[str]
    recommendation: str


# Shared canonical category IDs (must match rule_engine.py).
CAT_OTP = "otp_request"
CAT_CREDENTIALS = "credentials"
CAT_BANKING = "banking_details"
CAT_INSTALL_APP = "install_app"
CAT_KYC_BLOCK = "kyc_block"
CAT_ADVANCE_PAYMENT = "advance_payment"
CAT_PRIZE_LOTTERY = "prize_lottery"
CAT_CASHBACK = "cashback_reward"
CAT_URGENCY = "urgency"
CAT_CLICK_CTA = "click_cta"
CAT_JOB_INVESTMENT = "job_investment"

_OTP_IND = "Requests an OTP or one-time verification code"
_OTP_REC = "Never share OTPs or verification codes with anyone."

_CRED_IND = "Requests a password, PIN, or login credentials"
_CRED_REC = "Do not enter or share passwords, PINs, or CVVs via links or messages."

_BANK_IND = "Requests sensitive banking or card details"
_BANK_REC = "Never share bank account, card, or UPI credentials through unverified messages."

_APP_IND = "Requests to install an unknown app or remote-access tool"
_APP_REC = "Do not install APK files or remote-access apps requested by strangers."

_KYC_IND = "Fake account-blocking, KYC, or suspension warning"
_KYC_REC = "Verify account or KYC alerts directly inside the official app or website."

_PAY_IND = "Requests advance payment or urgent money transfer"
_PAY_REC = "Do not transfer money or pay advance fees to unverified contacts or recruiters."

_PRIZE_IND = "Prize, lottery, or unrealistic reward claim"
_PRIZE_REC = "Be skeptical of unexpected prize or lottery wins; never pay to claim a reward."

_CASHBACK_IND = "Promotes a cashback, reward, or promotional claim offer"
_CASHBACK_REC = "Check cashback or reward offers directly inside the official app instead of following message links."

_URGENCY_IND = "Uses urgent threats or high-pressure language"
_URGENCY_REC = "Pause and verify independently instead of reacting to urgent deadlines, limited-time offers, or threats."

_CLICK_IND = "Urgently prompts you to click or tap a link"
_CLICK_REC = "Avoid clicking or tapping urgent link prompts; navigate to official websites or apps manually."

_JOB_IND = "Mentions a guaranteed return, task job, or easy-money offer"
_JOB_REC = "Independently verify job or investment offers promising unusually high or guaranteed returns."

MULTILINGUAL_RULES: tuple[MultilingualRule, ...] = (
    # --- OTP / Verification Code Requests ---
    MultilingualRule(
        category=CAT_OTP,
        indicator=_OTP_IND,
        weight=35,
        pattern=re.compile(
            # Hindi native
            r"(?:ओटीपी|otp|वन[- ]टाइम पासवर्ड|सत्यापन कोड)[^.!?\n।]{0,35}(?:बता|भेज|शेयर|साझा|दर्ज|दें|दीजिए|दो|वेरिफाई)"
            r"|(?:बता|भेज|शेयर|साझा|दर्ज)[^.!?\n।]{0,25}(?:ओटीपी|सत्यापन कोड)"
            # Kannada native
            r"|(?:ಒಟಿಪಿ|otp|ಓಟಿಪಿ|ಪರಿಶೀಲನಾ ಕೋಡ್)[^.!?\n।]{0,35}(?:ಹೇಳಿ|ಕಳುಹಿಸಿ|ಹಂಚಿಕೊಳ್ಳಿ|ಶೇರ್|ನೀಡಿ|ಕೊಡಿ|ನಮೂದಿಸಿ)"
            r"|(?:ಹೇಳಿ|ಕಳುಹಿಸಿ|ಹಂಚಿಕೊಳ್ಳಿ|ನೀಡಿ|ಕೊಡಿ)[^.!?\n।]{0,25}(?:ಒಟಿಪಿ|ಓಟಿಪಿ)"
            # Tamil native
            r"|(?:ஓடிபி|otp|ஒருமுறை கடவுச்சொல்|சரிபார்ப்பு குறியீடு)[^.!?\n।]{0,35}(?:அனுப்பு|பகிர்|சொல்லு|கொடு|உள்ளிடு|தெரிவி)"
            # Telugu native
            r"|(?:ఓటీపీ|otp|ఒకసారి పాస్‌వర్డ్|ధృవీకరణ కోడ్)[^.!?\n।]{0,35}(?:పంప|చెప్ప|షేర్|ఇవ్వ|నమోదు)"
            # Romanised (Hinglish, Kanglish, Tanglish, Teluglish)
            r"|\b(?:otp|verification code)\b[^.!?\n]{0,30}\b(?:batao|bataiye|bhejo|bhejiye|bhejein|do|dijiye|kodi|kalisi|heli|kudunga|kodunga|anuppunga|anupu|sollunga|pampandi|pampinchandi|cheppandi|ivvandi|share\s+(?:karo|kijiye|madi|maadi|pannunga|cheyandi|cheyyandi))\b"
            r"|\b(?:batao|bhejo|bhejiye|kalisi|kodi|anuppunga|pampandi|ivvandi)\b[^.!?\n]{0,25}\b(?:otp|code)\b",
            re.IGNORECASE,
        ),
        recommendation=_OTP_REC,
    ),
    # --- Password / PIN / CVV Requests ---
    MultilingualRule(
        category=CAT_CREDENTIALS,
        indicator=_CRED_IND,
        weight=35,
        pattern=re.compile(
            # Hindi
            r"(?:पासवर्ड|पिन|एमपिन|सीवीवी|pin|mpin|cvv)[^.!?\n।]{0,30}(?:बता|भेज|शेयर|साझा|दर्ज|अपडेट|रीसेट)"
            # Kannada
            r"|(?:ಪಾಸ್‌ವರ್ಡ್|ಪಾಸ್ವರ್ಡ್|ಪಿನ್|ಎಂಪಿನ್|ಸಿವಿವಿ|pin|mpin|cvv)[^.!?\n।]{0,30}(?:ಹೇಳಿ|ಕಳುಹಿಸಿ|ಹಂಚಿಕೊಳ್ಳಿ|ನೀಡಿ|ಕೊಡಿ|ನಮೂದಿಸಿ|ಅಪ್ಡೇಟ್)"
            # Tamil
            r"|(?:கடவுச்சொல்|பின்|எம்பின்|சிவிவி|pin|mpin|cvv)[^.!?\n।]{0,30}(?:அனுப்பு|பகிர்|சொல்லு|கொடு|உள்ளிடு|மாற்று)"
            # Telugu
            r"|(?:పాస్‌వర్డ్|పాస్వర్డ్|పిన్|ఎంపిన్|సివివి|pin|mpin|cvv)[^.!?\n।]{0,30}(?:పంప|చెప్ప|షేర్|ఇవ్వ|నమోదు|అప్డేట్)"
            # Romanised
            r"|\b(?:password|pin|mpin|upi\s+pin|atm\s+pin|cvv)\b[^.!?\n]{0,25}\b(?:batao|bhejo|bhejiye|dalo|daalo|kalisi|kodi|hakkisi|nodi|anuppunga|pannunga|pampandi|cheppandi|ivvandi|enter\s+(?:karo|madi|maadi|pannunga|cheyandi))\b",
            re.IGNORECASE,
        ),
        recommendation=_CRED_REC,
    ),
    # --- Sensitive Banking / Card Details ---
    MultilingualRule(
        category=CAT_BANKING,
        indicator=_BANK_IND,
        weight=30,
        pattern=re.compile(
            # Hindi
            r"(?:बैंक खाता|खाता नंबर|कार्ड नंबर|बैंक विवरण|आईएफएससी|क्रेडिट कार्ड|डेबिट कार्ड)[^.!?\n।]{0,30}(?:बता|भेज|शेयर|दर्ज|अपडेट|सत्यापित|जमा)"
            # Kannada
            r"|(?:ಬ್ಯಾಂಕ್ ಖಾತೆ|ಖಾತೆ ಸಂಖ್ಯೆ|ಕಾರ್ಡ್ ಸಂಖ್ಯೆ|ಬ್ಯಾಂಕ್ ವಿವರ|ಐಎಫ್‌ಎಸ್‌ಸಿ)[^.!?\n।]{0,30}(?:ಕಳುಹಿಸಿ|ಹೇಳಿ|ನೀಡಿ|ಕೊಡಿ|ನಮೂದಿಸಿ|ಅಪ್ಡೇಟ್|ಹಂಚಿಕೊಳ್ಳಿ)"
            # Tamil
            r"|(?:வங்கி கணக்கு|கணக்கு எண்|அட்டை எண்|வங்கி விவரம்|கிரெடிட் கார்டு|டெபிட் கார்டு)[^.!?\n।]{0,30}(?:அனுப்பு|பகிர்|சொல்லு|கொடு|உள்ளிடு|புதுப்பி)"
            # Telugu
            r"|(?:బ్యాంకు ఖాతా|బ్యాంక్ ఖాతా|ఖాతా సంఖ్య|కార్డు నంబర్|బ్యాంక్ వివరాలు)[^.!?\n।]{0,30}(?:పంప|చెప్ప|షేర్|ఇవ్వ|నమోదు|అప్డేట్)"
            # Romanised
            r"|\b(?:bank\s+(?:khata|khate|khatha|details|account)|card\s+number|account\s+number|ifsc)\b[^.!?\n]{0,25}\b(?:batao|bhejo|bhejiye|kalisi|kodi|anuppunga|pampandi|ivvandi|update\s+(?:karo|madi|maadi|pannunga|cheyandi)|verify\s+(?:karo|madi|maadi|pannunga|cheyandi))\b",
            re.IGNORECASE,
        ),
        recommendation=_BANK_REC,
    ),
    # --- Unknown APK / Remote Access App Install ---
    MultilingualRule(
        category=CAT_INSTALL_APP,
        indicator=_APP_IND,
        weight=35,
        pattern=re.compile(
            # Hindi
            r"(?:डाउनलोड|इंस्टॉल)[^.!?\n।]{0,30}(?:ऐप|एप्लिकेशन|एपीके|apk|anydesk|teamviewer|quicksupport|rustdesk)"
            r"|(?:ऐप|एपीके|apk|anydesk|teamviewer)[^.!?\n।]{0,25}(?:डाउनलोड|इंस्टॉल)"
            # Kannada
            r"|(?:ಡೌನ್‌ಲೋಡ್|ಡೌನ್ಲೋಡ್|ಇನ್‌ಸ್ಟಾಲ್|ಇನ್ಸ್ಟಾಲ್)[^.!?\n।]{0,30}(?:ಆಪ್|ಆ್ಯಪ್|ಎಪಿಕೆ|apk|anydesk|teamviewer)"
            r"|(?:ಆಪ್|ಆ್ಯಪ್|ಎಪಿಕೆ|apk|anydesk|teamviewer)[^.!?\n।]{0,25}(?:ಡೌನ್‌ಲೋಡ್|ಡೌನ್ಲೋಡ್|ಇನ್‌ಸ್ಟಾಲ್|ಇನ್ಸ್ಟಾಲ್)"
            # Tamil
            r"|(?:பதிவிறக்க|இன்ஸ்டால்|நிறுவ)[^.!?\n।]{0,30}(?:செயலி|ஆப்|apk|anydesk|teamviewer)"
            # Telugu
            r"|(?:డౌన్‌లోడ్|డౌన్లోడ్|ఇన్‌స్టాల్|ఇన్స్టాల్)[^.!?\n।]{0,30}(?:యాప్|అప్లికేషన్|apk|anydesk|teamviewer)"
            # Romanised
            r"|\b(?:apk|app|anydesk|teamviewer|quicksupport|rustdesk)\b[^.!?\n]{0,25}\b(?:download|install)\s+(?:karo|karein|kijiye|madi|maadi|pannunga|cheyandi|cheyyandi)\b",
            re.IGNORECASE,
        ),
        recommendation=_APP_REC,
    ),
    # --- Fake Account Blocking / KYC Warning ---
    MultilingualRule(
        category=CAT_KYC_BLOCK,
        indicator=_KYC_IND,
        weight=25,
        pattern=re.compile(
            # Hindi native
            r"(?:खाता|अकाउंट|कार्ड|केवाईसी|kyc|सिम|यूपीआई|पैन)[^.!?\n।]{0,40}(?:बंद|ब्लॉक|निलंबित|सस्पेंड|निष्क्रिय|रद्द|समाप्त|अवरुद्ध|लंबित|अपडेट|सत्याप)"
            # Kannada native
            r"|(?:ಖಾತೆ|ಅಕೌಂಟ್|ಕಾರ್ಡ್|ಕೆವೈಸಿ|kyc|ಸಿಮ್|ಯುಪಿಐ|ಬ್ಯಾಂಕ್)[^.!?\n।]{0,40}(?:ಬ್ಲಾಕ್|ಸ್ಥಗಿತ|ಬಂದ್|ರದ್ದು|ಮುಕ್ತಾಯ|ನಿಷ್ಕ್ರಿಯ|ಅಪ್‌ಡೇಟ್|ಅಪ್ಡೇಟ್|ಪರಿಶೀಲ)"
            # Tamil native
            r"|(?:கணக்கு|வங்கி|அட்டை|கார்டு|கேஒய்சி|kyc|சிம்|யுபிஐ)[^.!?\n।]{0,40}(?:முடக்க|தடை|நிறுத்த|காலாவதி|ரத்து|புதுப்பி|சரிபார்)"
            # Telugu native
            r"|(?:ఖాతా|అకౌంట్|కార్డు|కేవైసీ|kyc|సిమ్|యూపీఐ|బ్యాంక్)[^.!?\n।]{0,40}(?:బ్లాక్|నిలిపి|మూసివే|రద్దు|గడువు|అప్‌డేట్|అప్డేట్|ధృవీక)"
            # Romanised (Hinglish, Kanglish, Tanglish, Teluglish)
            r"|\b(?:khata|khate|khatha|account|bank|card|kyc|sim|upi)\b[^.!?\n]{0,35}\b(?:band|banda|bandagide|block|blocked|block\s+ho\s+jayega|block\s+ho\s+gaya|block\s+agide|block\s+aagide|block\s+aagidum|block\s+avutundi|block\s+aipotundi|mudakkapadum|mudakkappadum|suspended|expire|expired|pending|update\s+(?:karo|karein|kijiye|madi|maadi|pannunga|cheyandi|cheyyandi))\b",
            re.IGNORECASE,
        ),
        recommendation=_KYC_REC,
    ),
    # --- Advance Payment / Urgent Money Transfer ---
    MultilingualRule(
        category=CAT_ADVANCE_PAYMENT,
        indicator=_PAY_IND,
        weight=28,
        pattern=re.compile(
            # Hindi
            r"(?:पंजीकरण शुल्क|प्रोसेसिंग फीस|सुरक्षा जमा|अग्रिम शुल्क|रजिस्ट्रेशन फीस|फीस|पैसे|रुपये)[^.!?\n।]{0,30}(?:भेज|जमा|भुगतान|ट्रांसफर|पे)"
            r"|(?:भुगतान|ट्रांसफर|जमा|भेज)[^.!?\n।]{0,25}(?:शुल्क|फीस|अग्रिम|रुपये|पैसे)"
            # Kannada
            r"|(?:ನೋಂದಣಿ ಶುಲ್ಕ|ಪ್ರೊಸೆಸಿಂಗ್ ಶುಲ್ಕ|ಮುಂಗಡ ಹಣ|ಶುಲ್ಕ|ಹಣ|ದುಡ್ಡು)[^.!?\n।]{0,30}(?:ಪಾವತಿಸಿ|ಕಳುಹಿಸಿ|ವರ್ಗಾಯಿಸಿ|ಕಟ್ಟಿ|ಹಾಕಿ)"
            # Tamil
            r"|(?:பதிவு கட்டணம்|செயலாக்க கட்டணம்|முன்பணம்|கட்டணம்|பணம்)[^.!?\n।]{0,30}(?:செலுத்து|அனுப்பு|மாற்று|கட்டு)"
            # Telugu
            r"|(?:రిజిస్ట్రేషన్ ఫీజు|ప్రాసెసింగ్ ఫీజు|ముందస్తు రుసుము|ఫీజు|డబ్బు|డబ్బులు)[^.!?\n।]{0,30}(?:చెల్లించ|పంప|బదిలీ|కట్ట)"
            # Romanised
            r"|\b(?:registration\s+fee|processing\s+fee|advance\s+(?:fee|payment)|kattanam|paisa|paise|duddu|hana|panam|dabbu|dabbulu|fee)\b[^.!?\n]{0,25}\b(?:bhejo|bhejiye|jama|pay\s+(?:karo|kijiye|madi|maadi|pannunga|cheyandi)|kalisi|katti|anuppunga|kattunga|pampandi|kattali)\b"
            r"|\b(?:bhejo|bhejiye|kalisi|anuppunga|pampandi)\b[^.!?\n]{0,20}\b(?:rs\.?|inr|₹)?\s*\d+\b",
            re.IGNORECASE,
        ),
        recommendation=_PAY_REC,
    ),
    # --- Prize / Lottery / Unrealistic Reward ---
    MultilingualRule(
        category=CAT_PRIZE_LOTTERY,
        indicator=_PRIZE_IND,
        weight=25,
        pattern=re.compile(
            # Hindi
            r"(?:बधाई हो|इनाम|ईनाम|लॉटरी|लकी ड्रॉ|जैकपॉट|जीत(?:े|ा|ी) हैं|मुफ्त उपहार)"
            # Kannada
            r"|(?:ಅಭಿನಂದನೆಗಳು|ಬಹುಮಾನ|ಲಾಟರಿ|ಲಕ್ಕಿ ಡ್ರಾ|ಗೆದ್ದಿದ್ದೀರಿ|ಉಚಿತ ಉಡುಗೊರೆ|ನಗದು ಬಹುಮಾನ)"
            # Tamil
            r"|(?:வாழ்த்துக்கள்|பரிசு|லாட்டரி|அதிர்ஷ்ட குலுக்கல்|வென்றுள்ளீர்கள்|இலவச பரிசு)"
            # Telugu
            r"|(?:అభినందనలు|బహుమతి|లాటరీ|లక్కీ డ్రా|గెలుచుకున్నారు|గెలిచారు|ఉచిత బహుమతి)"
            # Romanised
            r"|\b(?:inaam|inam|lottery|lucky\s+draw|jackpot|parisu|bahumati|bahumathi|jeeta|jeete|geddidira|geddidiri|gelicharu|gelichaaru|free\s+gift)\b",
            re.IGNORECASE,
        ),
        recommendation=_PRIZE_REC,
    ),
    # --- Cashback / Promotional Reward Lure ---
    MultilingualRule(
        category=CAT_CASHBACK,
        indicator=_CASHBACK_IND,
        weight=16,
        pattern=re.compile(
            # Hindi
            r"(?:कैशबैक|कैश बैक|रिवॉर्ड|स्क्रैच कार्ड|मुफ्त रिचार्ज|बोनस)"
            # Kannada
            r"|(?:ಕ್ಯಾಶ್‌ಬ್ಯಾಕ್|ಕ್ಯಾಶ್ಬ್ಯಾಕ್|ರಿವಾರ್ಡ್|ಸ್ಕ್ರ್ಯಾಚ್ ಕಾರ್ಡ್|ಉಚಿತ ರೀಚಾರ್ಜ್|ಬೋನಸ್)"
            # Tamil
            r"|(?:கேஷ்பேக்|ரிவார்ட்|ஸ்கிராட்ச் கார்டு|இலவச ரீசார்ஜ்|போனஸ்)"
            # Telugu
            r"|(?:క్యాష్‌బ్యాక్|క్యాష్బ్యాక్|రివార్డ్|స్క్రాచ్ కార్డ్|ఉచిత రీఛార్జ్|బోనస్)"
            # Romanised
            r"|\b(?:cashback|cash\s*back|scratch\s+card|free\s+recharge)\b",
            re.IGNORECASE,
        ),
        recommendation=_CASHBACK_REC,
    ),
    # --- Urgency / Threats / Pressure ---
    MultilingualRule(
        category=CAT_URGENCY,
        indicator=_URGENCY_IND,
        weight=18,
        pattern=re.compile(
            # Hindi
            r"(?:तुरंत|अति आवश्यक|फौरन|अभी तुरंत|आखिरी मौका|अंतिम चेतावनी|कानूनी कार्रवाई|गिरफ्तारी|पुलिस केस|आज ही समाप्त|सीमित समय|जल्दी करें)"
            # Kannada
            r"|(?:ತಕ್ಷಣವೇ|ತಕ್ಷಣ|ತುರ್ತು|ಕೊನೆಯ ಅವಕಾಶ|ಅಂತಿಮ ಎಚ್ಚರಿಕೆ|ಕಾನೂನು ಕ್ರಮ|ಬಂಧನ|ಪೊಲೀಸ್ ಕೇಸ್|ಇಂದೇ ಕೊನೆ|ಬೇಗ ಮಾಡಿ)"
            # Tamil
            r"|(?:உடனடியாக|உடனே|அவசரம்|கடைசி வாய்ப்பு|இறுதி எச்சரிக்கை|சட்ட நடவடிக்கை|கைது|போலீஸ் வழக்கு|இன்றுடன் முடிவு|விரைவில்)"
            # Telugu
            r"|(?:వెంటనే|తక్షణమే|అత్యవసరం|చివరి అవకాశం|తుది హెచ్చరిక|చట్టపరమైన చర్య|అరెస్ట్|పోలీస్ కేసు|ఈరోజే చివరి|త్వరగా)"
            # Romanised
            r"|\b(?:turant|taksanave|thakshana|takshana|udane|udanadiyaga|ventane|aakhiri\s+mauka|last\s+warning|legal\s+action|police\s+case|abhi\s+turant|jaldi\s+karo)\b",
            re.IGNORECASE,
        ),
        recommendation=_URGENCY_REC,
    ),
    # --- Click / Tap Link CTA ---
    MultilingualRule(
        category=CAT_CLICK_CTA,
        indicator=_CLICK_IND,
        weight=14,
        pattern=re.compile(
            # Hindi
            r"(?:यहाँ|यहां|लिंक|नीचे)[^.!?\n।]{0,18}(?:क्लिक|टैप|खोलें)"
            r"|(?:क्लिक|टैप)[^.!?\n।]{0,12}(?:करें|करो|कीजिए)"
            # Kannada
            r"|(?:ಇಲ್ಲಿ|ಲಿಂಕ್|ಕೆಳಗಿನ)[^.!?\n।]{0,18}(?:ಕ್ಲಿಕ್|ಟ್ಯಾಪ್|ತೆರೆಯಿರಿ)"
            # Tamil
            r"|(?:இங்கே|லிங்க்|இணைப்பை)[^.!?\n।]{0,18}(?:கிளிக்|தட்டவும்|திறக்க)"
            # Telugu
            r"|(?:ఇక్కడ|లింక్|క్రింది)[^.!?\n।]{0,18}(?:క్లిక్|ట్యాప్|తెరవండి)"
            # Romanised
            r"|\b(?:click|tap)\s+(?:karo|kare|karein|kijiye|madi|maadi|pannunga|cheyandi|cheyyandi)\b"
            r"|\b(?:link|yaha|illi|inge|ikkada)\s+(?:click|open)\b",
            re.IGNORECASE,
        ),
        recommendation=_CLICK_REC,
    ),
    # --- Guaranteed Return / Easy-Money Job ---
    MultilingualRule(
        category=CAT_JOB_INVESTMENT,
        indicator=_JOB_IND,
        weight=18,
        pattern=re.compile(
            # Hindi
            r"(?:घर बैठे|गारंटीड रिटर्न|पैसे दोगुने|रोजाना कमाई|पार्ट टाइम जॉब|पार्ट-टाइम नौकरी)"
            # Kannada
            r"|(?:ಮನೆಯಿಂದಲೇ ಕೆಲಸ|ಖಚಿತ ಲಾಭ|ಹಣ ದ್ವಿಗುಣ|ದಿನಕ್ಕೆ ಸಂಪಾದನೆ|ಪಾರ್ಟ್ ಟೈಮ್ ಕೆಲಸ)"
            # Tamil
            r"|(?:வீட்டிலிருந்து வேலை|உத்தரவாதமான லாபம்|பணம் இரட்டிப்பு|தினசரி வருமானம்|பகுதி நேர வேலை)"
            # Telugu
            r"|(?:ఇంటి నుండే పని|హామీ రాబడి|డబ్బు రెట్టింపు|రోజువారీ ఆదాయం|పార్ట్ టైమ్ ఉద్యోగం)"
            # Romanised
            r"|\b(?:ghar\s+baithe|paise\s+kamao|paise\s+kamaye|double\s+paisa|veetilirundhu\s+velai|intlo\s+koorchoni|daily\s+duddu|part\s*time\s+job)\b",
            re.IGNORECASE,
        ),
        recommendation=_JOB_REC,
    ),
)
