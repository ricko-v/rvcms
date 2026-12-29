'use client';

import {
  BoldOutlined,
  CodeOutlined,
  ItalicOutlined,
  LinkOutlined,
  OrderedListOutlined,
  PictureOutlined,
  RedoOutlined,
  StrikethroughOutlined,
  UndoOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import Image from '@tiptap/extension-image';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Button, Divider, Input, Modal, Tooltip } from 'antd';
import { useEffect, useState } from 'react';
import type { RVCMSApiClient } from '../lib/api-client.js';
import { MediaPickerModal } from './media-picker-modal.js';

export interface TipTapEditorProps {
  value?: unknown;
  format?: 'tiptap-json' | 'html' | 'markdown';
  placeholder?: string;
  readOnly?: boolean;
  api?: RVCMSApiClient;
  supportsPresign?: boolean;
  onChange?: (value: unknown) => void;
}

const EMPTY_DOC = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

export function TipTapEditor({
  value,
  format = 'tiptap-json',
  readOnly = false,
  api,
  supportsPresign = false,
  onChange,
}: TipTapEditorProps) {
  const isJson = format === 'tiptap-json';
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [imagePickerOpen, setImagePickerOpen] = useState(false);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            rel: 'noopener noreferrer',
          },
        },
      }),
      Image.configure({
        inline: false,
        allowBase64: false,
      }),
    ],
    content: isJson
      ? value && typeof value === 'object'
        ? (value as Record<string, unknown>)
        : EMPTY_DOC
      : typeof value === 'string'
        ? value
        : '',
    editable: !readOnly,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          'rvcms-tiptap-content min-h-[240px] max-w-none px-4 py-3 outline-none text-foreground leading-relaxed',
      },
    },
    onUpdate: ({ editor: instance }) => {
      if (!onChange) return;
      if (isJson) {
        onChange(instance.getJSON());
      } else {
        onChange(instance.getHTML());
      }
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!readOnly);
  }, [editor, readOnly]);

  useEffect(() => {
    if (!editor) return;
    if (isJson) {
      const nextJson =
        value && typeof value === 'object' ? value : EMPTY_DOC;
      const current = JSON.stringify(editor.getJSON());
      const target = JSON.stringify(nextJson);
      if (current !== target && !editor.isFocused) {
        editor.commands.setContent(nextJson as Record<string, unknown>, {
          emitUpdate: false,
        });
      }
    } else {
      const nextStr = typeof value === 'string' ? value : '';
      if (editor.getHTML() !== nextStr && !editor.isFocused) {
        editor.commands.setContent(nextStr, { emitUpdate: false });
      }
    }
  }, [editor, isJson, value]);

  if (!editor) {
    return (
      <div className="min-h-[280px] rounded-lg border border-border bg-surface p-4 text-sm opacity-60">
        Loading editor...
      </div>
    );
  }

  const openLinkModal = () => {
    const existing = editor.getAttributes('link').href as string | undefined;
    setLinkUrl(existing ?? '');
    setLinkModalOpen(true);
  };

  const applyLink = () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
    } else {
      editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .setLink({ href: trimmed })
        .run();
    }
    setLinkModalOpen(false);
  };

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface transition-colors focus-within:border-primary">
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-1 border-b border-border bg-canvas/60 px-2 py-1.5">
          <Tooltip title="Bold">
            <Button
              size="small"
              type={editor.isActive('bold') ? 'primary' : 'text'}
              icon={<BoldOutlined />}
              onClick={() => editor.chain().focus().toggleBold().run()}
            />
          </Tooltip>
          <Tooltip title="Italic">
            <Button
              size="small"
              type={editor.isActive('italic') ? 'primary' : 'text'}
              icon={<ItalicOutlined />}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            />
          </Tooltip>
          <Tooltip title="Strikethrough">
            <Button
              size="small"
              type={editor.isActive('strike') ? 'primary' : 'text'}
              icon={<StrikethroughOutlined />}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            />
          </Tooltip>
          <Tooltip title="Inline Code">
            <Button
              size="small"
              type={editor.isActive('code') ? 'primary' : 'text'}
              icon={<CodeOutlined />}
              onClick={() => editor.chain().focus().toggleCode().run()}
            />
          </Tooltip>

          <Divider orientation="vertical" className="mx-1" />

          <Button
            size="small"
            type={editor.isActive('heading', { level: 2 }) ? 'primary' : 'text'}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 2 }).run()
            }
          >
            H2
          </Button>
          <Button
            size="small"
            type={editor.isActive('heading', { level: 3 }) ? 'primary' : 'text'}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 3 }).run()
            }
          >
            H3
          </Button>

          <Divider orientation="vertical" className="mx-1" />

          <Tooltip title="Bullet List">
            <Button
              size="small"
              type={editor.isActive('bulletList') ? 'primary' : 'text'}
              icon={<UnorderedListOutlined />}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            />
          </Tooltip>
          <Tooltip title="Ordered List">
            <Button
              size="small"
              type={editor.isActive('orderedList') ? 'primary' : 'text'}
              icon={<OrderedListOutlined />}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
            />
          </Tooltip>
          <Button
            size="small"
            type={editor.isActive('blockquote') ? 'primary' : 'text'}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            Quote
          </Button>
          <Button
            size="small"
            type={editor.isActive('codeBlock') ? 'primary' : 'text'}
            onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          >
            Code Block
          </Button>

          <Divider orientation="vertical" className="mx-1" />

          <Tooltip title="Insert / Edit Link">
            <Button
              size="small"
              type={editor.isActive('link') ? 'primary' : 'text'}
              icon={<LinkOutlined />}
              onClick={openLinkModal}
            />
          </Tooltip>
          {api && (
            <Tooltip title="Insert Image from Media Library">
              <Button
                size="small"
                type="text"
                icon={<PictureOutlined />}
                onClick={() => setImagePickerOpen(true)}
              />
            </Tooltip>
          )}

          <Divider orientation="vertical" className="mx-1" />

          <Tooltip title="Undo">
            <Button
              size="small"
              type="text"
              icon={<UndoOutlined />}
              disabled={!editor.can().undo()}
              onClick={() => editor.chain().focus().undo().run()}
            />
          </Tooltip>
          <Tooltip title="Redo">
            <Button
              size="small"
              type="text"
              icon={<RedoOutlined />}
              disabled={!editor.can().redo()}
              onClick={() => editor.chain().focus().redo().run()}
            />
          </Tooltip>
        </div>
      )}

      <EditorContent editor={editor} />

      <Modal
        open={linkModalOpen}
        title="Insert Link"
        onCancel={() => setLinkModalOpen(false)}
        onOk={applyLink}
        okText={linkUrl.trim() ? 'Apply Link' : 'Remove Link'}
      >
        <div className="space-y-2 py-2">
          <label className="text-xs font-medium">URL</label>
          <Input
            placeholder="https://example.com or /relative-path"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onPressEnter={applyLink}
          />
          <div className="text-[11px] opacity-60">
            Leave blank and click OK to remove the existing link.
          </div>
        </div>
      </Modal>

      {api && (
        <MediaPickerModal
          open={imagePickerOpen}
          api={api}
          supportsPresign={supportsPresign}
          multiple={false}
          selectedIds={[]}
          onClose={() => setImagePickerOpen(false)}
          onSelect={(docs) => {
            const doc = docs[0];
            if (doc && typeof doc.url === 'string') {
              editor
                .chain()
                .focus()
                .setImage({
                  src: doc.url,
                  alt: String(doc.alt ?? doc.filename ?? ''),
                })
                .run();
            }
          }}
        />
      )}
    </div>
  );
}
