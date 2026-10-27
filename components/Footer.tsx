import Link from "next/link";
import { CONTACT, NAV } from "@/lib/data";

const LINKS = [{ label: "Homepage", href: "/" }, ...NAV, { label: "Contact Us", href: "/contact" }];

export function Footer() {
  return (
    <footer className="shell pb-10 pt-6 sm:pt-10">
      <div className="grid gap-10 border-t border-ink/10 pt-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1.2fr]">
        <nav aria-label="Footer">
          <ul className="space-y-2.5">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-[17px] text-orange-700 transition-colors hover:text-orange">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <p className="text-[17px] text-ink">Follow us</p>
          <ul className="mt-2.5 space-y-2.5">
            <li>
              <a href={CONTACT.linkedin} target="_blank" rel="noopener noreferrer" className="text-[17px] text-ink/80 transition-colors hover:text-orange">
                LinkedIn
              </a>
            </li>
            {/* TODO: add Instagram once the handle is confirmed (CONTACT.instagram) */}
          </ul>
        </div>

        <address className="not-italic">
          <p className="text-[17px] text-ink">Address</p>
          <p className="mt-2.5 max-w-xs text-[17px] leading-relaxed text-ink/80">{CONTACT.address}</p>
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[15px]">
            <a href={`mailto:${CONTACT.email}`} className="text-ink/80 transition-colors hover:text-orange">{CONTACT.email}</a>
            <a href={`tel:${CONTACT.phoneHref}`} className="text-ink/80 transition-colors hover:text-orange">{CONTACT.phone}</a>
          </p>
        </address>
      </div>

      <div className="mt-14 flex flex-col gap-2 text-sm text-ink-mute sm:flex-row sm:items-center sm:justify-between">
        <p>© {new Date().getFullYear()} Sukhna Foods. All rights reserved.</p>
        <p>FSSC 22000 certified units · Noida, India</p>
      </div>
    </footer>
  );
}
