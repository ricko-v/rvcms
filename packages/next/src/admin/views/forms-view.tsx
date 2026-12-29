'use client';

import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CheckOutlined,
  CodeOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  HolderOutlined,
  InboxOutlined,
  MailOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import type {
  BaseDocument,
  FormFieldDefinition,
  FormFieldType,
} from '@rvcms/core';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Drawer,
  Empty,
  Input,
  InputNumber,
  Popconfirm,
  Segmented,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { RVCMSApiClient } from '../lib/api-client.js';
import { slugify } from '../lib/slugify.js';

export interface FormsViewProps {
  api: RVCMSApiClient;
}

const FIELD_TYPE_OPTIONS: Array<{ label: string; value: FormFieldType }> = [
  { label: 'Text', value: 'text' },
  { label: 'Email', value: 'email' },
  { label: 'Textarea', value: 'textarea' },
  { label: 'Number', value: 'number' },
  { label: 'Select', value: 'select' },
  { label: 'Checkbox', value: 'checkbox' },
];

const STATUS_TAG_COLORS: Record<string, string> = {
  unread: 'blue',
  read: 'default',
  archived: 'orange',
};

function makeFieldId(): string {
  return `ff_${Math.random().toString(36).slice(2, 9)}`;
}

function toFieldName(raw: string): string {
  return slugify(raw).replace(/-/g, '_');
}

function createDefaultField(type: FormFieldType = 'text'): FormFieldDefinition {
  return {
    id: makeFieldId(),
    name: type === 'email' ? 'email' : '',
    label: type === 'email' ? 'Email Address' : 'New Field',
    type,
    required: type === 'email',
    placeholder: '',
    options: type === 'select' ? ['Option 1', 'Option 2'] : undefined,
  };
}

