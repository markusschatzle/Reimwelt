import "../src/styles.css";
import { ThemeProvider } from "../src/ThemeContext.jsx";
import { OG_IMAGE } from "../src/seo.js";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://reimwelt.de";

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Reimwelt – Reimmaschine & Reimlexikon online",
    template: "%s · Reimwelt",
  },
  description:
    "Reimwelt ist deine kostenlose Reimmaschine und dein Reimlexikon: phonetisch passende Reime auf deutsche und englische Wörter – mit Lautschrift, Metrum und Häufigkeit.",
  icons: [
    { rel: "icon", url: "/icons/site-icon.svg", type: "image/svg+xml" },
    { rel: "icon", url: "/icons/site-icon-192.png", type: "image/png", sizes: "192x192" },
    { rel: "apple-touch-icon", url: "/icons/site-icon-180.png", sizes: "180x180" },
  ],
  // Default social-share metadata; pages that set their own openGraph re-include
  // OG_IMAGE so the preview image is present everywhere.
  openGraph: {
    type: "website",
    siteName: "Reimwelt",
    images: [OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    images: [OG_IMAGE.url],
  },
};

// Set <html data-theme> before paint so there is no flash of the wrong theme.
const themeScript = `(function(){try{var t=localStorage.getItem('theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.setAttribute('data-theme',d?'dark':'light');}catch(e){}})();`;

export default function RootLayout({ children }) {
  return (
    <html lang="de" suppressHydrationWarning>
      <head>
        {/* Preconnect to AdSense CDN so the connection is ready when the script loads */}
        <link rel="preconnect" href="https://pagead2.googlesyndication.com" />
        <link rel="dns-prefetch" href="https://pagead2.googlesyndication.com" />
        {/*
          Preload the fonts that PageSpeed identifies in the critical chain.
          Without preload, these are only discovered after the full CSS parses —
          on slow mobile that costs 600-700ms per font.
        */}
        <link rel="preload" as="font" type="font/woff2" href="/fonts/dmsans-normal-latin.woff2" crossOrigin="anonymous" />
        <link rel="preload" as="font" type="font/woff2" href="/fonts/familjengrotesk-normal-latin.woff2" crossOrigin="anonymous" />
        <link rel="preload" as="font" type="font/woff2" href="/fonts/jetbrainsmono-normal-400-latin.woff2" crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/*
          Consent Mode v2 — set ALL storage to "denied" synchronously before
          any ad script loads. AppShell calls initConsent() which will later
          update this based on the user's stored choice or show the banner.
        */}
        <script dangerouslySetInnerHTML={{ __html: `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
  functionality_storage: 'granted',
  security_storage: 'granted',
  wait_for_update: 500
});
gtag('set', 'ads_data_redaction', true);
gtag('set', 'url_passthrough', true);
        `.trim() }} />
        {/* AdSense — meta tag for ownership verification + script for auto ads */}
        <meta name="google-adsense-account" content="ca-pub-5557701409459816" />
        <script
          async
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5557701409459816"
          crossOrigin="anonymous"
        />
        {/* GA4 — loaded statically so Google's CMP can control it via Consent
            Mode v2 signals. No data is sent until analytics_storage is granted. */}
        {process.env.NEXT_PUBLIC_GA_ID && (
          <>
            <script async src={`https://www.googletagmanager.com/gtag/js?id=${process.env.NEXT_PUBLIC_GA_ID}`} />
            <script dangerouslySetInnerHTML={{ __html: `gtag('js',new Date());gtag('config','${process.env.NEXT_PUBLIC_GA_ID}');` }} />
          </>
        )}
      </head>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "WebSite",
            "name": "Reimwelt",
            "alternateName": ["Reimmaschine", "Reimlexikon online"],
            "url": SITE_URL,
            "description": "Kostenlose Reimmaschine und Reimlexikon für deutsche und englische Wörter.",
            "potentialAction": {
              "@type": "SearchAction",
              "target": {
                "@type": "EntryPoint",
                "urlTemplate": `${SITE_URL}/de/reime?q={search_term_string}`
              },
              "query-input": "required name=search_term_string"
            }
          }) }}
        />
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
