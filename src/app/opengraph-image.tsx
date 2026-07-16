import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "AI Reset — Never miss a free AI quota reset";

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
          background: "#171417",
          padding: 72,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div
            style={{
              display: "flex",
              background: "#ff8fd4",
              border: "5px solid #000",
              boxShadow: "8px 8px 0 #000",
              padding: "12px 28px",
              color: "#000",
              fontSize: 36,
              fontWeight: 700,
              letterSpacing: 6,
            }}
          >
            AI RESET
          </div>
          <div
            style={{
              display: "flex",
              background: "#25a66a",
              border: "5px solid #000",
              boxShadow: "8px 8px 0 #000",
              padding: "12px 24px",
              color: "#fffaf0",
              fontSize: 30,
              fontWeight: 700,
              letterSpacing: 4,
            }}
          >
            LIVE
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              display: "flex",
              color: "#f4efe4",
              fontSize: 88,
              fontWeight: 700,
              letterSpacing: -3,
              lineHeight: 1.05,
            }}
          >
            Never miss a free
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
            <div
              style={{
                display: "flex",
                color: "#f4efe4",
                fontSize: 88,
                fontWeight: 700,
                letterSpacing: -3,
              }}
            >
              AI quota
            </div>
            <div
              style={{
                display: "flex",
                background: "#ff8fd4",
                border: "6px solid #000",
                boxShadow: "12px 12px 0 #000",
                padding: "4px 32px",
                color: "#000",
                fontSize: 88,
                fontWeight: 700,
                letterSpacing: -3,
              }}
            >
              reset.
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            color: "#f7c548",
            fontSize: 32,
            fontWeight: 700,
            letterSpacing: 2,
          }}
        >
          <div style={{ display: "flex" }}>Codex · Claude Code</div>
          <div style={{ display: "flex" }}>Verified quota alerts</div>
        </div>
      </div>
    ),
    size,
  );
}
