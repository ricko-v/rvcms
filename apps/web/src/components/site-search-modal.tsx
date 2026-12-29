'use client';

import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';

interface SearchResultItem {
  kind: 'page' | 'post';
  id: string;
  title: string;
  excerpt?: string;
  href: string;
  badge?: string;
}

export function SiteSearchTrigger({
  activeLocale,
  compact = false,
}: {
  activeLocale: 'en' | 'id';
  compact?: boolean;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const openModal = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }
    setOpen(true);
    setActiveIndex(0);
    setTimeout(() => inputRef.current?.focus(), 20);
  }, []);

  const closeModal = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
    setOpen(false);
  }, []);

  // Global Cmd+K / Ctrl+K shortcut only on the primary (non-compact) trigger
  useEffect(() => {
    if (compact) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const dialog = dialogRef.current;
        if (dialog?.open) {
          closeModal();
        } else {
          openModal();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [compact, openModal, closeModal]);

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

  // Debounced live search fetch while modal is open
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      qs.set('lang', activeLocale);
      fetch(`/api/search?${qs.toString()}`, { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error('Search failed');
          return (await res.json()) as { items?: SearchResultItem[] };
        })
        .then((data) => {
          setItems(Array.isArray(data.items) ? data.items : []);
          setActiveIndex(0);
        })
        .catch((err) => {
          if ((err as { name?: string })?.name !== 'AbortError') {
            setItems([]);
          }
        })
        .finally(() => setLoading(false));
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, activeLocale]);

  const navigateTo = (href: string) => {
    closeModal();
    setQuery('');
    router.push(href);
  };

  const handleInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (items.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = items[activeIndex];
      if (target) navigateTo(target.href);
    }
  };

  const isId = activeLocale === 'id';

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={openModal}
          aria-label={isId ? 'Cari halaman dan artikel' : 'Search pages and articles'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)] text-[var(--pub-ink)] transition hover:border-[var(--site-accent,#0f766e)] hover:text-[var(--site-accent,#0f766e)]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <circle cx="9" cy="9" r="5.5" />
            <path d="m13.5 13.5 3.5 3.5" />
          </svg>
        </button>
      ) : (
        <button
          type="button"
          onClick={openModal}
          aria-label={isId ? 'Cari halaman dan artikel' : 'Search pages and articles'}
          className="inline-flex h-8 items-center gap-2 rounded-full border border-[var(--pub-border)] bg-[var(--pub-surface)] px-3 text-xs font-medium text-[var(--pub-muted)] transition hover:border-[var(--site-accent,#0f766e)] hover:text-[var(--pub-ink)]"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="h-3.5 w-3.5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <circle cx="9" cy="9" r="5.5" />
            <path d="m13.5 13.5 3.5 3.5" />
          </svg>
          <span>{isId ? 'Cari...' : 'Search...'}</span>
          <kbd className="hidden rounded border border-[var(--pub-border)] bg-[var(--pub-surface-alt)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--pub-subtle)] lg:inline-block">
            ⌘K
          </kbd>
        </button>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        {...({ closedby: 'any' } as Record<string, unknown>)}
        className="rvcms-search-dialog mx-auto mt-[12vh] w-[min(92vw,600px)] overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-0 text-[var(--pub-ink)] shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-[var(--pub-border-subtle)] px-4 py-3">
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="h-4 w-4 shrink-0 text-[var(--site-accent,#0f766e)]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          >
            <circle cx="9" cy="9" r="5.5" />
            <path d="m13.5 13.5 3.5 3.5" />
          </svg>
          <span id={titleId} className="sr-only">
            {isId ? 'Pencarian situs' : 'Site search'}
          </span>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={
              isId
                ? 'Cari halaman atau artikel...'
                : 'Search pages or articles...'
            }
            className="w-full bg-transparent text-sm text-[var(--pub-ink)] placeholder:text-[var(--pub-subtle)] focus:outline-none"
          />
          <button
            type="button"
            onClick={closeModal}
            className="shrink-0 rounded-md border border-[var(--pub-border)] bg-[var(--pub-surface-alt)] px-2 py-1 font-mono text-[10px] font-semibold uppercase text-[var(--pub-muted)] transition hover:text-[var(--pub-ink)]"
          >
            {isId ? 'Tutup' : 'Esc'}
          </button>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {loading ? (
            <div className="px-4 py-8 text-center text-xs text-[var(--pub-subtle)]">
              {isId ? 'Mencari...' : 'Searching...'}
            </div>
          ) : items.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-[var(--pub-subtle)]">
              {query.trim()
                ? isId
                  ? `Tidak ada hasil untuk "${query.trim()}".`
                  : `No results found for "${query.trim()}".`
                : isId
                  ? 'Belum ada halaman atau artikel terbit.'
                  : 'No published pages or articles yet.'}
            </div>
          ) : (
            <ul className="space-y-1">
              {!query.trim() && (
                <li className="px-3 pb-1 pt-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--pub-subtle)]">
                  {isId ? 'Saran cepat' : 'Quick links'}
                </li>
              )}
              {items.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <li key={`${item.kind}:${item.id}`}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => navigateTo(item.href)}
                      className={`flex w-full flex-col gap-0.5 rounded-xl px-3.5 py-2.5 text-left transition ${
                        isActive
                          ? 'bg-[var(--pub-surface-hover)] text-[var(--pub-ink)]'
                          : 'text-[var(--pub-muted)] hover:bg-[var(--pub-surface-hover)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--pub-ink)]">
                          {item.title}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {item.badge && (
                            <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--site-accent,#0f766e)]">
                              {item.badge}
                            </span>
                          )}
                          <span className="font-mono text-[10px] uppercase text-[var(--pub-subtle)]">
                            {item.kind === 'post'
                              ? isId
                                ? 'Artikel'
                                : 'Post'
                              : isId
                                ? 'Halaman'
                                : 'Page'}
                          </span>
                        </div>
                      </div>
                      {item.excerpt && (
                        <p className="line-clamp-1 text-xs text-[var(--pub-subtle)]">
                          {item.excerpt}
                        </p>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--pub-border-subtle)] bg-[var(--pub-surface-alt)] px-4 py-2 font-mono text-[10px] text-[var(--pub-subtle)]">
          <span>↑↓ {isId ? 'pilih' : 'navigate'} · ↵ {isId ? 'buka' : 'open'}</span>
          <span>{items.length} {isId ? 'hasil' : 'result(s)'}</span>
        </div>
      </dialog>
    </>
  );
}
