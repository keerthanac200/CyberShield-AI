/**
 * Static placeholder datasets for Stage 3.2 frontend pages.
 * All entries use fictitious .demo.local hostnames and RFC 5737 TEST-NET
 * addresses (192.0.2.x, 198.51.100.x, 203.0.113.x). No live backend data.
 */

export const THREAT_DETECTIONS = [
  {
    id: 'THR-2048',
    name: 'Credential stuffing pattern on SSH gateway',
    vector: 'Brute Force',
    severity: 'Critical',
    status: 'Active',
    asset: 'edge-gw-02.demo.local',
    indicator: '203.0.113.42',
    confidence: 94,
    firstSeen: 'Sample • 14m ago',
    summary:
      'Placeholder detection showing clustered authentication failures from a single RFC 5737 documentation address.',
    checklist: [
      'Confirm rate-limiting policy on perimeter gateway',
      'Review recent SSH key authorization entries',
      'Verify whether any session succeeded during the window',
    ],
  },
  {
    id: 'THR-2047',
    name: 'Suspicious DNS query cadence to uncategorized domain',
    vector: 'Anomaly',
    severity: 'High',
    status: 'Investigating',
    asset: 'ws-analyst-09.demo.local',
    indicator: 'beacon-check.demo.local',
    confidence: 86,
    firstSeen: 'Sample • 38m ago',
    summary:
      'Illustrative detection representing periodic outbound lookups that deviate from a simulated baseline.',
    checklist: [
      'Inspect process tree on the sample workstation record',
      'Cross-check destination against approved domain inventory',
      'Correlate with proxy request volume in the same hour',
    ],
  },
  {
    id: 'THR-2046',
    name: 'Invoice-themed credential phishing payload',
    vector: 'Phishing',
    severity: 'High',
    status: 'Quarantined',
    asset: 'mail-relay-01.demo.local',
    indicator: 'login-verify.demo.local',
    confidence: 91,
    firstSeen: 'Sample • 1h ago',
    summary:
      'Demo entry illustrating an intercepted email containing a lookalike link held in quarantine.',
    checklist: [
      'Confirm sender SPF/DKIM alignment result',
      'Verify recipient mailboxes did not interact with links',
      'Tag pattern for future mail filter tuning',
    ],
  },
  {
    id: 'THR-2045',
    name: 'Unexpected archive dropper signature match',
    vector: 'Malware',
    severity: 'Critical',
    status: 'Quarantined',
    asset: 'srv-files-03.demo.local',
    indicator: '198.51.100.17',
    confidence: 89,
    firstSeen: 'Sample • 2h ago',
    summary:
      'Sample signature hit simulating an isolated executable extracted inside a shared folder.',
    checklist: [
      'Confirm sample file remains isolated in quarantine',
      'Check sibling hosts for matching static hash metadata',
      'Schedule full endpoint verification after review',
    ],
  },
  {
    id: 'THR-2044',
    name: 'Overly permissive IAM role binding detected',
    vector: 'Policy Drift',
    severity: 'Medium',
    status: 'Investigating',
    asset: 'cloud-iam-demo',
    indicator: 'role/dev-admin-demo',
    confidence: 78,
    firstSeen: 'Sample • 3h ago',
    summary:
      'Placeholder posture warning illustrating an elevated role assignment awaiting analyst verification.',
    checklist: [
      'Review change ticket associated with the role update',
      'Compare assigned permissions against least-privilege baseline',
      'Document exception or plan scheduled rollback',
    ],
  },
  {
    id: 'THR-2043',
    name: 'Deprecated TLS 1.1 handshake advertised',
    vector: 'Vulnerability',
    severity: 'Medium',
    status: 'Active',
    asset: 'api-stage.demo.local',
    indicator: '192.0.2.88',
    confidence: 82,
    firstSeen: 'Sample • 5h ago',
    summary:
      'Static hygiene observation flagging legacy cipher negotiation on a demo staging service.',
    checklist: [
      'Verify minimum TLS version policy on reverse proxy',
      'Check downstream clients for TLS 1.2+ readiness',
      'Retest endpoint configuration during maintenance window',
    ],
  },
  {
    id: 'THR-2042',
    name: 'Unusual after-hours service account query',
    vector: 'Anomaly',
    severity: 'Low',
    status: 'Resolved',
    asset: 'db-read-02.demo.local',
    indicator: 'svc-report-demo',
    confidence: 64,
    firstSeen: 'Sample • 7h ago',
    summary:
      'Illustrative low-severity alert simulating a legitimate scheduled job running outside normal hours.',
    checklist: [
      'Validate job schedule against operations calendar',
      'Ensure read-only scopes remain enforced on service identity',
      'Note benign baseline variance for future reviews',
    ],
  },
  {
    id: 'THR-2041',
    name: 'Blocked bulk port-scan sweep on external interface',
    vector: 'Brute Force',
    severity: 'Low',
    status: 'Resolved',
    asset: 'fw-perimeter-01.demo.local',
    indicator: '192.0.2.15',
    confidence: 73,
    firstSeen: 'Sample • 10h ago',
    summary:
      'Example firewall log summary depicting automated reconnaissance packets dropped at the edge.',
    checklist: [
      'Confirm no unexpected ports are exposed externally',
      'Retain aggregated telemetry summary for weekly report',
    ],
  },
];

