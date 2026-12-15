import { describe, expect, it } from 'vitest';
import {
  SECURE_WEB_PREFERENCES,
  UI_CSP,
  isAllowedPermission,
  isSafeExternalUrl,
  isSameOrigin,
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
    expect(isAllowedPermission('geolocation')).toBe(false);
    expect(isAllowedPermission('clipboard-read')).toBe(false);
  });

  it('has a strict production CSP', () => {
    expect(UI_CSP).toContain("default-src 'none'");
    expect(UI_CSP).not.toContain('unsafe');
  });
});
