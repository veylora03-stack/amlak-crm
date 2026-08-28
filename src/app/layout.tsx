import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: "CRM هوشمند مدیریت املاک | سیستم مدیریت املاک",
  description: "سیستم جامع مدیریت مشتریان و املاک برای مشاوران املاک ایران",
  keywords: ["CRM", "املاک", "مشاور", "اجاره", "فروش", "ایران"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl" className="dark no-transition" suppressHydrationWarning>
      <head>
        {/* ── FIX (BUG-014): load Vazirmatn so the inline font-family actually applies.
            Falls back to system fonts if the CDN is unreachable (e.g. offline localhost). */}
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css"
          crossOrigin="anonymous"
        />
        {/* Inline script to prevent flash of wrong theme on SSR */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var theme = localStorage.getItem('crm_theme') || 'dark';
                  var root = document.documentElement;
                  root.classList.remove('dark', 'light');
                  root.classList.add(theme);
                  // Enable transitions after initial paint completes
                  requestAnimationFrame(function() {
                    requestAnimationFrame(function() {
                      root.classList.remove('no-transition');
                    });
                  });
                } catch(e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="antialiased bg-background text-foreground font-sans" style={{ fontFamily: "'Vazirmatn', system-ui, sans-serif" }}>
        {children}
        <Toaster
          position="top-center"
          richColors
          expand={true}
          duration={4000}
          dir="rtl"
          toastOptions={{
            className: 'crm-toast',
            style: {
              fontFamily: "'Vazirmatn', system-ui, sans-serif",
              direction: 'rtl',
              textAlign: 'right',
            }
          }}
        />
      </body>
    </html>
  );
}
