/**
 * Static placeholder datasets for Stage 3.2 frontend pages.
 * All entries use fictitious .demo.local hostnames and RFC 5737 TEST-NET
 * addresses (192.0.2.x, 198.51.100.x, 203.0.113.x). No live backend data.
 */

export const THREAT_DETECTIONS = [];

export const SECURITY_DOMAINS = [];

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
      'Related alerts are grouped by asset, vector, and timing to help reduce noise and highlight severity trends.',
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
