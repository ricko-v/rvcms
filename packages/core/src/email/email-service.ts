import type { RVCMS } from '../engine/rvcms.js';
import { ConfigError, ValidationError } from '../errors.js';
import type { EmailMessage, EmailSendResult } from '../types/adapters.js';

const DEFAULT_FROM = 'rvcms <noreply@rvcms.local>';
const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface UserInviteEmailInput {
  to: string;
  name?: string;
  role: string;
  loginUrl?: string;
  appTitle?: string;
}

export interface PasswordResetEmailInput {
  to: string;
  name?: string;
  resetUrl: string;
  expiresMinutes?: number;
  appTitle?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export class EmailService {
  private readonly cms: RVCMS;

  constructor(cms: RVCMS) {
    this.cms = cms;
  }

  isConfigured(): boolean {
    return Boolean(this.cms.config.email);
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const adapter = this.cms.config.email;
    if (!adapter) {
      throw new ConfigError('No email adapter configured.');
    }

    const recipients = (Array.isArray(message.to) ? message.to : [message.to])
      .map((r) => r.trim())
      .filter(Boolean);

    const issues: Array<{ path: string; message: string }> = [];
    if (recipients.length === 0) {
      issues.push({ path: 'to', message: 'At least one recipient is required.' });
    }
    if (!message.subject || !message.subject.trim()) {
      issues.push({ path: 'subject', message: 'Email subject is required.' });
    }
    if (!message.html && !message.text) {
      issues.push({
        path: 'body',
        message: 'Either html or text email body is required.',
      });
    }
    if (issues.length > 0) {
      throw new ValidationError(issues);
    }

    return adapter.send({
      ...message,
      to: Array.isArray(message.to) ? recipients : recipients[0]!,
      from: message.from ?? adapter.defaultFrom ?? DEFAULT_FROM,
      subject: message.subject.trim(),
    });
  }

  async verify(): Promise<boolean> {
    const adapter = this.cms.config.email;
    if (!adapter) return false;
    if (!adapter.verify) return true;
    return adapter.verify();
  }

  async sendTestEmail(to: string, appTitle = 'rvcms'): Promise<EmailSendResult> {
    const trimmed = to.trim();
    if (!SIMPLE_EMAIL_REGEX.test(trimmed)) {
      throw new ValidationError([
        { path: 'to', message: 'A valid recipient email address is required.' },
      ]);
    }

    const safeTitle = escapeHtml(appTitle);
    const provider = this.cms.config.email?.provider ?? 'unknown';
    const timestamp = new Date().toISOString();

    return this.send({
      to: trimmed,
      subject: `[${appTitle}] Test Email Connection`,
      text: `Hello,\n\nYour ${appTitle} email adapter (${provider}) is working properly.\nSent at: ${timestamp}\n`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.6; color: #1f2937; max-width: 520px; margin: 0 auto; padding: 24px;">
          <h2 style="margin: 0 0 12px; color: #0f766e;">${safeTitle} Email Test</h2>
          <p style="margin: 0 0 12px;">Your email adapter (<strong>${escapeHtml(provider)}</strong>) is connected and able to deliver messages.</p>
          <p style="margin: 0; font-size: 12px; color: #6b7280;">Sent at ${escapeHtml(timestamp)}</p>
        </div>
      `.trim(),
    });
  }

  async sendUserInvite(input: UserInviteEmailInput): Promise<EmailSendResult> {
    const trimmed = input.to.trim();
    if (!SIMPLE_EMAIL_REGEX.test(trimmed)) {
      throw new ValidationError([
        { path: 'to', message: 'A valid recipient email address is required.' },
      ]);
    }

    const appTitle = input.appTitle ?? this.cms.config.admin.branding.title ?? 'rvcms';
    const greeting = input.name ? `Hi ${input.name},` : 'Hello,';
    const loginLine = input.loginUrl
      ? `\nSign in here: ${input.loginUrl}\n`
      : '\n';

    return this.send({
      to: trimmed,
      subject: `Welcome to ${appTitle}`,
      text: `${greeting}\n\nAn account has been created for you in ${appTitle} with role "${input.role}".${loginLine}`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.6; color: #1f2937; max-width: 520px; margin: 0 auto; padding: 24px;">
          <h2 style="margin: 0 0 12px; color: #0f766e;">Welcome to ${escapeHtml(appTitle)}</h2>
          <p style="margin: 0 0 12px;">${escapeHtml(greeting)}</p>
          <p style="margin: 0 0 16px;">An account has been created for you with role <strong>${escapeHtml(input.role)}</strong>.</p>
          ${
            input.loginUrl
              ? `<p style="margin: 0 0 16px;"><a href="${escapeHtml(input.loginUrl)}" style="display: inline-block; background: #0f766e; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600;">Open ${escapeHtml(appTitle)} Admin</a></p>`
              : ''
          }
          <p style="margin: 0; font-size: 12px; color: #6b7280;">Use the password assigned by your administrator to sign in.</p>
        </div>
      `.trim(),
    });
  }

  async sendPasswordReset(
    input: PasswordResetEmailInput,
  ): Promise<EmailSendResult> {
    const trimmed = input.to.trim();
    if (!SIMPLE_EMAIL_REGEX.test(trimmed)) {
      throw new ValidationError([
        { path: 'to', message: 'A valid recipient email address is required.' },
      ]);
    }

    const appTitle =
      input.appTitle ?? this.cms.config.admin.branding.title ?? 'rvcms';
    const greeting = input.name ? `Hi ${input.name},` : 'Hello,';
    const expiresMinutes = input.expiresMinutes ?? 60;

    return this.send({
      to: trimmed,
      subject: `Reset your ${appTitle} password`,
      text: `${greeting}\n\nWe received a request to reset your ${appTitle} password.\nReset link (expires in ${expiresMinutes} minutes): ${input.resetUrl}\n\nIf you did not request this, you can safely ignore this email.\n`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.6; color: #1f2937; max-width: 520px; margin: 0 auto; padding: 24px;">
          <h2 style="margin: 0 0 12px; color: #0f766e;">Reset your password</h2>
          <p style="margin: 0 0 12px;">${escapeHtml(greeting)}</p>
          <p style="margin: 0 0 16px;">We received a request to reset your <strong>${escapeHtml(appTitle)}</strong> password. Click the button below within <strong>${expiresMinutes} minutes</strong> to choose a new password.</p>
          <p style="margin: 0 0 16px;"><a href="${escapeHtml(input.resetUrl)}" style="display: inline-block; background: #0f766e; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600;">Reset Password</a></p>
          <p style="margin: 0; font-size: 12px; color: #6b7280;">If you did not request this change, you can safely ignore this email.</p>
        </div>
      `.trim(),
    });
  }
}
