import type { Metadata } from 'next';
import { ApiKeysPortal } from '@/components/ApiKeysPortal';

export const metadata: Metadata = {
  title: 'Developer API Keys | Interscope',
  description: 'Sign in and generate hashed Interscope API keys for REST and WebSocket transit streams.',
};

export default function ApiKeysPage() {
  return (
    <main className="docs-shell">
      <ApiKeysPortal />
    </main>
  );
}
