import { ImageResponse } from "next/og";
import { NAME, PROMO } from "@/lib/catalog";
import { day } from "@/lib/format";
import { MODELS } from "@/lib/models";

export const alt = `${NAME}: open models, our machine`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The picture shown when someone shares a link. */
export default function Image() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#eef0f3", color: "#121317" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 38 }}>
        <div style={{ width: 44, height: 44, borderRadius: 10, background: "radial-gradient(circle at 50% 56%, #fff1c4 0%, #ffb347 24%, #ee4b2b 50%, #a3197f 76%, #2a0f6b 100%)" }} />
        {NAME}
      </div>
      <div style={{ display: "flex", flexDirection: "column", fontSize: 128, lineHeight: 1, letterSpacing: "-0.045em" }}>
        <span>Open models.</span>
        <span>Our machine.</span>
      </div>
      <div style={{ display: "flex", fontSize: 36, color: "#555a66" }}>{`${MODELS.length} models, one API. Free until ${day(PROMO.until)}.`}</div>
    </div>,
    size,
  );
}
