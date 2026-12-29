import type { Metadata } from 'next';
import { DocsShell } from '@/components/DocsShell';
import { PrivacyContent } from '@/components/PrivacyContent';

export const metadata: Metadata = {
  title: 'Privacy Policy | Interscope',
  description:
    'GDPR-aligned Privacy Policy explaining what data Interscope collects, how it is protected, and how to exercise your privacy rights.',
};

export default function PrivacyPage() {
  return (
    <DocsShell sectionKey="privacy">
      <PrivacyContent />
    </DocsShell>
  );
}
