import Link from "next/link";
import { CONTACT, NAV } from "@/lib/data";
import { fl } from "@/lib/fluid";

const LINKS = [{ label: "Homepage", href: "/" }, ...NAV];

// From the frame: three columns starting at x=120, 988 and 1412; 32px text
// on 55px lines; links in orange, labels in ink.
export function Footer() {
  const text = { fontSize: fl(32, 15), lineHeight: fl(55, 30) };
  return (
    <footer className="shell" style={{ paddingTop: fl(80, 32), paddingBottom: fl(40, 24) }}>
      <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[868fr_424fr_388fr] lg:gap-0">
        <nav aria-label="Footer">
          <ul style={text}>
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-orange transition-colors hover:text-orange-700">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div style={text}>
          <p className="text-ink">Follow us on social media</p>
          <ul>
            <li>
              <a href={CONTACT.instagram} target="_blank" rel="noopener noreferrer" className="text-ink transition-colors hover:text-orange">
                Instagram
              </a>
            </li>
            <li>
              <a href={CONTACT.linkedin} target="_blank" rel="noopener noreferrer" className="text-ink transition-colors hover:text-orange">
                LinkedIn
              </a>
            </li>
          </ul>
        </div>

        <address className="not-italic" style={text}>
          <p className="text-ink">Address</p>
          <p className="text-ink lg:whitespace-nowrap">A-181, Sector 63,</p>
          <p className="text-ink lg:whitespace-nowrap">Noida, Uttar Pradesh 201301</p>
          <p style={{ fontSize: fl(24, 14), lineHeight: 1.6, marginTop: fl(24, 12) }}>
            <a href={`mailto:${CONTACT.email}`} className="block text-ink/80 transition-colors hover:text-orange">{CONTACT.email}</a>
            <a href={`tel:${CONTACT.phoneHref}`} className="block text-ink/80 transition-colors hover:text-orange">{CONTACT.phone}</a>
          </p>
        </address>
      </div>

      <p className="text-ink-mute" style={{ fontSize: fl(20, 13), marginTop: fl(100, 40) }}>
        © {new Date().getFullYear()} Sukhna Foods. All rights reserved. · FSSC 22000 certified units · Noida, India
      </p>
    </footer>
  );
}
