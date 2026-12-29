import type { Metadata } from 'next';
import { ContactView } from '@/components/ContactView';
import { DocsShell } from '@/components/DocsShell';

export const metadata: Metadata = {
  title: 'B2B Contact & Support | Interscope',
  description:
    'Contact Interscope for commercial API tiers, transit data partnerships, technical support, or GDPR requests.',
};

export default function ContactPage() {
  return (
    <DocsShell sectionKey="contact" compact>
      <ContactView />
    </DocsShell>
  );
}
