import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react';

export interface RVCMSGalleryItem {
  imageUrl: string;
  caption?: string;
  alt?: string;
}

function safeClientMediaUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.startsWith('/\\')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return null;
}

export function RVCMSGalleryLightbox({
  items,
  columns = 3,
  activeLocale = 'en',
}: {
  items: RVCMSGalleryItem[];
  columns?: 2 | 3 | 4;
  activeLocale?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const isId = activeLocale === 'id';

  const safeItems = items
    .map((item) => ({
      ...item,
      imageUrl: safeClientMediaUrl(item.imageUrl) ?? '',
    }))
    .filter((item) => Boolean(item.imageUrl));

  const openAt = (idx: number) => {
    setActiveIdx(idx);
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  };

  const close = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
    setActiveIdx(null);
  }, []);

  const showPrev = useCallback(() => {
    setActiveIdx((prev) =>
      prev === null ? null : (prev - 1 + safeItems.length) % safeItems.length,
    );
  }, [safeItems.length]);

  const showNext = useCallback(() => {
    setActiveIdx((prev) =>
      prev === null ? null : (prev + 1) % safeItems.length,
    );
  }, [safeItems.length]);

  // Safari fallback for <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const onClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };
    dialog.addEventListener('click', onClick);
    return () => dialog.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    if (activeIdx === null || safeItems.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        showPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        showNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIdx, safeItems.length, showPrev, showNext]);

  if (safeItems.length === 0) return null;

  const colClass =
    columns === 2
      ? 'rv-gallery-cols-2'
      : columns === 4
        ? 'rv-gallery-cols-4'
        : 'rv-gallery-cols-3';
  const current = activeIdx !== null ? safeItems[activeIdx] : null;

  return (
    <>
      <div className={`rv-gallery-grid ${colClass}`}>
        {safeItems.map((item, idx) => (
          <button
            key={`${item.imageUrl}-${idx}`}
            type="button"
            onClick={() => openAt(idx)}
            aria-label={
              item.caption ||
              item.alt ||
              (isId ? `Buka gambar ${idx + 1}` : `Open image ${idx + 1}`)
            }
            className="rv-gallery-item"
          >
            <div className="rv-gallery-thumb">
              <img
                src={item.imageUrl}
                alt={item.alt || item.caption || `Gallery image ${idx + 1}`}
              />
            </div>
            {item.caption ? (
              <div className="rv-gallery-caption">
                <span className="rv-gallery-caption-text">{item.caption}</span>
                <span className="rv-gallery-caption-arrow" aria-hidden="true">
                  ↗
                </span>
              </div>
            ) : null}
          </button>
        ))}
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => setActiveIdx(null)}
        {...({ closedby: 'any' } as Record<string, unknown>)}
        className="rv-lightbox-dialog"
      >
        {current && activeIdx !== null ? (
          <div>
            <div className="rv-lightbox-bar">
              <div className="rv-lightbox-meta">
                <span className="rv-lightbox-counter">
                  {activeIdx + 1} / {safeItems.length}
                </span>
                <span id={titleId} className="rv-lightbox-title">
                  {current.caption ||
                    current.alt ||
                    (isId ? 'Pratinjau Gambar' : 'Image Preview')}
                </span>
              </div>
              <div className="rv-lightbox-controls">
                {safeItems.length > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={showPrev}
                      aria-label={isId ? 'Gambar sebelumnya' : 'Previous image'}
                      className="rv-lightbox-btn"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={showNext}
                      aria-label={isId ? 'Gambar berikutnya' : 'Next image'}
                      className="rv-lightbox-btn"
                    >
                      →
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={close}
                  aria-label={isId ? 'Tutup lightbox' : 'Close lightbox'}
                  className="rv-lightbox-btn"
                >
                  {isId ? 'Tutup' : 'Close'}
                </button>
              </div>
            </div>
            <div className="rv-lightbox-stage">
              <img
                src={current.imageUrl}
                alt={current.alt || current.caption || 'Preview'}
              />
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}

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
  if (
    name === 'name' ||
    name.includes('full_name') ||
    name.includes('fullname')
  ) {
    return 'name';
  }
  return undefined;
}

export function RVCMSFormEmbed({
  formSlug,
  apiBasePath = '/api/cms',
}: {
  formSlug: string;
  apiBasePath?: string;
}) {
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
    fetch(`${apiBasePath}/forms/${encodeURIComponent(formSlug)}/public`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Form not found or inactive.');
        return (await res.json()) as PublicForm;
      })
      .then((data) => {
        if (!cancelled) setForm(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load form.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBasePath, formSlug]);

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
        `${apiBasePath}/forms/${encodeURIComponent(formSlug)}/submit`,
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
    return <div className="rv-form-placeholder">Loading form...</div>;
  }

  if (!form) {
    return (
      <div className="rv-form-placeholder">
        {error ?? `Form "${formSlug}" is unavailable.`}
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="rv-form-card">
      <div className="rv-form-head">
        <h3 className="rv-form-title">{form.name}</h3>
        {form.description ? (
          <p className="rv-form-desc">{form.description}</p>
        ) : null}
      </div>

      {success ? (
        <div role="status" className="rv-form-alert rv-form-alert-success">
          {success}
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="rv-form-alert rv-form-alert-error">
          {error}
        </div>
      ) : null}

      {form.honeypotField ? (
        <input
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          className="rv-honeypot"
          aria-hidden="true"
        />
      ) : null}

      {form.fields.map((f) => {
        const fieldId = `${instanceId}-${f.id}`;
        const autoComplete = inferAutoComplete(f);
        if (f.type === 'checkbox') {
          return (
            <label key={f.id} htmlFor={fieldId} className="rv-form-checkbox">
              <input
                id={fieldId}
                name={f.name}
                type="checkbox"
                required={Boolean(f.required)}
                checked={Boolean(values[f.name])}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [f.name]: e.target.checked }))
                }
              />
              <span>
                {f.label}
                {f.required ? <span className="rv-form-req">*</span> : null}
              </span>
            </label>
          );
        }

        return (
          <div key={f.id} className="rv-form-field">
            <label htmlFor={fieldId} className="rv-form-label">
              {f.label}
              {f.required ? <span className="rv-form-req">*</span> : null}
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
                  setValues((prev) => ({ ...prev, [f.name]: e.target.value }))
                }
                className="rv-form-control"
              />
            ) : f.type === 'select' ? (
              <select
                id={fieldId}
                name={f.name}
                required={Boolean(f.required)}
                value={String(values[f.name] ?? '')}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [f.name]: e.target.value }))
                }
                className="rv-form-control"
              >
                <option value="">Select an option...</option>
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
                type={f.type}
                required={Boolean(f.required)}
                autoComplete={autoComplete}
                placeholder={f.placeholder}
                value={String(values[f.name] ?? '')}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    [f.name]:
                      f.type === 'number'
                        ? e.target.valueAsNumber
                        : e.target.value,
                  }))
                }
                className="rv-form-control"
              />
            )}
          </div>
        );
      })}

      <div>
        <button type="submit" disabled={submitting} className="rv-btn rv-btn-lg">
          {submitting ? 'Sending...' : form.submitLabel || 'Send Message'}
        </button>
      </div>
    </form>
  );
}

