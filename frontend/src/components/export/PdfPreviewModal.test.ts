import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { describeExportError, PdfPreviewModal } from './PdfPreviewModal';
import { fetchBlob } from '../../services/apiClient';

describe('PdfPreviewModal', () => {
  it('maps 404/501 to a clear message and keeps other messages', () => {
    expect(describeExportError('The requested item was not found.')).toMatch(/not available on the server yet/);
    expect(describeExportError('Request failed (501).')).toMatch(/not available/);
    expect(describeExportError('The server had a problem. Please try again in a moment.')).toMatch(/server had a problem/);
  });
  it('renders nothing while closed', () => {
    const html = renderToString(
      createElement(PdfPreviewModal, { isOpen: false, path: '/x.pdf', title: 'T', filename: 't.pdf', onClose: () => {} }),
    );
    expect(html).toBe('');
  });
  it('fetchBlob turns a 404 response into a readable error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => null }));
    await expect(fetchBlob('/question-bank/export.pdf')).rejects.toThrow(/not found/i);
    vi.unstubAllGlobals();
  });
  it('fetchBlob returns the blob on success', async () => {
    const blob = new Blob(['%PDF'], { type: 'application/pdf' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => blob }));
    await expect(fetchBlob('/x.pdf')).resolves.toBe(blob);
    vi.unstubAllGlobals();
  });
});
