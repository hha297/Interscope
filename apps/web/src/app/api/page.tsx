import type { Metadata } from 'next';
import { ApiDocsContent } from '@/components/ApiDocsContent';
import { DocsShell } from '@/components/DocsShell';

export const metadata: Metadata = {
  title: 'Unified Transit API Documentation | Interscope',
  description:
    'Complete REST and WebSocket API reference, unified schema, filtering/sorting guide, regional data sources, and roadmap for Interscope.',
};

export default function ApiDocsPage() {
  return (
    <DocsShell sectionKey="api">
      <ApiDocsContent />
    </DocsShell>
  );
}
