'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '@/i18n/config';
import { SUPPORTED_LANGUAGES, type SupportedLang } from '@/i18n/config';
import type { User } from '@supabase/supabase-js';
import { useSiteTheme } from '@/lib/siteTheme';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

interface ApiKeyRow {
  id: string;
  name: string;
  key_prefix: string;
  tier: string;
  rate_limit_per_min: number;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

function GitHubGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.89 1.57 2.34 1.12 2.91.85.09-.66.35-1.12.63-1.38-2.22-.26-4.56-1.14-4.56-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.72 0 0 .84-.28 2.75 1.05A9.38 9.38 0 0 1 12 6.8c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.42.2 2.46.1 2.72.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.81 0 .27.18.6.69.49A10.22 10.22 0 0 0 22 12.23C22 6.58 17.52 2 12 2Z" />
    </svg>
  );
}

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29a7.18 7.18 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

function AuthAmbientBackdrop() {
  return (
    <div className="auth-ambient" aria-hidden="true">
      <div className="auth-dot-grid" />
      <div className="auth-glow auth-glow-blue" />
      <div className="auth-glow auth-glow-orange" />
      <div className="auth-glow auth-glow-teal" />
      <span className="auth-bubble b1" />
      <span className="auth-bubble b2" />
      <span className="auth-bubble b3" />
      <span className="auth-bubble b4" />
      <span className="auth-bubble b5" />
      <span className="auth-bubble b6" />
    </div>
  );
}

