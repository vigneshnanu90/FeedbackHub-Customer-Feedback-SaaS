import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { notifications } from '@mantine/notifications';
import { getErrorMessage } from '../services/api';
import { downloadQr, fetchQrBlob, getShareInfo } from '../services/sharing';
import type { QrFormat, ShareInfo } from '../types';

export const shareKeys = {
  info: (formId: number) => ['forms', 'detail', formId, 'share'] as const,
};

/** Share info (public link + QR paths) for a form. */
export function useShareInfo(formId: number | null) {
  return useQuery({
    queryKey: shareKeys.info(formId ?? 0),
    queryFn: () => getShareInfo(formId as number),
    enabled: formId !== null && Number.isFinite(formId),
    staleTime: 5 * 60_000,
  });
}

interface QrImageResult {
  /** Key (path + size + reload counter) the result belongs to. */
  key: string;
  url: string | null;
  error: string | null;
}

export interface UseQrImageReturn {
  /** Object URL for an <img src>, revoked automatically on change/unmount. */
  url: string | null;
  isLoading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Load an auth-protected QR image as an object URL.
 * The object URL is revoked when the path changes or the component unmounts.
 */
export function useQrImage(path: string | null | undefined, size = 512): UseQrImageReturn {
  const [reloadCount, setReloadCount] = useState(0);
  const [result, setResult] = useState<QrImageResult | null>(null);
  const key = path ? `${path}|${size}|${reloadCount}` : '';

  useEffect(() => {
    if (!path) return undefined;
    let active = true;
    let objectUrl: string | null = null;
    fetchQrBlob(path, size)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setResult({ key, url: objectUrl, error: null });
      })
      .catch((err: unknown) => {
        if (active) setResult({ key, url: null, error: getErrorMessage(err, 'Could not load the QR code.') });
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, size, key]);

  const current = result && result.key === key ? result : null;
  const reload = useCallback(() => setReloadCount((n) => n + 1), []);

  return {
    url: current?.url ?? null,
    isLoading: Boolean(path) && current === null,
    error: current?.error ?? null,
    reload,
  };
}

/** Download a form's QR code; tracks which format is in flight. */
export function useQrDownload(share: ShareInfo | undefined) {
  const [downloading, setDownloading] = useState<QrFormat | null>(null);

  const download = useCallback(
    async (format: QrFormat) => {
      if (!share) return;
      setDownloading(format);
      try {
        await downloadQr(share, format);
      } catch (err: unknown) {
        notifications.show({ color: 'red', title: 'Download failed', message: getErrorMessage(err) });
      } finally {
        setDownloading(null);
      }
    },
    [share],
  );

  return { download, downloading };
}