export function FormsView({ api }: FormsViewProps) {
  const { message } = App.useApp();
  const [forms, setForms] = useState<BaseDocument[]>([]);
  const [loading, setLoading] = useState(false);

  // Builder drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'builder' | 'preview'>('builder');
  const [editing, setEditing] = useState<BaseDocument | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(true);
  const [submitLabel, setSubmitLabel] = useState('Send Message');
  const [successMessage, setSuccessMessage] = useState(
    'Thank you! Your submission has been received.',
  );
  const [notifyEmail, setNotifyEmail] = useState('');
  const [honeypotField, setHoneypotField] = useState('_hp');
  const [fields, setFields] = useState<FormFieldDefinition[]>([]);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  // Live preview state
  const [previewValues, setPreviewValues] = useState<Record<string, unknown>>(
    {},
  );
  const [previewSubmitting, setPreviewSubmitting] = useState(false);
  const [previewResult, setPreviewResult] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Submissions drawer state
  const [subsForm, setSubsForm] = useState<BaseDocument | null>(null);
  const [subs, setSubs] = useState<BaseDocument[]>([]);
  const [subsLoading, setSubsLoading] = useState(false);
  const [subsStatus, setSubsStatus] = useState<string>('all');

  const loadForms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listForms();
      setForms(res.docs);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load forms',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message]);

  useEffect(() => {
    void loadForms();
  }, [loadForms]);

  const loadSubmissions = useCallback(
    async (formId: string, statusFilter: string) => {
      setSubsLoading(true);
      try {
        const res = await api.listFormSubmissions(formId, {
          status: statusFilter,
          limit: 100,
        });
        setSubs(res.docs);
      } catch (err) {
        message.error(
          err instanceof Error ? err.message : 'Failed to load submissions',
        );
      } finally {
        setSubsLoading(false);
      }
    },
    [api, message],
  );

  const openSubmissions = (form: BaseDocument) => {
    setSubsForm(form);
    setSubsStatus('all');
    void loadSubmissions(form.id, 'all');
  };

  const openCreate = () => {
    setEditing(null);
    setName('');
    setSlug('');
    setSlugTouched(false);
    setDescription('');
    setActive(true);
    setSubmitLabel('Send Message');
    setSuccessMessage('Thank you! Your submission has been received.');
    setNotifyEmail('');
    setHoneypotField('_hp');
    setFields([
      {
        id: makeFieldId(),
        name: 'name',
        label: 'Full Name',
        type: 'text',
        required: true,
        placeholder: 'Your name',
      },
      {
        id: makeFieldId(),
        name: 'email',
        label: 'Email',
        type: 'email',
        required: true,
        placeholder: 'you@example.com',
      },
      {
        id: makeFieldId(),
        name: 'message',
        label: 'Message',
        type: 'textarea',
        required: true,
        placeholder: 'Write your message...',
      },
    ]);
    setPreviewValues({});
    setPreviewResult(null);
    setDrawerTab('builder');
    setDrawerOpen(true);
  };

  const openEdit = (doc: BaseDocument) => {
    setEditing(doc);
    setName(String(doc.name ?? ''));
    setSlug(String(doc.slug ?? ''));
    setSlugTouched(true);
    setDescription(typeof doc.description === 'string' ? doc.description : '');
    setActive(Boolean(doc.active));
    setSubmitLabel(
      typeof doc.submitLabel === 'string' && doc.submitLabel.trim()
        ? doc.submitLabel
        : 'Submit',
    );
    setSuccessMessage(
      typeof doc.successMessage === 'string' && doc.successMessage.trim()
        ? doc.successMessage
        : 'Thank you! Your submission has been received.',
    );
    setNotifyEmail(typeof doc.notifyEmail === 'string' ? doc.notifyEmail : '');
    setHoneypotField(
      typeof doc.honeypotField === 'string' ? doc.honeypotField : '_hp',
    );
    setFields(
      Array.isArray(doc.fields) ? (doc.fields as FormFieldDefinition[]) : [],
    );
    setPreviewValues({});
    setPreviewResult(null);
    setDrawerTab('builder');
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim() || !slug.trim()) {
      message.warning('Form name and slug are required');
      return;
    }
    const cleanedFields = fields
      .map((f) => ({
        ...f,
        name: f.name.trim() || toFieldName(f.label),
        label: f.label.trim() || f.name.trim(),
        options:
          f.type === 'select'
            ? (f.options ?? []).map((o) => o.trim()).filter(Boolean)
            : undefined,
      }))
      .filter((f) => f.name.length > 0);

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        slug: slug.trim(),
        description: description.trim() || null,
        active,
        submitLabel: submitLabel.trim() || 'Submit',
        successMessage:
          successMessage.trim() ||
          'Thank you! Your submission has been received.',
        notifyEmail: notifyEmail.trim() || null,
        honeypotField: honeypotField.trim() || null,
        fields: cleanedFields,
      };
      if (editing) {
        await api.updateForm(editing.id, payload);
        message.success('Form updated');
      } else {
        await api.createForm(payload);
        message.success('Form created');
      }
      setDrawerOpen(false);
      await loadForms();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to save form',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (doc: BaseDocument, nextActive: boolean) => {
    try {
      await api.updateForm(doc.id, { active: nextActive });
      setForms((prev) =>
        prev.map((f) => (f.id === doc.id ? { ...f, active: nextActive } : f)),
      );
      message.success(nextActive ? 'Form activated' : 'Form paused');
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteForm(id);
      message.success('Form deleted');
      await loadForms();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to delete form',
      );
    }
  };

  const handleCopySnippet = (doc: BaseDocument) => {
    const formSlug = String(doc.slug ?? '');
    const sampleFields: Record<string, unknown> = {};
    const formFields = Array.isArray(doc.fields)
      ? (doc.fields as FormFieldDefinition[])
      : [];
    for (const f of formFields) {
      sampleFields[f.name] =
        f.type === 'checkbox' ? true : f.type === 'number' ? 1 : `Sample ${f.label}`;
    }
    const snippet = `// Using @rvcms/client\nawait cms.forms.submit('${formSlug}', ${JSON.stringify(sampleFields, null, 2)});`;
    void navigator.clipboard.writeText(snippet);
    message.success('Copied SDK snippet');
  };

  const updateFieldAt = (idx: number, patch: Partial<FormFieldDefinition>) => {
    setFields((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
  };

  const moveField = (from: number, to: number) => {
    if (to < 0 || to >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved!);
      return copy;
    });
  };

  const handlePreviewSubmit = async () => {
    setPreviewResult(null);
    if (!editing || !editing.active) {
      for (const f of fields) {
        const val = previewValues[f.name];
        if (f.required) {
          if (f.type === 'checkbox' && !val) {
            setPreviewResult({
              type: 'error',
              text: `${f.label || f.name} is required.`,
            });
            return;
          }
          if (val === undefined || val === null || String(val).trim() === '') {
            setPreviewResult({
              type: 'error',
              text: `${f.label || f.name} is required.`,
            });
            return;
          }
        }
      }
      setPreviewResult({
        type: 'success',
        text: `[Dry run] ${successMessage || 'Submitted!'} (Save & activate form to store real submissions.)`,
      });
      return;
    }

    setPreviewSubmitting(true);
    try {
      const res = await api.submitPublicForm(
        String(editing.slug),
        previewValues,
      );
      setPreviewResult({ type: 'success', text: res.message });
      setPreviewValues({});
      message.success('Test submission recorded');
    } catch (err) {
      setPreviewResult({
        type: 'error',
        text: err instanceof Error ? err.message : 'Submission failed',
      });
    } finally {
      setPreviewSubmitting(false);
    }
  };

  const handleUpdateSubmissionStatus = async (
    subId: string,
    nextStatus: string,
  ) => {
    if (!subsForm) return;
    try {
      await api.updateFormSubmission(subsForm.id, subId, {
        status: nextStatus,
      });
      message.success(`Marked as ${nextStatus}`);
      void loadSubmissions(subsForm.id, subsStatus);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Failed to update');
    }
  };

  const handleDeleteSubmission = async (subId: string) => {
    if (!subsForm) return;
    try {
      await api.deleteFormSubmission(subsForm.id, subId);
      message.success('Submission deleted');
      void loadSubmissions(subsForm.id, subsStatus);
    } catch (err) {
      message.error(err instanceof Error ? err.message : 'Failed to delete');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Typography.Title level={3} className="!mb-0.5 !tracking-tight">
            Forms
          </Typography.Title>
          <Typography.Text type="secondary">
            Build public contact, newsletter, and survey forms with spam protection, SMTP alerts, and CSV export.
          </Typography.Text>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => void loadForms()}>
            Refresh
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
            New Form
          </Button>
        </Space>
      </div>

      <Table<BaseDocument>
        rowKey="id"
        loading={loading}
        dataSource={forms}
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="No forms yet. Create your first dynamic form."
            />
          ),
        }}
        columns={[
          {
            title: 'Form',
            key: 'name',
            render: (_: unknown, record: BaseDocument) => (
              <div>
                <div className="font-medium">{String(record.name ?? '')}</div>
                {typeof record.notifyEmail === 'string' &&
                  record.notifyEmail.trim() && (
                    <div className="flex items-center gap-1 text-[11px] opacity-60">
                      <MailOutlined />
                      <span>{record.notifyEmail}</span>
                    </div>
                  )}
              </div>
            ),
          },
          {
            title: 'Endpoint',
            dataIndex: 'slug',
            key: 'slug',
            render: (v: unknown) => {
              const s = String(v ?? '');
              const path = `${api.basePath}/forms/${s}/submit`;
              return (
                <Space size={4}>
                  <span className="font-mono text-xs">{path}</span>
                  <Button
                    size="small"
                    type="text"
                    icon={<CopyOutlined />}
                    title="Copy submit URL"
                    onClick={() => {
                      const url =
                        typeof window !== 'undefined'
                          ? `${window.location.origin}${path}`
                          : path;
                      void navigator.clipboard.writeText(url);
                      message.success('Copied submit endpoint URL');
                    }}
                  />
                </Space>
              );
            },
          },
          {
            title: 'Fields',
            dataIndex: 'fields',
            key: 'fields',
            width: 100,
            render: (v: unknown) => (
              <Tag>{Array.isArray(v) ? v.length : 0} field(s)</Tag>
            ),
          },
          {
            title: 'Active',
            dataIndex: 'active',
            key: 'active',
            width: 80,
            render: (v: unknown, record: BaseDocument) => (
              <Switch
                size="small"
                checked={Boolean(v)}
                onChange={(checked) => void handleToggleActive(record, checked)}
              />
            ),
          },
          {
            title: 'Actions',
            key: 'actions',
            width: 180,
            fixed: 'right',
            render: (_: unknown, record: BaseDocument) => (
              <Space size={4}>
                <Button
                  size="small"
                  type="text"
                  icon={<InboxOutlined />}
                  title="View submissions"
                  onClick={() => openSubmissions(record)}
                />
                <Button
                  size="small"
                  type="text"
                  icon={<EditOutlined />}
                  title="Edit form"
                  onClick={() => openEdit(record)}
                />
                <Button
                  size="small"
                  type="text"
                  icon={<CodeOutlined />}
                  title="Copy SDK snippet"
                  onClick={() => handleCopySnippet(record)}
                />
                <Popconfirm
                  title="Delete this form?"
                  okText="Delete"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => void handleDelete(record.id)}
                >
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                  />
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />

      {/* Form Builder Drawer */}
      <Drawer
        open={drawerOpen}
        size="large"
        title={editing ? `Edit Form: ${String(editing.name ?? '')}` : 'New Form'}
        onClose={() => setDrawerOpen(false)}
        extra={
          <Button
            type="primary"
            loading={saving}
            onClick={() => void handleSave()}
          >
            Save Form
          </Button>
        }
      >
        <div className="space-y-5">
          <Segmented
            value={drawerTab}
            onChange={(val) => {
              setDrawerTab(val as 'builder' | 'preview');
              setPreviewResult(null);
            }}
            options={[
              { label: 'Builder', value: 'builder', icon: <EditOutlined /> },
              {
                label: 'Live Preview',
                value: 'preview',
                icon: <EyeOutlined />,
              },
            ]}
          />

          {drawerTab === 'preview' ? (
            <Card className="border-border">
              <div className="space-y-4">
                <div>
                  <Typography.Title level={4} className="!mb-1">
                    {name || 'Untitled Form'}
                  </Typography.Title>
                  {description && (
                    <Typography.Text type="secondary">
                      {description}
                    </Typography.Text>
                  )}
                </div>

                {previewResult && (
                  <Alert
                    type={previewResult.type}
                    showIcon
                    title={previewResult.text}
                  />
                )}

                {fields.length === 0 ? (
                  <Empty description="Add fields in the Builder tab to preview this form." />
                ) : (
                  <div className="space-y-3">
                    {fields.map((f) => (
                      <div key={f.id} className="space-y-1">
                        {f.type === 'checkbox' ? (
                          <Checkbox
                            checked={Boolean(previewValues[f.name])}
                            onChange={(e) =>
                              setPreviewValues((prev) => ({
                                ...prev,
                                [f.name]: e.target.checked,
                              }))
                            }
                          >
                            {f.label || f.name}
                            {f.required && (
                              <span className="ml-1 text-red-500">*</span>
                            )}
                          </Checkbox>
                        ) : (
                          <>
                            <label className="block text-xs font-medium">
                              {f.label || f.name}
                              {f.required && (
                                <span className="ml-1 text-red-500">*</span>
                              )}
                            </label>
                            {f.type === 'textarea' ? (
                              <Input.TextArea
                                rows={3}
                                placeholder={f.placeholder}
                                value={String(previewValues[f.name] ?? '')}
                                onChange={(e) =>
                                  setPreviewValues((prev) => ({
                                    ...prev,
                                    [f.name]: e.target.value,
                                  }))
                                }
                              />
                            ) : f.type === 'number' ? (
                              <InputNumber
                                className="w-full"
                                placeholder={f.placeholder}
                                value={
                                  previewValues[f.name] as number | undefined
                                }
                                onChange={(val) =>
                                  setPreviewValues((prev) => ({
                                    ...prev,
                                    [f.name]: val,
                                  }))
                                }
                              />
                            ) : f.type === 'select' ? (
                              <Select
                                className="w-full"
                                placeholder={f.placeholder || 'Select an option'}
                                value={
                                  (previewValues[f.name] as string) || undefined
                                }
                                options={(f.options ?? [])
                                  .filter(Boolean)
                                  .map((o) => ({ label: o, value: o }))}
                                onChange={(val) =>
                                  setPreviewValues((prev) => ({
                                    ...prev,
                                    [f.name]: val,
                                  }))
                                }
                              />
                            ) : (
                              <Input
                                type={f.type === 'email' ? 'email' : 'text'}
                                placeholder={f.placeholder}
                                value={String(previewValues[f.name] ?? '')}
                                onChange={(e) =>
                                  setPreviewValues((prev) => ({
                                    ...prev,
                                    [f.name]: e.target.value,
                                  }))
                                }
                              />
                            )}
                          </>
                        )}
                      </div>
                    ))}
                    <Button
                      type="primary"
                      loading={previewSubmitting}
                      onClick={() => void handlePreviewSubmit()}
                    >
                      {submitLabel || 'Submit'}
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Form Name</label>
                  <Input
                    value={name}
                    placeholder="Contact Us"
                    onChange={(e) => {
                      const val = e.target.value;
                      setName(val);
                      if (!editing && !slugTouched) {
                        setSlug(slugify(val));
                      }
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Slug</label>
                  <Input
                    value={slug}
                    placeholder="contact-us"
                    className="font-mono text-xs"
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(e.target.value);
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_auto]">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium">Description</label>
                  <Input
                    value={description}
                    placeholder="Optional subtitle shown above the form"
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
                <div className="flex items-end gap-2 pb-1">
                  <Switch checked={active} onChange={setActive} />
                  <span className="text-sm">Active</span>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Typography.Title level={5} className="!mb-0">
                    Fields ({fields.length})
                  </Typography.Title>
                  <Button
                    size="small"
                    type="dashed"
                    icon={<PlusOutlined />}
                    onClick={() =>
                      setFields((prev) => [...prev, createDefaultField('text')])
                    }
                  >
                    Add Field
                  </Button>
                </div>

                {fields.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs opacity-60">
                    No fields yet. Click Add Field above.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {fields.map((f, idx) => {
                      const isDragging = dragIdx === idx;
                      const isDragOver =
                        dragOverIdx === idx && dragIdx !== null && dragIdx !== idx;
                      return (
                        <div
                          key={f.id}
                          draggable
                          onDragStart={() => setDragIdx(idx)}
                          onDragOver={(e) => {
                            if (dragIdx === null) return;
                            e.preventDefault();
                            setDragOverIdx(idx);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (dragIdx !== null && dragIdx !== idx) {
                              moveField(dragIdx, idx);
                            }
                            setDragIdx(null);
                            setDragOverIdx(null);
                          }}
                          onDragEnd={() => {
                            setDragIdx(null);
                            setDragOverIdx(null);
                          }}
                          className={`rounded-lg transition ${isDragOver ? 'ring-2 ring-primary/40' : ''} ${isDragging ? 'opacity-60' : ''}`}
                        >
                          <Card
                            size="small"
                            className="border-border"
                            title={
                              <Space size={6}>
                                <HolderOutlined className="cursor-grab opacity-50 active:cursor-grabbing" />
                                <Tag className="m-0 text-[10px] uppercase">
                                  {f.type}
                                </Tag>
                                <span className="text-xs font-medium">
                                  {f.label || f.name || 'Untitled'}
                                </span>
                                {f.required && (
                                  <Tag color="red" className="m-0 text-[10px]">
                                    required
                                  </Tag>
                                )}
                              </Space>
                            }
                            extra={
                              <Space size={2}>
                                <Button
                                  size="small"
                                  type="text"
                                  icon={<ArrowUpOutlined />}
                                  disabled={idx === 0}
                                  onClick={() => moveField(idx, idx - 1)}
                                />
                                <Button
                                  size="small"
                                  type="text"
                                  icon={<ArrowDownOutlined />}
                                  disabled={idx === fields.length - 1}
                                  onClick={() => moveField(idx, idx + 1)}
                                />
                                <Button
                                  size="small"
                                  type="text"
                                  danger
                                  icon={<DeleteOutlined />}
                                  onClick={() =>
                                    setFields((prev) =>
                                      prev.filter((_, i) => i !== idx),
                                    )
                                  }
                                />
                              </Space>
                            }
                          >
                            <div className="space-y-2.5">
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                <Input
                                  size="small"
                                  placeholder="Label"
                                  value={f.label}
                                  onChange={(e) => {
                                    const nextLabel = e.target.value;
                                    updateFieldAt(idx, {
                                      label: nextLabel,
                                      ...(!f.name
                                        ? { name: toFieldName(nextLabel) }
                                        : {}),
                                    });
                                  }}
                                />
                                <Input
                                  size="small"
                                  placeholder="field_name"
                                  className="font-mono text-xs"
                                  value={f.name}
                                  onChange={(e) =>
                                    updateFieldAt(idx, { name: e.target.value })
                                  }
                                />
                                <Select
                                  size="small"
                                  value={f.type}
                                  options={FIELD_TYPE_OPTIONS}
                                  onChange={(nextType) =>
                                    updateFieldAt(idx, {
                                      type: nextType,
                                      options:
                                        nextType === 'select'
                                          ? (f.options ?? ['Option 1', 'Option 2'])
                                          : undefined,
                                    })
                                  }
                                />
                              </div>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto] items-center">
                                <Input
                                  size="small"
                                  placeholder="Placeholder (optional)"
                                  value={f.placeholder ?? ''}
                                  onChange={(e) =>
                                    updateFieldAt(idx, {
                                      placeholder: e.target.value,
                                    })
                                  }
                                />
                                <Checkbox
                                  checked={Boolean(f.required)}
                                  onChange={(e) =>
                                    updateFieldAt(idx, {
                                      required: e.target.checked,
                                    })
                                  }
                                >
                                  Required
                                </Checkbox>
                              </div>
                              {f.type === 'select' && (
                                <Input
                                  size="small"
                                  placeholder="Options (comma-separated, e.g. Sales, Support, Other)"
                                  value={(f.options ?? []).join(', ')}
                                  onChange={(e) =>
                                    updateFieldAt(idx, {
                                      options: e.target.value
                                        .split(',')
                                        .map((s) => s.trim()),
                                    })
                                  }
                                />
                              )}
                            </div>
                          </Card>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <Card size="small" title="Submission & Security Settings" className="border-border">
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-xs font-medium">
                        Submit Button Label
                      </label>
                      <Input
                        size="small"
                        value={submitLabel}
                        onChange={(e) => setSubmitLabel(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium">
                        Honeypot Anti-Spam Field
                      </label>
                      <Input
                        size="small"
                        className="font-mono text-xs"
                        value={honeypotField}
                        placeholder="_hp"
                        onChange={(e) => setHoneypotField(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">
                      Notification Email (optional, requires SMTP)
                    </label>
                    <Input
                      size="small"
                      placeholder="team@company.com"
                      value={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium">
                      Success Message
                    </label>
                    <Input.TextArea
                      rows={2}
                      size="small"
                      value={successMessage}
                      onChange={(e) => setSuccessMessage(e.target.value)}
                    />
                  </div>
                </div>
              </Card>
            </div>
          )}
        </div>
      </Drawer>

      {/* Submissions Drawer */}
      <Drawer
        open={Boolean(subsForm)}
        size="large"
        title={
          subsForm
            ? `Submissions: ${String(subsForm.name ?? subsForm.slug)}`
            : 'Submissions'
        }
        onClose={() => setSubsForm(null)}
        extra={
          subsForm && (
            <Space size={6}>
              <Button
                size="small"
                icon={<DownloadOutlined />}
                href={api.getFormSubmissionsExportUrl(subsForm.id, subsStatus)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Export CSV
              </Button>
              <Button
                size="small"
                icon={<ReloadOutlined />}
                onClick={() => void loadSubmissions(subsForm.id, subsStatus)}
              />
            </Space>
          )
        }
      >
        <div className="space-y-4">
          <Segmented
            value={subsStatus}
            onChange={(val) => {
              const next = String(val);
              setSubsStatus(next);
              if (subsForm) {
                void loadSubmissions(subsForm.id, next);
              }
            }}
            options={[
              { label: 'All', value: 'all' },
              { label: 'Unread', value: 'unread' },
              { label: 'Read', value: 'read' },
              { label: 'Archived', value: 'archived' },
            ]}
          />

          {subsLoading ? (
            <div className="py-12 text-center text-xs opacity-60">
              Loading submissions...
            </div>
          ) : subs.length === 0 ? (
            <Empty description="No submissions found for this filter." />
          ) : (
            <div className="space-y-3">
              {subs.map((sub) => {
                const subData =
                  sub.data && typeof sub.data === 'object' && !Array.isArray(sub.data)
                    ? (sub.data as Record<string, unknown>)
                    : {};
                const status = String(sub.status ?? 'unread');
                return (
                  <Card
                    key={sub.id}
                    size="small"
                    className="border-border"
                    title={
                      <Space size={8} wrap>
                        <Tag
                          color={STATUS_TAG_COLORS[status] ?? 'default'}
                          className="m-0 uppercase text-[10px]"
                        >
                          {status}
                        </Tag>
                        <span className="font-mono text-[11px] opacity-65">
                          {sub.createdAt
                            ? new Date(String(sub.createdAt)).toLocaleString()
                            : sub.id}
                        </span>
                        {typeof sub.ipAddress === 'string' &&
                          sub.ipAddress &&
                          sub.ipAddress !== 'unknown' && (
                            <span className="font-mono text-[11px] opacity-50">
                              {sub.ipAddress}
                            </span>
                          )}
                      </Space>
                    }
                    extra={
                      <Space size={4}>
                        {status !== 'read' && (
                          <Button
                            size="small"
                            type="text"
                            icon={<CheckOutlined />}
                            title="Mark as read"
                            onClick={() =>
                              void handleUpdateSubmissionStatus(sub.id, 'read')
                            }
                          />
                        )}
                        {status !== 'archived' && (
                          <Button
                            size="small"
                            type="text"
                            icon={<InboxOutlined />}
                            title="Archive"
                            onClick={() =>
                              void handleUpdateSubmissionStatus(
                                sub.id,
                                'archived',
                              )
                            }
                          />
                        )}
                        <Popconfirm
                          title="Delete this submission?"
                          okText="Delete"
                          okButtonProps={{ danger: true }}
                          onConfirm={() => void handleDeleteSubmission(sub.id)}
                        >
                          <Button
                            size="small"
                            type="text"
                            danger
                            icon={<DeleteOutlined />}
                          />
                        </Popconfirm>
                      </Space>
                    }
                  >
                    <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2 text-xs">
                      {Object.entries(subData).map(([k, v]) => (
                        <div key={k} className="space-y-0.5">
                          <dt className="font-mono text-[10px] uppercase tracking-wider opacity-55">
                            {k}
                          </dt>
                          <dd className="whitespace-pre-wrap break-words font-medium">
                            {typeof v === 'boolean'
                              ? v
                                ? 'Yes'
                                : 'No'
                              : String(v ?? '—')}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </Drawer>
    </div>
  );
}
