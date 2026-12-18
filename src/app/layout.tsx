import type { ReactNode } from 'react';

// Pass-through: <html> and <body> are rendered by src/app/[locale]/layout.tsx so that lang follows the URL.
export default function RootLayout({ children }: { children: ReactNode }) {
  return children;
}
