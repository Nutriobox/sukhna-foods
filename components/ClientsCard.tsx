import Image from "next/image";
import { fl } from "@/lib/fluid";

// The 2024 milestone's client card: a single white tile with the five brand
// logos. Each slot uses a styled text placeholder in brand colours until a
// real PNG file is dropped in at the matching path, after which the file
// takes over automatically (next/image is loaded with onError fallback).
type Brand = { key: string; name: string; file: string; bg?: string; className: string; textStyle?: React.CSSProperties };

const BRANDS: Brand[] = [
  { key: "om", name: "om", file: "/story/clients/om.png", bg: "#E31E24", className: "italic font-black text-white", textStyle: { fontFamily: "cursive" } },
  { key: "blinkit", name: "blinkit", file: "/story/clients/blinkit.png", className: "font-black lowercase tracking-tight", textStyle: { color: "#F8CB46" } },
  { key: "andaz", name: "ANdAZ", file: "/story/clients/andaz.png", bg: "#0A0908", className: "font-light tracking-[0.3em] text-white" },
  { key: "apni-mandi", name: "APNI MANDI", file: "/story/clients/apni-mandi.png", className: "font-black uppercase leading-none", textStyle: { color: "#E78735" } },
  { key: "bbk", name: "BBK", file: "/story/clients/bbk.png", className: "font-black uppercase tracking-wide", textStyle: { color: "#8B1A3A" } },
];

export function ClientsCard() {
  return (
    <div
      className="relative bg-white shadow-[0_14px_34px_rgba(0,0,0,0.18)]"
      style={{
        width: fl(560, 280),
        padding: fl(28, 14),
        borderRadius: fl(28, 14),
        display: "grid",
        gridTemplateColumns: "1fr 1fr 1fr",
        gap: fl(16, 8),
        alignItems: "center",
        justifyItems: "center",
      }}
    >
      {BRANDS.map((b, i) => (
        <div
          key={b.key}
          className="relative grid w-full place-items-center overflow-hidden rounded-lg"
          style={{
            background: b.bg ?? "transparent",
            height: fl(100, 50),
            // Last (BBK) spans the full third row width
            gridColumn: i === 4 ? "1 / -1" : undefined,
          }}
        >
          {/* Fallback brand-name placeholder (shows underneath the img; the img hides it when the file is present) */}
          <span
            aria-hidden
            className={`absolute inset-0 grid place-items-center ${b.className}`}
            style={{ fontSize: fl(28, 16), ...b.textStyle }}
          >
            {b.name}
          </span>
          <Image
            src={b.file}
            alt={b.key}
            fill
            sizes="200px"
            className="relative object-contain p-2"
            unoptimized
          />
        </div>
      ))}
    </div>
  );
}
