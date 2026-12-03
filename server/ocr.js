import { createWorker, PSM } from 'tesseract.js';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

let cachedWorker = null;

async function getWorker() {
  if (!cachedWorker) {
    const hasLocalTrainedData = fs.existsSync(path.join(rootDir, 'eng.traineddata'));
    const cacheDir = process.env.VERCEL ? os.tmpdir() : rootDir;
    cachedWorker = await createWorker('eng', 1, {
      ...(hasLocalTrainedData ? { langPath: rootDir } : {}),
      cachePath: cacheDir
    });
  }
  return cachedWorker;
}

/**
 * Parse Tesseract TSV output into structured word & line bounding boxes.
 */
export function parseTsvSpatialData(tsvText) {
  if (!tsvText || typeof tsvText !== 'string') {
    return { imageWidth: 0, imageHeight: 0, words: [], lines: [] };
  }

  const rows = tsvText.split(/\r?\n/).filter(Boolean);
  let imageWidth = 0;
  let imageHeight = 0;
  const words = [];
  const lineMap = new Map();

  for (const row of rows) {
    const cols = row.split('\t');
    if (cols.length < 12) continue;

    const level = Number(cols[0]);
    const blockNum = Number(cols[2]);
    const parNum = Number(cols[3]);
    const lineNum = Number(cols[4]);
    const wordNum = Number(cols[5]);
    const left = Number(cols[6]);
    const top = Number(cols[7]);
    const width = Number(cols[8]);
    const height = Number(cols[9]);
    const conf = Number(cols[10]);
    const text = cols.slice(11).join('\t').trim();

    if (level === 1 && width > 0 && height > 0) {
      imageWidth = width;
      imageHeight = height;
    } else if (level === 4 && width > 0 && height > 0) {
      const key = `${blockNum}-${parNum}-${lineNum}`;
      lineMap.set(key, {
        key,
        blockNum,
        parNum,
        lineNum,
        x0: left,
        y0: top,
        x1: left + width,
        y1: top + height,
        width,
        height,
        words: [],
        text: ''
      });
    } else if (level === 5 && text && width > 0 && height > 0) {
      const wordObj = {
        text,
        conf: Number.isFinite(conf) && conf >= 0 ? Math.round(conf) : 70,
        x0: left,
        y0: top,
        x1: left + width,
        y1: top + height,
        width,
        height,
        cx: left + width / 2,
        cy: top + height / 2,
        blockNum,
        parNum,
        lineNum,
        wordNum
      };
      words.push(wordObj);

      const key = `${blockNum}-${parNum}-${lineNum}`;
      if (lineMap.has(key)) {
        lineMap.get(key).words.push(wordObj);
      }
    }
  }

  const lines = Array.from(lineMap.values())
    .map(line => {
      const lineWords = line.words.filter(w => w.text);
      const avgConf = lineWords.length
        ? Math.round(lineWords.reduce((s, w) => s + w.conf, 0) / lineWords.length)
        : 70;
      return {
        ...line,
        text: lineWords.map(w => w.text).join(' ').trim(),
        conf: avgConf
      };
    })
    .filter(l => l.text.length > 0);

  return { imageWidth, imageHeight, words, lines };
}

/**
 * Intelligent question & answer segmentation from OCR extracted text
 */
export function parseQuestionsFromText(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];

  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const questions = [];
  let currentQ = null;

  const qHeaderRegex = /^(?:Q(?:uestion)?\.?\s*(\d+|[A-Za-z])|(\d+)[\.\)]\s+)(.*)$/i;

  for (const line of lines) {
    const match = line.match(qHeaderRegex);
    if (match) {
      if (currentQ) {
        questions.push(currentQ);
      }
      const qNum = match[1] || match[2] || `Q${questions.length + 1}`;
      const titleOrContent = match[3] || '';
      currentQ = {
        qNumber: `Q${qNum}`,
        prompt: titleOrContent.length > 5 ? titleOrContent : `Question ${qNum}`,
        answerText: titleOrContent.length > 5 ? '' : titleOrContent,
        rawLines: [line]
      };
    } else if (currentQ) {
      currentQ.answerText = (currentQ.answerText ? currentQ.answerText + '\n' : '') + line;
      currentQ.rawLines.push(line);
    }
  }

  if (currentQ) {
    questions.push(currentQ);
  }

  if (questions.length === 0) {
    const paragraphs = rawText.split(/\n\s*\n/).filter(p => p.trim().length > 15);
    if (paragraphs.length > 0) {
      paragraphs.forEach((p, idx) => {
        questions.push({
          qNumber: `Q${idx + 1}`,
          prompt: `Question ${idx + 1} (Auto-detected segment)`,
          answerText: p.trim(),
          rawLines: p.split('\n')
        });
      });
    } else {
      questions.push({
        qNumber: 'Q1',
        prompt: 'General Answer Sheet Content',
        answerText: rawText.trim(),
        rawLines: lines
      });
    }
  }

  return questions;
}

