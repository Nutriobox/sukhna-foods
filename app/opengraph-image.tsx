import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Sukhna Foods — From process to product, we get it right";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Brand card for social sharing: cream field, orange headline, red edge marks.
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 88px",
          background: "#FBF7F3",
          color: "#0A0908",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        <div style={{ position: "absolute", left: 0, top: 260, width: 56, height: 56, background: "#F60504" }} />
        <div style={{ position: "absolute", right: 0, top: 260, width: 56, height: 56, background: "#F60504" }} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 30, fontWeight: 700, color: "#EB5A00", letterSpacing: 2 }}>SUKHNA FOODS</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 84, fontWeight: 300, lineHeight: 1.02, letterSpacing: -3 }}>From process</div>
          <div style={{ display: "flex", fontSize: 84, lineHeight: 1.02, letterSpacing: -3 }}>
            <span style={{ fontWeight: 300 }}>to product,&nbsp;</span>
            <span style={{ fontWeight: 800, color: "#EB5A00" }}>we get it right!</span>
          </div>
          <div style={{ marginTop: 28, fontSize: 28, color: "#4F4A45" }}>
            Ready-to-eat & ready-to-cook desi food, made at scale for HORECA.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
