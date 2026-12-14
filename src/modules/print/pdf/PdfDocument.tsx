import { Document } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import { CopyProvider, useRender } from './context';

/** Repeats its pages once per copy, each group carrying its copy label. */
export function PdfDocument({ title, children }: { title: string; children: ReactNode }) {
  const { copyLabels, locale } = useRender();
  return (
    <Document title={title} language={locale}>
      {copyLabels.map((label, index) => (
        <CopyProvider key={index} value={label}>{children}</CopyProvider>
      ))}
    </Document>
  );
}
