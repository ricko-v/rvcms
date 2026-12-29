import type { RVCMS } from '../engine/rvcms.js';
import {
  ConflictError,
  RVCMSError,
  UnauthorizedError,
  ValidationError,
} from '../errors.js';
import type { AuthUser, RequestContext, UserRole } from '../types/access.js';
import type { BaseDocument } from '../types/schema.js';
import {
  generateApiKey,
  generateSecureToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from './crypto.js';
import {
  buildOtpAuthUri,
  generateTotpSecret,
  verifyTotpCode,
} from './totp.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

const INTERNAL_CTX: RequestContext = {
  user: null,
  overrideAccess: true,
};

export interface SetupAdminInput {
  email: string;
  password: string;
  name?: string;
}

export interface CreateUserInput {
  email: string;
  password: string;
  name?: string;
  role?: UserRole;
}

export interface LoginInput {
  email: string;
  password: string;
  totpCode?: string;
  userAgent?: string;
  ipAddress?: string;
}

export interface ActiveSessionSummary {
  id: string;
  createdAt: string;
  expiresAt: string;
  userAgent?: string | null;
  ipAddress?: string | null;
  current: boolean;
}

export interface TwoFactorSetupResult {
  secret: string;
  otpAuthUri: string;
}

export interface AuthSessionResult {
  user: AuthUser;
  sessionToken: string;
  expiresAt: string;
}

export interface CreateApiKeyInput {
  name: string;
  role?: UserRole;
  expiresAt?: string;
}

export interface CreateApiKeyResult {
  apiKey: Record<string, unknown>;
  rawKey: string;
}

export interface RequestPasswordResetInput {
  email: string;
  resetUrlBase: string;
  expiresMinutes?: number;
}

export interface ResetPasswordInput {
  token: string;
  newPassword: string;
}

export interface ChangePasswordInput {
  userId: string;
  currentPassword: string;
  newPassword: string;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function validateEmailAndPassword(email: string, password: string): string {
  const normalized = normalizeEmail(email);
  const issues: Array<{ path: string; message: string }> = [];

  if (!EMAIL_REGEX.test(normalized)) {
    issues.push({ path: 'email', message: 'A valid email address is required' });
  }
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    issues.push({
      path: 'password',
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
    });
  }

  if (issues.length > 0) {
    throw new ValidationError(issues);
  }
  return normalized;
}

function sanitizeUser(doc: BaseDocument): AuthUser {
  const rest: Record<string, unknown> = { ...doc };
  delete rest.passwordHash;
  delete rest.twoFactorSecret;
  rest.twoFactorEnabled = Boolean(doc.twoFactorEnabled);
  return rest as AuthUser;
}

function sanitizeApiKey(doc: BaseDocument): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...doc };
  delete rest.keyHash;
  return rest;
}

export class AuthService {
  private readonly cms: RVCMS;

  constructor(cms: RVCMS) {
    this.cms = cms;
  }

  async hasUsers(): Promise<boolean> {
    const count = await this.cms.db.count('users');
    return count > 0;
  }

  private async issueSession(
    userId: string,
    meta?: { userAgent?: string; ipAddress?: string },
  ): Promise<{ sessionToken: string; expiresAt: string }> {
    const sessionToken = generateSecureToken(32);
    const tokenHash = hashToken(sessionToken);
    const ttlMs = this.cms.config.auth.sessionTtlSeconds * 1000;
    const expiresAt = new Date(Date.now() + ttlMs).toISOString();

    await this.cms.create(
      'sessions',
      {
        tokenHash,
        user: userId,
        expiresAt,
        userAgent: meta?.userAgent,
        ipAddress: meta?.ipAddress,
      },
      { req: INTERNAL_CTX },
    );

    return { sessionToken, expiresAt };
  }

