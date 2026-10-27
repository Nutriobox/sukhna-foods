import type { Metadata, Viewport } from "next";
import { Figtree, Archivo_Black, Kaushan_Script } from "next/font/google";
import "./globals.css";
import { SmoothScroll } from "@/components/SmoothScroll";
import { CONTACT } from "@/lib/data";
import { SITE_NAME, SITE_URL } from "@/lib/site";

// One family does the talking: Figtree, from a 300 hero whisper to 800 caps.
const figtree = Figtree({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

// Poster weight for "EXPLORE WHAT'S COOKING" and "OUR STORY".
const archivoBlack = Archivo_Black({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-black",
  display: "swap",
});

// The one brush-script word.
const kaushan = Kaushan_Script({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-script",
  display: "swap",
});

const TITLE = "Sukhna Foods — From process to product, we get it right";
const DESCRIPTION =
  "Ready-to-eat and ready-to-cook desi food made at scale for hotels, restaurants, QSRs, cloud kitchens and caterers. Kebabs, biryanis, momos, gravies, samosas, parathas, world cuisine and beverages in frozen, chiller and M.A.P. formats.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s" },
  description: DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: TITLE,
    description: DESCRIPTION,
    locale: "en_IN",
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#FBF7F3",
};

// Only verified business facts go in structured data.
const organization = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: SITE_NAME,
  url: SITE_URL,
  logo: `${SITE_URL}/brand/logo-orange.png`,
  email: CONTACT.email,
  telephone: CONTACT.phone,
  address: {
    "@type": "PostalAddress",
    streetAddress: "A-181, Sector 63",
    addressLocality: "Noida",
    addressRegion: "Uttar Pradesh",
    postalCode: "201301",
    addressCountry: "IN",
  },
  sameAs: [CONTACT.linkedin],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${figtree.variable} ${archivoBlack.variable} ${kaushan.variable}`}>
      <body>
        <SmoothScroll />
        {children}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organization) }} />
      </body>
    </html>
  );
}
