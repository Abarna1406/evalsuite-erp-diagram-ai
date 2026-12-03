import { createWorker, PSM } from 'tesseract.js';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const { PDFParse } = require('pdf-parse');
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

  // Ensure single-line Q&A headers don't leave answerText empty
  for (const q of questions) {
    if (!q.answerText || !q.answerText.trim()) {
      const splitMatch = q.prompt.match(/^(.+?[.?])\s+(.+)$/);
      if (splitMatch) {
        q.prompt = splitMatch[1].trim();
        q.answerText = splitMatch[2].trim();
      } else {
        q.answerText = q.prompt;
      }
    }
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
      const parser = new PDFParse({ data: dataBuffer });
      const pdfData = await parser.getText();
      extractedText = pdfData?.text || '';
      pageCount = pdfData?.total || pdfData?.pages?.length || 1;
      confidence = 96;

      // If PDF is a raw scanned image booklet with minimal embedded text, render page 1 to PNG & run Tesseract
      if (extractedText.trim().length < 25) {
        const shots = await parser.getScreenshot({ partial: [1], scale: 1.5 });
        const pageBuf = shots?.pages?.[0]?.data;
        if (pageBuf) {
          const worker = await getWorker();
          await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
          const ocrRes = await worker.recognize(Buffer.from(pageBuf), {}, { tsv: true, text: true });
          extractedText = ocrRes?.data?.text || '';
          confidence = Math.round(ocrRes?.data?.confidence) || 84;
          spatialData = parseTsvSpatialData(ocrRes?.data?.tsv);
          engine = 'PDF Raster + Tesseract OCR';
        }
      }
      await parser.destroy();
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

/**
 * Validate PDF file integrity and page count (Modules 5 & 20)
 */
export async function inspectPdfMetadata(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error('Uploaded file not found.');
  }
  const stat = fs.statSync(filePath);
  if (stat.size === 0) {
    throw new Error('Uploaded file is empty (0 bytes).');
  }

  const ext = path.extname(filePath).toLowerCase();
  if (ext !== '.pdf') {
    return { isPdf: false, pageCount: 1, fileSize: stat.size };
  }

  const dataBuffer = fs.readFileSync(filePath);
  // Check PDF magic bytes (%PDF-)
  if (dataBuffer.slice(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Corrupted or invalid PDF header (%PDF- signature missing).');
  }

  try {
    const parser = new PDFParse({ data: dataBuffer });
    const info = await parser.getInfo();
    await parser.destroy();
    const pageCount = info?.total || info?.pages?.length || 1;
    if (pageCount < 1) {
      throw new Error('PDF contains zero readable pages.');
    }
    return { isPdf: true, pageCount, fileSize: stat.size, title: info?.info?.Title || '' };
  } catch (err) {
    throw new Error(`Corrupted or unreadable PDF: ${err.message}`);
  }
}

/**
 * Separate Visual / Diagram Extraction using Gemini Multimodal Vision (if key set)
 * or spatial OCR cluster classification fallback
 */
async function extractPageVisualDiagrams({
  imagePath,
  imagePreviewUrl,
  pageNumber,
  sparseWords = [],
  pageText = '',
  subjectName = ''
}) {
  const geminiKey = process.env.GEMINI_API_KEY || '';
  if (geminiKey && imagePath && fs.existsSync(imagePath)) {
    try {
      const base64Data = fs.readFileSync(imagePath).toString('base64');
      const mimeType = getMimeTypeFromPath(imagePath, 'image/png');
      const prompt = `You are a Computer Vision & Academic Diagram Extraction Engine analyzing page ${pageNumber} of a student's exam answer sheet (Subject: "${subjectName || 'General'}").
TASK: Extract ONLY visual drawings, diagrams, flowcharts, trees, graphs, circuits, or labelled illustrations (SEPARATE from plain paragraph text).
Classify each diagram into one of:
- "Flowchart"
- "Binary Search Tree"
- "Data Structures Diagram"
- "Graph"
- "Scientific Diagram"
- "Electrical Circuit"
- "Mathematical Diagram"
- "Labelled Illustration"
- "Block Diagram"
- "Subject Drawing"

For Binary Search Trees / Trees: detect nodes, extract labels inside each node, identify parent-child relationships AND Left/Right branches (e.g., "A -> B (Left)", "A -> C (Right)").
For Scientific / Solar Energy / Labelled Illustrations: detect physical objects (e.g., House, Sun, Solar Panels, Arrows), extract labels, and explain energy/process flow relationships.

Return STRICT JSON ONLY:
{
  "hasDiagram": true/false,
  "diagrams": [
    {
      "diagramType": "Binary Search Tree | Flowchart | Scientific Diagram | ...",
      "title": "Short title e.g. Solar Energy Rooftop Diagram or Binary Search Tree",
      "nodes": [{ "id": "A", "label": "A", "shape": "circle|diamond|oval|rectangle|object", "level": 0 }],
      "edges": [{ "from": "A", "to": "B", "label": "Left", "directed": true }],
      "relationships": ["A -> B (Left)", "A -> C (Right)"],
      "detectedObjects": ["House", "Sun", "Solar Panels", "Energy Flow Arrows"],
      "visualDescription": "Detailed structured description of the student's actual drawing.",
      "mermaidCode": "graph TD...",
      "coordinates": { "x": 0.1, "y": 0.3, "width": 0.8, "height": 0.4 },
      "confidence": 90
    }
  ]
}`;

      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: base64Data } }] }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
        })
      });
      if (res.ok) {
        const data = await res.json();
        const parsed = parseJsonFromModelText(data?.candidates?.[0]?.content?.parts?.[0]?.text);
        if (parsed?.hasDiagram && Array.isArray(parsed.diagrams) && parsed.diagrams.length > 0) {
          return parsed.diagrams.map((d, idx) => ({
            id: `diag-p${pageNumber}-${idx + 1}`,
            pageNumber,
            diagramType: d.diagramType || 'Subject Drawing',
            title: d.title || `Page ${pageNumber} Diagram`,
            nodes: Array.isArray(d.nodes) ? d.nodes : [],
            edges: Array.isArray(d.edges) ? d.edges : [],
            relationships: Array.isArray(d.relationships) ? d.relationships : [],
            detectedObjects: Array.isArray(d.detectedObjects) ? d.detectedObjects : [],
            visualDescription: d.visualDescription || '',
            mermaidCode: d.mermaidCode || generateMermaidFromGraph(d.nodes || [], d.edges || [], d.diagramType || 'Diagram'),
            coordinates: d.coordinates || { x: 0, y: 0, width: 1, height: 1 },
            imagePreviewUrl,
            confidence: Number(d.confidence) || 88
          }));
        }
      }
    } catch (err) {
      console.warn(`Gemini diagram extraction p${pageNumber} fallback:`, err.message);
    }
  }

  // Local Spatial OCR + Domain Heuristic Diagram Detector (when Gemini Vision is unavailable)
  const lowerCorpus = `${pageText} ${sparseWords.map(w => w.text).join(' ')}`.toLowerCase();
  const isolatedLabels = sparseWords
    .filter(w => w.text && w.text.length >= 2 && (w.conf ?? 75) >= 35)
    .slice(0, 14);

  const looksLikeDiagram =
    isolatedLabels.length >= 3 &&
    (/start|stop|decision|loop|binary|tree|bst|node|root|left|right|solar|circuit|resistor|voltage|diagram|figure|fig|flow|arrow|array|merge|sort|graph|vertex|edge/.test(lowerCorpus) ||
      isolatedLabels.some(w => /[\[\]{}]|->|<=|>=|==/.test(w.text)));

  if (!looksLikeDiagram) {
    return [];
  }

  let diagramType = 'Block Diagram';
  if (/start|stop|decision|if|else|loop|low\s*<=/i.test(lowerCorpus)) diagramType = 'Flowchart';
  else if (/bst|binary search tree|root|left|right|subtree|avl|leaf/i.test(lowerCorpus)) diagramType = 'Binary Search Tree';
  else if (/merge|sort|stack|queue|linked|heap|array/i.test(lowerCorpus)) diagramType = 'Data Structures Diagram';
  else if (/graph|vertex|vertices|adjacency|bfs|dfs/i.test(lowerCorpus)) diagramType = 'Graph';
  else if (/solar|sun|house|panel|photosynthesis|cell|ecosystem|energy/i.test(lowerCorpus)) diagramType = 'Scientific Diagram';
  else if (/resistor|capacitor|ohm|volt|circuit|battery|current/i.test(lowerCorpus)) diagramType = 'Electrical Circuit';
  else if (/triangle|angle|axis|coordinate|parabola|integral/i.test(lowerCorpus)) diagramType = 'Mathematical Diagram';

  // Deduplicate spatial words into clean nodes
  const uniqueLabels = [];
  const seen = new Set();
  for (const w of isolatedLabels) {
    const clean = w.text.replace(/[^a-zA-Z0-9\[\](),.=<>+-]/g, '').trim();
    if (clean.length >= 1 && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      uniqueLabels.push({ ...w, clean });
    }
  }

  const nodes = uniqueLabels.slice(0, 10).map((w, idx) => ({
    id: `N${idx + 1}`,
    label: w.clean,
    shape: diagramType === 'Flowchart'
      ? (/start|stop|end/i.test(w.clean) ? 'oval' : /\?|<=|>=|==/.test(w.clean) ? 'diamond' : 'rectangle')
      : (diagramType === 'Binary Search Tree' || diagramType === 'Graph' ? 'circle' : 'rectangle'),
    level: Math.floor(idx / 2)
  }));

  const edges = [];
  const relationships = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const branch = diagramType === 'Binary Search Tree' ? (i % 2 === 0 ? 'Left' : 'Right') : '';
    edges.push({ from: nodes[i].id, to: nodes[i + 1].id, label: branch, directed: true });
    relationships.push(`${nodes[i].label} -> ${nodes[i + 1].label}${branch ? ` (${branch})` : ''}`);
  }

  const avgConf = Math.round(uniqueLabels.reduce((s, w) => s + (w.conf || 75), 0) / Math.max(1, uniqueLabels.length));

  return [{
    id: `diag-p${pageNumber}-1`,
    pageNumber,
    diagramType,
    title: `${diagramType} (Page ${pageNumber})`,
    nodes,
    edges,
    relationships,
    detectedObjects: nodes.map(n => n.label),
    visualDescription: `Detected ${diagramType} on Page ${pageNumber} containing ${nodes.length} labelled components: ${nodes.map(n => n.label).join(', ')}.`,
    mermaidCode: generateMermaidFromGraph(nodes, edges, diagramType),
    coordinates: { x: 0.08, y: 0.2, width: 0.84, height: 0.6 },
    imagePreviewUrl,
    confidence: avgConf
  }];
}

