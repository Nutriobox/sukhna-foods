import { fl } from "@/lib/fluid";

// The 2024 milestone's client card. Transparent background; each brand is a
// wordmark in its own colours. Swap for real logo PNGs when they're supplied.
export function ClientsCard() {
  return (
    <div
      className="grid"
      style={{
        width: fl(360, 220),
        gap: fl(18, 12),
        gridTemplateColumns: "1fr 1fr 1fr",
        alignItems: "center",
        justifyItems: "center",
      }}
    >
      {/* OM Sweets & Snacks */}
      <div className="flex flex-col items-center" style={{ gap: fl(2, 1) }}>
        <span className="font-black italic" style={{ fontSize: fl(34, 18), color: "#E31E24", lineHeight: 1 }}>
          om
        </span>
        <span className="font-semibold lowercase" style={{ fontSize: fl(9, 6), color: "#E31E24", letterSpacing: "0.02em" }}>
          sweets & snacks
        </span>
      </div>

      {/* blinkit */}
      <div className="font-black lowercase tracking-tight" style={{ fontSize: fl(26, 15), lineHeight: 1 }}>
        <span style={{ color: "#F8CB46" }}>blink</span>
        <span style={{ color: "#4CAF50" }}>it</span>
      </div>

      {/* ANDAZ */}
      <div className="font-light text-white" style={{ fontSize: fl(22, 12), letterSpacing: "0.15em", lineHeight: 1 }}>
        AN<span className="italic" style={{ fontFamily: "serif" }}>d</span>AZ
      </div>

      {/* APNI MANDI */}
      <div className="flex flex-col items-center text-center" style={{ gap: fl(1, 1), gridColumn: "span 1" }}>
        <span className="font-black uppercase leading-none" style={{ fontSize: fl(18, 10), color: "#E78735", letterSpacing: "0.01em" }}>
          APNI
        </span>
        <span className="font-black uppercase leading-none" style={{ fontSize: fl(18, 10), color: "#E78735", letterSpacing: "0.01em" }}>
          MANDI
        </span>
      </div>

      {/* BBK Biryani By Kilo */}
      <div className="flex flex-col items-center text-center" style={{ gap: fl(1, 1), gridColumn: "span 2" }}>
        <span className="font-black uppercase leading-none" style={{ fontSize: fl(26, 15), color: "#8B1A3A", letterSpacing: "0.02em" }}>
          BBK
        </span>
        <span className="font-bold uppercase leading-none" style={{ fontSize: fl(9, 6), color: "#8B1A3A", letterSpacing: "0.1em" }}>
          Biryani By Kilo
        </span>
      </div>
    </div>
  );
}