  async setupFirstAdmin(input: SetupAdminInput): Promise<AuthSessionResult> {
    const email = validateEmailAndPassword(input.email, input.password);
    if (await this.hasUsers()) {
      throw new ConflictError(
        'Initial setup has already been completed. Users already exist.',
      );
    }

    const passwordHash = await hashPassword(input.password);
    const created = await this.cms.create(
      'users',
      {
        email,
        name: input.name?.trim() || 'Admin',
        passwordHash,
        role: 'admin',
      },
      { req: INTERNAL_CTX },
    );

    const session = await this.issueSession(created.id);
    await this.cms.recordAudit({
      action: 'setup',
      resource: 'auth',
      resourceId: created.id,
      actorId: created.id,
      actorEmail: email,
      actorRole: 'admin',
    });
    return {
      user: sanitizeUser(created),
      ...session,
    };
  }

  async createUser(input: CreateUserInput): Promise<AuthUser> {
    const email = validateEmailAndPassword(input.email, input.password);
    const existing = await this.cms.db.findOne('users', {
      email: { equals: email },
    });
    if (existing) {
      throw new ConflictError(`A user with email "${email}" already exists.`);
    }

    const passwordHash = await hashPassword(input.password);
    const created = await this.cms.create(
      'users',
      {
        email,
        name: input.name?.trim() || undefined,
        passwordHash,
        role: input.role ?? 'editor',
      },
      { req: INTERNAL_CTX },
    );

    return sanitizeUser(created);
  }

