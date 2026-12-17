import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { siteName, siteTitle } from '@/lib/site-title';
import '../design/tokens/fonts.css';
import '../design/tokens/tokens.css';
import './globals.css';

export const metadata: Metadata = {
  title: siteTitle,
  applicationName: siteName,
  openGraph: { siteName, title: siteTitle },
  description:
    'Học tiếng Nhật qua video tương tác với phụ đề Nhật–Việt. Tra từ trong câu, luyện nói theo và hỏi trợ lý AI Puku.',
};

const JP_FONT_HREF =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&display=swap';

// Áp dụng chủ đề đã lưu (hoặc theo hệ thống) trước khi vẽ để không bị nháy màu,
// đồng thời nạp font tiếng Nhật không chặn lần vẽ đầu tiên.
const bootScript = `(function(){try{var t=localStorage.getItem("kotoba-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}document.documentElement.setAttribute("data-theme",t)}catch(e){document.documentElement.setAttribute("data-theme","dark")}var l=document.createElement("link");l.rel="stylesheet";l.href=${JSON.stringify(JP_FONT_HREF)};document.head.appendChild(l);})();`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://www.youtube.com" />
        <link rel="preconnect" href="https://i.ytimg.com" />
        <noscript>
          <link rel="stylesheet" href={JP_FONT_HREF} />
        </noscript>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      {/* Browser extensions may add attributes to <body> before hydration; ignore those mismatches. */}
      <body suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