export function RVCMSThemePreviewBanner({
  themeName,
  themeId,
}: {
  themeName: string;
  themeId: string;
}) {
  const [hiddenInCustomizer, setHiddenInCustomizer] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (new URLSearchParams(window.location.search).get('rvcms_customizer') === '1') {
      setHiddenInCustomizer(true);
    }
  }, []);

  if (hiddenInCustomizer) return null;

  const handleExit = () => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.delete('rvcms_theme');
    window.location.assign(url.pathname + url.search + url.hash);
  };

  return (
    <aside
      className="rv-theme-preview-banner"
      aria-label={`Previewing theme ${themeName}`}
    >
      <span className="rv-theme-preview-dot" aria-hidden="true" />
      <span className="rv-theme-preview-label">
        Previewing: <strong>{themeName}</strong>{' '}
        <span className="rv-theme-preview-id">({themeId})</span>
      </span>
      <button
        type="button"
        onClick={handleExit}
        className="rv-theme-preview-exit"
      >
        Exit Preview
      </button>
    </aside>
  );
}

export function RVCMSColorModeToggle({
  defaultMode = 'auto',
  storageKey = 'rvcms-site-scheme',
}: {
  defaultMode?: 'light' | 'dark' | 'auto';
  storageKey?: string;
}) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const isPreviewMode = () => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.has('rvcms_theme') || params.has('rvcms_theme_draft');
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isPreviewMode()) return;

    const root = buttonRef.current?.closest<HTMLElement>('.rv-theme-root');
    if (!root) return;

    const applyStored = (val: string | null) => {
      if (val === 'light' || val === 'dark') {
        root.setAttribute('data-rv-user-scheme', val);
        document.documentElement.style.colorScheme = val;
      } else {
        root.removeAttribute('data-rv-user-scheme');
        document.documentElement.style.colorScheme = '';
      }
    };

    try {
      const stored = localStorage.getItem(storageKey);
      if (stored === 'light' || stored === 'dark') {
        applyStored(stored);
      }
    } catch {
      // Ignore storage errors
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== storageKey) return;
      applyStored(e.newValue);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [storageKey]);

  const handleToggle = () => {
    if (typeof window === 'undefined') return;
    const root = buttonRef.current?.closest<HTMLElement>('.rv-theme-root');
    if (!root) return;

    const explicit = root.getAttribute('data-rv-user-scheme');
    const system: 'light' | 'dark' = window.matchMedia(
      '(prefers-color-scheme: dark)',
    ).matches
      ? 'dark'
      : 'light';
    const current: 'light' | 'dark' =
      explicit === 'light' || explicit === 'dark'
        ? explicit
        : defaultMode === 'dark'
          ? 'dark'
          : defaultMode === 'light'
            ? 'light'
            : system;
    const target: 'light' | 'dark' = current === 'dark' ? 'light' : 'dark';

    root.setAttribute('data-rv-user-scheme', target);
    const inPreview = isPreviewMode();
    if (!inPreview) {
      document.documentElement.style.colorScheme = target;
      try {
        localStorage.setItem(storageKey, target);
      } catch {
        // Ignore storage errors
      }
    }
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={handleToggle}
      className="rv-scheme-toggle"
      aria-label="Toggle light or dark mode"
      title="Toggle light / dark mode"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="rv-scheme-icon rv-scheme-icon-sun"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      >
        <circle cx="10" cy="10" r="3.5" />
        <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="rv-scheme-icon rv-scheme-icon-moon"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M16.5 11.7A6.5 6.5 0 0 1 8.3 3.5a6.5 6.5 0 1 0 8.2 8.2Z" />
      </svg>
    </button>
  );
}

