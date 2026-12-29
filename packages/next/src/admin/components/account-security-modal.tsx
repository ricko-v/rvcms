'use client';

import {
  CopyOutlined,
  DesktopOutlined,
  LogoutOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import type { ActiveSessionSummary, TwoFactorSetupResult } from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Space,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { RVCMSApiClient } from '../lib/api-client.js';

function summarizeUserAgent(ua?: string | null): string {
  if (!ua) return 'Unknown device';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let os = '';
  if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad/i.test(ua)) os = 'iOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} on ${os}` : browser;
}

export function AccountSecurityModal({
  open,
  onClose,
  api,
  initialTwoFactorEnabled = false,
}: {
  open: boolean;
  onClose: () => void;
  api: RVCMSApiClient;
  initialTwoFactorEnabled?: boolean;
}) {
  const { message } = App.useApp();
  const [sessions, setSessions] = useState<ActiveSessionSummary[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const [twoFactorEnabled, setTwoFactorEnabled] = useState(
    initialTwoFactorEnabled,
  );
  const [setupData, setSetupData] = useState<TwoFactorSetupResult | null>(null);
  const [setupBusy, setSetupBusy] = useState(false);
  const [enableForm] = Form.useForm<{ code: string }>();
  const [disableForm] = Form.useForm<{ password: string; code: string }>();

  useEffect(() => {
    setTwoFactorEnabled(initialTwoFactorEnabled);
  }, [initialTwoFactorEnabled]);

  const loadSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res = await api.listSessions();
      setSessions(res.sessions);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load active sessions',
      );
    } finally {
      setLoadingSessions(false);
    }
  }, [api, message]);

  useEffect(() => {
    if (open) {
      void loadSessions();
    } else {
      setSetupData(null);
      enableForm.resetFields();
      disableForm.resetFields();
    }
  }, [open, loadSessions, enableForm, disableForm]);

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    try {
      await api.revokeSession(id);
      message.success('Session revoked');
      await loadSessions();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to revoke session',
      );
    } finally {
      setRevokingId(null);
    }
  };

  const handleRevokeOthers = async () => {
    setRevokingOthers(true);
    try {
      const res = await api.revokeOtherSessions();
      message.success(`Signed out ${res.revoked} other device(s)`);
      await loadSessions();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to sign out other devices',
      );
    } finally {
      setRevokingOthers(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      message.success(`${label} copied`);
    } catch {
      message.error(`Failed to copy ${label}`);
    }
  };

  const handleStartSetup = async () => {
    setSetupBusy(true);
    try {
      const res = await api.setupTwoFactor();
      setSetupData(res);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to initialize 2FA setup',
      );
    } finally {
      setSetupBusy(false);
    }
  };

  const handleEnable = async (vals: { code: string }) => {
    if (!setupData) return;
    setSetupBusy(true);
    try {
      await api.enableTwoFactor({ secret: setupData.secret, code: vals.code });
      setTwoFactorEnabled(true);
      setSetupData(null);
      enableForm.resetFields();
      message.success('Two-factor authentication enabled');
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Invalid authenticator code',
      );
    } finally {
      setSetupBusy(false);
    }
  };

  const handleDisable = async (vals: { password: string; code: string }) => {
    setSetupBusy(true);
    try {
      await api.disableTwoFactor({ password: vals.password, code: vals.code });
      setTwoFactorEnabled(false);
      disableForm.resetFields();
      message.success('Two-factor authentication disabled');
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to disable 2FA',
      );
    } finally {
      setSetupBusy(false);
    }
  };

  const otherCount = sessions.filter((s) => !s.current).length;

  return (
    <Modal
      open={open}
      title={
        <Space size={8}>
          <SafetyCertificateOutlined className="text-primary" />
          <span>Security &amp; Active Sessions</span>
        </Space>
      }
      onCancel={onClose}
      footer={null}
      width={640}
      destroyOnHidden
    >
      <Tabs
        items={[
          {
            key: 'sessions',
            label: `Active Sessions (${sessions.length})`,
            children: (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Typography.Text type="secondary" className="text-xs">
                    Devices currently signed in to your account.
                  </Typography.Text>
                  <Space>
                    <Button
                      size="small"
                      icon={<ReloadOutlined />}
                      loading={loadingSessions}
                      onClick={() => void loadSessions()}
                    >
                      Refresh
                    </Button>
                    {otherCount > 0 && (
                      <Popconfirm
                        title={`Sign out ${otherCount} other device(s)?`}
                        okText="Sign Out Others"
                        okButtonProps={{ danger: true }}
                        onConfirm={() => void handleRevokeOthers()}
                      >
                        <Button
                          size="small"
                          danger
                          icon={<LogoutOutlined />}
                          loading={revokingOthers}
                        >
                          Sign Out Other Devices
                        </Button>
                      </Popconfirm>
                    )}
                  </Space>
                </div>

                <div className="divide-y divide-border rounded-lg border border-border">
                  {sessions.length === 0 ? (
                    <div className="p-6 text-center text-xs text-foreground/55">
                      {loadingSessions
                        ? 'Loading sessions...'
                        : 'No active sessions found.'}
                    </div>
                  ) : (
                    sessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-3 p-3"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          <DesktopOutlined className="mt-1 text-base opacity-60" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-foreground">
                                {summarizeUserAgent(s.userAgent)}
                              </span>
                              {s.current && (
                                <Tag color="success" className="m-0 text-[10px]">
                                  Current
                                </Tag>
                              )}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-foreground/55">
                              IP: {s.ipAddress || 'unknown'} · Signed in{' '}
                              {new Date(s.createdAt).toLocaleString()}
                            </div>
                            <div className="font-mono text-[10px] text-foreground/45">
                              Expires {new Date(s.expiresAt).toLocaleString()}
                            </div>
                          </div>
                        </div>

                        {!s.current && (
                          <Popconfirm
                            title="Revoke this session?"
                            okText="Revoke"
                            okButtonProps={{ danger: true }}
                            onConfirm={() => void handleRevoke(s.id)}
                          >
                            <Button
                              size="small"
                              danger
                              loading={revokingId === s.id}
                            >
                              Revoke
                            </Button>
                          </Popconfirm>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            ),
          },
          {
            key: '2fa',
            label: 'Two-Factor Auth (2FA)',
            children: (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-lg border border-border bg-canvas/50 p-3">
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      Authenticator App (TOTP · RFC 6238)
                    </div>
                    <div className="text-xs text-foreground/60">
                      Protect sign-in with a 6-digit code from Google Authenticator, 1Password, or Authy.
                    </div>
                  </div>
                  <Tag color={twoFactorEnabled ? 'success' : 'default'}>
                    {twoFactorEnabled ? 'Enabled' : 'Not Enabled'}
                  </Tag>
                </div>

                {twoFactorEnabled ? (
                  <Form
                    form={disableForm}
                    layout="vertical"
                    onFinish={(vals) => void handleDisable(vals)}
                    className="space-y-2 rounded-lg border border-border p-4"
                  >
                    <Alert
                      type="warning"
                      showIcon
                      title="To disable 2FA, confirm your password and a current 6-digit code."
                      className="mb-3"
                    />
                    <Form.Item
                      name="password"
                      label="Current Password"
                      rules={[{ required: true, message: 'Enter your password' }]}
                    >
                      <Input.Password autoComplete="current-password" />
                    </Form.Item>
                    <Form.Item
                      name="code"
                      label="6-Digit Authenticator Code"
                      rules={[{ required: true, message: 'Enter your 6-digit code' }]}
                    >
                      <Input
                        maxLength={8}
                        inputMode="numeric"
                        placeholder="123456"
                        className="font-mono"
                      />
                    </Form.Item>
                    <Button
                      danger
                      htmlType="submit"
                      loading={setupBusy}
                    >
                      Disable 2FA
                    </Button>
                  </Form>
                ) : setupData ? (
                  <div className="space-y-4 rounded-lg border border-border p-4">
                    <Alert
                      type="info"
                      showIcon
                      title="Add this secret key to your authenticator app, then enter the 6-digit code below."
                    />
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground/75">
                        Manual Setup Secret (Base32)
                      </label>
                      <Space.Compact className="w-full">
                        <Input
                          readOnly
                          value={setupData.secret}
                          className="font-mono text-xs"
                        />
                        <Button
                          icon={<CopyOutlined />}
                          onClick={() => void handleCopy(setupData.secret, 'Secret')}
                        >
                          Copy
                        </Button>
                      </Space.Compact>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground/75">
                        otpauth:// URI
                      </label>
                      <Space.Compact className="w-full">
                        <Input
                          readOnly
                          value={setupData.otpAuthUri}
                          className="font-mono text-[11px]"
                        />
                        <Button
                          icon={<CopyOutlined />}
                          onClick={() =>
                            void handleCopy(setupData.otpAuthUri, 'URI')
                          }
                        >
                          Copy
                        </Button>
                      </Space.Compact>
                    </div>
                    <Form
                      form={enableForm}
                      layout="vertical"
                      onFinish={(vals) => void handleEnable(vals)}
                    >
                      <Form.Item
                        name="code"
                        label="Verify 6-Digit Code"
                        rules={[
                          { required: true, message: 'Enter the 6-digit code' },
                        ]}
                      >
                        <Input
                          maxLength={8}
                          inputMode="numeric"
                          placeholder="123456"
                          className="max-w-[200px] font-mono"
                        />
                      </Form.Item>
                      <Space>
                        <Button
                          type="primary"
                          htmlType="submit"
                          loading={setupBusy}
                        >
                          Verify &amp; Enable 2FA
                        </Button>
                        <Button onClick={() => setSetupData(null)}>
                          Cancel
                        </Button>
                      </Space>
                    </Form>
                  </div>
                ) : (
                  <Button
                    type="primary"
                    icon={<SafetyCertificateOutlined />}
                    loading={setupBusy}
                    onClick={() => void handleStartSetup()}
                  >
                    Set Up Authenticator App
                  </Button>
                )}
              </div>
            ),
          },
        ]}
      />
    </Modal>
  );
}