function getMimeTypeFromPath(filePath, fallback = 'image/jpeg') {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.gif': 'image/gif',
    '.pdf': 'application/pdf'
  };
  return map[ext] || fallback;
}

function parseJsonFromModelText(text) {
  if (!text) return null;
  const cleaned = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Optional Vision AI extractor (Gemini or OpenAI) when API key is configured
 */
async function extractWithVisionAI(filePath, extractionMode = 'auto', visionConfig = {}) {
  const geminiKey = visionConfig.geminiApiKey || process.env.GEMINI_API_KEY;
  const openaiKey = visionConfig.openaiApiKey || process.env.OPENAI_API_KEY;
  const preferred = visionConfig.provider || (geminiKey ? 'gemini' : openaiKey ? 'openai' : null);

  if (!preferred || (!geminiKey && !openaiKey)) {
    return null;
  }

  const fileBuffer = fs.readFileSync(filePath);
  const base64Data = fileBuffer.toString('base64');
  const mimeType = getMimeTypeFromPath(filePath);

  const systemPrompt = `You are an academic exam paper OCR and Diagram/Flowchart/Node-Pattern extraction engine.
Analyze the uploaded image carefully (extractionMode: "${extractionMode}").
Return STRICT JSON ONLY with this schema:
{
  "detectedContentType": "mixed" | "flowchart" | "node_pattern" | "diagram" | "text_only",
  "rawText": "Full clean transcription of all handwritten/printed text paragraphs (preserve Q1/Q2 headers).",
  "confidence": 0-100,
  "diagram": {
    "detected": true/false,
    "title": "Short descriptive title of the diagram/flowchart",
    "diagramCategory": "Flowchart" | "Node Pattern / Graph" | "Hierarchical Tree" | "Block / Concept Diagram",
    "nodes": [
      {
        "id": "n1",
        "label": "exact text inside or at node",
        "shape": "oval" | "diamond" | "rectangle" | "circle" | "parallelogram" | "open_node",
        "role": "start" | "decision" | "process" | "end" | "root" | "branch" | "leaf" | "node",
        "level": 0,
        "confidence": 95
      }
    ],
    "edges": [
      {
        "from": "n1",
        "to": "n2",
        "label": "Yes / No / arrow label or empty string",
        "directed": true
      }
    ],
    "mermaidCode": "Valid Mermaid flowchart TD or graph TD string representing the diagram",
    "summary": "1-2 sentence structural summary of the diagram"
  }
}`;

  if (preferred === 'gemini' && geminiKey) {
    const model = visionConfig.model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: systemPrompt },
              { inline_data: { mime_type: mimeType, data: base64Data } }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini Vision API error (${response.status}): ${errText.slice(0, 200)}`);
    }

    const data = await response.json();
    const rawReply = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = parseJsonFromModelText(rawReply);
    if (parsed) {
      return { ...parsed, engine: `Gemini Vision (${model})` };
    }
  }

  if (preferred === 'openai' && openaiKey) {
    const model = visionConfig.model || 'gpt-4o-mini';
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: systemPrompt },
              { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Data}` } }
            ]
          }
        ]
      })
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI Vision API error (${response.status}): ${errText.slice(0, 200)}`);
    }

    const data = await response.json();
    const rawReply = data?.choices?.[0]?.message?.content || '';
    const parsed = parseJsonFromModelText(rawReply);
    if (parsed) {
      return { ...parsed, engine: `OpenAI Vision (${model})` };
    }
  }

  return null;
}

/**
 * Optional Vision AI diagram evaluator when API key is configured
 */
async function evaluateDiagramWithVisionAI({
  imagePath,
  extractedDiagram,
  rawText,
  benchmark,
  customPrompt,
  visionConfig = {}
}) {
  const geminiKey = visionConfig.geminiApiKey || process.env.GEMINI_API_KEY;
  const openaiKey = visionConfig.openaiApiKey || process.env.OPENAI_API_KEY;
  const preferred = visionConfig.provider || (geminiKey ? 'gemini' : openaiKey ? 'openai' : null);

  if (!preferred || (!geminiKey && !openaiKey)) {
    return null;
  }

  const maxMarks = benchmark?.standardMaxMarks || 15;
  const refSummary = benchmark
    ? `${benchmark.title} (${benchmark.diagramType}) — Question: ${benchmark.questionPrompt}`
    : customPrompt || 'Evaluate structural clarity, node labels, edge connectivity, and domain correctness.';

  const prompt = `You are a strict university engineering examiner grading a student's diagram/flowchart/node-pattern answer.
