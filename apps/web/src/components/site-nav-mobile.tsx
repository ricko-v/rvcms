'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { SiteThemeToggle } from './site-theme-toggle';

export interface MobileNavItem {
  id: string;
  label: string;
  href: string;
  badge?: string;
  openInNewTab?: boolean;
  children?: Array<{
    id: string;
    label: string;
    href: string;
    badge?: string;
    description?: string;
    openInNewTab?: boolean;
  }>;
}

export function SiteNavMobile({
  items,
  activeLocale,
  enHref,
  idHref,
  ctaLabel,
  ctaUrl,
  editHref,
  editLabel,
  allowDarkMode = true,
  defaultColorMode = 'auto',
}: {
  items: MobileNavItem[];
  activeLocale: 'en' | 'id';
  enHref: string;
  idHref: string;
  ctaLabel?: string;
  ctaUrl?: string;
  editHref?: string | null;
  editLabel?: string;
  allowDarkMode?: boolean;
  defaultColorMode?: 'light' | 'dark' | 'auto';
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const close = () => setOpen(false);

  return (
    <div className="flex items-center gap-2 md:hidden">
      {allowDarkMode && (
        <SiteThemeToggle
          activeLocale={activeLocale}
          defaultMode={defaultColorMode}
        />
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={activeLocale === 'id' ? 'Buka navigasi' : 'Toggle navigation'}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)] text-[var(--pub-ink)] transition hover:border-[var(--site-accent,#0f766e)] hover:text-[var(--site-accent,#0f766e)]"
      >
        {open ? (
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <path d="M5 5l10 10M15 5L5 15" />
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />
          </svg>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          className="absolute inset-x-0 top-full z-50 border-b border-[var(--pub-border)] bg-[var(--pub-surface)] px-5 pb-6 pt-4 shadow-[0_24px_48px_-24px_rgba(24,21,18,0.28)]"
        >
          <nav className="flex flex-col gap-1">
            {items.map((item) => {
              const isExternal =
                item.openInNewTab || /^https?:\/\//i.test(item.href);
              return (
                <div key={item.id} className="flex flex-col">
                  {isExternal ? (
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={close}
                      className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--pub-ink)] transition hover:bg-[var(--pub-surface-hover)]"
                    >
                      <span>{item.label}</span>
                      {item.badge && (
                        <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--site-accent,#0f766e)]">
                          {item.badge}
                        </span>
                      )}
                    </a>
                  ) : (
                    <Link
                      href={item.href}
                      onClick={close}
                      className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--pub-ink)] transition hover:bg-[var(--pub-surface-hover)]"
                    >
                      <span>{item.label}</span>
                      {item.badge && (
                        <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--site-accent,#0f766e)]">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  )}

                  {item.children && item.children.length > 0 && (
                    <div className="ml-4 flex flex-col border-l border-[var(--pub-border)] pl-3">
                      {item.children.map((child) => {
                        const childExt =
                          child.openInNewTab || /^https?:\/\//i.test(child.href);
                        return childExt ? (
                          <a
                            key={child.id}
                            href={child.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={close}
                            className="rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--pub-muted)] hover:bg-[var(--pub-surface-hover)] hover:text-[var(--pub-ink)]"
                          >
                            {child.label}
                          </a>
                        ) : (
                          <Link
                            key={child.id}
                            href={child.href}
                            onClick={close}
                            className="rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--pub-muted)] hover:bg-[var(--pub-surface-hover)] hover:text-[var(--pub-ink)]"
                          >
                            {child.label}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[var(--pub-border-subtle)] pt-4">
            <div className="inline-flex overflow-hidden rounded-full border border-[var(--pub-border)] bg-[var(--pub-input-bg)] p-0.5 text-[11px] font-semibold">
              <Link
                href={enHref}
                onClick={close}
                className={`rounded-full px-3 py-1 transition ${
                  activeLocale === 'en'
                    ? 'bg-[var(--site-accent,#0f766e)] text-white'
                    : 'text-[var(--pub-muted)]'
                }`}
              >
                EN
              </Link>
              <Link
                href={idHref}
                onClick={close}
                className={`rounded-full px-3 py-1 transition ${
                  activeLocale === 'id'
                    ? 'bg-[var(--site-accent,#0f766e)] text-white'
                    : 'text-[var(--pub-muted)]'
                }`}
              >
                ID
              </Link>
            </div>

            {editHref && (
              <Link
                href={editHref}
                onClick={close}
                className="inline-flex items-center rounded-full border border-[var(--site-accent,#0f766e)]/30 bg-[var(--site-accent,#0f766e)]/10 px-3.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--site-accent,#0f766e)]"
              >
                {editLabel || 'Edit Page'}
              </Link>
            )}

            {ctaLabel && ctaUrl && (
              <Link
                href={ctaUrl}
                onClick={close}
                className="ml-auto inline-flex items-center rounded-full bg-[var(--site-accent,#0f766e)] px-4 py-2 text-xs font-semibold text-white"
              >
                {ctaLabel} →
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
