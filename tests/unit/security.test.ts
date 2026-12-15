import { describe, expect, it } from 'vitest';
import {
  NAVIGATION_HOSTS,
  POPUP_HOSTS,
  SECURE_WEB_PREFERENCES,
  UI_CSP,
  isAllowedHost,
  isAllowedPermission,
  isSafeExternalUrl,
  isSameOrigin,
  toChromeUserAgent,
} from '../../src/main/security';

const UI = 'app://ui/index.html';

describe('web preferences', () => {
  it('keeps the non-negotiable flags and no preload', () => {
    expect(SECURE_WEB_PREFERENCES).toMatchObject({
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    });
    expect(SECURE_WEB_PREFERENCES).not.toHaveProperty('preload');
  });
});

describe('isAllowedHost', () => {
  it.each([
    'https://accounts.google.com/o/oauth2/auth?x=1',
    'https://claude.ai/login',
    'https://gemini.google.com/app',
    'https://appleid.apple.com/auth/authorize',
  ])('allows %s in a popup', (url) => {
    expect(isAllowedHost(url, POPUP_HOSTS)).toBe(true);
  });

  it.each([
    'http://claude.ai/',
    'https://claude.ai.evil.com/',
    'https://evil-claude.ai/',
    'https://claude.ai@evil.com/',
    'https://user:pass@claude.ai/',
    'https://claude.ai:8443/',
    'https://myaccount.google.com/',
    'javascript:alert(1)',
    'about:blank',
    '',
  ])('rejects %s in a popup', (url) => {
    expect(isAllowedHost(url, POPUP_HOSTS)).toBe(false);
  });

  it('lets in-pane sign-in hops through', () => {
    expect(isAllowedHost('https://accounts.youtube.com/x', NAVIGATION_HOSTS)).toBe(true);
    expect(isAllowedHost('https://www.youtube.com/', NAVIGATION_HOSTS)).toBe(false);
  });
});

describe('other policies', () => {
  it('only hands web and mail links to the OS', () => {
    expect(isSafeExternalUrl('https://example.com')).toBe(true);
    expect(isSafeExternalUrl('mailto:a@example.com')).toBe(true);
    expect(isSafeExternalUrl('file:///etc/passwd')).toBe(false);
    expect(isSafeExternalUrl('ms-msdt:/id')).toBe(false);
  });

  it('compares origins for custom schemes too', () => {
    expect(isSameOrigin('app://ui/other.html', UI)).toBe(true);
    expect(isSameOrigin('app://evil/index.html', UI)).toBe(false);
    expect(isSameOrigin('https://ui/index.html', UI)).toBe(false);
  });

  it('denies sensitive permissions', () => {
    expect(isAllowedPermission('clipboard-sanitized-write')).toBe(true);
    expect(isAllowedPermission('media')).toBe(false);
    expect(isAllowedPermission('clipboard-read')).toBe(false);
  });

  it('has a strict production CSP', () => {
    expect(UI_CSP).toContain("default-src 'none'");
    expect(UI_CSP).not.toContain('unsafe');
  });
});

describe('toChromeUserAgent', () => {
  const chrome =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

  it.each(['dual-ai-studio/0.1.0', 'Dual AI Studio/0.1.0'])('strips %s and Electron', (name) => {
    const electron = chrome
      .replace('Chrome/', `${name} Chrome/`)
      .replace(' Safari', ' Electron/45.0.0 Safari');
    expect(toChromeUserAgent(electron)).toBe(chrome);
  });

  it('leaves a plain Chrome user agent alone', () => {
    expect(toChromeUserAgent(chrome)).toBe(chrome);
  });
});