Reference Rubric / Expected Answer: ${refSummary}
Maximum Marks: ${maxMarks}
Extracted Diagram JSON: ${JSON.stringify(extractedDiagram || {}, null, 2)}
Extracted Handwritten Text: ${rawText || 'None'}

Evaluate the student's actual diagram accurately (detect any missing steps, wrong values, unsorted arrays, broken arrows, or missing decision branches).
Return STRICT JSON ONLY:
{
  "structuralSimilarity": 0-100,
  "labelAccuracy": 0-100,
  "flowCorrectness": 0-100,
  "patternCompliance": 0-100,
  "overallConfidence": 0-100,
  "awardedMarks": 0-${maxMarks},
  "criteriaScores": [
    { "criterion": "...", "max": 5, "score": 4.5, "status": "Fully Correct|High Accuracy|Partial|Needs Review", "comment": "..." }
  ],
  "diagnosticFeedback": "Detailed actionable feedback referencing actual extracted nodes/edges.",
  "strengths": ["..."],
  "issues": ["..."]
}`;

  const parts = [{ text: prompt }];
  if (imagePath && fs.existsSync(imagePath) && !imagePath.endsWith('.pdf')) {
    const base64Data = fs.readFileSync(imagePath).toString('base64');
    const mimeType = getMimeTypeFromPath(imagePath);
    parts.push({ inline_data: { mime_type: mimeType, data: base64Data } });
  }

  if (preferred === 'gemini' && geminiKey) {
    const model = visionConfig.model || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
      })
    });
    if (response.ok) {
      const data = await response.json();
      const parsed = parseJsonFromModelText(data?.candidates?.[0]?.content?.parts?.[0]?.text);
      if (parsed) return { ...parsed, engine: `Gemini Vision (${model})` };
    }
  }

  if (preferred === 'openai' && openaiKey) {
    const model = visionConfig.model || 'gpt-4o-mini';
    const content = [{ type: 'text', text: prompt }];
    if (imagePath && fs.existsSync(imagePath) && !imagePath.endsWith('.pdf')) {
      const base64Data = fs.readFileSync(imagePath).toString('base64');
      const mimeType = getMimeTypeFromPath(imagePath);
      content.push({ type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Data}` } });
    }
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content }]
      })
    });
    if (response.ok) {
      const data = await response.json();
      const parsed = parseJsonFromModelText(data?.choices?.[0]?.message?.content);
      if (parsed) return { ...parsed, engine: `OpenAI Vision (${model})` };
    }
  }

  return null;
}

/**
 * Process an uploaded file (Image or PDF) through OCR + Spatial Extraction (+ Optional Vision AI)
 */
export async function processAnswerSheet(filePath, originalFilename, mimeType, options = {}) {
  const startTime = Date.now();
  const ext = path.extname(filePath).toLowerCase();
  const extractionMode = options.extractionMode || 'auto';
  const visionConfig = options.visionConfig || {};

  let extractedText = '';
  let confidence = 95;
  let pageCount = 1;
  let spatialData = { imageWidth: 0, imageHeight: 0, words: [], lines: [] };
  let sparseWords = [];
  let visionResult = null;
  let engine = 'Tesseract Spatial OCR';

  if (ext === '.pdf') {
    try {
      const dataBuffer = fs.readFileSync(filePath);
      const pdfData = await pdfParse(dataBuffer);
      extractedText = pdfData.text || '';
      pageCount = pdfData.numpages || 1;
      confidence = 96;

      if (extractedText.trim().length < 20) {
        extractedText = `[Scanned PDF Document: ${originalFilename}]\nNote: This PDF appears to be a raw image scan. Upload PNG/JPG images for full diagram & handwritten stroke geometry extraction.`;
        confidence = 85;
      }
    } catch (err) {
      console.error('PDF parsing error:', err);
      throw new Error(`Failed to process PDF: ${err.message}`);
    }
  } else {
    // 1. Try Vision AI if configured
    if (visionConfig.geminiApiKey || visionConfig.openaiApiKey || process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY) {
      try {
        visionResult = await extractWithVisionAI(filePath, extractionMode, visionConfig);
        if (visionResult) {
          extractedText = visionResult.rawText || '';
          confidence = Number(visionResult.confidence) || 95;
          engine = visionResult.engine || 'Multimodal Vision AI';
        }
      } catch (vErr) {
        console.warn('Vision AI extraction failed, falling back to Tesseract Spatial OCR:', vErr.message);
      }
    }

    // 2. Always run Tesseract Spatial OCR for bounding-box geometry (unless Vision AI already succeeded and no local spatial data is needed)
    try {
      const worker = await getWorker();
      await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
      const result = await worker.recognize(filePath, {}, { tsv: true, text: true });
      if (!extractedText) {
        extractedText = result.data.text || '';
        confidence = Math.round(result.data.confidence) || 88;
      }
      spatialData = parseTsvSpatialData(result.data.tsv);

      // Run a sparse-text pass when diagrams/flowcharts/node-patterns are expected so isolated box labels are captured
      if (extractionMode !== 'text') {
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
        const sparseRes = await worker.recognize(filePath, {}, { tsv: true, text: true });
        const sparseSpatial = parseTsvSpatialData(sparseRes.data.tsv);
        sparseWords = sparseSpatial.words;
        await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
      }
    } catch (err) {
      console.error('Tesseract OCR error:', err);
      if (!extractedText) {
        throw new Error(`OCR processing failed: ${err.message}`);
      }
    }
  }

  const durationMs = Date.now() - startTime;
  const questions = parseQuestionsFromText(extractedText);
  const wordCount = extractedText.trim().split(/\s+/).filter(Boolean).length;
  const charCount = extractedText.length;

  return {
    success: true,
    filename: originalFilename,
    extractionMode,
    engine,
    pageCount,
    confidence,
    durationMs,
    wordCount,
    charCount,
    rawText: extractedText,
    questions,
    spatialData,
    sparseWords,
    visionDiagram: visionResult?.diagram || null,
    detectedContentType: visionResult?.detectedContentType || null,
    processedAt: new Date().toISOString()
  };
}

