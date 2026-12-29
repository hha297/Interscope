'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';

const CONTACT_EMAIL = 'interscope.map@gmail.com';

interface FieldErrors {
  email?: 'required' | 'invalid';
  message?: 'required';
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ContactForm() {
  const { t } = useTranslation();
  const topics = (t('contact.topics', { returnObjects: true }) as string[]) ?? [];
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [topicIdx, setTopicIdx] = useState(0);
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qEmail = params.get('email');
      if (qEmail) setEmail(qEmail);
    } catch {
      // Ignore URL parse errors
    }
  }, []);

  const selectedTopic = topics[topicIdx] ?? topics[0] ?? 'B2B';

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    if (!email.trim()) next.email = 'required';
    else if (!EMAIL_RE.test(email.trim())) next.email = 'invalid';
    if (!message.trim()) next.message = 'required';
    return next;
  };

  const buildDraft = () => {
    const subject = `[Interscope — ${selectedTopic}] ${company.trim() || email.trim() || 'Inquiry'}`;
    const body = [
      `From: ${email.trim()}`,
      company.trim() ? `Company / Organization: ${company.trim()}` : null,
      `Topic: ${selectedTopic}`,
      '',
      message.trim(),
    ]
      .filter((line): line is string => line !== null)
      .join('\n');
    return { subject, body };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors = validate();
    if (nextErrors.email || nextErrors.message) {
      setErrors(nextErrors);
      setSubmitted(false);
      return;
    }
    setErrors({});
    const { subject, body } = buildDraft();
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setSubmitted(true);
    setCopied(false);
  };

  const handleCopyDraft = async () => {
    const nextErrors = validate();
    if (nextErrors.email || nextErrors.message) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    const { subject, body } = buildDraft();
    await navigator.clipboard.writeText(`To: ${CONTACT_EMAIL}\nSubject: ${subject}\n\n${body}`);
    setCopied(true);
  };

  return (
    <form className="contact-form" noValidate onSubmit={handleSubmit}>
      <div className="contact-field">
        <span>{t('contact.topicLabel')}</span>
        <div className="contact-topic-chips" role="radiogroup" aria-label={t('contact.topicLabel')}>
          {topics.map((item, idx) => {
            const active = topicIdx === idx;
            return (
              <button
                key={idx}
                type="button"
                role="radio"
                aria-checked={active}
                className={`contact-topic-chip ${active ? 'active' : ''}`}
                onClick={() => setTopicIdx(idx)}
              >
                {item}
              </button>
            );
          })}
        </div>
      </div>

      <div className="contact-grid">
        <label className="contact-field">
          <span>{t('contact.emailLabel')}</span>
          <input
            type="email"
            className={`contact-input ${errors.email ? 'invalid' : ''}`}
            placeholder={t('contact.emailPlaceholder')}
            aria-invalid={Boolean(errors.email)}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
            }}
          />
          {errors.email ? (
            <span className="contact-field-error" role="alert">
              {errors.email === 'required'
                ? t('contact.errEmailRequired')
                : t('contact.errEmailInvalid')}
            </span>
          ) : null}
        </label>

        <label className="contact-field">
          <span>{t('contact.companyLabel')}</span>
          <input
            type="text"
            className="contact-input"
            placeholder={t('contact.companyPlaceholder')}
            value={company}
            onChange={(e) => setCompany(e.target.value)}
          />
        </label>
      </div>

      <label className="contact-field">
        <span>{t('contact.messageLabel')}</span>
        <textarea
          rows={5}
          className={`contact-textarea ${errors.message ? 'invalid' : ''}`}
          placeholder={t('contact.messagePlaceholder')}
          aria-invalid={Boolean(errors.message)}
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            if (errors.message) setErrors((prev) => ({ ...prev, message: undefined }));
          }}
        />
        {errors.message ? (
          <span className="contact-field-error" role="alert">
            {t('contact.errMessageRequired')}
          </span>
        ) : null}
      </label>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <button type="submit" className="lp-btn-primary lp-btn-lg">
          <span>{t('contact.sendBtn')}</span>
          <span className="arrow-right" aria-hidden="true">→</span>
        </button>
        <button
          type="button"
          className="lp-btn-secondary lp-btn-lg"
          onClick={() => void handleCopyDraft()}
        >
          {copied ? t('contact.copiedBtn') : t('contact.copyBtn')}
        </button>
      </div>

      {submitted ? (
        <div className="auth-alert success" role="status">
          {t('contact.draftSuccess', { email: CONTACT_EMAIL })}
        </div>
      ) : null}
    </form>
  );
}
