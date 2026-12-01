/**
 * Client-side Canvas Computer-Vision & Spatial OCR Diagram Analyzer
 * Extracts Flowchart, Node-Pattern, Tree, and Block Diagram structures
 * from uploaded images by combining pixel geometry + Tesseract bounding boxes.
 */

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Build adaptive binary ink mask from canvas ImageData, suppressing faint ruled notebook lines.
 */
function buildInkMask(imageData, width, height) {
  const { data } = imageData;
  const lum = new Uint8Array(width * height);
  let sumLum = 0;

  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    const l = Math.round(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
    lum[i] = l;
    sumLum += l;
  }

  const meanLum = sumLum / Math.max(1, width * height);
  const threshold = Math.min(185, Math.max(95, meanLum - 32));
  const mask = new Uint8Array(width * height);

  for (let i = 0; i < lum.length; i++) {
    mask[i] = lum[i] < threshold ? 1 : 0;
  }

  // Suppress horizontal ruled notebook lines (long thin horizontal runs spanning >55% width)
  for (let y = 1; y < height - 1; y++) {
    let rowInk = 0;
    for (let x = 0; x < width; x++) {
      rowInk += mask[y * width + x];
    }
    if (rowInk > width * 0.55) {
      for (let x = 0; x < width; x++) {
        const above = mask[(y - 1) * width + x];
        const below = mask[(y + 1) * width + x];
        if (!above && !below) {
          mask[y * width + x] = 0;
        }
      }
    }
  }

  return mask;
}

/**
 * Check ink density in a rectangular slice of the mask
 */
function regionInkDensity(mask, width, height, x0, y0, x1, y1) {
  const sx = Math.max(0, Math.floor(x0));
  const sy = Math.max(0, Math.floor(y0));
  const ex = Math.min(width - 1, Math.ceil(x1));
  const ey = Math.min(height - 1, Math.ceil(y1));
  if (ex <= sx || ey <= sy) return 0;

  let count = 0;
  let total = 0;
  for (let y = sy; y <= ey; y++) {
    for (let x = sx; x <= ex; x++) {
      count += mask[y * width + x];
      total++;
    }
  }
  return total > 0 ? count / total : 0;
}

/**
 * Sample ink density along a line segment between (ax, ay) and (bx, by)
 */
function lineInkScore(mask, width, height, ax, ay, bx, by, thickness = 3) {
  const dist = Math.hypot(bx - ax, by - ay);
  if (dist < 6) return 0;
  const steps = Math.min(120, Math.max(12, Math.round(dist / 2)));
  let hits = 0;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = Math.round(ax + (bx - ax) * t);
    const py = Math.round(ay + (by - ay) * t);
    let found = false;
    for (let dy = -thickness; dy <= thickness && !found; dy++) {
      for (let dx = -thickness; dx <= thickness && !found; dx++) {
        const nx = px + dx;
        const ny = py + dy;
        if (nx >= 0 && nx < width && ny >= 0 && ny < height && mask[ny * width + nx]) {
          found = true;
        }
      }
    }
    if (found) hits++;
  }
  return hits / Math.max(1, steps - 1);
}

/**
 * Classify shape around a node bounding box using pixel edge density + semantic text cues
 */
