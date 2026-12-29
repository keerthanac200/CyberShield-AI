import { Link2 } from 'lucide-react';
import PageHeaderBanner from '../components/PageHeaderBanner.jsx';
import BackendStatusBadge from '../components/BackendStatusBadge.jsx';
import UrlAnalyzerPanel from '../components/UrlAnalyzerPanel.jsx';

export default function UrlAnalyzerPage() {
  return (
    <div className="space-y-6">
      <PageHeaderBanner
        icon={Link2}
        title="URL Scam Analyzer"
        description="Inspect suspicious website links for phishing, brand spoofing, and unsafe URL patterns without opening them."
        badges={[{ label: 'Live API Connected', tone: 'green' }]}
        actions={<BackendStatusBadge showRetry />}
      />

      <UrlAnalyzerPanel />
    </div>
  );
}
