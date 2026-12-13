import { FigmaApp } from '@/components/figma-app';

export default function Page() {
  return (
    <>
      <link rel="preload" as="fetch" href="/api/v1/episodes?page=1" crossOrigin="anonymous" />
      <link rel="preload" as="fetch" href="/api/v1/series" crossOrigin="anonymous" />
      <link rel="preload" as="image" href="/kotoba-hero-puku.jpg" fetchPriority="high" />
      <FigmaApp />
    </>
  );
}
