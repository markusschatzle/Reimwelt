import GedichtformenPage from "../../../../src/views/wissenswelt/GedichtformenPage.jsx";

const TITLE = "Gedichtformen: Haiku, Elfchen, Limerick und Sonett";
const DESCRIPTION =
  "Wie viele Silben hat ein Haiku, wie viele Wörter ein Elfchen? Sieben Gedichtformen mit Aufbau, Reimschema, Beispielen und Vorlagen zum Schreiben.";

export async function generateMetadata({ params }) {
  const lang = params.lang || "de";
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: `/${lang}/wissenswelt/gedichtformen` },
    robots: { index: true, follow: true },
    openGraph: { title: TITLE, description: DESCRIPTION, type: "article" },
  };
}

export default function Page({ params }) {
  const lang = params.lang || "de";
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: TITLE,
    description: DESCRIPTION,
    inLanguage: lang,
    url: `https://reimwelt.de/${lang}/wissenswelt/gedichtformen`,
    publisher: {
      "@type": "Organization",
      name: "Reimwelt",
      url: "https://reimwelt.de",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <GedichtformenPage />
    </>
  );
}