export interface RVCMSInlineEditableProps {
  value: string;
  placeholder?: string;
  multiline?: boolean;
  className?: string;
  as?: 'span' | 'div' | 'h1' | 'h2' | 'h3' | 'p';
  onCommit: (nextValue: string) => void;
}

export function RVCMSInlineEditable({
  value,
  placeholder,
  multiline = false,
  className,
  as = 'span',
  onCommit,
}: RVCMSInlineEditableProps) {
  const elRef = useRef<HTMLElement | null>(null);
  const focusedRef = useRef(false);

  useEffect(() => {
    const el = elRef.current;
    if (!el || focusedRef.current) return;
    if (el.textContent !== value) {
      el.textContent = value;
    }
  }, [value]);

  const setRef = (node: HTMLElement | null) => {
    elRef.current = node;
    if (node && !focusedRef.current && node.textContent !== value) {
      node.textContent = value;
    }
  };

  const Tag = as;

  return (
    <Tag
      ref={setRef as never}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline={multiline || undefined}
      data-placeholder={placeholder}
      className={`rv-inline-editable${className ? ` ${className}` : ''}`}
      onClick={(e) => {
        e.stopPropagation();
      }}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onBlur={() => {
        focusedRef.current = false;
        const raw = elRef.current?.textContent ?? '';
        const cleaned = multiline ? raw.replace(/\r/g, '').trim() : raw.replace(/\s+/g, ' ').trim();
        if (cleaned !== value) {
          onCommit(cleaned);
        }
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          if (elRef.current) {
            elRef.current.textContent = value;
          }
          elRef.current?.blur();
          return;
        }
        if (!multiline && e.key === 'Enter') {
          e.preventDefault();
          elRef.current?.blur();
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        const plain = e.clipboardData.getData('text/plain');
        const sanitized = multiline ? plain.replace(/\r/g, '') : plain.replace(/[\r\n]+/g, ' ');
        if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
          document.execCommand('insertText', false, sanitized);
          return;
        }
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const node = document.createTextNode(sanitized);
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }}
    />
  );
}
