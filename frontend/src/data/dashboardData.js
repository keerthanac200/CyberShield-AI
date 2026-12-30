/**
 * Static placeholder data for Stage 3.1 UI preview.
 * All figures, timestamps, and alerts below are simulated demo entries
 * and do not represent live telemetry or backend API responses.
 */

export const NAV_ITEMS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/',
    iconName: 'LayoutDashboard',
    description: 'Live backend overview & recent reports',
  },
  {
    id: 'threat-detection',
    label: 'Threat Detection',
    path: '/threat-detection',
    iconName: 'ShieldAlert',
    description: 'Planned detection rules & queue preview',
  },
  {
    id: 'security-analysis',
    label: 'Security Analysis',
    path: '/security-analysis',
    iconName: 'ScanSearch',
    description: 'Live scam analyzers & OCR scanner',
  },
  {
    id: 'url-analyzer',
    label: 'URL Analyzer',
    path: '/url-analyzer',
    iconName: 'Link2',
    description: 'Inspect suspicious links without opening them',
  },
  {
    id: 'regional-scam-detection',
    label: 'Regional Language',
    path: '/regional-scam-detection',
    iconName: 'Languages',
    description: 'Detect scams in regional & mixed languages',
  },
  {
    id: 'college-scam-detection',
    label: 'College Scams',
    path: '/college-scam-detection',
    iconName: 'GraduationCap',
    description: 'Check campus, internship, scholarship & fee messages',
  },
  {
    id: 'chatbot',
    label: 'AI Chatbot',
    path: '/chatbot',
    iconName: 'MessageCircle',
    description: 'Interactive cyber safety assistant',
  },
  {
    id: 'emergency',
    label: 'Emergency Assistance',
    path: '/emergency',
    iconName: 'LifeBuoy',
    description: 'Official helplines & incident response',
  },
  {
    id: 'reports',
    label: 'Reports',
    path: '/reports',
    iconName: 'FileBarChart2',
    description: 'Saved analysis reports from the backend',
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    iconName: 'Settings',
    description: 'Local workspace preferences',
  },
  {
    id: 'privacy',
    label: 'Privacy Centre',
    path: '/privacy',
    iconName: 'ShieldCheck',
    description: 'Understand how your data is handled and manage your privacy.',
  },
];

export const PAGE_METADATA = {
  '/': {
    title: 'Dashboard',
    subtitle: 'Live backend overview & saved reports',
  },
  '/threat-detection': {
    title: 'Threat Detection',
    subtitle: 'Preview console • Static sample entries',
  },
  '/security-analysis': {
    title: 'Security Analysis',
    subtitle: 'Live message & screenshot analyzers',
  },
  '/url-analyzer': {
    title: 'URL Analyzer',
    subtitle: 'Static link phishing & spoofing check • Live API',
  },
  '/regional-scam-detection': {
    title: 'Regional Language Scam Detection',
    subtitle: 'Multilingual & Romanised message analyzer • Live API',
  },
  '/college-scam-detection': {
    title: 'College Scam Detection',
    subtitle: 'Internship, scholarship, exam & campus notice analyzer • Live API',
  },
  '/chatbot': {
    title: 'AI Chatbot',
    subtitle: 'Cyber safety guidance assistant • Live API',
  },
  '/emergency': {
    title: 'Emergency Assistance',
    subtitle: 'Verified official resources & incident response',
  },
  '/reports': {
    title: 'Reports',
    subtitle: 'Saved security analysis reports • Live API',
  },
  '/settings': {
    title: 'Settings',
    subtitle: 'Local browser preferences',
  },
  '/privacy': {
    title: 'Privacy Centre',
    subtitle: 'Understand how CyberShield AI handles your data and privacy.',
  },
};

export const OVERVIEW_METRICS = [
  {
    id: 'active-alerts',
    label: 'Active Alerts',
    value: '14',
    sublabel: 'Sample open incidents',
    trend: '+2 vs prior sample window',
    trendTone: 'warning',
    accent: 'rose',
    iconName: 'AlertTriangle',
    badgeLabel: 'Demo',
  },
  {
    id: 'threats-blocked',
    label: 'Threats Blocked',
    value: '1,284',
    sublabel: 'Placeholder 30-day total',
    trend: '+11.4% sample trend',
    trendTone: 'positive',
    accent: 'cyan',
    iconName: 'ShieldCheck',
    badgeLabel: 'Demo',
  },
  {
    id: 'monitored-endpoints',
    label: 'Monitored Assets',
    value: '342',
    sublabel: 'Simulated endpoints & services',
    trend: '98.5% placeholder coverage',
    trendTone: 'neutral',
    accent: 'blue',
    iconName: 'Server',
    badgeLabel: 'Demo',
  },
  {
    id: 'security-score',
    label: 'Security Score',
    value: '92 / 100',
    sublabel: 'Illustrative posture rating',
    trend: '+4 pts sample benchmark',
    trendTone: 'positive',
    accent: 'emerald',
    iconName: 'Activity',
    badgeLabel: 'Demo',
  },
];

