import { contentDisposition } from '../lib/filename';

export function pdfResponse(body: Uint8Array, { fileName, disposition = 'inline' }: { fileName: string; disposition?: 'inline' | 'attachment' }) {
  const name = /\.pdf$/i.test(fileName) ? fileName : `${fileName}.pdf`;
  // Streamed, because serverless hosts cap the size of buffered responses.
  return new Response(new Blob([new Uint8Array(body)]).stream(), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': contentDisposition(name, disposition),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
