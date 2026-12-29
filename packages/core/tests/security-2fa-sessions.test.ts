import { describe, expect, it } from 'vitest';
import {
  buildOtpAuthUri,
  createRVCMS,
  generateTotpCode,
  generateTotpSecret,
  MemoryDatabaseAdapter,
  RVCMSError,
  verifyTotpCode,
} from '../src/index.js';

describe('TOTP 2FA and active sessions manager', () => {
  it('generates and verifies RFC 6238 TOTP codes with window tolerance', () => {
    const secret = generateTotpSecret();
    const now = 1_700_000_000_000;
    const code = generateTotpCode(secret, now);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code, { timeMs: now })).toBe(true);
    // Adjacent 30s window accepted
    expect(verifyTotpCode(secret, code, { timeMs: now + 30_000, window: 1 })).toBe(true);
    // Far window rejected
    expect(verifyTotpCode(secret, code, { timeMs: now + 120_000, window: 1 })).toBe(false);
    expect(verifyTotpCode(secret, '000000', { timeMs: now, window: 0 })).toBe(
      code === '000000',
    );
    const uri = buildOtpAuthUri({
      secret,
      accountName: 'admin@rvcms.dev',
      issuer: 'rvcms',
    });
    expect(uri).toContain('otpauth://totp/rvcms:admin%40rvcms.dev');
    expect(uri).toContain(`secret=${secret}`);
  });

  it('enforces 2FA challenge on login, redacts secret, and manages active sessions', async () => {
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
    });
    await cms.init();

    const admin = await cms.auth.setupFirstAdmin({
      email: 'admin@rvcms.dev',
      password: 'password123',
      name: 'Admin',
    });

    const secondLogin = await cms.auth.login({
      email: 'admin@rvcms.dev',
      password: 'password123',
      userAgent: 'Safari/18.0',
      ipAddress: '10.0.0.2',
    });

    const sessions = await cms.auth.listUserSessions(
      admin.user.id,
      admin.sessionToken,
    );
    expect(sessions).toHaveLength(2);
    expect(sessions.filter((s) => s.current)).toHaveLength(1);

    const otherSession = sessions.find((s) => !s.current)!;
    expect(await cms.auth.revokeSession(admin.user.id, otherSession.id)).toBe(true);
    expect(await cms.auth.authenticateSession(secondLogin.sessionToken)).toBeNull();

    // Third session revoked via revokeOtherSessions
    const thirdLogin = await cms.auth.login({
      email: 'admin@rvcms.dev',
      password: 'password123',
      userAgent: 'Chrome/130.0',
    });
    const bulkRes = await cms.auth.revokeOtherSessions(
      admin.user.id,
      admin.sessionToken,
    );
    expect(bulkRes.revoked).toBe(1);
    expect(await cms.auth.authenticateSession(thirdLogin.sessionToken)).toBeNull();
    expect(await cms.auth.authenticateSession(admin.sessionToken)).not.toBeNull();

    // Setup and enable 2FA
    const setup = await cms.auth.beginTwoFactorSetup(admin.user.id, 'rvcms');
    const code = generateTotpCode(setup.secret);
    await cms.auth.enableTwoFactor(admin.user.id, setup.secret, code);

    // Login without TOTP fails with TWO_FACTOR_REQUIRED
    let errCode = '';
    try {
      await cms.auth.login({
        email: 'admin@rvcms.dev',
        password: 'password123',
      });
    } catch (err) {
      if (err instanceof RVCMSError) errCode = err.code;
    }
    expect(errCode).toBe('TWO_FACTOR_REQUIRED');

    // Login with valid TOTP succeeds and never leaks twoFactorSecret
    const verifiedLogin = await cms.auth.login({
      email: 'admin@rvcms.dev',
      password: 'password123',
      totpCode: generateTotpCode(setup.secret),
    });
    expect(verifiedLogin.user.twoFactorEnabled).toBe(true);
    expect('twoFactorSecret' in verifiedLogin.user).toBe(false);

    // Disable 2FA
    await cms.auth.disableTwoFactor(
      admin.user.id,
      'password123',
      generateTotpCode(setup.secret),
    );
    const afterDisable = await cms.auth.login({
      email: 'admin@rvcms.dev',
      password: 'password123',
    });
    expect(afterDisable.user.twoFactorEnabled).toBe(false);
  });
});