function detectNodeShape(mask, imgW, imgH, box, label, extractionMode) {
  const padX = Math.max(10, Math.round(box.width * 0.25));
  const padY = Math.max(8, Math.round(box.height * 0.35));
  const x0 = Math.max(0, box.x0 - padX);
  const y0 = Math.max(0, box.y0 - padY);
  const x1 = Math.min(imgW - 1, box.x1 + padX);
  const y1 = Math.min(imgH - 1, box.y1 + padY);
  const w = x1 - x0;
  const h = y1 - y0;

  // Perimeter band densities
  const band = Math.max(3, Math.round(Math.min(w, h) * 0.12));
  const topEdge = regionInkDensity(mask, imgW, imgH, x0 + w * 0.2, y0, x1 - w * 0.2, y0 + band);
  const botEdge = regionInkDensity(mask, imgW, imgH, x0 + w * 0.2, y1 - band, x1 - w * 0.2, y1);
  const leftEdge = regionInkDensity(mask, imgW, imgH, x0, y0 + h * 0.2, x0 + band, y1 - h * 0.2);
  const rightEdge = regionInkDensity(mask, imgW, imgH, x1 - band, y0 + h * 0.2, x1, y1 - h * 0.2);

  // Corner densities (diamonds & ovals have low corner ink, rectangles have corner ink)
  const cw = Math.max(4, Math.round(w * 0.16));
  const ch = Math.max(4, Math.round(h * 0.22));
  const cornerDensity = (
    regionInkDensity(mask, imgW, imgH, x0, y0, x0 + cw, y0 + ch) +
    regionInkDensity(mask, imgW, imgH, x1 - cw, y0, x1, y0 + ch) +
    regionInkDensity(mask, imgW, imgH, x0, y1 - ch, x0 + cw, y1) +
    regionInkDensity(mask, imgW, imgH, x1 - cw, y1 - ch, x1, y1)
  ) / 4;

  const avgBorder = (topEdge + botEdge + leftEdge + rightEdge) / 4;
  const lower = (label || '').toLowerCase();

  // Semantic flowchart/node-pattern cues combined with geometry
  if (/^(start|begin|stop|end|exit|halt)\b/i.test(lower)) {
    return 'oval';
  }
  if (/\?|==|<=|>=|!=|<|>|\bif\b|\bis\b.*\?/i.test(lower)) {
    return 'diamond';
  }
  if (avgBorder > 0.08 && cornerDensity < avgBorder * 0.35) {
    if (Math.abs(w - h) < Math.max(w, h) * 0.3 && extractionMode === 'node_pattern') {
      return 'circle';
    }
    if (w > h * 1.45 && extractionMode === 'flowchart') {
      return topEdge > 0.12 && botEdge > 0.12 ? 'oval' : 'diamond';
    }
    return extractionMode === 'node_pattern' ? 'circle' : 'diamond';
  }
  if (avgBorder > 0.09) {
    return extractionMode === 'node_pattern' && Math.abs(w - h) < 24 ? 'circle' : 'rectangle';
  }
  if (extractionMode === 'node_pattern') {
    return 'circle';
  }
  return avgBorder > 0.04 ? 'rectangle' : 'open_node';
}

/**
 * Group spatial OCR words into node label clusters
 */