export const SECURITY_DOMAINS = [
  {
    id: 'identity',
    name: 'Identity & Access',
    score: 88,
    status: 'Strong',
    findingsCount: 2,
    summary:
      'Evaluates account hygiene, multi-factor enforcement, privileged role drift, and sign-in anomaly patterns.',
    guidance:
      'Prioritize least-privilege reviews for temporary administrative roles and confirm MFA coverage across all demo service owners.',
    checks: [
      { label: 'MFA enforcement coverage', value: '97% (sample)', ok: true },
      { label: 'Stale privileged sessions', value: '2 flagged (sample)', ok: false },
      { label: 'SSO configuration alignment', value: 'Pass (sample)', ok: true },
    ],
  },
  {
    id: 'network',
    name: 'Network Perimeter',
    score: 79,
    status: 'Review Needed',
    findingsCount: 4,
    summary:
      'Examines exposed services, TLS transport hygiene, egress DNS anomalies, and firewall drop patterns.',
    guidance:
      'Review legacy TLS cipher warnings on staging services and inspect recurring outbound DNS lookups flagged in the sample queue.',
    checks: [
      { label: 'Ingress port exposure audit', value: 'Pass (sample)', ok: true },
      { label: 'TLS 1.2+ compliance', value: '1 service pending (sample)', ok: false },
      { label: 'Edge brute-force throttling', value: 'Active (sample)', ok: true },
    ],
  },
  {
    id: 'endpoint',
    name: 'Endpoint Hygiene',
    score: 94,
    status: 'Strong',
    findingsCount: 1,
    summary:
      'Tracks simulated agent coverage, patch currency, quarantine readiness, and signature verification status.',
    guidance:
      'Maintain regular signature validation cycles across endpoint clusters and verify quarantined sample artifacts are isolated.',
    checks: [
      { label: 'Agent check-in coverage', value: '98.5% (sample)', ok: true },
      { label: 'Critical patch backlog', value: '0 simulated', ok: true },
      { label: 'Quarantine isolation policy', value: 'Verified (sample)', ok: true },
    ],
  },
  {
    id: 'email',
    name: 'Email & Collaboration',
    score: 84,
    status: 'Attention',
    findingsCount: 3,
    summary:
      'Monitors phishing template interceptions, sender authentication posture (SPF/DKIM/DMARC), and link filtering.',
    guidance:
      'Audit lookalike domain rules periodically and pair automated filtering with brief analyst phishing awareness checks.',
    checks: [
      { label: 'SPF / DKIM / DMARC posture', value: 'Aligned (sample)', ok: true },
      { label: 'Quarantined phishing hits', value: '3 sample items', ok: false },
      { label: 'External banner tagging', value: 'Enabled (sample)', ok: true },
    ],
  },
];

export const ANALYSIS_EXPLAINERS = [
  {
    id: 'collect',
    step: '01',
    title: 'Signal Normalization',
    iconName: 'Layers',
    description:
      'In a production deployment, raw events from endpoints, identity providers, and gateways are normalized into one consistent schema before review.',
  },
  {
    id: 'correlate',
    step: '02',
    title: 'Context & Risk Scoring',
    iconName: 'Cpu',
    description:
      'Related alerts are grouped by asset, vector, and timing to help reduce noise and highlight severity trends. Stage 3.2 displays illustrative static scores only.',
  },
  {
    id: 'triage',
    step: '03',
    title: 'Analyst Verification',
    iconName: 'ClipboardCheck',
    description:
      'Every high-priority signal is paired with structured verification steps so security teams retain clear human oversight prior to taking action.',
  },
];

