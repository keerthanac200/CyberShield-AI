/**
 * Constants mirrored strictly from backend/API_CONTRACT.md.
 * Do not add undocumented enum values or field names.
 */

export const DEFAULT_API_BASE_URL = 'https://cybershield-ai-1w3o.onrender.com';

export const REQUEST_TIMEOUTS_MS = {
  health: 15000,
  message: 30000,
  screenshot: 60000,
  url: 30000,
  emergency: 20000,
  incident: 20000,
  reports: 20000,
  reportDetail: 20000,
  chat: 30000,
};
export const VALIDATION_LIMITS = {
  messageMinLength: 1,
  messageMaxLength: 5000,
  incidentDetailsMaxLength: 2000,
  screenshotMaxSizeBytes: 5 * 1024 * 1024, // 5 MB default (MAX_UPLOAD_SIZE_MB)
  screenshotAllowedExtensions: ['.jpg', '.jpeg', '.png'],
  screenshotAllowedMimeTypes: ['image/jpeg', 'image/png'],
};

export const RISK_LEVELS = ['low', 'medium', 'high', 'critical'];

export const SEVERITY_LEVELS = ['low', 'medium', 'high', 'critical'];

export const ANALYSIS_PROVIDERS = ['gemini', 'rule_based'];

export const EMERGENCY_CATEGORIES = [
  {
    value: 'financial_fraud',
    label: 'Financial / UPI Fraud',
    description: 'Unauthorized payments, UPI transfers, or card fraud.',
  },
  {
    value: 'phishing',
    label: 'Phishing',
    description: 'Fake links, login pages, or deceptive emails/SMS.',
  },
  {
    value: 'otp_shared',
    label: 'OTP Shared',
    description: 'Accidentally disclosed a one-time verification code.',
  },
  {
    value: 'account_hacked',
    label: 'Account Hacked',
    description: 'Unauthorized access to email, social, or banking accounts.',
  },
  {
    value: 'identity_theft',
    label: 'Identity Theft',
    description: 'Misuse of personal documents or identity details.',
  },
  {
    value: 'online_shopping_scam',
    label: 'Online Shopping Scam',
    description: 'Fake storefronts, undelivered orders, or refund fraud.',
  },
  {
    value: 'cyberbullying',
    label: 'Cyberbullying',
    description: 'Online harassment, threats, or impersonation.',
  },
  {
    value: 'suspicious_app',
    label: 'Suspicious App',
    description: 'Unknown APK, remote access tool, or malicious install.',
  },
];

export const INCIDENT_TYPES = [
  { value: 'clicked_link', label: 'Clicked a suspicious link' },
  { value: 'entered_personal_info', label: 'Entered personal information' },
  { value: 'shared_password', label: 'Shared a password' },
  { value: 'shared_otp', label: 'Shared an OTP / verification code' },
  { value: 'shared_bank_details', label: 'Shared bank or card details' },
  { value: 'downloaded_file', label: 'Downloaded a suspicious file' },
  { value: 'downloaded_app', label: 'Downloaded or installed an app' },
  { value: 'granted_remote_access', label: 'Granted remote access to my device' },
  { value: 'transferred_money', label: 'Transferred money' },
  { value: 'unsure', label: 'Not sure what happened' },
];