function clusterWordsIntoNodes(words, imgW, imgH, extractionMode) {
  if (!Array.isArray(words) || words.length === 0) return [];

  // Filter out pure noise symbols unless numeric/meaningful
  const cleanWords = words
    .filter(w => {
      const t = (w.text || '').trim();
      if (!t) return false;
      if (t.length === 1 && !/[a-zA-Z0-9?]/.test(t)) return false;
      if ((w.conf ?? 80) < 18 && t.length < 3) return false;
      return true;
    })
    .map(w => ({ ...w }));

  // Identify wide prose lines to exclude when in 'auto' mixed answer sheet mode
  let candidateWords = cleanWords;
  if (extractionMode === 'auto') {
    // Group by lineKey first to detect long prose sentences
    const lineGroups = new Map();
    for (const w of cleanWords) {
      const key = `${w.blockNum}-${w.parNum}-${w.lineNum}`;
      if (!lineGroups.has(key)) lineGroups.set(key, []);
      lineGroups.get(key).push(w);
    }

    const diagramWords = [];
    for (const [, grp] of lineGroups.entries()) {
      grp.sort((a, b) => a.x0 - b.x0);
      const minX = Math.min(...grp.map(g => g.x0));
      const maxX = Math.max(...grp.map(g => g.x1));
      const spanRatio = (maxX - minX) / Math.max(1, imgW);
      const joined = grp.map(g => g.text).join(' ');

      const looksLikeProse =
        grp.length >= 6 &&
        spanRatio > 0.45 &&
        !/[\[\]|→\->]/.test(joined) &&
        !/^(start|stop|end|yes|no|true|false)\b/i.test(joined);

      if (!looksLikeProse) {
        diagramWords.push(...grp);
      }
    }
    if (diagramWords.length >= 3) {
      candidateWords = diagramWords;
    }
  }

  // Spatial DBSCAN-style clustering: merge words that are horizontally or vertically close inside one node
  const maxDx = Math.max(18, imgW * 0.032);
  const maxDy = Math.max(14, imgH * 0.024);

  const visited = new Array(candidateWords.length).fill(false);
  const clusters = [];

  for (let i = 0; i < candidateWords.length; i++) {
    if (visited[i]) continue;
    visited[i] = true;
    const queue = [candidateWords[i]];
    const members = [];

    while (queue.length > 0) {
      const curr = queue.shift();
      members.push(curr);
      for (let j = 0; j < candidateWords.length; j++) {
        if (visited[j]) continue;
        const other = candidateWords[j];
        const hGap = Math.max(0, Math.max(curr.x0, other.x0) - Math.min(curr.x1, other.x1));
        const vGap = Math.max(0, Math.max(curr.y0, other.y0) - Math.min(curr.y1, other.y1));
        const sameRow = Math.abs(curr.cy - other.cy) < Math.max(curr.height, other.height) * 0.75;
        const stacked = Math.abs(curr.cx - other.cx) < Math.max(curr.width, other.width, 45) * 0.85;

        if ((sameRow && hGap <= maxDx) || (stacked && vGap <= maxDy && hGap <= maxDx * 1.4)) {
          visited[j] = true;
          queue.push(other);
        }
      }
    }

    // Sort members top-to-bottom then left-to-right to form label text
    members.sort((a, b) => {
      if (Math.abs(a.cy - b.cy) > Math.max(a.height, b.height) * 0.5) {
        return a.cy - b.cy;
      }
      return a.x0 - b.x0;
    });

    const label = members.map(m => m.text).join(' ').replace(/\s+/g, ' ').trim();
    if (label.length < 1) continue;

    const x0 = Math.min(...members.map(m => m.x0));
    const y0 = Math.min(...members.map(m => m.y0));
    const x1 = Math.max(...members.map(m => m.x1));
    const y1 = Math.max(...members.map(m => m.y1));
    const conf = Math.round(members.reduce((s, m) => s + (m.conf || 80), 0) / members.length);

    clusters.push({
      label,
      x0,
      y0,
      x1,
      y1,
      width: x1 - x0,
      height: y1 - y0,
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      confidence: conf
    });
  }

  return clusters;
}

function isEdgeBranchLabel(text) {
  return /^(yes|no|true|false|y|n|left|right|pass|fail)$/i.test((text || '').trim());
}

/**
 * Reconstruct edges between nodes using canvas ink line detection + spatial topology
 */
