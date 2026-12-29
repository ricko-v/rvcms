'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';

interface PublicFormField {
  id: string;
  name: string;
  label: string;
  type: 'text' | 'email' | 'textarea' | 'number' | 'select' | 'checkbox';
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

interface PublicForm {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  fields: PublicFormField[];
  submitLabel: string;
  successMessage: string;
  honeypotField?: string | null;
}

function inferAutoComplete(field: PublicFormField): string | undefined {
  const name = field.name.toLowerCase();
  if (field.type === 'email' || name.includes('email')) return 'email';
  if (name === 'name' || name.includes('full_name') || name.includes('fullname')) {
    return 'name';
  }
  return undefined;
}

export function DynamicFormEmbed({ formSlug }: { formSlug: string }) {
  const instanceId = useId();
  const [form, setForm] = useState<PublicForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/cms/forms/${encodeURIComponent(formSlug)}/public`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Form not found or inactive.');
        return (await res.json()) as PublicForm;
      })
      .then((data) => {
        if (!cancelled) setForm(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load form');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [formSlug]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const payload: Record<string, unknown> = { ...values };
      if (form.honeypotField) {
        payload[form.honeypotField] = honeypot;
      }
      const res = await fetch(
        `/api/cms/forms/${encodeURIComponent(formSlug)}/submit`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const data = (await res.json()) as {
        message?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(data.error?.message ?? 'Submission failed.');
      }
      setSuccess(data.message ?? form.successMessage);
      setValues({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-3xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-8 text-center text-sm text-[var(--pub-subtle)]">
        Loading form...
      </div>
    );
  }

  if (!form) {
    return (
      <div className="rounded-3xl border border-dashed border-[var(--pub-border)] bg-[var(--pub-surface)] p-8 text-center text-sm text-[var(--pub-subtle)]">
        {error ?? `Form "${formSlug}" is unavailable.`}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-5 rounded-3xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-7 shadow-[0_18px_40px_-28px_rgba(24,21,18,0.28)] sm:p-9"
    >
      <div className="border-b border-[var(--pub-border-subtle)] pb-4">
        <h3 className="rvcms-display text-2xl font-normal tracking-tight text-[var(--pub-ink)]">
          {form.name}
        </h3>
        {form.description && (
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--pub-muted)]">
            {form.description}
          </p>
        )}
      </div>

      {success && (
        <div
          role="status"
          className="rounded-xl border border-[var(--site-accent,#0f766e)]/30 bg-[var(--site-accent,#0f766e)]/10 px-4 py-3 text-sm font-medium text-[var(--site-accent,#0f766e)]"
        >
          {success}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {form.honeypotField && (
        <input
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          className="hidden"
          aria-hidden="true"
        />
      )}

      {form.fields.map((f) => {
        const fieldId = `${instanceId}-${f.id}`;
        const autoComplete = inferAutoComplete(f);
        return (
          <div key={f.id} className="space-y-1.5">
            {f.type === 'checkbox' ? (
              <label
                htmlFor={fieldId}
                className="flex cursor-pointer items-start gap-2.5 text-sm text-[var(--pub-ink)]"
              >
                <input
                  id={fieldId}
                  name={f.name}
                  type="checkbox"
                  required={Boolean(f.required)}
                  checked={Boolean(values[f.name])}
                  onChange={(e) =>
                    setValues((prev) => ({
                      ...prev,
                      [f.name]: e.target.checked,
                    }))
                  }
                  className="rvcms-form-control mt-0.5 h-4 w-4 rounded border-[var(--pub-border)] accent-[var(--site-accent,#0f766e)]"
                />
                <span className="leading-snug text-[var(--pub-muted)]">
                  {f.label}
                  {f.required && <span className="ml-0.5 text-red-600">*</span>}
                </span>
              </label>
            ) : (
              <>
                <label
                  htmlFor={fieldId}
                  className="block text-sm font-medium text-[var(--pub-ink)]"
                >
                  {f.label}
                  {f.required && <span className="ml-0.5 text-red-600">*</span>}
                </label>
                {f.type === 'textarea' ? (
                  <textarea
                    id={fieldId}
                    name={f.name}
                    rows={4}
                    required={Boolean(f.required)}
                    placeholder={f.placeholder}
                    value={String(values[f.name] ?? '')}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [f.name]: e.target.value,
                      }))
                    }
                    className="rvcms-form-control w-full rounded-xl border border-[var(--pub-border)] bg-[var(--pub-input-bg)] px-3.5 py-2.5 text-sm text-[var(--pub-ink)] transition placeholder:text-[var(--pub-subtle)]"
                  />
                ) : f.type === 'select' ? (
                  <select
                    id={fieldId}
                    name={f.name}
                    required={Boolean(f.required)}
                    value={String(values[f.name] ?? '')}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [f.name]: e.target.value,
                      }))
                    }
                    className="rvcms-form-control w-full rounded-xl border border-[var(--pub-border)] bg-[var(--pub-input-bg)] px-3.5 py-2.5 text-sm text-[var(--pub-ink)] transition"
                  >
                    <option value="">
                      {f.placeholder || 'Select an option'}
                    </option>
                    {(f.options ?? []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={fieldId}
                    name={f.name}
                    type={
                      f.type === 'email'
                        ? 'email'
                        : f.type === 'number'
                          ? 'number'
                          : 'text'
                    }
                    autoComplete={autoComplete}
                    required={Boolean(f.required)}
                    placeholder={f.placeholder}
                    value={String(values[f.name] ?? '')}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [f.name]: e.target.value,
                      }))
                    }
                    className="rvcms-form-control w-full rounded-xl border border-[var(--pub-border)] bg-[var(--pub-input-bg)] px-3.5 py-2.5 text-sm text-[var(--pub-ink)] transition placeholder:text-[var(--pub-subtle)]"
                  />
                )}
              </>
            )}
          </div>
        );
      })}

      <div className="pt-2">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--site-accent,#0f766e)] px-6 py-3 text-sm font-semibold text-white transition duration-200 hover:-translate-y-0.5 hover:opacity-95 disabled:translate-y-0 disabled:opacity-60 sm:w-auto"
        >
          <span>{submitting ? 'Sending...' : form.submitLabel}</span>
          {!submitting && <span aria-hidden="true">→</span>}
        </button>
      </div>
    </form>
  );
}