export const SECURITY_REPORTS = [
  {
    id: 'RPT-301',
    title: 'Executive Security Posture Summary',
    type: 'Executive',
    status: 'Ready',
    generatedLabel: 'Sample • Dec 2026',
    period: 'Last 30 Days (Placeholder)',
    format: 'PDF',
    sizeLabel: 'Sample • 1.4 MB',
    author: 'Demo Analyst',
    summary:
      'High-level overview of illustrative blocked threats, posture score benchmarks, and open incident priorities tailored for leadership review.',
    highlights: [
      'Sample overall posture rating displayed at 92 / 100',
      'Placeholder phishing volume accounts for 36% of sample events',
      'Summarizes 14 illustrative open alerts across 4 severity tiers',
    ],
    sections: [
      'Executive Overview & Key Takeaways',
      'Sample Risk Domain Scores',
      'Monthly Threat Trend Summary',
      'Recommended Review Priorities',
    ],
  },
  {
    id: 'RPT-302',
    title: 'Weekly Threat Activity Digest',
    type: 'Threat Summary',
    status: 'Ready',
    generatedLabel: 'Sample • Dec 2026',
    period: 'Last 7 Days (Placeholder)',
    format: 'PDF',
    sizeLabel: 'Sample • 890 KB',
    author: 'Demo Analyst',
    summary:
      'Consolidates simulated weekly detections, top attack vectors, and notable edge gateway authentication patterns.',
    highlights: [
      'Peak sample event day illustrated on Thursday (204 blocked)',
      'Two example critical alerts flagged for review checklist',
      'Highlights RFC 5737 documentation IP indicators for UI preview',
    ],
    sections: [
      '7-Day Signal Breakdown',
      'Top Vectors & Sample Sources',
      'Quarantined Item Summary',
    ],
  },
  {
    id: 'RPT-303',
    title: 'TLS & Configuration Compliance Snapshot',
    type: 'Compliance',
    status: 'Review Required',
    generatedLabel: 'Sample • Dec 2026',
    period: 'Q4 Preview (Placeholder)',
    format: 'CSV',
    sizeLabel: 'Sample • 420 KB',
    author: 'Demo Analyst',
    summary:
      'Structured checklist snapshot covering sample transport cipher settings, IAM binding drift, and endpoint hygiene checks.',
    highlights: [
      'Flags 1 illustrative staging endpoint advertising TLS 1.1',
      'Documents 1 sample IAM policy drift review item',
      'Demonstrates CSV export metadata layout',
    ],
    sections: [
      'Control Mapping Matrix (Sample)',
      'Exception & Drift Items',
      'Planned Remediation Checklist',
    ],
  },
  {
    id: 'RPT-304',
    title: 'SSH Brute-Force Sample Case File',
    type: 'Incident',
    status: 'Draft',
    generatedLabel: 'Sample • Draft',
    period: 'Incident Window (Placeholder)',
    format: 'PDF',
    sizeLabel: 'Sample • 610 KB',
    author: 'Demo Analyst',
    summary:
      'Draft investigation template illustrating how timeline notes, indicators, and analyst findings will be structured once integrated.',
    highlights: [
      'References placeholder alert SAMPLE-1048 / THR-2048',
      'Includes verification checklist template for analysts',
      'Export remains disabled during Stage 3.2 UI preview',
    ],
    sections: [
      'Incident Summary & Scope',
      'Sample Indicator Table',
      'Verification Steps & Sign-off',
    ],
  },
  {
    id: 'RPT-305',
    title: 'Endpoint Hygiene & Coverage Audit',
    type: 'Posture',
    status: 'Ready',
    generatedLabel: 'Sample • Nov 2026',
    period: 'Monthly Cycle (Placeholder)',
    format: 'CSV',
    sizeLabel: 'Sample • 530 KB',
    author: 'Demo Analyst',
    summary:
      'Demonstrates a tabular fleet coverage export including simulated agent check-in percentages and signature verification notes.',
    highlights: [
      '342 simulated endpoints represented in placeholder totals',
      '98.5% illustrative coverage shown across demo groups',
      'Zero critical patch backlog items in sample snapshot',
    ],
    sections: [
      'Fleet Coverage Summary',
      'Signature Verification Status',
      'Group-Level Breakdown',
    ],
  },
  {
    id: 'RPT-306',
    title: 'Scheduled Monthly Board Briefing',
    type: 'Executive',
    status: 'Scheduled',
    generatedLabel: 'Sample • Next Cycle',
    period: 'Upcoming Month (Placeholder)',
    format: 'PDF',
    sizeLabel: 'Pending generation',
    author: 'Demo Analyst',
    summary:
      'Placeholder scheduled report card demonstrating future automated reporting cadence once backend scheduling is introduced.',
    highlights: [
      'Preview of scheduled status styling and metadata',
      'No real scheduler or email delivery is active',
      'Will aggregate approved posture & incident summaries',
    ],
    sections: [
      'Executive Scorecard',
      'Month-over-Month Trends',
      'Open Governance Notes',
    ],
  },
];

export const DEFAULT_SETTINGS = {
  displayName: 'Alex',
  roleLabel: 'Demo Analyst',
  email: 'alex.analyst@demo.local',
  timezone: 'UTC',
  notifyCritical: true,
  notifyDigest: true,
  notifyWeeklyReport: false,
  notifyEmailPreview: false,
  defaultRange: '7d',
  tableDensity: 'comfortable',
  autoExpandCritical: false,
  reducedMotion: false,
  retentionDays: '90',
};
