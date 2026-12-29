import { describe, expect, it } from 'vitest';
import {
  ConflictError,
  ForbiddenError,
  MemoryDatabaseAdapter,
  UnauthorizedError,
  ValidationError,
  consoleEmailAdapter,
  createRVCMS,
  field,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../src/index.js';

describe('crypto helpers', () => {
  it('hashes and verifies passwords safely', async () => {
    const hash = await hashPassword('super-secret-123');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('super-secret-123', hash)).toBe(true);
    expect(await verifyPassword('wrong-password', hash)).toBe(false);
    expect(await verifyPassword('super-secret-123', 'malformed')).toBe(false);
  });
});

describe('AuthService & system collection RBAC', () => {
  it('handles first-run admin setup and rejects duplicate setup', async () => {
    const cms = createRVCMS({ db: new MemoryDatabaseAdapter() });
    await cms.init();

    expect(await cms.auth.hasUsers()).toBe(false);

    await expect(
      cms.auth.setupFirstAdmin({ email: 'bad', password: '123' }),
    ).rejects.toThrow(ValidationError);

    const setup = await cms.auth.setupFirstAdmin({
      email: '  Admin@RVCMS.dev ',
      password: 'password123',
      name: 'Root Admin',
    });

    expect(await cms.auth.hasUsers()).toBe(true);
    expect(setup.user.email).toBe('admin@rvcms.dev');
    expect(setup.user.role).toBe('admin');
    expect(setup.user.passwordHash).toBeUndefined();
    expect(setup.sessionToken).toBeTruthy();

    await expect(
      cms.auth.setupFirstAdmin({
        email: 'second@rvcms.dev',
        password: 'password123',
      }),
    ).rejects.toThrow(ConflictError);
  });

  it('supports login, session authentication, expiration cleanup, and logout', async () => {
    const cms = createRVCMS({ db: new MemoryDatabaseAdapter() });
    await cms.init();

    await cms.auth.setupFirstAdmin({
      email: 'admin@rvcms.dev',
      password: 'password123',
    });

    await expect(
      cms.auth.login({ email: 'admin@rvcms.dev', password: 'wrong' }),
    ).rejects.toThrow(UnauthorizedError);

    const session = await cms.auth.login({
      email: 'admin@rvcms.dev',
      password: 'password123',
      userAgent: 'vitest',
    });

    const authed = await cms.auth.authenticateSession(session.sessionToken);
    expect(authed?.email).toBe('admin@rvcms.dev');
    expect(authed?.passwordHash).toBeUndefined();

    await cms.auth.logout(session.sessionToken);
    expect(await cms.auth.authenticateSession(session.sessionToken)).toBeNull();

    // Expired session cleanup
    const expiredToken = 'expired-token-value';
    await cms.db.create('sessions', {
      tokenHash: hashToken(expiredToken),
      user: session.user.id,
      expiresAt: new Date(Date.now() - 10_000).toISOString(),
    });
    expect(await cms.auth.authenticateSession(expiredToken)).toBeNull();
    expect(
      await cms.db.findOne('sessions', {
        tokenHash: { equals: hashToken(expiredToken) },
      }),
    ).toBeNull();
  });

  it('supports API key creation, authentication, lastUsedAt update, and revocation', async () => {
    const cms = createRVCMS({ db: new MemoryDatabaseAdapter() });
    await cms.init();

    const { apiKey, rawKey } = await cms.auth.createApiKey({
      name: 'Frontend Read Key',
      role: 'viewer',
    });
    expect(rawKey.startsWith('rvcms_')).toBe(true);
    expect(apiKey.keyHash).toBeUndefined();

    const auth = await cms.auth.authenticateApiKey(rawKey);
    expect(auth?.apiKeyId).toBe(apiKey.id);
    expect(auth?.user.role).toBe('viewer');

    const stored = await cms.db.findById('api_keys', String(apiKey.id));
    expect(stored?.lastUsedAt).toBeTruthy();

    expect(await cms.auth.revokeApiKey(String(apiKey.id))).toBe(true);
    expect(await cms.auth.authenticateApiKey(rawKey)).toBeNull();
    expect(await cms.auth.revokeApiKey('nonexistent')).toBe(false);
  });

  it('enforces hardened RBAC and strips sensitive hashes on system collections', async () => {
    const cms = createRVCMS({ db: new MemoryDatabaseAdapter() });
    await cms.init();

    const adminSetup = await cms.auth.setupFirstAdmin({
      email: 'admin@rvcms.dev',
      password: 'password123',
    });
    const editor = await cms.auth.createUser({
      email: 'editor@rvcms.dev',
      password: 'password123',
      role: 'editor',
    });
    await cms.auth.createApiKey({ name: 'Key 1', role: 'viewer' });

    const adminReq = { user: adminSetup.user };
    const editorReq = { user: editor };

    // Admin sees all users, stripped of passwordHash
    const adminUsers = await cms.find('users', {}, { req: adminReq });
    expect(adminUsers.totalDocs).toBe(2);
    for (const u of adminUsers.docs) {
      expect(u.passwordHash).toBeUndefined();
    }

    // Editor only sees self
    const editorUsers = await cms.find('users', {}, { req: editorReq });
    expect(editorUsers.totalDocs).toBe(1);
    expect(editorUsers.docs[0]?.id).toBe(editor.id);

    // Editor cannot read another user, sessions, or api_keys
    await expect(
      cms.findById('users', adminSetup.user.id, { req: editorReq }),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      cms.find('sessions', {}, { req: adminReq }),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      cms.find('api_keys', {}, { req: editorReq }),
    ).rejects.toThrow(ForbiddenError);

    // Admin can read api_keys, stripped of keyHash
    const keys = await cms.find('api_keys', {}, { req: adminReq });
    expect(keys.totalDocs).toBe(1);
    expect(keys.docs[0]?.keyHash).toBeUndefined();
  });

  it('supports forgot/reset password (invalidating old sessions), changePassword, and getUserPermissions', async () => {
    const email = consoleEmailAdapter({ silent: true });
    const cms = createRVCMS({
      db: new MemoryDatabaseAdapter(),
      email,
      collections: [
        {
          slug: 'posts',
          fields: [field.text('title', { required: true })],
          access: {
            read: () => true,
            create: ({ req }) => req.user?.role === 'admin' || req.user?.role === 'editor',
            update: ({ req }) => req.user?.role === 'admin' || req.user?.role === 'editor',
            delete: ({ req }) => req.user?.role === 'admin',
          },
        },
      ],
    });
    await cms.init();

    const admin = await cms.auth.setupFirstAdmin({
      email: 'admin@rvcms.dev',
      password: 'old-password-1',
    });
    const viewer = await cms.auth.createUser({
      email: 'viewer@rvcms.dev',
      password: 'viewer-password-1',
      role: 'viewer',
    });

    // Unknown email silently succeeds without sending mail
    const unknownReset = await cms.auth.requestPasswordReset({
      email: 'nobody@rvcms.dev',
      resetUrlBase: 'http://localhost:3000/admin/reset-password',
    });
    expect(unknownReset.sent).toBe(false);
    expect(email.sent.length).toBe(0);

    // Valid reset request sends email & creates token
    const resetReq = await cms.auth.requestPasswordReset({
      email: 'admin@rvcms.dev',
      resetUrlBase: 'http://localhost:3000/admin/reset-password',
    });
    expect(resetReq.sent).toBe(true);
    expect(resetReq.token).toBeTruthy();
    expect(email.sent[0]?.html).toContain('token=');

    // Reset password updates hash & invalidates old session
    await cms.auth.resetPassword({
      token: resetReq.token!,
      newPassword: 'new-password-2',
    });
    expect(await cms.auth.authenticateSession(admin.sessionToken)).toBeNull();

    // Token cannot be replayed
    await expect(
      cms.auth.resetPassword({
        token: resetReq.token!,
        newPassword: 'another-password-3',
      }),
    ).rejects.toThrow(UnauthorizedError);

    // Change password verifies current password
    await expect(
      cms.auth.changePassword({
        userId: admin.user.id,
        currentPassword: 'wrong',
        newPassword: 'brand-new-password-4',
      }),
    ).rejects.toThrow(UnauthorizedError);
    await cms.auth.changePassword({
      userId: admin.user.id,
      currentPassword: 'new-password-2',
      newPassword: 'brand-new-password-4',
    });

    const relogin = await cms.auth.login({
      email: 'admin@rvcms.dev',
      password: 'brand-new-password-4',
    });
    expect(relogin.user.email).toBe('admin@rvcms.dev');

    // Permissions map accurately reflects RBAC
    const adminPerms = await cms.getUserPermissions({ user: admin.user });
    expect(adminPerms.collections.posts).toEqual({
      read: true,
      create: true,
      update: true,
      delete: true,
    });
    const viewerPerms = await cms.getUserPermissions({ user: viewer });
    expect(viewerPerms.collections.posts).toEqual({
      read: true,
      create: false,
      update: false,
      delete: false,
    });
  });
});
