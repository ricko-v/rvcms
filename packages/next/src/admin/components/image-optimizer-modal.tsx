'use client';

import {
  RotateLeftOutlined,
  RotateRightOutlined,
} from '@ant-design/icons';
import {
  Button,
  Modal,
  Segmented,
  Select,
  Slider,
  Space,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useRef, useState } from 'react';

export interface ImageOptimizerModalProps {
  file: File | null;
  open: boolean;
  uploading?: boolean;
  onCancel: () => void;
  onConfirm: (optimizedFile: File) => Promise<void> | void;
}

type AspectPreset = 'free' | '16:9' | '4:3' | '1:1' | '3:2';
type OutputFormat = 'image/webp' | 'image/jpeg' | 'image/png';

const ASPECT_MAP: Record<AspectPreset, number | null> = {
  free: null,
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '1:1': 1,
  '3:2': 3 / 2,
};

const EXT_MAP: Record<OutputFormat, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ImageOptimizerModal({
  file,
  open,
  uploading = false,
  onCancel,
  onConfirm,
}: ImageOptimizerModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [aspect, setAspect] = useState<AspectPreset>('free');
  const [rotation, setRotation] = useState<number>(0);
  const [maxWidth, setMaxWidth] = useState<number>(1280);
  const [format, setFormat] = useState<OutputFormat>('image/webp');
  const [quality, setQuality] = useState<number>(85);
  const [outSize, setOutSize] = useState<number>(0);
  const [outDims, setOutDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [outBlob, setOutBlob] = useState<Blob | null>(null);

  useEffect(() => {
    if (!open || !file) {
      setImgEl(null);
      setOutBlob(null);
      return;
    }
    setAspect('free');
    setRotation(0);
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImgEl(img);
    };
    img.src = objectUrl;
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file, open]);

  useEffect(() => {
    if (!open || !imgEl || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const quarterTurns = ((rotation % 360) + 360) % 360;
    const rotated = quarterTurns === 90 || quarterTurns === 270;
    const rotW = rotated ? imgEl.naturalHeight : imgEl.naturalWidth;
    const rotH = rotated ? imgEl.naturalWidth : imgEl.naturalHeight;

    // Render rotated source into an offscreen canvas first so center-crop works cleanly
    const off = document.createElement('canvas');
    off.width = rotW;
    off.height = rotH;
    const offCtx = off.getContext('2d');
    if (!offCtx) return;
    offCtx.translate(rotW / 2, rotH / 2);
    offCtx.rotate((quarterTurns * Math.PI) / 180);
    offCtx.drawImage(imgEl, -imgEl.naturalWidth / 2, -imgEl.naturalHeight / 2);

    const targetRatio = ASPECT_MAP[aspect];
    let sx = 0;
    let sy = 0;
    let sw = rotW;
    let sh = rotH;
    if (targetRatio) {
      const srcRatio = rotW / rotH;
      if (srcRatio > targetRatio) {
        sw = Math.round(rotH * targetRatio);
        sx = Math.round((rotW - sw) / 2);
      } else if (srcRatio < targetRatio) {
        sh = Math.round(rotW / targetRatio);
        sy = Math.round((rotH - sh) / 2);
      }
    }

    let dw = sw;
    let dh = sh;
    if (maxWidth > 0 && dw > maxWidth) {
      const scale = maxWidth / dw;
      dw = Math.round(dw * scale);
      dh = Math.round(dh * scale);
    }

    canvas.width = dw;
    canvas.height = dh;
    ctx.clearRect(0, 0, dw, dh);
    ctx.drawImage(off, sx, sy, sw, sh, 0, 0, dw, dh);
    setOutDims({ w: dw, h: dh });

    let cancelled = false;
    canvas.toBlob(
      (blob) => {
        if (cancelled || !blob) return;
        setOutBlob(blob);
        setOutSize(blob.size);
      },
      format,
      format === 'image/png' ? undefined : quality / 100,
    );
    return () => {
      cancelled = true;
    };
  }, [aspect, format, imgEl, maxWidth, open, quality, rotation]);

  const handleConfirm = async () => {
    if (!file || !outBlob) return;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    const nextName = `${baseName}.${EXT_MAP[format]}`;
    const optimizedFile = new File([outBlob], nextName, { type: format });
    await onConfirm(optimizedFile);
  };

  const savingsPct =
    file && outSize > 0
      ? Math.round(((file.size - outSize) / file.size) * 100)
      : 0;

  return (
    <Modal
      open={open}
      destroyOnHidden
      width={720}
      title="Optimize & Crop Image"
      onCancel={onCancel}
      onOk={() => void handleConfirm()}
      confirmLoading={uploading}
      okButtonProps={{ disabled: !outBlob }}
      okText="Upload Optimized"
    >
      <div className="space-y-4">
        <div className="flex max-h-[360px] items-center justify-center overflow-hidden rounded-lg border border-border bg-canvas p-3">
          <canvas
            ref={canvasRef}
            className="max-h-[330px] max-w-full rounded shadow-sm"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <Space size={6} wrap>
            <Tag className="m-0 font-mono">
              {outDims.w} × {outDims.h} px
            </Tag>
            {file && (
              <Tag className="m-0 font-mono">
                {formatBytes(file.size)} → {formatBytes(outSize)}
              </Tag>
            )}
            {outSize > 0 && (
              <Tag
                color={savingsPct > 0 ? 'success' : 'default'}
                className="m-0 font-mono"
              >
                {savingsPct > 0 ? `-${savingsPct}%` : `+${Math.abs(savingsPct)}%`}
              </Tag>
            )}
          </Space>
          <Space size={4}>
            <Button
              size="small"
              icon={<RotateLeftOutlined />}
              onClick={() => setRotation((r) => (r - 90) % 360)}
            >
              -90°
            </Button>
            <Button
              size="small"
              icon={<RotateRightOutlined />}
              onClick={() => setRotation((r) => (r + 90) % 360)}
            >
              +90°
            </Button>
          </Space>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Typography.Text type="secondary" className="block text-xs">
              Crop Aspect Ratio
            </Typography.Text>
            <Segmented
              size="small"
              block
              value={aspect}
              onChange={(v) => setAspect(v as AspectPreset)}
              options={[
                { label: 'Free', value: 'free' },
                { label: '16:9', value: '16:9' },
                { label: '4:3', value: '4:3' },
                { label: '3:2', value: '3:2' },
                { label: '1:1', value: '1:1' },
              ]}
            />
          </div>

          <div className="space-y-1">
            <Typography.Text type="secondary" className="block text-xs">
              Output Format
            </Typography.Text>
            <Segmented
              size="small"
              block
              value={format}
              onChange={(v) => setFormat(v as OutputFormat)}
              options={[
                { label: 'WebP', value: 'image/webp' },
                { label: 'JPEG', value: 'image/jpeg' },
                { label: 'PNG', value: 'image/png' },
              ]}
            />
          </div>

          <div className="space-y-1">
            <Typography.Text type="secondary" className="block text-xs">
              Max Width
            </Typography.Text>
            <Select
              size="small"
              className="w-full"
              value={maxWidth}
              onChange={setMaxWidth}
              options={[
                { label: 'Original size', value: 0 },
                { label: '1920 px (Full HD)', value: 1920 },
                { label: '1280 px (Standard Web)', value: 1280 },
                { label: '800 px (Compact)', value: 800 },
              ]}
            />
          </div>

          <div className="space-y-1">
            <Typography.Text type="secondary" className="block text-xs">
              Quality ({format === 'image/png' ? 'Lossless PNG' : `${quality}%`})
            </Typography.Text>
            <Slider
              min={50}
              max={100}
              value={quality}
              disabled={format === 'image/png'}
              onChange={setQuality}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