/* ----------------------------------------------------------------------- */
/* MULTIMODAL DIAGRAM, FLOWCHART & NODE-PATTERN BENCHMARKS & EVALUATOR     */
/* ----------------------------------------------------------------------- */

export const DIAGRAM_BENCHMARKS = {
  auto_general: {
    id: 'auto_general',
    title: 'Adaptive Diagram / Flowchart / Node-Pattern Rubric',
    subject: 'General Academic Evaluation',
    questionNo: 'Auto',
    questionPrompt: 'Evaluate extracted diagram structure, node labels, edge connectivity, and notation accuracy.',
    diagramType: 'Auto-Detected Diagram / Flowchart / Node Pattern',
    standardMaxMarks: 15,
    referenceKey: {
      name: 'Adaptive Topology & Structural Rubric',
      expectedKeywords: [],
      requiredMinNodes: 3,
      requiredMinEdges: 2
    }
  },
  merge_sort: {
    id: 'merge_sort',
    title: 'Merge Sort Partitioning & Merge Tree',
    subject: 'Data Structures & Algorithms (CS301)',
    questionNo: 'Q1',
    questionPrompt: 'Explain the Merge Sort algorithm with its Divide & Conquer steps and draw the partitioning & merge tree diagram.',
    diagramType: 'Recursive Divide & Conquer Tree',
    standardMaxMarks: 15,
    sampleInputArray: '[38, 27, 43, 3, 9, 82, 10]',
    referenceKey: {
      name: 'Anna Univ Regulation R21 · Merge Sort Benchmark Key',
      expectedKeywords: ['merge', 'sort', 'divide', 'conquer', '38', '27', '43', '3', '9', '82', '10'],
      expectedSortedOutput: '[3, 9, 10, 27, 38, 43, 82]',
      requiredMinNodes: 5,
      requiredMinEdges: 4,
      phases: ['Divide (Top-Down)', 'Atomic Base Cases (n=1)', 'Conquer / Merge (Bottom-Up)']
    }
  },
  flowchart_binary_search: {
    id: 'flowchart_binary_search',
    title: 'Binary Search Control Flowchart',
    subject: 'Data Structures & Algorithms (CS301)',
    questionNo: 'Q3',
    questionPrompt: 'Draw a detailed flowchart for the Binary Search algorithm showing loop conditions and branch updates.',
    diagramType: 'ANSI Standard Algorithm Flowchart',
    standardMaxMarks: 15,
    referenceKey: {
      name: 'Anna Univ Regulation R21 · Binary Search Standard Flowchart',
      expectedKeywords: ['start', 'low', 'high', 'mid', 'key', 'found', 'return', 'end', 'stop'],
      requiredShapes: ['oval', 'diamond', 'rectangle'],
      requiredMinNodes: 5,
      requiredMinEdges: 4,
      decisionPoints: ['low <= high', 'arr[mid] == key', 'arr[mid] < key']
    }
  },
  avl_rotation: {
    id: 'avl_rotation',
    title: 'AVL Tree / Binary Search Tree Node Pattern',
    subject: 'Data Structures & Algorithms (CS301)',
    questionNo: 'Q2',
    questionPrompt: 'What is a balanced binary search tree? Explain AVL tree rotations with node-link diagrams.',
    diagramType: 'Self-Balancing Node Pattern / Tree',
    standardMaxMarks: 15,
    referenceKey: {
      name: 'Anna Univ Regulation R21 · AVL Rotation Standard Key',
      expectedKeywords: ['avl', 'balance', 'bf', 'rotation', 'root', 'left', 'right', 'node'],
      requiredMinNodes: 4,
      requiredMinEdges: 3,
      balanceFactorFormula: 'BF = height(left) - height(right) in {-1, 0, 1}'
    }
  },
  concept_node_map: {
    id: 'concept_node_map',
    title: 'Hierarchical Concept / Node Pattern Diagram',
    subject: 'Theory & Conceptual Modeling',
    questionNo: 'Q1',
    questionPrompt: 'Draw a structured node-pattern or concept-flow diagram illustrating key pillars, intermediate links, and outcomes.',
    diagramType: 'Node Pattern / Concept Flow Diagram',
    standardMaxMarks: 15,
    referenceKey: {
      name: 'Hierarchical Concept & Node-Link Standard Rubric',
      expectedKeywords: [],
      requiredMinNodes: 4,
      requiredMinEdges: 3
    }
  }
};