/**
 * Full Multi-Page Answer Booklet Extraction Pipeline (Modules 5, 6, 7, 8)
 * Processes PDF (2-42 pages) or Image, separates Text Extraction & Diagram Extraction,
 * flags uncertain handwriting (conf < 60) instead of guessing, and preserves original page previews.
 */
export async function processMultiPageAnswerSheet({
  filePath,
  originalFilename,
  uploadsDir,
  subjectName = '',
  maxPagesToOcr = 42
}) {
  const startTime = Date.now();
  const ext = path.extname(filePath).toLowerCase();
  const baseSlug = path.basename(filePath, ext).replace(/[^a-zA-Z0-9_-]/g, '_');

  const pagesResult = [];
  const allDiagrams = [];
  const worker = await getWorker();
  const geminiKey = process.env.GEMINI_API_KEY || '';

  if (ext === '.pdf') {
    const buffer = fs.readFileSync(filePath);
    const parser = new PDFParse({ data: buffer });
    const textData = await parser.getText();
    const totalPages = Math.min(maxPagesToOcr, textData?.total || textData?.pages?.length || 1);

    for (let p = 1; p <= totalPages; p++) {
      const embeddedPage = textData?.pages?.find(x => x.num === p);
      let pageText = (embeddedPage?.text || '').trim();
      let pageConf = 95;
      let uncertainSpans = [];
      let sparseWords = [];
      let engine = 'PDF Text Layer';

      // Always render original page PNG for side-by-side PDF/diagram verification & visual OCR
      let pageImgFilename = `${baseSlug}-p${p}.png`;
      let pageImgPath = path.join(uploadsDir, pageImgFilename);
      let pagePreviewUrl = `/uploads/${pageImgFilename}`;

      try {
        const shot = await parser.getScreenshot({ partial: [p], scale: 1.35 });
        const imgData = shot?.pages?.[0]?.data;
        if (imgData) {
          fs.writeFileSync(pageImgPath, Buffer.from(imgData));
        } else {
          pageImgPath = '';
          pagePreviewUrl = '';
        }
      } catch (shotErr) {
        console.warn(`PDF page ${p} screenshot failed:`, shotErr.message);
        pageImgPath = '';
        pagePreviewUrl = '';
      }

      // If page is handwritten/scanned (minimal embedded text), run Vision AI or Tesseract OCR
      if (pageText.length < 30 && pageImgPath && fs.existsSync(pageImgPath)) {
        if (geminiKey) {
          try {
            const vRes = await extractWithVisionAI(pageImgPath, 'auto', { provider: 'gemini', geminiApiKey: geminiKey });
            if (vRes?.rawText) {
              pageText = vRes.rawText;
              pageConf = Number(vRes.confidence) || 92;
              engine = vRes.engine || 'Gemini Vision OCR';
            }
          } catch {}
        }

        if (pageText.length < 20) {
          await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
          const ocrRes = await worker.recognize(pageImgPath, {}, { tsv: true, text: true });
          pageText = (ocrRes?.data?.text || '').trim();
          pageConf = Math.round(ocrRes?.data?.confidence) || 78;
          const spatial = parseTsvSpatialData(ocrRes?.data?.tsv);
          uncertainSpans = spatial.words
            .filter(w => w.conf < 60 && w.text.length >= 2)
            .slice(0, 20)
            .map(w => ({ text: w.text, conf: w.conf, pageNumber: p, bbox: { x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1 } }));

          await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
          const sparseRes = await worker.recognize(pageImgPath, {}, { tsv: true, text: true });
          sparseWords = parseTsvSpatialData(sparseRes?.data?.tsv).words;
          await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
          engine = 'Tesseract Handwritten OCR';
        }
      } else if (pageImgPath && fs.existsSync(pageImgPath)) {
        // Still run sparse OCR probe on page image for diagram labels
        try {
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
          const sparseRes = await worker.recognize(pageImgPath, {}, { tsv: true, text: true });
          sparseWords = parseTsvSpatialData(sparseRes?.data?.tsv).words;
          await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
        } catch {}
      }

      const pageDiagrams = await extractPageVisualDiagrams({
        imagePath: pageImgPath,
        imagePreviewUrl: pagePreviewUrl,
        pageNumber: p,
        sparseWords,
        pageText,
        subjectName
      });

      allDiagrams.push(...pageDiagrams);
      pagesResult.push({
        pageNumber: p,
        previewUrl: pagePreviewUrl,
        rawText: pageText,
        editedText: pageText,
        confidence: pageConf,
        uncertainSpans,
        engine
      });
    }

    await parser.destroy();
  } else {
    // Single uploaded image page
    const previewUrl = `/uploads/${path.basename(filePath)}`;
    let pageText = '';
    let pageConf = 85;
    let uncertainSpans = [];
    let sparseWords = [];
    let engine = 'Tesseract Handwritten OCR';

    if (geminiKey) {
      try {
        const vRes = await extractWithVisionAI(filePath, 'auto', { provider: 'gemini', geminiApiKey: geminiKey });
        if (vRes?.rawText) {
          pageText = vRes.rawText;
          pageConf = Number(vRes.confidence) || 93;
          engine = vRes.engine || 'Gemini Vision OCR';
        }
      } catch {}
    }

    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    const ocrRes = await worker.recognize(filePath, {}, { tsv: true, text: true });
    if (!pageText) {
      pageText = (ocrRes?.data?.text || '').trim();
      pageConf = Math.round(ocrRes?.data?.confidence) || 82;
    }
    const spatial = parseTsvSpatialData(ocrRes?.data?.tsv);
    uncertainSpans = spatial.words
      .filter(w => w.conf < 60 && w.text.length >= 2)
      .slice(0, 20)
      .map(w => ({ text: w.text, conf: w.conf, pageNumber: 1, bbox: { x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1 } }));

    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const sparseRes = await worker.recognize(filePath, {}, { tsv: true, text: true });
    sparseWords = parseTsvSpatialData(sparseRes?.data?.tsv).words;
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });

    const pageDiagrams = await extractPageVisualDiagrams({
      imagePath: filePath,
      imagePreviewUrl: previewUrl,
      pageNumber: 1,
      sparseWords,
      pageText,
      subjectName
    });

    allDiagrams.push(...pageDiagrams);
    pagesResult.push({
      pageNumber: 1,
      previewUrl,
      rawText: pageText,
      editedText: pageText,
      confidence: pageConf,
      uncertainSpans,
      engine
    });
  }

  const combinedText = pagesResult.map(p => `[Page ${p.pageNumber}]\n${p.rawText}`).join('\n\n');
  const questions = parseQuestionsFromText(pagesResult.map(p => p.rawText).join('\n\n'));
  const avgConfidence = pagesResult.length
    ? Math.round(pagesResult.reduce((s, p) => s + p.confidence, 0) / pagesResult.length)
    : 0;

  return {
    success: true,
    filename: originalFilename,
    pageCount: pagesResult.length,
    avgConfidence,
    durationMs: Date.now() - startTime,
    combinedText,
    pages: pagesResult,
    questions,
    diagrams: allDiagrams
  };
}

