'use client';

import { useEffect } from 'react';

const STORAGE_KEY = 'rvcms-site-scheme';

function getMetaEl(): HTMLMetaElement | null {
  return document.querySelector('meta[name="color-scheme"]');
}

function getSystemScheme(): 'light' | 'dark' {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function getStoredScheme(): 'light' | 'dark' | null {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

export function SiteThemeToggle({
  activeLocale = 'en',
}: {
  activeLocale?: 'en' | 'id';
}) {
  useEffect(() => {
    const stored = getStoredScheme();
    const meta = getMetaEl();
    if (meta && stored) {
      meta.content = stored;
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const meta = getMetaEl();
      if (!meta) return;
      meta.content =
        e.newValue === 'light' || e.newValue === 'dark'
          ? e.newValue
          : 'light dark';
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const handleToggle = () => {
    const system = getSystemScheme();
    const stored = getStoredScheme();
    const current = stored ?? system;
    const target = current === 'dark' ? 'light' : 'dark';
    const meta = getMetaEl();

    if (target === system) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      if (meta) meta.content = 'light dark';
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, target);
      } catch {
        // Ignore storage errors
      }
      if (meta) meta.content = target;
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={
        activeLocale === 'id'
          ? 'Ganti tema terang / gelap'
          : 'Toggle light / dark theme'
      }
      title={activeLocale === 'id' ? 'Tema terang / gelap' : 'Light / dark theme'}
      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)] text-[var(--pub-ink)] transition hover:border-[var(--site-accent,#0f766e)] hover:text-[var(--site-accent,#0f766e)]"
    >
      {/* Sun icon shown in dark mode to switch to light */}
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="rvcms-theme-icon-sun h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      >
        <circle cx="10" cy="10" r="3.5" />
        <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4" />
      </svg>
      {/* Moon icon shown in light mode to switch to dark */}
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="rvcms-theme-icon-moon h-4 w-4"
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
