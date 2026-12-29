import type { Metadata } from 'next';
import { DocsShell } from '@/components/DocsShell';
import { TermsContent } from '@/components/TermsContent';

export const metadata: Metadata = {
  title: 'Terms of Use & Data Attribution | Interscope',
  description:
    'Terms of Use, acceptable use rules, liability disclaimers, and open-data attribution for Interscope.',
};

export default function TermsPage() {
  return (
    <DocsShell sectionKey="terms">
      <TermsContent />
    </DocsShell>
  );
}
