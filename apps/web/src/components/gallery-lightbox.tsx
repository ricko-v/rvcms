'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';

export interface GalleryItem {
  imageUrl: string;
  caption?: string;
  alt?: string;
}

export function GalleryLightbox({
  items,
  columns = 3,
  activeLocale = 'en',
}: {
  items: GalleryItem[];
  columns?: 2 | 3 | 4;
  activeLocale?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const isId = activeLocale === 'id';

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
      prev === null ? null : (prev - 1 + items.length) % items.length,
    );
  }, [items.length]);

  const showNext = useCallback(() => {
    setActiveIdx((prev) => (prev === null ? null : (prev + 1) % items.length));
  }, [items.length]);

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

  // Keyboard navigation while lightbox is open
  useEffect(() => {
    if (activeIdx === null) return;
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
  }, [activeIdx, showPrev, showNext]);

  const gridColsClass =
    columns === 2
      ? 'sm:grid-cols-2'
      : columns === 4
        ? 'sm:grid-cols-2 lg:grid-cols-4'
        : 'sm:grid-cols-2 lg:grid-cols-3';

  const currentItem = activeIdx !== null ? items[activeIdx] : null;

  return (
    <>
      <div className={`grid gap-4 ${gridColsClass}`}>
        {items.map((item, idx) => (
          <button
            key={`${item.imageUrl}-${idx}`}
            type="button"
            onClick={() => openAt(idx)}
            aria-label={
              item.caption ||
              item.alt ||
              (isId ? `Buka gambar ${idx + 1}` : `Open image ${idx + 1}`)
            }
            className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)] text-left shadow-[0_12px_30px_-24px_rgba(24,21,18,0.22)] transition duration-200 hover:-translate-y-0.5 hover:border-[var(--site-accent,#0f766e)]/60"
          >
            <div className="aspect-[4/3] w-full overflow-hidden bg-[var(--pub-surface-alt)]">
              <img
                src={item.imageUrl}
                alt={item.alt || item.caption || `Gallery image ${idx + 1}`}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              />
            </div>
            {item.caption && (
              <div className="flex items-center justify-between gap-2 px-4 py-3 text-xs text-[var(--pub-muted)]">
                <span className="truncate font-medium text-[var(--pub-ink)]">
                  {item.caption}
                </span>
                <span
                  aria-hidden="true"
                  className="shrink-0 font-mono text-[10px] text-[var(--site-accent,#0f766e)] opacity-75 group-hover:opacity-100"
                >
                  ↗
                </span>
              </div>
            )}
          </button>
        ))}
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => setActiveIdx(null)}
        {...({ closedby: 'any' } as Record<string, unknown>)}
        className="rvcms-search-dialog m-auto w-[min(94vw,980px)] overflow-hidden rounded-2xl border border-[var(--pub-border)] bg-[var(--pub-surface)] p-0 text-[var(--pub-ink)] shadow-2xl"
      >
        {currentItem && activeIdx !== null && (
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--pub-border-subtle)] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="rounded-full bg-[var(--site-accent,#0f766e)]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--site-accent,#0f766e)]">
                  {activeIdx + 1} / {items.length}
                </span>
                <span
                  id={titleId}
                  className="truncate text-sm font-medium text-[var(--pub-ink)]"
                >
                  {currentItem.caption || currentItem.alt || (isId ? 'Pratinjau Gambar' : 'Image Preview')}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {items.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={showPrev}
                      aria-label={isId ? 'Gambar sebelumnya' : 'Previous image'}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pub-border)] bg-[var(--pub-surface-alt)] text-sm text-[var(--pub-ink)] transition hover:border-[var(--site-accent,#0f766e)]"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={showNext}
                      aria-label={isId ? 'Gambar berikutnya' : 'Next image'}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pub-border)] bg-[var(--pub-surface-alt)] text-sm text-[var(--pub-ink)] transition hover:border-[var(--site-accent,#0f766e)]"
                    >
                      →
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={close}
                  className="ml-1 rounded-lg border border-[var(--pub-border)] bg-[var(--pub-surface-alt)] px-3 py-1.5 font-mono text-[10px] font-semibold uppercase text-[var(--pub-muted)] transition hover:text-[var(--pub-ink)]"
                >
                  {isId ? 'Tutup' : 'Close'}
                </button>
              </div>
            </div>

            <div className="flex max-h-[76vh] items-center justify-center bg-[#0f0e0c] p-3 sm:p-5">
              <img
                src={currentItem.imageUrl}
                alt={currentItem.alt || currentItem.caption || 'Gallery preview'}
                className="max-h-[70vh] w-auto max-w-full rounded-lg object-contain"
              />
            </div>

            {currentItem.caption && (
              <div className="border-t border-[var(--pub-border-subtle)] bg-[var(--pub-surface)] px-5 py-3 text-center text-sm text-[var(--pub-muted)]">
                {currentItem.caption}
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
