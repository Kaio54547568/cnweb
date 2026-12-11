'use client';

import { SessionProvider } from 'next-auth/react';
import App from '@/figma-ui/App';

export function FigmaApp({ wireframes = false }: { wireframes?: boolean }) {
  return (
    <SessionProvider>
      <App wireframes={wireframes} />
    </SessionProvider>
  );
}