export function ApiKeysPortal() {
  const { t, i18n } = useTranslation();
  const configured = isSupabaseConfigured();
  const { siteTheme } = useSiteTheme();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(configured);
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [creating, setCreating] = useState(false);
  const [oauthPending, setOauthPending] = useState<'google' | 'github' | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [email, setEmail] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedLang = window.localStorage.getItem('interscope.language.v1') as SupportedLang | null;
      if (savedLang && SUPPORTED_LANGUAGES.some((l) => l.code === savedLang)) {
        void i18n.changeLanguage(savedLang);
      }
    } catch {
      // Ignore storage errors
    }
  }, [i18n]);

  const loadKeys = useCallback(async () => {
    try {
      const res = await fetch('/api/developer-keys', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as { keys?: ApiKeyRow[] };
      setKeys(json.keys ?? []);
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    if (!configured) return;
    const supabase = createClient();

    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user ?? null);
      setLoading(false);
      if (data.user) void loadKeys();
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (nextUser) void loadKeys();
      else setKeys([]);
    });

    return () => subscription.subscription.unsubscribe();
  }, [configured, loadKeys]);

  const handleOAuth = async (provider: 'google' | 'github') => {
    setErrorMessage(null);
    setOauthPending(provider);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=/api/keys`,
      },
    });
    if (error) {
      setErrorMessage(error.message);
      setOauthPending(null);
    }
  };

  const handleEmailLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMessage(t('auth.invalidEmail'));
      return;
    }
    setErrorMessage(null);
    setStatusMessage(null);
    setSendingEmail(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: trimmed,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/api/keys`,
        },
      });
      if (error) setErrorMessage(error.message);
      else setStatusMessage(t('auth.linkSent'));
    } finally {
      setSendingEmail(false);
    }
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    setRevealedSecret(null);
    setKeys([]);
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newKeyName.trim();
    if (!trimmed) {
      setErrorMessage(t('auth.keyNameRequired'));
      return;
    }
    setCreating(true);
    setErrorMessage(null);
    setRevealedSecret(null);
    try {
      const res = await fetch('/api/developer-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      const json = (await res.json()) as {
        key?: ApiKeyRow;
        secret?: string;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.secret) {
        setErrorMessage(json.message ?? json.error ?? `HTTP ${res.status}`);
      } else {
        setRevealedSecret(json.secret);
        setNewKeyName('');
        setCopied(false);
        await loadKeys();
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Network error');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    setErrorMessage(null);
    const res = await fetch(`/api/developer-keys/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      setErrorMessage(`Failed to revoke key (HTTP ${res.status}).`);
      return;
    }
    await loadKeys();
  };

  const handleCopy = async () => {
    if (!revealedSecret) return;
    await navigator.clipboard.writeText(revealedSecret);
    setCopied(true);
  };

  if (!configured) {
    return (
      <div className="auth-stage" data-site-theme={siteTheme}>
        <AuthAmbientBackdrop />
        <div className="auth-modal" role="alert">
          <div className="auth-modal-logo">
            <img src="/logo-mark.png" alt="Interscope" width={36} height={36} />
          </div>
          <span className="eyebrow" style={{ justifyContent: 'center' }}>
            <span className="eyebrow-dot" />
            {t('auth.configEyebrow')}
          </span>
          <h1 className="auth-modal-title">{t('auth.configTitle')}</h1>
          <p className="auth-modal-sub">
            Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
            <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to{' '}
            <code>apps/web/.env.local</code>, then restart <code>pnpm dev</code>.
          </p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="auth-stage" data-site-theme={siteTheme}>
        <AuthAmbientBackdrop />
        <div className="auth-modal" aria-busy="true">
          <div className="auth-modal-logo auth-logo-pulse">
            <img src="/logo-mark.png" alt="Interscope" width={36} height={36} />
          </div>
          <p className="auth-modal-sub" style={{ marginTop: 8 }}>
            {t('auth.checking')}
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="auth-stage" data-site-theme={siteTheme}>
        <AuthAmbientBackdrop />

        <div className="auth-modal" role="dialog" aria-modal="false" aria-labelledby="auth-title">
          <div className="auth-modal-accent" aria-hidden="true" />

          <div className="auth-modal-logo">
            <img src="/logo-mark.png" alt="Interscope" width={38} height={38} />
          </div>

          <span className="eyebrow" style={{ justifyContent: 'center' }}>
            <span className="eyebrow-dot" />
            {t('auth.eyebrow')}
          </span>

          <h1 id="auth-title" className="auth-modal-title">
            {t('auth.title')}
          </h1>
          <p className="auth-modal-sub">{t('auth.subtitle')}</p>

          {errorMessage ? (
            <div className="auth-alert error" role="alert">
              {errorMessage}
            </div>
          ) : null}
          {statusMessage ? (
            <div className="auth-alert success" role="status">
              {statusMessage}
            </div>
          ) : null}

          <div className="auth-oauth-stack">
            <button
              type="button"
              className="auth-oauth-btn primary"
              disabled={oauthPending !== null}
              onClick={() => void handleOAuth('github')}
            >
              <GitHubGlyph />
              <span>
                {oauthPending === 'github' ? t('auth.githubPending') : t('auth.github')}
              </span>
            </button>

            <button
              type="button"
              className="auth-oauth-btn"
              disabled={oauthPending !== null}
              onClick={() => void handleOAuth('google')}
            >
              <GoogleGlyph />
              <span>
                {oauthPending === 'google' ? t('auth.googlePending') : t('auth.google')}
              </span>
            </button>
          </div>

          <div className="auth-divider">
            <span>{t('auth.divider')}</span>
          </div>

          <form className="auth-email-form" noValidate onSubmit={(e) => void handleEmailLink(e)}>
            <input
              type="email"
              autoComplete="email"
              className="auth-input"
              placeholder={t('auth.emailPlaceholder')}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
            />
            <button type="submit" className="auth-submit-btn" disabled={sendingEmail}>
              <span>{sendingEmail ? t('auth.sending') : t('auth.sendLink')}</span>
              <span className="arrow-right" aria-hidden="true">→</span>
            </button>
          </form>

          <p className="auth-meta-footer">{t('auth.securityNote')}</p>

          <div className="auth-back-links">
            <Link href="/api">
              <span className="arrow-left" aria-hidden="true">←</span> {t('shell.apiDocs')}
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/">{t('shell.backToHome')}</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-dashboard-wrap">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <Link href="/" className="brand-mark">
          <img src="/logo-mark.png" alt="Interscope" className="brand-logo-img" width={26} height={26} />
          <span>Interscope</span>
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Link href="/api" className="pill-btn-secondary" style={{ height: 36, fontSize: 13, gap: 7, padding: '0 14px' }}>
            <span className="arrow-left" aria-hidden="true">←</span>
            <span>{t('shell.apiDocs')}</span>
          </Link>
          <button type="button" className="pill-btn-secondary" style={{ height: 36, fontSize: 13, padding: '0 14px' }} onClick={() => void handleSignOut()}>
            {t('auth.signOut')}
          </button>
        </div>
      </div>

      <section className="docs-section">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              {t('auth.signedIn')}
            </span>
            <h1 className="docs-h1" style={{ fontSize: 'clamp(24px, 3vw, 34px)' }}>
              {t('auth.dashboardTitle')}
            </h1>
            <p style={{ marginTop: 4 }}>{user.email ?? user.id}</p>
          </div>
        </div>

        {errorMessage ? (
          <div className="auth-alert error" role="alert">
            {errorMessage}
          </div>
        ) : null}

        <form
          noValidate
          onSubmit={(e) => void handleCreateKey(e)}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 10, maxWidth: 520 }}
        >
          <input
            type="text"
            maxLength={80}
            className="auth-input"
            style={{ flex: 1, minWidth: 240 }}
            placeholder={t('auth.keyNamePlaceholder')}
            value={newKeyName}
            onChange={(e) => {
              setNewKeyName(e.target.value);
              if (errorMessage) setErrorMessage(null);
            }}
          />
          <button type="submit" className="lp-btn-primary" disabled={creating}>
            {creating ? t('auth.creatingKey') : t('auth.createKey')}
          </button>
        </form>

        {revealedSecret ? (
          <div
            style={{
              padding: 16,
              borderRadius: 18,
              border: '1.5px solid #008151',
              background: 'rgba(0,129,81,0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <strong style={{ color: '#008151' }}>
              {t('auth.copyWarning')}
            </strong>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <code
                style={{
                  padding: '8px 12px',
                  borderRadius: 10,
                  background: '#141413',
                  color: '#f3f0ee',
                  fontSize: 13,
                  wordBreak: 'break-all',
                }}
              >
                {revealedSecret}
              </code>
              <button type="button" className="lp-btn-secondary" onClick={() => void handleCopy()}>
                {copied ? t('auth.copiedKey') : t('auth.copyKey')}
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="docs-section">
        <h2>{t('auth.yourKeys')}</h2>
        {keys.length === 0 ? (
          <p>{t('auth.noKeys')}</p>
        ) : (
          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>{t('auth.colName')}</th>
                  <th>{t('auth.colPrefix')}</th>
                  <th>{t('auth.colTier')}</th>
                  <th>{t('auth.colStatus')}</th>
                  <th>{t('auth.colCreated')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {keys.map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td>
                      <code>{row.key_prefix}…</code>
                    </td>
                    <td>
                      <code>{row.tier}</code> ({row.rate_limit_per_min}/min)
                    </td>
                    <td>{row.revoked_at ? t('auth.statusRevoked') : t('auth.statusActive')}</td>
                    <td>{new Date(row.created_at).toLocaleDateString()}</td>
                    <td>
                      {!row.revoked_at ? (
                        <button
                          type="button"
                          className="pill-btn-secondary"
                          style={{ height: 30, fontSize: 12, padding: '0 12px' }}
                          onClick={() => void handleRevoke(row.id)}
                        >
                          {t('auth.revoke')}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