function inferEdgesFromMaskAndLayout(nodes, edgeLabels, mask, maskW, maskH, scaleX, scaleY) {
  const edges = [];
  const edgeKeys = new Set();

  const addEdge = (fromNode, toNode, explicitLabel = '') => {
    if (!fromNode || !toNode || fromNode.id === toNode.id) return;
    const key = `${fromNode.id}->${toNode.id}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);

    // Check if any branch label (Yes/No/True/False) lies near the midpoint
    let label = explicitLabel;
    if (!label && edgeLabels.length > 0) {
      const mx = (fromNode.cx + toNode.cx) / 2;
      const my = (fromNode.cy + toNode.cy) / 2;
      let bestDist = Infinity;
      for (const el of edgeLabels) {
        const d = Math.hypot(el.cx - mx, el.cy - my);
        if (d < bestDist && d < Math.hypot(toNode.cx - fromNode.cx, toNode.cy - fromNode.cy) * 0.55) {
          bestDist = d;
          label = el.label;
        }
      }
    }

    edges.push({
      id: `E${edges.length + 1}`,
      from: fromNode.id,
      to: toNode.id,
      label,
      directed: true
    });
  };

  // 1. Check actual ink connectivity along straight and orthogonal paths between candidate node pairs
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    const candidates = [];

    for (let j = 0; j < nodes.length; j++) {
      if (i === j) continue;
      const b = nodes[j];
      const dy = b.cy - a.cy;
      const dx = b.cx - a.cx;
      const dist = Math.hypot(dx, dy);

      // Prefer downward or horizontal neighbor flow
      if (dy < -a.height * 0.6 && a.shape !== 'diamond') continue;
      if (dist > Math.max(maskW / scaleX, maskH / scaleY) * 0.58) continue;

      const ax = a.cx * scaleX;
      const ay = (dy > a.height * 0.4 ? a.y1 + 4 : a.cy) * scaleY;
      const bx = b.cx * scaleX;
      const by = (dy > a.height * 0.4 ? b.y0 - 4 : b.cy) * scaleY;

      const directScore = lineInkScore(mask, maskW, maskH, ax, ay, bx, by, 4);
      // Also check L-shaped orthogonal connector (down then across, or across then down)
      const midY = (ay + by) / 2;
      const orthoScore =
        (lineInkScore(mask, maskW, maskH, ax, ay, ax, midY, 4) +
          lineInkScore(mask, maskW, maskH, ax, midY, bx, midY, 4) +
          lineInkScore(mask, maskW, maskH, bx, midY, bx, by, 4)) / 3;

      const inkScore = Math.max(directScore, orthoScore);
      candidates.push({ b, dy, dx, dist, inkScore });
    }

    candidates.sort((u, v) => v.inkScore - u.inkScore || u.dist - v.dist);

    // Connect strong ink-backed edges (max 2-3 outgoing per node unless root/branching)
    const maxOut = a.shape === 'diamond' ? 2 : 3;
    let added = 0;
    for (const c of candidates) {
      if (c.inkScore >= 0.24 && added < maxOut) {
        addEdge(a, c.b);
        added++;
      }
    }
  }

  // 2. Ensure level-to-level connectivity if ink strokes were too faint (e.g., pencil or low-res scan)
  const connectedSet = new Set();
  for (const e of edges) {
    connectedSet.add(e.from);
    connectedSet.add(e.to);
  }

  if (nodes.length > 1 && edges.length < nodes.length - 1) {
    for (let i = 0; i < nodes.length; i++) {
      const curr = nodes[i];
      const hasOutgoing = edges.some(e => e.from === curr.id);
      if (hasOutgoing) continue;

      // Find nearest node in next vertical band
      const below = nodes
        .filter(n => n.id !== curr.id && n.cy > curr.cy + curr.height * 0.3)
        .sort((u, v) => {
          const scoreU = (u.cy - curr.cy) + Math.abs(u.cx - curr.cx) * 0.55;
          const scoreV = (v.cy - curr.cy) + Math.abs(v.cx - curr.cx) * 0.55;
          return scoreU - scoreV;
        });

      if (below.length > 0 && (!connectedSet.has(curr.id) || edges.length === 0)) {
        addEdge(curr, below[0]);
        connectedSet.add(curr.id);
        connectedSet.add(below[0].id);
      }
    }
  }

  return edges;
}

export function buildMermaidCode(nodes = [], edges = [], diagramCategory = 'Flowchart') {
  const isFlow = diagramCategory.toLowerCase().includes('flowchart');
  const header = isFlow ? 'flowchart TD' : 'graph TD';
  if (!nodes.length) return `${header}\n  N1["No nodes detected"]`;

  const clean = (s) => String(s || '').replace(/"/g, "'").replace(/\s+/g, ' ').trim();
  const lines = [header];

  for (const n of nodes) {
    const lbl = clean(n.label || n.id);
    if (n.shape === 'diamond') lines.push(`  ${n.id}{"${lbl}"}`);
    else if (n.shape === 'oval') lines.push(`  ${n.id}(["${lbl}"])`);
    else if (n.shape === 'circle') lines.push(`  ${n.id}(("${lbl}"))`);
    else lines.push(`  ${n.id}["${lbl}"]`);
  }

  for (const e of edges) {
    const arrow = e.directed === false ? '---' : '-->';
    if (e.label) {
      lines.push(`  ${e.from} ${arrow}|"${clean(e.label)}"| ${e.to}`);
    } else {
      lines.push(`  ${e.from} ${arrow} ${e.to}`);
    }
  }
  return lines.join('\n');
}

/**
 * Main analyzer: combines Canvas pixel geometry + spatial OCR words (or Vision AI output)
 */
export async function analyzeDiagramFromImage({
  imageSrc,
  spatialData,
  sparseWords = [],
  visionDiagram = null,
  extractionMode = 'auto',
  rawText = ''
}) {
  // If Vision AI already extracted a full structured diagram, normalize & enrich it
  if (visionDiagram && Array.isArray(visionDiagram.nodes) && visionDiagram.nodes.length > 0) {
    const nodes = visionDiagram.nodes.map((n, idx) => ({
      id: n.id || `N${idx + 1}`,
      label: n.label || `Node ${idx + 1}`,
      shape: n.shape || 'rectangle',
      role: n.role || 'node',
      level: Number.isFinite(Number(n.level)) ? Number(n.level) : idx,
      confidence: Number(n.confidence) || 95,
      x0: n.x0 ?? 0,
      y0: n.y0 ?? 0,
      x1: n.x1 ?? 0,
      y1: n.y1 ?? 0
    }));
    const edges = (visionDiagram.edges || []).map((e, idx) => ({
      id: `E${idx + 1}`,
      from: e.from,
      to: e.to,
      label: e.label || '',
      directed: e.directed !== false
    }));
    const diagramCategory = visionDiagram.diagramCategory || 'Flowchart';
    return {
      detected: true,
      source: 'Vision AI',
      title: visionDiagram.title || 'Extracted Visual Diagram',
      diagramCategory,
      nodes,
      edges,
      mermaidCode: visionDiagram.mermaidCode || buildMermaidCode(nodes, edges, diagramCategory),
      summary: visionDiagram.summary || `Extracted ${nodes.length} nodes and ${edges.length} edges.`,
      imageWidth: spatialData?.imageWidth || 0,
      imageHeight: spatialData?.imageHeight || 0
    };
  }

  // Local Computer-Vision + Spatial OCR Pipeline
  const allWords = [];
  const seenKey = new Set();
  for (const w of [...(sparseWords || []), ...(spatialData?.words || [])]) {
    const k = `${Math.round(w.x0 / 12)}-${Math.round(w.y0 / 12)}-${(w.text || '').toLowerCase()}`;
    if (!seenKey.has(k)) {
      seenKey.add(k);
      allWords.push(w);
    }
  }

  let imgW = spatialData?.imageWidth || 900;
  let imgH = spatialData?.imageHeight || 1200;
  let mask = new Uint8Array(0);
  let maskW = 0;
  let maskH = 0;
  let scaleX = 1;
  let scaleY = 1;

  if (imageSrc) {
    try {
      const img = await loadImageElement(imageSrc);
      if (!spatialData?.imageWidth) {
        imgW = img.naturalWidth || img.width || 900;
        imgH = img.naturalHeight || img.height || 1200;
      }
      const maxDim = 900;
      const ratio = Math.min(1, maxDim / Math.max(img.naturalWidth || imgW, img.naturalHeight || imgH));
      maskW = Math.max(100, Math.round((img.naturalWidth || imgW) * ratio));
      maskH = Math.max(100, Math.round((img.naturalHeight || imgH) * ratio));
      scaleX = maskW / Math.max(1, imgW);
      scaleY = maskH / Math.max(1, imgH);

      const canvas = document.createElement('canvas');
      canvas.width = maskW;
      canvas.height = maskH;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, maskW, maskH);
      const imageData = ctx.getImageData(0, 0, maskW, maskH);
      mask = buildInkMask(imageData, maskW, maskH);
    } catch (e) {
      console.warn('Canvas pixel mask failed, using spatial layout fallback:', e);
    }
  }

  const rawClusters = clusterWordsIntoNodes(allWords, imgW, imgH, extractionMode);
  const edgeLabelClusters = rawClusters.filter(c => isEdgeBranchLabel(c.label));
  const nodeClusters = rawClusters.filter(c => !isEdgeBranchLabel(c.label));

  // Sort top-to-bottom, left-to-right
  nodeClusters.sort((a, b) => {
    if (Math.abs(a.cy - b.cy) > Math.max(a.height, b.height, 26) * 0.85) {
      return a.cy - b.cy;
    }
    return a.cx - b.cx;
  });

  // Assign Y-band levels
  let currentLevel = 0;
  let prevBandY = nodeClusters[0]?.cy ?? 0;
  const bandThreshold = Math.max(32, imgH * 0.045);

  const nodes = nodeClusters.slice(0, 28).map((c, idx) => {
    if (idx > 0 && c.cy - prevBandY > bandThreshold) {
      currentLevel++;
      prevBandY = c.cy;
    }
    const shape = mask.length
      ? detectNodeShape(mask, maskW, maskH, {
          x0: c.x0 * scaleX,
          y0: c.y0 * scaleY,
          x1: c.x1 * scaleX,
          y1: c.y1 * scaleY,
          width: c.width * scaleX,
          height: c.height * scaleY
        }, c.label, extractionMode)
      : (extractionMode === 'node_pattern' ? 'circle' : 'rectangle');

    let role = 'process';
    if (shape === 'oval' || idx === 0) role = idx === 0 ? 'start' : 'end';
    else if (shape === 'diamond') role = 'decision';
    else if (extractionMode === 'node_pattern') role = currentLevel === 0 ? 'root' : 'node';

    return {
      id: `N${idx + 1}`,
      label: c.label,
      shape,
      role,
      level: currentLevel,
      confidence: c.confidence,
      x0: Math.round(c.x0),
      y0: Math.round(c.y0),
      x1: Math.round(c.x1),
      y1: Math.round(c.y1),
      width: Math.round(c.width),
      height: Math.round(c.height),
      cx: Math.round(c.cx),
      cy: Math.round(c.cy)
    };
  });

  const edges = mask.length
    ? inferEdgesFromMaskAndLayout(nodes, edgeLabelClusters, mask, maskW, maskH, scaleX, scaleY)
    : nodes.slice(0, -1).map((n, i) => ({
        id: `E${i + 1}`,
        from: n.id,
        to: nodes[i + 1].id,
        label: '',
        directed: true
      }));

  // Determine diagram category automatically
  const hasDiamonds = nodes.some(n => n.shape === 'diamond');
  const hasOvals = nodes.some(n => n.shape === 'oval');
  const hasCircles = nodes.some(n => n.shape === 'circle');
  let diagramCategory = 'Block / Concept Diagram';
  if (extractionMode === 'flowchart' || hasDiamonds || (hasOvals && nodes.length >= 3)) {
    diagramCategory = 'Flowchart';
  } else if (extractionMode === 'node_pattern' || hasCircles || (nodes.length >= 4 && edges.length >= 3)) {
    diagramCategory = 'Node Pattern / Graph';
  }

  const mermaidCode = buildMermaidCode(nodes, edges, diagramCategory);

  return {
    detected: nodes.length >= 2,
    source: 'Canvas Geometry + Spatial OCR',
    title: `${diagramCategory} (${nodes.length} Nodes · ${edges.length} Edges)`,
    diagramCategory,
    nodes,
    edges,
    mermaidCode,
    summary: nodes.length
      ? `Detected ${nodes.length} nodes across ${currentLevel + 1} level(s) with ${edges.length} directional connection(s).`
      : 'No distinct diagram nodes detected; switch mode or add nodes manually.',
    imageWidth: imgW,
    imageHeight: imgH
  };
}

/**
 * Generate a crisp synthetic Flowchart or Node Pattern PNG File on Canvas
 * so faculty/students can test Flowchart and Node Pattern extraction in 1 click.
 */
export async function generateSampleDiagramFile(sampleKind = 'flowchart_binary_search') {
  const canvas = document.createElement('canvas');
  canvas.width = 860;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');

  // Paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#1E293B';
  ctx.fillStyle = '#0F172A';
  ctx.lineWidth = 3;
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const drawArrow = (x1, y1, x2, y2, label = '') => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = 12;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();

    if (label) {
      ctx.save();
      ctx.fillStyle = '#1D4ED8';
      ctx.font = 'bold 16px Arial, sans-serif';
      ctx.fillText(label, (x1 + x2) / 2 + 24, (y1 + y2) / 2 - 8);
      ctx.restore();
    }
  };

  if (sampleKind === 'flowchart_binary_search') {
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText('Binary Search Flowchart (CS301)', 430, 42);
    ctx.font = 'bold 18px Arial, sans-serif';

    // Oval: Start
    ctx.beginPath();
    ctx.ellipse(430, 110, 105, 34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText('Start', 430, 110);

    drawArrow(430, 144, 430, 190);

    // Rect: Init
    ctx.strokeRect(270, 190, 320, 58);
    ctx.fillText('low = 0, high = n - 1', 430, 219);

    drawArrow(430, 248, 430, 295);

    // Diamond: low <= high ?
    ctx.beginPath();
    ctx.moveTo(430, 295);
    ctx.lineTo(565, 360);
    ctx.lineTo(430, 425);
    ctx.lineTo(295, 360);
    ctx.closePath();
    ctx.stroke();
    ctx.fillText('low <= high ?', 430, 360);

    // No branch -> Return -1
    drawArrow(565, 360, 720, 360, 'No');
    ctx.strokeRect(640, 420, 175, 58);
    drawArrow(720, 360, 720, 420);
    ctx.fillText('Return -1', 727, 449);

    // Yes branch -> mid
    drawArrow(430, 425, 430, 480, 'Yes');
    ctx.strokeRect(265, 480, 330, 58);
    ctx.fillText('mid = (low + high) / 2', 430, 509);

    drawArrow(430, 538, 430, 585);

    // Diamond: A[mid] == key ?
    ctx.beginPath();
    ctx.moveTo(430, 585);
    ctx.lineTo(575, 650);
    ctx.lineTo(430, 715);
    ctx.lineTo(285, 650);
    ctx.closePath();
    ctx.stroke();
    ctx.fillText('A[mid] == key ?', 430, 650);

    drawArrow(575, 650, 720, 650, 'Yes');
    ctx.strokeRect(640, 700, 175, 58);
    drawArrow(720, 650, 720, 700);
    ctx.fillText('Return mid', 727, 729);

    drawArrow(430, 715, 430, 770, 'No');
    ctx.strokeRect(245, 770, 370, 58);
    ctx.fillText('Update low or high', 430, 799);

    drawArrow(430, 828, 430, 875);
    ctx.beginPath();
    ctx.ellipse(430, 910, 105, 34, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText('Stop', 430, 910);
  } else {
    // Node Pattern / AVL Tree Diagram
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText('AVL Tree Node Pattern (CS301)', 430, 42);
    ctx.font = 'bold 18px Arial, sans-serif';

    const drawNode = (x, y, r, label) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#0F172A';
      ctx.fillText(label, x, y);
    };

    // Edges first
    drawArrow(430, 175, 250, 295);
    drawArrow(430, 175, 610, 295);
    drawArrow(250, 365, 150, 495);
    drawArrow(250, 365, 350, 495);
    drawArrow(610, 365, 520, 495);
    drawArrow(610, 365, 710, 495);

    drawNode(430, 140, 44, 'Root 30');
    drawNode(250, 330, 42, 'Node 20');
    drawNode(610, 330, 42, 'Node 40');
    drawNode(150, 530, 38, 'Leaf 10');
    drawNode(350, 530, 38, 'Leaf 25');
    drawNode(520, 530, 38, 'Leaf 35');
    drawNode(710, 530, 38, 'Leaf 50');

    ctx.strokeRect(205, 660, 450, 72);
    ctx.fillText('Balance Factor = 0 (Balanced BST)', 430, 696);
    drawArrow(350, 568, 430, 660);
    drawArrow(520, 568, 430, 660);
  }

  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      const filename = sampleKind === 'flowchart_binary_search'
        ? 'sample_binary_search_flowchart.png'
        : 'sample_avl_node_pattern.png';
      const file = new File([blob], filename, { type: 'image/png' });
      const url = URL.createObjectURL(file);
      resolve({ file, url, filename });
    }, 'image/png');
  });
}