  async login(input: LoginInput): Promise<AuthSessionResult> {
    const email = normalizeEmail(input.email ?? '');
    if (!email || !input.password) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const userDoc = await this.cms.db.findOne('users', {
      email: { equals: email },
    });
    if (!userDoc || typeof userDoc.passwordHash !== 'string') {
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await verifyPassword(input.password, userDoc.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    if (
      Boolean(userDoc.twoFactorEnabled) &&
      typeof userDoc.twoFactorSecret === 'string' &&
      userDoc.twoFactorSecret.trim()
    ) {
      const code = typeof input.totpCode === 'string' ? input.totpCode.trim() : '';
      if (!code) {
        throw new RVCMSError(
          'Two-factor authentication code is required.',
          'TWO_FACTOR_REQUIRED',
          401,
        );
      }
      if (!verifyTotpCode(userDoc.twoFactorSecret, code)) {
        throw new UnauthorizedError('Invalid authenticator code');
      }
    }

    const session = await this.issueSession(userDoc.id, {
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
    });

    await this.cms.recordAudit({
      action: 'login',
      resource: 'auth',
      resourceId: userDoc.id,
      actorId: userDoc.id,
      actorEmail: email,
      actorRole: String(userDoc.role ?? 'editor'),
      details: { ipAddress: input.ipAddress ?? null },
    });

    return {
      user: sanitizeUser(userDoc),
      ...session,
    };
  }

  async logout(sessionToken: string): Promise<void> {
    if (!sessionToken) return;
    const tokenHash = hashToken(sessionToken);
    const session = await this.cms.db.findOne('sessions', {
      tokenHash: { equals: tokenHash },
    });
    if (session) {
      await this.cms.db.delete('sessions', session.id);
    }
  }

  async authenticateSession(sessionToken: string): Promise<AuthUser | null> {
    if (!sessionToken) return null;
    const tokenHash = hashToken(sessionToken);
    const session = await this.cms.db.findOne('sessions', {
      tokenHash: { equals: tokenHash },
    });
    if (!session) return null;

    const expiresAt =
      typeof session.expiresAt === 'string' ? Date.parse(session.expiresAt) : NaN;
    if (Number.isNaN(expiresAt) || expiresAt <= Date.now()) {
      await this.cms.db.delete('sessions', session.id);
      return null;
    }

    const userId = typeof session.user === 'string' ? session.user : '';
    if (!userId) return null;

    const userDoc = await this.cms.db.findById('users', userId);
    return userDoc ? sanitizeUser(userDoc) : null;
  }

  async createApiKey(input: CreateApiKeyInput): Promise<CreateApiKeyResult> {
    const name = input.name?.trim();
    if (!name) {
      throw new ValidationError([
        { path: 'name', message: 'API key name is required' },
      ]);
    }

    const { rawKey, prefix, keyHash } = generateApiKey();
    const created = await this.cms.create(
      'api_keys',
      {
        name,
        prefix,
        keyHash,
        role: input.role ?? 'viewer',
        expiresAt: input.expiresAt,
      },
      { req: INTERNAL_CTX },
    );

    await this.cms.recordAudit({
      action: 'api_key_create',
      resource: 'api_keys',
      resourceId: created.id,
      details: { name, role: input.role ?? 'viewer' },
    });

    return {
      apiKey: sanitizeApiKey(created),
      rawKey,
    };
  }

  async revokeApiKey(id: string): Promise<boolean> {
    const existing = await this.cms.db.findById('api_keys', id);
    if (!existing) return false;
    await this.cms.db.update('api_keys', id, {
      revokedAt: new Date().toISOString(),
    });
    await this.cms.recordAudit({
      action: 'api_key_revoke',
      resource: 'api_keys',
      resourceId: id,
    });
    return true;
  }

  async authenticateApiKey(
    rawKey: string,
  ): Promise<{ user: AuthUser; apiKeyId: string } | null> {
    if (!rawKey) return null;
    const keyHash = hashToken(rawKey);
    const keyDoc = await this.cms.db.findOne('api_keys', {
      keyHash: { equals: keyHash },
    });
    if (!keyDoc) return null;
    if (keyDoc.revokedAt) return null;

    if (typeof keyDoc.expiresAt === 'string') {
      const expiresAt = Date.parse(keyDoc.expiresAt);
      if (!Number.isNaN(expiresAt) && expiresAt <= Date.now()) {
        return null;
      }
    }

    await this.cms.db.update('api_keys', keyDoc.id, {
      lastUsedAt: new Date().toISOString(),
    });

    const role =
      typeof keyDoc.role === 'string' ? (keyDoc.role as UserRole) : 'viewer';

    return {
      apiKeyId: keyDoc.id,
      user: {
        id: `apikey:${keyDoc.id}`,
        email: 'apikey@rvcms.local',
        name: typeof keyDoc.name === 'string' ? keyDoc.name : 'API Key',
        role,
      },
    };
  }

  async resolveRequestContext(credentials: {
    sessionToken?: string | null;
    apiKey?: string | null;
  }): Promise<RequestContext> {
    if (credentials.apiKey) {
      const result = await this.authenticateApiKey(credentials.apiKey);
      if (result) {
        return {
          user: result.user,
          apiKeyId: result.apiKeyId,
        };
      }
      return { user: null };
    }

    if (credentials.sessionToken) {
      const user = await this.authenticateSession(credentials.sessionToken);
      return { user };
    }

    return { user: null };
  }

  async requestPasswordReset(
    input: RequestPasswordResetInput,
  ): Promise<{ sent: boolean; expiresAt?: string; token?: string }> {
    const email = normalizeEmail(input.email ?? '');
    if (!EMAIL_REGEX.test(email)) {
      throw new ValidationError([
        { path: 'email', message: 'A valid email address is required' },
      ]);
    }

    const userDoc = await this.cms.db.findOne('users', {
      email: { equals: email },
    });
    // Always succeed silently for unknown emails to prevent account enumeration
    if (!userDoc) {
      return { sent: false };
    }

    const expiresMinutes = input.expiresMinutes ?? 60;
    const rawToken = generateSecureToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + expiresMinutes * 60_000).toISOString();

    await this.cms.create(
      'password_resets',
      {
        tokenHash,
        user: userDoc.id,
        expiresAt,
      },
      { req: INTERNAL_CTX },
    );

    const separator = input.resetUrlBase.includes('?') ? '&' : '?';
    const resetUrl = `${input.resetUrlBase}${separator}token=${encodeURIComponent(rawToken)}`;

    let sent = false;
    if (this.cms.email.isConfigured()) {
      await this.cms.email.sendPasswordReset({
        to: email,
        name: typeof userDoc.name === 'string' ? userDoc.name : undefined,
        resetUrl,
        expiresMinutes,
      });
      sent = true;
    }

    return { sent, expiresAt, token: rawToken };
  }

  async resetPassword(input: ResetPasswordInput): Promise<void> {
    if (!input.token || typeof input.token !== 'string') {
      throw new UnauthorizedError('Invalid or expired password reset token');
    }
    if (
      typeof input.newPassword !== 'string' ||
      input.newPassword.length < MIN_PASSWORD_LENGTH
    ) {
      throw new ValidationError([
        {
          path: 'password',
          message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
        },
      ]);
    }

    const tokenHash = hashToken(input.token);
    const resetDoc = await this.cms.db.findOne('password_resets', {
      tokenHash: { equals: tokenHash },
    });
    if (!resetDoc || resetDoc.usedAt) {
      throw new UnauthorizedError('Invalid or expired password reset token');
    }

    const expiresAt =
      typeof resetDoc.expiresAt === 'string'
        ? Date.parse(resetDoc.expiresAt)
        : NaN;
    if (Number.isNaN(expiresAt) || expiresAt <= Date.now()) {
      throw new UnauthorizedError('Invalid or expired password reset token');
    }

    const userId = typeof resetDoc.user === 'string' ? resetDoc.user : '';
    const userDoc = userId ? await this.cms.db.findById('users', userId) : null;
    if (!userDoc) {
      throw new UnauthorizedError('Invalid or expired password reset token');
    }

    const passwordHash = await hashPassword(input.newPassword);
    await this.cms.db.update('users', userId, { passwordHash });
    await this.cms.db.update('password_resets', resetDoc.id, {
      usedAt: new Date().toISOString(),
    });

    // Invalidate all active sessions for security
    const activeSessions = await this.cms.db.find('sessions', {
      where: { user: { equals: userId } },
      sort: [],
      page: 1,
      limit: 100,
    });
    for (const s of activeSessions.docs) {
      await this.cms.db.delete('sessions', s.id);
    }

    await this.cms.recordAudit({
      action: 'password_reset',
      resource: 'auth',
      resourceId: userId,
      actorId: userId,
      actorEmail: String(userDoc.email ?? ''),
      actorRole: String(userDoc.role ?? ''),
    });
  }

  async changePassword(input: ChangePasswordInput): Promise<void> {
    if (
      typeof input.newPassword !== 'string' ||
      input.newPassword.length < MIN_PASSWORD_LENGTH
    ) {
      throw new ValidationError([
        {
          path: 'newPassword',
          message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
        },
      ]);
    }

    const userDoc = await this.cms.db.findById('users', input.userId);
    if (!userDoc || typeof userDoc.passwordHash !== 'string') {
      throw new UnauthorizedError('User account not found');
    }

    const valid = await verifyPassword(
      input.currentPassword ?? '',
      userDoc.passwordHash,
    );
    if (!valid) {
      throw new UnauthorizedError('Current password is incorrect');
    }

    const passwordHash = await hashPassword(input.newPassword);
    await this.cms.db.update('users', input.userId, { passwordHash });

    await this.cms.recordAudit({
      action: 'password_change',
      resource: 'auth',
      resourceId: input.userId,
      actorId: input.userId,
      actorEmail: String(userDoc.email ?? ''),
      actorRole: String(userDoc.role ?? ''),
    });
  }

  async listUserSessions(
    userId: string,
    currentSessionToken?: string | null,
  ): Promise<ActiveSessionSummary[]> {
    const currentHash = currentSessionToken
      ? hashToken(currentSessionToken)
      : null;
    const nowMs = Date.now();
    const res = await this.cms.db.find('sessions', {
      where: { user: { equals: userId } },
      sort: [{ field: 'createdAt', direction: 'desc' }],
      page: 1,
      limit: 100,
    });

    return res.docs
      .filter((doc) => {
        const exp = typeof doc.expiresAt === 'string' ? Date.parse(doc.expiresAt) : 0;
        return Number.isFinite(exp) && exp > nowMs;
      })
      .map((doc) => ({
        id: doc.id,
        createdAt: doc.createdAt,
        expiresAt: String(doc.expiresAt ?? ''),
        userAgent: typeof doc.userAgent === 'string' ? doc.userAgent : null,
        ipAddress: typeof doc.ipAddress === 'string' ? doc.ipAddress : null,
        current: Boolean(currentHash && doc.tokenHash === currentHash),
      }));
  }

  async revokeSession(userId: string, sessionId: string): Promise<boolean> {
    const existing = await this.cms.db.findById('sessions', sessionId);
    if (!existing) return false;
    if (String(existing.user ?? '') !== userId) {
      throw new UnauthorizedError('Cannot revoke another user session');
    }
    return this.cms.db.delete('sessions', sessionId);
  }

  async revokeOtherSessions(
    userId: string,
    currentSessionToken: string,
  ): Promise<{ revoked: number }> {
    const currentHash = hashToken(currentSessionToken);
    const res = await this.cms.db.find('sessions', {
      where: { user: { equals: userId } },
      sort: [],
      page: 1,
      limit: 200,
    });
    let revoked = 0;
    for (const doc of res.docs) {
      if (doc.tokenHash === currentHash) continue;
      await this.cms.db.delete('sessions', doc.id);
      revoked += 1;
    }
    return { revoked };
  }

  async beginTwoFactorSetup(
    userId: string,
    issuer?: string,
  ): Promise<TwoFactorSetupResult> {
    const userDoc = await this.cms.db.findById('users', userId);
    if (!userDoc) {
      throw new UnauthorizedError('User account not found');
    }
    const secret = generateTotpSecret();
    const effectiveIssuer =
      issuer?.trim() || this.cms.config.admin.branding.title || 'rvcms';
    const otpAuthUri = buildOtpAuthUri({
      secret,
      accountName: String(userDoc.email ?? userId),
      issuer: effectiveIssuer,
    });
    return { secret, otpAuthUri };
  }

  async enableTwoFactor(
    userId: string,
    secret: string,
    code: string,
  ): Promise<{ enabled: true }> {
    const userDoc = await this.cms.db.findById('users', userId);
    if (!userDoc) {
      throw new UnauthorizedError('User account not found');
    }
    const cleanSecret = typeof secret === 'string' ? secret.trim() : '';
    if (!cleanSecret) {
      throw new ValidationError([
        { path: 'secret', message: 'Authenticator secret is required' },
      ]);
    }
    if (!verifyTotpCode(cleanSecret, code)) {
      throw new ValidationError([
        { path: 'code', message: 'Invalid 6-digit authenticator code' },
      ]);
    }

    await this.cms.db.update('users', userId, {
      twoFactorSecret: cleanSecret,
      twoFactorEnabled: true,
    });
    await this.cms.recordAudit({
      action: 'two_factor_enable',
      resource: 'auth',
      resourceId: userId,
      actorId: userId,
      actorEmail: String(userDoc.email ?? ''),
      actorRole: String(userDoc.role ?? ''),
    });
    return { enabled: true };
  }

  async disableTwoFactor(
    userId: string,
    password: string,
    code?: string,
  ): Promise<{ enabled: false }> {
    const userDoc = await this.cms.db.findById('users', userId);
    if (!userDoc || typeof userDoc.passwordHash !== 'string') {
      throw new UnauthorizedError('User account not found');
    }
    const validPassword = await verifyPassword(
      password ?? '',
      userDoc.passwordHash,
    );
    if (!validPassword) {
      throw new UnauthorizedError('Current password is incorrect');
    }
    if (
      Boolean(userDoc.twoFactorEnabled) &&
      typeof userDoc.twoFactorSecret === 'string' &&
      userDoc.twoFactorSecret.trim()
    ) {
      if (!verifyTotpCode(userDoc.twoFactorSecret, code ?? '')) {
        throw new ValidationError([
          { path: 'code', message: 'Valid 6-digit authenticator code is required' },
        ]);
      }
    }

    await this.cms.db.update('users', userId, {
      twoFactorSecret: null,
      twoFactorEnabled: false,
    });
    await this.cms.recordAudit({
      action: 'two_factor_disable',
      resource: 'auth',
      resourceId: userId,
      actorId: userId,
      actorEmail: String(userDoc.email ?? ''),
      actorRole: String(userDoc.role ?? ''),
    });
    return { enabled: false };
  }
}