function tokenize(str) {
  return (str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1);
}

function generateMermaidFromGraph(nodes = [], edges = [], diagramCategory = 'Flowchart') {
  const isFlowchart = diagramCategory.toLowerCase().includes('flowchart');
  const header = isFlowchart ? 'flowchart TD' : 'graph TD';
  if (!nodes.length) return `${header}\n  N1["No diagram nodes extracted yet"]`;

  const lines = [header];
  const cleanLabel = (txt) => String(txt || 'Node').replace(/"/g, "'").replace(/\s+/g, ' ').trim();

  for (const n of nodes) {
    const lbl = cleanLabel(n.label || n.value || n.id);
    if (n.shape === 'diamond') {
      lines.push(`  ${n.id}{"${lbl}"}`);
    } else if (n.shape === 'oval') {
      lines.push(`  ${n.id}(["${lbl}"])`);
    } else if (n.shape === 'circle') {
      lines.push(`  ${n.id}(("${lbl}"))`);
    } else {
      lines.push(`  ${n.id}["${lbl}"]`);
    }
  }

  for (const e of edges) {
    const arrow = e.directed === false ? '---' : '-->';
    if (e.label) {
      lines.push(`  ${e.from} ${arrow}|"${cleanLabel(e.label)}"| ${e.to}`);
    } else {
      lines.push(`  ${e.from} ${arrow} ${e.to}`);
    }
  }

  return lines.join('\n');
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function scoreStatus(score, max) {
  const pct = max > 0 ? score / max : 0;
  if (pct >= 0.88) return 'Fully Correct';
  if (pct >= 0.72) return 'High Accuracy';
  if (pct >= 0.5) return 'Partial Credit';
  return 'Needs Review';
}

/**
 * Evaluate extracted diagram nodes, edges, shapes, and text dynamically
 */
function evaluateExtractedGraph({
  extractedDiagram,
  rawText = '',
  benchmark,
  customPrompt = '',
  diagramType = 'auto_general'
}) {
  const nodes = Array.isArray(extractedDiagram?.nodes) ? extractedDiagram.nodes : [];
  const edges = Array.isArray(extractedDiagram?.edges) ? extractedDiagram.edges : [];
  const diagramCategory = extractedDiagram?.diagramCategory || benchmark?.diagramType || 'Diagram';
  const maxMarks = benchmark?.standardMaxMarks || 15;

  const strengths = [];
  const issues = [];

  // 1. Structural & Topological Analysis
  const nodeCount = nodes.length;
  const edgeCount = edges.length;
  const minNodes = benchmark?.referenceKey?.requiredMinNodes || 3;
  const minEdges = benchmark?.referenceKey?.requiredMinEdges || 2;

  const connectedIds = new Set();
  const outDegree = new Map();
  const inDegree = new Map();
  for (const e of edges) {
    connectedIds.add(e.from);
    connectedIds.add(e.to);
    outDegree.set(e.from, (outDegree.get(e.from) || 0) + 1);
    inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1);
  }

  const connectedRatio = nodeCount > 0 ? connectedIds.size / nodeCount : 0;
  const orphanNodes = nodes.filter(n => !connectedIds.has(n.id));
  const levels = new Set(nodes.map(n => n.level ?? 0));
  const depthScore = clamp((levels.size / 3) * 100, 25, 100);
  const nodeDensityScore = clamp((nodeCount / Math.max(minNodes, 4)) * 100, 15, 100);
  const edgeDensityScore = nodeCount <= 1 ? 0 : clamp((edgeCount / Math.max(minEdges, nodeCount - 1)) * 100, 10, 100);

  let structuralSimilarity = Math.round(
    0.35 * nodeDensityScore + 0.35 * edgeDensityScore + 0.30 * depthScore
  );
  if (nodeCount === 0) structuralSimilarity = 0;

  if (nodeCount >= minNodes) {
    strengths.push(`Detected ${nodeCount} distinct structural nodes across ${levels.size} hierarchical level(s).`);
  } else {
    issues.push(`Only ${nodeCount} node(s) detected (expected at least ${minNodes} for a complete diagram).`);
  }

  // 2. Node Label & OCR Confidence Analysis
  const validLabeledNodes = nodes.filter(n => (n.label || '').trim().length >= 2);
  const avgNodeConf = validLabeledNodes.length
    ? validLabeledNodes.reduce((s, n) => s + (Number(n.confidence) || 82), 0) / validLabeledNodes.length
    : 0;

  const customKeywords = tokenize(customPrompt);
  const benchmarkKeywords = benchmark?.referenceKey?.expectedKeywords || [];
  const expectedKeywords = customKeywords.length > 0 ? customKeywords : benchmarkKeywords;

  const combinedCorpus = [
    ...nodes.map(n => `${n.label || ''} ${n.value || ''}`),
    rawText || ''
  ].join(' ').toLowerCase();

  let keywordMatchPct = 85;
  let matchedKeywords = [];
  let missedKeywords = [];

  if (expectedKeywords.length > 0) {
    const uniqueExpected = Array.from(new Set(expectedKeywords));
    matchedKeywords = uniqueExpected.filter(k => combinedCorpus.includes(k.toLowerCase()));
    missedKeywords = uniqueExpected.filter(k => !combinedCorpus.includes(k.toLowerCase()));
    keywordMatchPct = Math.round((matchedKeywords.length / uniqueExpected.length) * 100);
    if (matchedKeywords.length > 0) {
      strengths.push(`Matched ${matchedKeywords.length}/${uniqueExpected.length} expected terms: ${matchedKeywords.slice(0, 6).join(', ')}.`);
    }
    if (missedKeywords.length > 0) {
      issues.push(`Missing or unclear expected labels/terms: ${missedKeywords.slice(0, 5).join(', ')}.`);
    }
  }

  // Domain-specific check for Merge Sort numeric order verification
  if (diagramType === 'merge_sort' || combinedCorpus.includes('merge sort')) {
    const lastLevel = Math.max(...nodes.map(n => n.level ?? 0), 0);
    const bottomText = nodes
      .filter(n => (n.level ?? 0) === lastLevel)
      .map(n => n.label || '')
      .join(' ');
    const nums = (bottomText.match(/\d+/g) || []).map(Number);
    if (nums.length >= 3) {
      const isSorted = nums.every((v, i) => i === 0 || nums[i - 1] <= v);
      if (!isSorted) {
        issues.push(`Bottom merge node [${nums.join(', ')}] is not in ascending sorted order.`);
        keywordMatchPct = Math.max(40, keywordMatchPct - 18);
      } else {
        strengths.push(`Final merged node [${nums.join(', ')}] is correctly sorted.`);
      }
    }
  }

  const labelRatio = nodeCount > 0 ? (validLabeledNodes.length / nodeCount) * 100 : 0;
  let labelAccuracy = Math.round(
    expectedKeywords.length > 0
      ? 0.40 * labelRatio + 0.25 * avgNodeConf + 0.35 * keywordMatchPct
      : 0.55 * labelRatio + 0.45 * avgNodeConf
  );
  if (nodeCount === 0) labelAccuracy = 0;

  // 3. Flow & Connectivity Correctness
  const roots = nodes.filter(n => (inDegree.get(n.id) || 0) === 0);
  const terminals = nodes.filter(n => (outDegree.get(n.id) || 0) === 0);
  const isFlowchart = diagramCategory.toLowerCase().includes('flowchart');

  let branchingPenalty = 0;
  const diamonds = nodes.filter(n => n.shape === 'diamond');
  if (isFlowchart && diamonds.length > 0) {
    const singleBranchDiamonds = diamonds.filter(d => (outDegree.get(d.id) || 0) < 2);
    if (singleBranchDiamonds.length > 0) {
      branchingPenalty += 12;
      issues.push(`${singleBranchDiamonds.length} decision diamond(s) lack dual True/False outgoing branches.`);
    } else {
      strengths.push(`All ${diamonds.length} decision diamond(s) have proper multi-branch transitions.`);
    }
  }

  if (orphanNodes.length > 0 && nodeCount > 1) {
    issues.push(`${orphanNodes.length} node(s) appear disconnected from the main flow (${orphanNodes.slice(0, 3).map(n => n.label).join(', ')}).`);
  } else if (edgeCount > 0) {
    strengths.push(`All nodes are connected cleanly with ${edgeCount} directed flow/link edge(s).`);
  }

  let flowCorrectness = Math.round(
    clamp(connectedRatio * 75 + (roots.length >= 1 ? 12 : 0) + (terminals.length >= 1 ? 13 : 0) - branchingPenalty, 0, 100)
  );
  if (nodeCount === 0) flowCorrectness = 0;

  // 4. Pattern / Shape Compliance
  const shapeCounts = nodes.reduce((acc, n) => {
    const s = n.shape || 'rectangle';
    acc[s] = (acc[s] || 0) + 1;
    return acc;
  }, {});

  let patternCompliance = 78;
  if (isFlowchart) {
    const hasTerminal = (shapeCounts.oval || 0) > 0 || nodes.some(n => /start|stop|end|begin/i.test(n.label || ''));
    const hasDecision = (shapeCounts.diamond || 0) > 0 || nodes.some(n => /\?|==|<=|>=|<|>|if/i.test(n.label || ''));
    const hasProcess = (shapeCounts.rectangle || 0) > 0;
    patternCompliance = (hasTerminal ? 35 : 15) + (hasDecision ? 35 : 15) + (hasProcess ? 30 : 15);
    if (!hasTerminal) issues.push('Flowchart lacks explicit Start/Stop oval terminal nodes.');
    if (!hasDecision) issues.push('Flowchart lacks decision diamond / conditional branching nodes.');
  } else {
    // Node-pattern / Tree / Block diagram
    const avgFanout = nodes.length > 0 ? edgeCount / nodes.length : 0;
    patternCompliance = Math.round(clamp(55 + (levels.size >= 2 ? 25 : 10) + (avgFanout >= 0.6 ? 20 : 8), 30, 98));
  }

  const overallConfidence = Math.round((structuralSimilarity + labelAccuracy + flowCorrectness + patternCompliance) / 4);

  // Split 15 marks across 3 criteria (5 + 5 + 5) or 4 criteria when maxMarks === 15
  const c1Max = 4;
  const c2Max = 4;
  const c3Max = 4;
  const c4Max = maxMarks - (c1Max + c2Max + c3Max); // 3

  const c1Score = Number(((structuralSimilarity / 100) * c1Max).toFixed(1));
  const c2Score = Number(((labelAccuracy / 100) * c2Max).toFixed(1));
  const c3Score = Number(((flowCorrectness / 100) * c3Max).toFixed(1));
  const c4Score = Number(((patternCompliance / 100) * c4Max).toFixed(1));
  const awardedMarks = Number((c1Score + c2Score + c3Score + c4Score).toFixed(1));

  const criteriaScores = [
    {
      criterion: `Structural Completeness & Hierarchy (${nodeCount} nodes, ${levels.size} levels)`,
      max: c1Max,
      score: c1Score,
      status: scoreStatus(c1Score, c1Max),
      comment: nodeCount >= minNodes
        ? `Detected ${nodeCount} components organized cleanly across ${levels.size} hierarchical level(s).`
        : `Detected ${nodeCount} components; expected at least ${minNodes} distinct nodes.`
    },
    {
      criterion: 'Node Labels, Notation & Domain Keyword Precision',
      max: c2Max,
      score: c2Score,
      status: scoreStatus(c2Score, c2Max),
      comment: expectedKeywords.length > 0
        ? `Matched ${matchedKeywords.length}/${expectedKeywords.length} expected domain keywords/values.`
        : `${validLabeledNodes.length}/${nodeCount} nodes carry clear, legible labels (avg OCR confidence ${Math.round(avgNodeConf)}%).`
    },
    {
      criterion: `Directed Edges & Flow Continuity (${edgeCount} connectors)`,
      max: c3Max,
      score: c3Score,
      status: scoreStatus(c3Score, c3Max),
      comment: orphanNodes.length === 0 && edgeCount > 0
        ? `Continuous flow graph with ${edgeCount} directed connections and 0 orphan nodes.`
        : `${orphanNodes.length} disconnected node(s) detected; verify connector arrows.`
    },
    {
      criterion: `${diagramCategory} Symbol & Pattern Compliance`,
      max: c4Max,
      score: c4Score,
      status: scoreStatus(c4Score, c4Max),
      comment: isFlowchart
        ? `Detected ${shapeCounts.oval || 0} terminal, ${shapeCounts.diamond || 0} decision, ${shapeCounts.rectangle || 0} process blocks.`
        : `Node-pattern topology verified with ${roots.length} root/entry node(s) and ${terminals.length} leaf/exit node(s).`
    }
  ];

  const extractedLabels = nodes.slice(0, 12).map(n => ({
    text: n.label || n.id,
    confidence: Math.round(Number(n.confidence) || 85),
    category: `${(n.shape || 'node').toUpperCase()} · L${n.level ?? 0}`
  }));

  const mermaidCode = extractedDiagram?.mermaidCode || generateMermaidFromGraph(nodes, edges, diagramCategory);

  const diagnosticFeedback = [
    ...strengths,
    ...issues
  ].join(' ') || 'Diagram extracted and structurally analyzed.';

  return {
    structuralSimilarity,
    labelAccuracy,
    flowCorrectness,
    patternCompliance,
    overallConfidence,
    awardedMarks,
    maxMarks,
    criteriaScores,
    nodes,
    edges,
    extractedLabels,
    mermaidCode,
    strengths,
    issues,
    diagnosticFeedback
  };
}

/**
 * Perform Multimodal Evaluation on a Diagram / Flowchart / Node-Pattern Image
 */
export async function evaluateDiagram({
  imagePath,
  filename,
  diagramType = 'auto_general',
  studentReg = '21CS041',
  questionId = 'Q1',
  customPrompt = '',
  extractedDiagram = null,
  rawText = '',
  visionConfig = {}
}) {
  const startTime = Date.now();
  const benchmark = DIAGRAM_BENCHMARKS[diagramType] || DIAGRAM_BENCHMARKS.auto_general;

  let activeDiagram = extractedDiagram;

  // If no pre-extracted graph was passed from frontend/OCR, build a basic node list from image OCR
  if (!activeDiagram || !Array.isArray(activeDiagram.nodes) || activeDiagram.nodes.length === 0) {
    let fallbackNodes = [];
    let fallbackEdges = [];
    let ocrLines = [];

    if (imagePath && fs.existsSync(imagePath)) {
      try {
        const worker = await getWorker();
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
        const res = await worker.recognize(imagePath, {}, { tsv: true, text: true });
        await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
        const spatial = parseTsvSpatialData(res?.data?.tsv);
        ocrLines = spatial.lines.filter(l => l.text.length > 1).slice(0, 15);
        fallbackNodes = ocrLines.map((line, idx) => ({
          id: `n${idx + 1}`,
          label: line.text,
          shape: /start|stop|end/i.test(line.text) ? 'oval' : /\?|==|<=|if/i.test(line.text) ? 'diamond' : 'rectangle',
          role: idx === 0 ? 'start' : idx === ocrLines.length - 1 ? 'end' : 'process',
          level: idx,
          confidence: line.conf || 85,
          x: line.x0,
          y: line.y0,
          width: line.width,
          height: line.height
        }));
        fallbackEdges = fallbackNodes.slice(0, -1).map((n, idx) => ({
          id: `e${idx + 1}`,
          from: n.id,
          to: fallbackNodes[idx + 1].id,
          label: '',
          directed: true
        }));
      } catch (e) {
        console.warn('Backend diagram OCR fallback failed:', e.message);
      }
    }

    activeDiagram = {
      diagramCategory: benchmark.diagramType,
      nodes: fallbackNodes,
      edges: fallbackEdges,
      mermaidCode: generateMermaidFromGraph(fallbackNodes, fallbackEdges, benchmark.diagramType)
    };
  }

  // Try Vision AI evaluation if key is configured
  let visionEval = null;
  if (visionConfig.geminiApiKey || visionConfig.openaiApiKey || process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY) {
    try {
      visionEval = await evaluateDiagramWithVisionAI({
        imagePath,
        extractedDiagram: activeDiagram,
        rawText,
        benchmark,
        customPrompt,
        visionConfig
      });
    } catch (e) {
      console.warn('Vision AI evaluation failed, using local graph evaluator:', e.message);
    }
  }

  const localEval = evaluateExtractedGraph({
    extractedDiagram: activeDiagram,
    rawText,
    benchmark,
    customPrompt,
    diagramType
  });

  const finalMetrics = visionEval
    ? {
        ...localEval,
        ...visionEval,
        nodes: activeDiagram.nodes,
        edges: activeDiagram.edges,
        mermaidCode: activeDiagram.mermaidCode || localEval.mermaidCode,
        extractedLabels: localEval.extractedLabels
      }
    : localEval;

  const durationMs = Date.now() - startTime;

  return {
    success: true,
    diagramId: benchmark.id,
    title: activeDiagram.title || benchmark.title,
    diagramType: activeDiagram.diagramCategory || benchmark.diagramType,
    subject: benchmark.subject,
    studentReg,
    questionNo: questionId || benchmark.questionNo,
    questionPrompt: customPrompt || benchmark.questionPrompt,
    evaluationEngine: visionEval?.engine || 'Topological & Semantic Graph Evaluator',
    durationMs,
    evaluatedAt: new Date().toISOString(),
    metrics: finalMetrics,
    referenceKey: {
      ...benchmark.referenceKey,
      customPrompt: customPrompt || undefined
    }
  };
}

export function getDiagramBenchmarksList() {
  return Object.values(DIAGRAM_BENCHMARKS).map(b => ({
    id: b.id,
    title: b.title,
    subject: b.subject,
    questionNo: b.questionNo,
    diagramType: b.diagramType,
    maxMarks: b.standardMaxMarks,
    questionPrompt: b.questionPrompt,
    sampleInputArray: b.sampleInputArray
  }));
}
