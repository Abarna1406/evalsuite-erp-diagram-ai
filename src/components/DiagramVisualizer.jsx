import React from "react";

const SHAPE_COLORS = {
  oval: { stroke: "#10B981", fill: "rgba(16, 185, 129, 0.12)", text: "#065F46" },
  diamond: { stroke: "#F59E0B", fill: "rgba(245, 158, 11, 0.14)", text: "#92400E" },
  rectangle: { stroke: "#3B82F6", fill: "rgba(59, 130, 246, 0.10)", text: "#1E40AF" },
  circle: { stroke: "#8B5CF6", fill: "rgba(139, 92, 246, 0.12)", text: "#5B21B6" },
  open_node: { stroke: "#06B6D4", fill: "rgba(6, 182, 212, 0.12)", text: "#155E75" }
};

/**
 * Displays the scanned image with an SVG bounding-box & edge overlay
 */
export const AnnotatedImageOverlay = ({
  previewSrc,
  fileName,
  diagram,
  showOverlay = true,
  height = 340,
  onFallback
}) => {
  const imgW = diagram?.imageWidth || 0;
  const imgH = diagram?.imageHeight || 0;
  const nodes = diagram?.nodes || [];
  const edges = diagram?.edges || [];
  const hasBoxes = showOverlay && imgW > 0 && imgH > 0 && nodes.some(n => (n.width || 0) > 0);
  const nodeMap = new Map(nodes.map(n => [n.id, n]));

  return (
    <div
      style={{
        height,
        borderRadius: 8,
        overflow: "hidden",
        border: "1px solid var(--border-subtle)",
        background: "var(--bg-card-alt)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        position: "relative"
      }}
    >
      <div style={{ position: "relative", maxWidth: "100%", maxHeight: "100%", display: "inline-flex" }}>
        <img
          src={previewSrc}
          alt={fileName}
          style={{ maxWidth: "100%", maxHeight: height - 4, objectFit: "contain", display: "block" }}
          onError={onFallback}
        />
        {hasBoxes && (
          <svg
            viewBox={`0 0 ${imgW} ${imgH}`}
            preserveAspectRatio="none"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              pointerEvents: "none"
            }}
          >
            <defs>
              <marker id="overlay-arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                <polygon points="0 0, 8 3, 0 6" fill="#EF4444" />
              </marker>
            </defs>

            {edges.map((e, idx) => {
              const from = nodeMap.get(e.from);
              const to = nodeMap.get(e.to);
              if (!from || !to || !from.cx || !to.cx) return null;
              return (
                <g key={e.id || idx}>
                  <line
                    x1={from.cx}
                    y1={from.cy}
                    x2={to.cx}
                    y2={to.cy}
                    stroke="#EF4444"
                    strokeWidth={Math.max(2, imgW * 0.003)}
                    strokeDasharray="6 3"
                    markerEnd="url(#overlay-arrow)"
                    opacity={0.82}
                  />
                  {e.label && (
                    <text
                      x={(from.cx + to.cx) / 2}
                      y={(from.cy + to.cy) / 2 - 6}
                      fill="#EF4444"
                      fontSize={Math.max(14, imgW * 0.018)}
                      fontWeight="700"
                      textAnchor="middle"
                    >
                      {e.label}
                    </text>
                  )}
                </g>
              );
            })}

            {nodes.map((n, idx) => {
              if (!n.width || !n.height) return null;
              const palette = SHAPE_COLORS[n.shape] || SHAPE_COLORS.rectangle;
              const pad = Math.max(6, imgW * 0.008);
              return (
                <g key={n.id || idx}>
                  <rect
                    x={Math.max(0, n.x0 - pad)}
                    y={Math.max(0, n.y0 - pad)}
                    width={n.width + pad * 2}
                    height={n.height + pad * 2}
                    rx={n.shape === "oval" || n.shape === "circle" ? 16 : 4}
                    fill={palette.fill}
                    stroke={palette.stroke}
                    strokeWidth={Math.max(2, imgW * 0.003)}
                  />
                  <rect
                    x={Math.max(0, n.x0 - pad)}
                    y={Math.max(0, n.y0 - pad - 18)}
                    width={Math.max(36, (n.id?.length || 2) * 14)}
                    height={18}
                    rx={4}
                    fill={palette.stroke}
                  />
                  <text
                    x={Math.max(0, n.x0 - pad) + 6}
                    y={Math.max(0, n.y0 - pad - 5)}
                    fill="#FFFFFF"
                    fontSize={12}
                    fontWeight="700"
                  >
                    {n.id}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
};

/**
 * Interactive SVG Graph / Flowchart / Node-Pattern renderer from extracted nodes & edges
 */
export const DiagramGraphSVG = ({ nodes = [], edges = [], height = 310 }) => {
  if (!nodes || nodes.length === 0) {
    return (
      <div
        style={{
          height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 8,
          background: "var(--bg-card-alt)",
          border: "1px dashed var(--border-strong)",
          color: "var(--text-muted)",
          fontSize: 12.5,
          padding: 20,
          textAlign: "center"
        }}
      >
        No diagram nodes extracted yet. Switch Extraction Mode to Flowchart / Node Pattern or add nodes manually.
      </div>
    );
  }

  // Group nodes by level
  const levelMap = new Map();
  for (const n of nodes) {
    const lvl = Number.isFinite(Number(n.level)) ? Number(n.level) : 0;
    if (!levelMap.has(lvl)) levelMap.set(lvl, []);
    levelMap.get(lvl).push(n);
  }

  const sortedLevels = Array.from(levelMap.keys()).sort((a, b) => a - b);
  const maxCols = Math.max(...sortedLevels.map(l => levelMap.get(l).length), 1);

  const nodeW = 156;
  const nodeH = 50;
  const colGap = 28;
  const rowGap = 48;
  const padX = 36;
  const padY = 30;

  const svgW = Math.max(480, maxCols * (nodeW + colGap) + padX * 2);
  const svgH = Math.max(260, sortedLevels.length * (nodeH + rowGap) + padY * 2);

  const posMap = new Map();
  sortedLevels.forEach((lvl, rIdx) => {
    const rowNodes = levelMap.get(lvl);
    const totalRowW = rowNodes.length * nodeW + (rowNodes.length - 1) * colGap;
    const startX = (svgW - totalRowW) / 2;
    const cy = padY + rIdx * (nodeH + rowGap) + nodeH / 2;

    rowNodes.forEach((n, cIdx) => {
      const cx = startX + cIdx * (nodeW + colGap) + nodeW / 2;
      posMap.set(n.id, { cx, cy, node: n });
    });
  });

  const truncate = (str, max = 22) => {
    const s = String(str || "").trim();
    return s.length > max ? s.slice(0, max - 1) + "…" : s;
  };

  return (
    <div
      style={{
        height,
        overflow: "auto",
        borderRadius: 8,
        background: "var(--bg-card-alt)",
        border: "1px solid var(--border-subtle)",
        padding: 8
      }}
    >
      <svg width="100%" viewBox={`0 0 ${svgW} ${svgH}`} style={{ minWidth: Math.min(svgW, 440), display: "block" }}>
        <defs>
          <marker id="dg-arrow" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
            <polygon points="0 0, 9 3.5, 0 7" fill="#3B82F6" />
          </marker>
        </defs>

        {/* Edges */}
        {edges.map((e, idx) => {
          const p1 = posMap.get(e.from);
          const p2 = posMap.get(e.to);
          if (!p1 || !p2) return null;

          const startY = p1.cy + (p2.cy > p1.cy ? nodeH / 2 + 2 : 0);
          const endY = p2.cy - (p2.cy > p1.cy ? nodeH / 2 + 6 : 0);
          const midY = (startY + endY) / 2;

          const pathD =
            Math.abs(p1.cx - p2.cx) < 6
              ? `M ${p1.cx} ${startY} L ${p2.cx} ${endY}`
              : `M ${p1.cx} ${startY} C ${p1.cx} ${midY}, ${p2.cx} ${midY}, ${p2.cx} ${endY}`;

          return (
            <g key={e.id || idx}>
              <path
                d={pathD}
                fill="none"
                stroke="#3B82F6"
                strokeWidth="2"
                markerEnd={e.directed === false ? undefined : "url(#dg-arrow)"}
              />
              {e.label && (
                <g>
                  <rect
                    x={(p1.cx + p2.cx) / 2 - 22}
                    y={midY - 10}
                    width="44"
                    height="18"
                    rx="4"
                    fill="#EFF6FF"
                    stroke="#93C5FD"
                  />
                  <text
                    x={(p1.cx + p2.cx) / 2}
                    y={midY + 3}
                    fontSize="10.5"
                    fontWeight="700"
                    fill="#1D4ED8"
                    textAnchor="middle"
                  >
                    {truncate(e.label, 8)}
                  </text>
                </g>
              )}
            </g>
          );
        })}

        {/* Nodes */}
        {nodes.map((n, idx) => {
          const pos = posMap.get(n.id);
          if (!pos) return null;
          const { cx, cy } = pos;
          const palette = SHAPE_COLORS[n.shape] || SHAPE_COLORS.rectangle;
          const label = truncate(n.label || n.id, 21);

          return (
            <g key={n.id || idx}>
              {n.shape === "diamond" ? (
                <polygon
                  points={`${cx},${cy - nodeH / 2 - 4} ${cx + nodeW / 2 + 4},${cy} ${cx},${cy + nodeH / 2 + 4} ${cx - nodeW / 2 - 4},${cy}`}
                  fill="var(--bg-card)"
                  stroke={palette.stroke}
                  strokeWidth="2.2"
                />
              ) : n.shape === "circle" ? (
                <ellipse
                  cx={cx}
                  cy={cy}
                  rx={nodeW * 0.42}
                  ry={nodeH * 0.56}
                  fill="var(--bg-card)"
                  stroke={palette.stroke}
                  strokeWidth="2.2"
                />
              ) : (
                <rect
                  x={cx - nodeW / 2}
                  y={cy - nodeH / 2}
                  width={nodeW}
                  height={nodeH}
                  rx={n.shape === "oval" ? 25 : 8}
                  fill="var(--bg-card)"
                  stroke={palette.stroke}
                  strokeWidth="2.2"
                />
              )}

              <text
                x={cx}
                y={cy - 4}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight="700"
                fill="var(--text-main)"
              >
                {label}
              </text>
              <text
                x={cx}
                y={cy + 13}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="600"
                fill={palette.stroke}
              >
                {n.id} · {(n.shape || "box").toUpperCase()}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
