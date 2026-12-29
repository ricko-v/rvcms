'use client';

import { LockOutlined, MailOutlined, UserOutlined } from '@ant-design/icons';
import type { AuthUser } from '@rvcms/core';
import { Alert, App, Button, Card, Form, Input, Typography } from 'antd';
import { useState } from 'react';
import { ApiRequestError, type RVCMSApiClient } from '../lib/api-client.js';

export interface AuthViewProps {
  api: RVCMSApiClient;
  title: string;
  needsSetup: boolean;
  initialResetToken?: string | null;
  onAuthenticated: (user: AuthUser) => void;
  onResetComplete?: () => void;
}

type AuthMode = 'login' | 'forgot' | 'reset';

export function AuthView({
  api,
  title,
  needsSetup,
  initialResetToken,
  onAuthenticated,
  onResetComplete,
}: AuthViewProps) {
  const { message } = App.useApp();
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState<AuthMode>(
    initialResetToken ? 'reset' : 'login',
  );
  const [forgotSent, setForgotSent] = useState<string | null>(null);
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);

  const handleAuthSubmit = async (values: {
    email: string;
    password: string;
    name?: string;
    totpCode?: string;
  }) => {
    setSubmitting(true);
    try {
      const res = needsSetup
        ? await api.setup(values)
        : await api.login({
            email: values.email,
            password: values.password,
            totpCode: values.totpCode,
          });
      setTwoFactorRequired(false);
      message.success(
        needsSetup ? 'Admin account created' : 'Signed in successfully',
      );
      onAuthenticated(res.user);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'TWO_FACTOR_REQUIRED') {
        setTwoFactorRequired(true);
        message.info('Enter the 6-digit code from your authenticator app');
        return;
      }
      message.error(
        err instanceof Error ? err.message : 'Authentication failed',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (values: { email: string }) => {
    setSubmitting(true);
    try {
      const res = await api.forgotPassword(values.email);
      setForgotSent(
        res.emailConfigured
          ? 'If an account matches that email, a password reset link has been sent.'
          : 'Email adapter is not configured on this server. Ask an administrator to configure SMTP.',
      );
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to request reset link',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (values: { password: string }) => {
    if (!initialResetToken) return;
    setSubmitting(true);
    try {
      await api.resetPassword({
        token: initialResetToken,
        password: values.password,
      });
      message.success('Password updated. Please sign in with your new password.');
      setMode('login');
      onResetComplete?.();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Invalid or expired reset link',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const heading = needsSetup
    ? `Set up ${title}`
    : mode === 'forgot'
      ? 'Reset password'
      : mode === 'reset'
        ? 'Choose a new password'
        : `Sign in to ${title}`;

  const subtitle = needsSetup
    ? 'Create the first administrator account to initialize your CMS.'
    : mode === 'forgot'
      ? 'Enter your email address to receive a one-time reset link.'
      : mode === 'reset'
        ? 'Enter a new password (at least 8 characters).'
        : 'Enter your credentials to manage collections and media.';

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-lg font-bold tracking-tight text-white shadow-sm">
            {title.slice(0, 2).toUpperCase()}
          </div>
          <Typography.Title level={2} className="!mb-1 !tracking-tight">
            {heading}
          </Typography.Title>
          <Typography.Text type="secondary">{subtitle}</Typography.Text>
        </div>

        <Card className="border-border shadow-sm">
          {!needsSetup && mode === 'forgot' ? (
            <div className="space-y-4">
              {forgotSent && <Alert type="info" showIcon title={forgotSent} />}
              <Form
                layout="vertical"
                requiredMark={false}
                onFinish={(vals) => void handleForgotSubmit(vals)}
              >
                <Form.Item
                  label="Email"
                  name="email"
                  rules={[
                    { required: true, message: 'Please enter your email' },
                    { type: 'email', message: 'Enter a valid email address' },
                  ]}
                >
                  <Input
                    size="large"
                    prefix={<MailOutlined className="opacity-50" />}
                    placeholder="admin@example.com"
                    autoComplete="email"
                  />
                </Form.Item>
                <Button
                  type="primary"
                  htmlType="submit"
                  size="large"
                  block
                  loading={submitting}
                >
                  Send Reset Link
                </Button>
              </Form>
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => {
                    setForgotSent(null);
                    setMode('login');
                  }}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  ← Back to sign in
                </button>
              </div>
            </div>
          ) : !needsSetup && mode === 'reset' ? (
            <Form
              layout="vertical"
              requiredMark={false}
              onFinish={(vals) => void handleResetSubmit(vals)}
            >
              <Form.Item
                label="New Password"
                name="password"
                rules={[
                  { required: true, message: 'Please enter a new password' },
                  { min: 8, message: 'Minimum 8 characters' },
                ]}
              >
                <Input.Password
                  size="large"
                  prefix={<LockOutlined className="opacity-50" />}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                />
              </Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                block
                loading={submitting}
              >
                Update Password
              </Button>
            </Form>
          ) : (
            <Form
              layout="vertical"
              requiredMark={false}
              onFinish={(vals) => void handleAuthSubmit(vals)}
            >
              {needsSetup && (
                <Form.Item
                  label="Full Name"
                  name="name"
                  rules={[{ required: true, message: 'Please enter your name' }]}
                >
                  <Input
                    size="large"
                    prefix={<UserOutlined className="opacity-50" />}
                    placeholder="Alex Pratama"
                  />
                </Form.Item>
              )}

              <Form.Item
                label="Email"
                name="email"
                rules={[
                  { required: true, message: 'Please enter your email' },
                  { type: 'email', message: 'Enter a valid email address' },
                ]}
              >
                <Input
                  size="large"
                  prefix={<MailOutlined className="opacity-50" />}
                  placeholder="admin@example.com"
                  autoComplete="email"
                />
              </Form.Item>

              <Form.Item
                label="Password"
                name="password"
                rules={[
                  { required: true, message: 'Please enter your password' },
                  ...(needsSetup
                    ? [{ min: 8, message: 'Minimum 8 characters' }]
                    : []),
                ]}
              >
                <Input.Password
                  size="large"
                  prefix={<LockOutlined className="opacity-50" />}
                  placeholder={needsSetup ? 'At least 8 characters' : 'Your password'}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                />
              </Form.Item>

              {!needsSetup && twoFactorRequired && (
                <>
                  <Alert
                    type="info"
                    showIcon
                    title="Two-factor authentication is enabled on this account."
                    className="mb-3"
                  />
                  <Form.Item
                    label="Authenticator Code (6 digits)"
                    name="totpCode"
                    rules={[
                      {
                        required: true,
                        message: 'Enter your 6-digit authenticator code',
                      },
                    ]}
                  >
                    <Input
                      size="large"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={8}
                      placeholder="123456"
                      className="font-mono tracking-widest"
                    />
                  </Form.Item>
                </>
              )}

              {!needsSetup && (
                <div className="mb-3 text-right">
                  <button
                    type="button"
                    onClick={() => setMode('forgot')}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              <Button
                type="primary"
                htmlType="submit"
                size="large"
                block
                loading={submitting}
                className="mt-1"
              >
                {needsSetup ? 'Create Admin & Continue' : 'Sign In'}
              </Button>
            </Form>
          )}
        </Card>
      </div>
    </div>
  );
}