export const THREAT_ACTIVITY_DATA = {
  '24h': [
    { label: '00:00', blocked: 28, suspicious: 9, critical: 1 },
    { label: '03:00', blocked: 22, suspicious: 7, critical: 0 },
    { label: '06:00', blocked: 35, suspicious: 11, critical: 2 },
    { label: '09:00', blocked: 64, suspicious: 19, critical: 3 },
    { label: '12:00', blocked: 78, suspicious: 24, critical: 4 },
    { label: '15:00', blocked: 71, suspicious: 18, critical: 2 },
    { label: '18:00', blocked: 58, suspicious: 16, critical: 2 },
    { label: '21:00', blocked: 46, suspicious: 13, critical: 1 },
  ],
  '7d': [
    { label: 'Mon', blocked: 142, suspicious: 38, critical: 4 },
    { label: 'Tue', blocked: 168, suspicious: 44, critical: 6 },
    { label: 'Wed', blocked: 155, suspicious: 39, critical: 3 },
    { label: 'Thu', blocked: 204, suspicious: 57, critical: 8 },
    { label: 'Fri', blocked: 189, suspicious: 49, critical: 5 },
    { label: 'Sat', blocked: 134, suspicious: 31, critical: 2 },
    { label: 'Sun', blocked: 121, suspicious: 27, critical: 2 },
  ],
  '30d': [
    { label: 'Wk 1', blocked: 268, suspicious: 74, critical: 9 },
    { label: 'Wk 2', blocked: 312, suspicious: 88, critical: 12 },
    { label: 'Wk 3', blocked: 286, suspicious: 71, critical: 7 },
    { label: 'Wk 4', blocked: 342, suspicious: 96, critical: 14 },
    { label: 'Wk 5', blocked: 325, suspicious: 82, critical: 10 },
  ],
};

export const THREAT_CATEGORIES = [
  {
    id: 'phishing',
    label: 'Phishing Attempts',
    count: 468,
    percentage: 36,
    colorClass: 'bg-cyan-400',
    iconName: 'MailWarning',
  },
  {
    id: 'malware',
    label: 'Malware Signatures',
    count: 342,
    percentage: 27,
    colorClass: 'bg-blue-500',
    iconName: 'Bug',
  },
  {
    id: 'brute-force',
    label: 'Brute-Force Probes',
    count: 286,
    percentage: 22,
    colorClass: 'bg-amber-400',
    iconName: 'KeyRound',
  },
  {
    id: 'anomalies',
    label: 'Network Anomalies',
    count: 188,
    percentage: 15,
    colorClass: 'bg-rose-400',
    iconName: 'Radar',
  },
];

export const SECURITY_ALERTS = [
  {
    id: 'SAMPLE-1048',
    title: 'Repeated SSH authentication failures detected',
    category: 'Brute Force',
    severity: 'Critical',
    source: 'edge-gw-02.demo.local',
    timestampLabel: 'Sample • 12m ago',
    status: 'Open',
    description:
      'Placeholder alert illustrating multiple failed login attempts from an untrusted external address range.',
  },
  {
    id: 'SAMPLE-1047',
    title: 'Suspicious outbound connection to flagged domain',
    category: 'Network Anomaly',
    severity: 'High',
    source: 'ws-analyst-09.demo.local',
    timestampLabel: 'Sample • 38m ago',
    status: 'Investigating',
    description:
      'Sample record representing an anomalous DNS lookup matched against a static demonstration list.',
  },
  {
    id: 'SAMPLE-1046',
    title: 'Credential phishing template quarantined',
    category: 'Phishing',
    severity: 'High',
    source: 'mail-relay-01.demo.local',
    timestampLabel: 'Sample • 1h ago',
    status: 'Blocked',
    description:
      'Demo entry showing an example email message intercepted by policy rules before inbox delivery.',
  },
  {
    id: 'SAMPLE-1045',
    title: 'Privilege escalation policy drift noted',
    category: 'Configuration',
    severity: 'Medium',
    source: 'cloud-iam-demo',
    timestampLabel: 'Sample • 3h ago',
    status: 'Investigating',
    description:
      'Illustrative warning for an elevated role assignment awaiting simulated administrator review.',
  },
  {
    id: 'SAMPLE-1044',
    title: 'Outdated TLS cipher observed on internal service',
    category: 'Compliance',
    severity: 'Medium',
    source: 'api-stage.demo.local',
    timestampLabel: 'Sample • 5h ago',
    status: 'Open',
    description:
      'Placeholder hygiene finding reminding teams to review deprecated transport protocol settings.',
  },
  {
    id: 'SAMPLE-1043',
    title: 'Scheduled endpoint signature verification complete',
    category: 'Malware',
    severity: 'Low',
    source: 'fleet-cluster-west',
    timestampLabel: 'Sample • 8h ago',
    status: 'Resolved',
    description:
      'Static informational example showing a completed scan summary with no actionable threats.',
  },
];
