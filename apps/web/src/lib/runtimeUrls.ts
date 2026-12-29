function rewriteLoopbackHost(urlStr: string): string {
  if (typeof window === 'undefined') return urlStr;
  const currentHost = window.location.hostname;
  if (!currentHost || currentHost === 'localhost' || currentHost === '127.0.0.1') {
    return urlStr;
  }
  try {
    const parsed = new URL(urlStr);
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      parsed.hostname = currentHost;
      return parsed.toString().replace(/\/$/, urlStr.endsWith('/') ? '/' : '');
    }
  } catch {
    // Return original if not a valid absolute URL
  }
  return urlStr;
}

export function getRuntimeApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080';
  return rewriteLoopbackHost(configured);
}

export function getRuntimeWsUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL ?? 'ws://localhost:8080/api/v1/realtime';
  return rewriteLoopbackHost(configured);
}
