'use client';

import {
  CheckCircleFilled,
  FileOutlined,
  InboxOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import type { BaseDocument } from '@rvcms/core';
import { App, Empty, Input, Modal, Spin, Upload } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import type { RVCMSApiClient } from '../lib/api-client.js';

export interface MediaPickerModalProps {
  open: boolean;
  api: RVCMSApiClient;
  supportsPresign: boolean;
  multiple?: boolean;
  selectedIds: string[];
  onClose: () => void;
  onSelect: (docs: BaseDocument[]) => void;
}

export function MediaPickerModal({
  open,
  api,
  supportsPresign,
  multiple = false,
  selectedIds,
  onClose,
  onSelect,
}: MediaPickerModalProps) {
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<BaseDocument[]>([]);
  const [picked, setPicked] = useState<string[]>(selectedIds);

  const loadMedia = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listDocs('media', {
        limit: 40,
        search: search || undefined,
        sort: '-createdAt',
      });
      setItems(res.docs);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to load media library',
      );
    } finally {
      setLoading(false);
    }
  }, [api, message, search]);

  useEffect(() => {
    if (open) {
      setPicked(selectedIds);
      void loadMedia();
    }
  }, [loadMedia, open, selectedIds]);

  const togglePick = (id: string) => {
    if (multiple) {
      setPicked((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
      );
    } else {
      setPicked([id]);
    }
  };

  const handleConfirm = () => {
    const selectedDocs = items.filter((item) => picked.includes(item.id));
    onSelect(selectedDocs);
    onClose();
  };

  return (
    <Modal
      open={open}
      title="Select Media"
      width={780}
      onCancel={onClose}
      onOk={handleConfirm}
      okText={picked.length > 0 ? `Use Selected (${picked.length})` : 'Confirm'}
      okButtonProps={{ disabled: picked.length === 0 }}
    >
      <div className="space-y-4">
        <Upload.Dragger
          multiple={multiple}
          showUploadList={false}
          disabled={uploading}
          customRequest={async ({ file, onSuccess, onError }) => {
            setUploading(true);
            try {
              const doc = await api.uploadMedia(
                file as File,
                {},
                supportsPresign,
              );
              setItems((prev) => [doc, ...prev]);
              setPicked((prev) =>
                multiple ? [...prev, doc.id] : [doc.id],
              );
              message.success(`Uploaded "${String(doc.filename)}"`);
              onSuccess?.(doc);
            } catch (err) {
              const error =
                err instanceof Error ? err : new Error('Upload failed');
              message.error(error.message);
              onError?.(error);
            } finally {
              setUploading(false);
            }
          }}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined />
          </p>
          <p className="ant-upload-text">
            {uploading
              ? 'Uploading file...'
              : 'Drop a file here or click to upload'}
          </p>
          <p className="ant-upload-hint">
            {supportsPresign
              ? 'Direct S3 presigned upload enabled'
              : 'Uploading via CMS local storage endpoint'}
          </p>
        </Upload.Dragger>

        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Search media by filename..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <Spin />
          </div>
        ) : items.length === 0 ? (
          <Empty description="No media files yet" />
        ) : (
          <div className="grid max-h-[340px] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-4">
            {items.map((item) => {
              const isSelected = picked.includes(item.id);
              const isImage =
                typeof item.mimeType === 'string' &&
                item.mimeType.startsWith('image/');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => togglePick(item.id)}
                  className={`group relative flex flex-col overflow-hidden rounded-lg border text-left transition-all ${
                    isSelected
                      ? 'border-primary ring-2 ring-primary/30'
                      : 'border-border hover:border-primary/60'
                  } bg-surface`}
                >
                  <div className="flex h-24 w-full items-center justify-center overflow-hidden bg-canvas">
                    {isImage && typeof item.url === 'string' ? (
                      <img
                        src={item.url}
                        alt={String(item.alt ?? item.filename ?? '')}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <FileOutlined className="text-2xl opacity-50" />
                    )}
                  </div>
                  <div className="truncate px-2 py-1.5 text-xs font-medium text-foreground">
                    {String(item.filename ?? item.id)}
                  </div>
                  {isSelected && (
                    <CheckCircleFilled className="absolute top-1.5 right-1.5 text-base text-primary" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
