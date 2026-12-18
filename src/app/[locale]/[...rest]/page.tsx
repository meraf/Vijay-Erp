import { notFound } from 'next/navigation';

// Unknown paths under a language prefix render src/app/[locale]/not-found.tsx inside the translated layout.
export default function CatchAll() {
  notFound();
}
