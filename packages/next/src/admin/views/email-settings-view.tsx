'use client';

import { CheckCircleOutlined, MailOutlined, SendOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import type { RVCMSApiClient } from '../lib/api-client.js';

export interface EmailSettingsViewProps {
  api: RVCMSApiClient;
  emailInfo: { name: string; provider: string } | null;
}

export function EmailSettingsView({
  api,
  emailInfo,
}: EmailSettingsViewProps) {
  const { message } = App.useApp();
  const [verifying, setVerifying] = useState(false);
  const [verifyState, setVerifyState] = useState<{
    status: 'success' | 'error';
    text: string;
  } | null>(null);
  const [sending, setSending] = useState(false);
  const [lastMessageId, setLastMessageId] = useState<string | null>(null);

  const handleVerify = async () => {
    setVerifying(true);
    setVerifyState(null);
    try {
      const res = await api.verifyEmail();
      if (!res.configured) {
        setVerifyState({
          status: 'error',
          text: 'No email adapter is configured.',
        });
      } else if (res.ok) {
        setVerifyState({
          status: 'success',
          text: `Connected successfully to "${res.name}" (${res.provider}).`,
        });
      } else {
        setVerifyState({
          status: 'error',
          text: 'Email adapter verification returned false.',
        });
      }
    } catch (err) {
      setVerifyState({
        status: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to verify email connection',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleSendTest = async (vals: { to: string }) => {
    setSending(true);
    setLastMessageId(null);
    try {
      const res = await api.sendTestEmail(vals.to);
      setLastMessageId(res.messageId);
      message.success(`Test email sent via ${res.provider ?? 'email adapter'}`);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to send test email',
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
          Email / SMTP
        </Typography.Title>
        <Typography.Text type="secondary">
          Verify your configured email adapter and send a test message.
        </Typography.Text>
      </div>

      <Card className="border-border">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <MailOutlined className="text-lg" />
            </div>
            <div>
              <div className="text-xs uppercase tracking-wider text-foreground/50">
                Active Email Adapter
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <span className="text-base font-semibold capitalize">
                  {emailInfo?.name ?? 'Not configured'}
                </span>
                {emailInfo && (
                  <Tag
                    color={emailInfo.provider === 'smtp' ? 'success' : 'default'}
                    className="uppercase"
                  >
                    {emailInfo.provider}
                  </Tag>
                )}
              </div>
            </div>
          </div>

          <Button
            icon={<CheckCircleOutlined />}
            loading={verifying}
            disabled={!emailInfo}
            onClick={() => void handleVerify()}
          >
            Verify Connection
          </Button>
        </div>

        {verifyState && (
          <Alert
            className="mt-4"
            type={verifyState.status}
            showIcon
            title={verifyState.text}
          />
        )}

        {emailInfo?.provider === 'console' && (
          <Alert
            className="mt-4"
            type="info"
            showIcon
            title="Console dev mode active — set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in .env.local to send real emails via SMTP."
          />
        )}
      </Card>

      <Card title="Send Test Email" className="border-border">
        <Form
          layout="vertical"
          onFinish={(vals) => void handleSendTest(vals)}
        >
          <Form.Item
            name="to"
            label="Recipient Email"
            rules={[
              { required: true, message: 'Recipient email is required' },
              { type: 'email', message: 'Enter a valid email address' },
            ]}
          >
            <Input placeholder="you@example.com" />
          </Form.Item>
          <Button
            type="primary"
            htmlType="submit"
            icon={<SendOutlined />}
            loading={sending}
            disabled={!emailInfo}
          >
            Send Test Email
          </Button>
        </Form>

        {lastMessageId && (
          <Alert
            className="mt-4"
            type="success"
            showIcon
            title={`Test email dispatched (${lastMessageId})`}
          />
        )}
      </Card>
    </div>
  );
}
