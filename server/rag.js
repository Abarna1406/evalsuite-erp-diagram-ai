import { createRequire } from 'module';
import crypto from 'crypto';
import fs from 'fs';
import db from './db.js';

const require = createRequire(import.meta.url);
const { PDFParse } = require('pdf-parse');

const STOPWORDS = new Set([
  'the', 'is', 'in', 'at', 'of', 'on', 'and', 'a', 'an', 'to', 'for', 'with',
  'by', 'as', 'from', 'that', 'this', 'it', 'are', 'was', 'were', 'be', 'or',
  'which', 'into', 'can', 'will', 'also', 'used', 'using', 'such', 'than', 'then'
]);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 1 && !STOPWORDS.has(w));
}

/**
 * Deterministic local sparse embedding (unigrams + bigrams) so vector search
 * always functions even when GEMINI_API_KEY is not configured.
 */
function buildLocalSparseVector(text) {
  const tokens = tokenize(text);
  const tf = new Map();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    tf.set(t, (tf.get(t) || 0) + 1);
    if (i < tokens.length - 1) {
      const bg = `${t}_${tokens[i + 1]}`;
      tf.set(bg, (tf.get(bg) || 0) + 0.7);
    }
  }
  let normSq = 0;
  for (const v of tf.values()) normSq += v * v;
  const norm = Math.sqrt(normSq) || 1;
  const obj = {};
  for (const [k, v] of tf.entries()) {
    obj[k] = Number((v / norm).toFixed(5));
  }
  return { vector: obj, norm: 1.0, model: 'local-tfidf-sparse-v1' };
}

function sparseCosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB) return 0;
  let dot = 0;
  for (const [k, v] of Object.entries(vecA)) {
    if (vecB[k]) dot += v * vecB[k];
  }
  return Math.max(0, Math.min(1, dot));
}

function denseCosineSimilarity(arrA, arrB) {
  if (!Array.isArray(arrA) || !Array.isArray(arrB) || arrA.length !== arrB.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < arrA.length; i++) {
    dot += arrA[i] * arrB[i];
    normA += arrA[i] * arrA[i];
    normB += arrB[i] * arrB[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? Math.max(0, Math.min(1, dot / denom)) : 0;
}

/**
 * Call Gemini Embedding API if GEMINI_API_KEY is configured in environment
 */
async function embedWithGemini(texts, apiKey) {
  if (!apiKey || !texts.length) return null;
  try {
    const model = 'gemini-embedding-001';
    const requests = texts.map(t => ({
      model: `models/${model}`,
      content: { parts: [{ text: t.slice(0, 8000) }] }
    }));
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests })
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data?.embeddings)) return null;
    return data.embeddings.map(e => ({
      vector: e.values,
      model: `gemini-${model}`
    }));
  } catch (err) {
    console.warn('Gemini embedding fallback to local sparse:', err.message);
    return null;
  }
}

/**
 * Semantic chunking by paragraph & sentence boundaries with overlap, keeping exact page number
 */
export function chunkPages(pages, maxChars = 680, overlapChars = 120) {
  const chunks = [];
  let globalIdx = 0;

  for (const page of pages) {
    const pageNum = page.num || page.pageNumber || 1;
    const cleanText = String(page.text || '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
    if (cleanText.length < 15) continue;

    const paragraphs = cleanText.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
    let buffer = '';

    for (const para of paragraphs) {
      if ((buffer + '\n' + para).length <= maxChars) {
        buffer = buffer ? `${buffer}\n${para}` : para;
      } else {
        if (buffer) {
          chunks.push({ pageNumber: pageNum, chunkIndex: globalIdx++, content: buffer.trim() });
        }
        if (para.length <= maxChars) {
          buffer = para;
        } else {
          // Split long paragraph on sentence boundaries
          const sentences = para.split(/(?<=[.!?])\s+/);
          let sentBuf = '';
          for (const s of sentences) {
            if ((sentBuf + ' ' + s).length <= maxChars) {
              sentBuf = sentBuf ? `${sentBuf} ${s}` : s;
            } else {
              if (sentBuf) {
                chunks.push({ pageNumber: pageNum, chunkIndex: globalIdx++, content: sentBuf.trim() });
                const tail = sentBuf.slice(-overlapChars);
                sentBuf = `${tail} ${s}`.trim();
              } else {
                chunks.push({ pageNumber: pageNum, chunkIndex: globalIdx++, content: s.slice(0, maxChars) });
                sentBuf = '';
              }
            }
          }
          buffer = sentBuf;
        }
      }
    }
    if (buffer && buffer.trim().length >= 15) {
      chunks.push({ pageNumber: pageNum, chunkIndex: globalIdx++, content: buffer.trim() });
    }
  }
  return chunks;
}

/**
 * Ingest a College Reference PDF Book: extract pages, chunk semantically, compute embeddings, store strictly isolated
 */
export async function ingestReferenceBook({
  collegeId,
  deptId,
  yearId,
  subjectId,
  filePath,
  originalName,
  filename,
  fileSize
}) {
  if (!collegeId || !deptId || !yearId || !subjectId) {
    throw new Error('collegeId, deptId, yearId, and subjectId are strictly required for book isolation.');
  }
  if (!fs.existsSync(filePath)) {
    throw new Error('Uploaded reference PDF not found on disk.');
  }

  const buffer = fs.readFileSync(filePath);
  let pages = [];
  let pageCount = 1;

  try {
    const parser = new PDFParse({ data: buffer });
    const textResult = await parser.getText();
    await parser.destroy();
    pageCount = textResult?.total || textResult?.pages?.length || 1;
    pages = (textResult?.pages || []).map(p => ({ num: p.num, text: p.text || '' }));
  } catch (err) {
    throw new Error(`Failed to parse reference PDF (${originalName}): ${err.message}`);
  }

  const chunks = chunkPages(pages);
  if (chunks.length === 0) {
    throw new Error('No extractable text found in the uploaded PDF reference book. Please upload a text-searchable PDF.');
  }

  // Delete any prior reference book for this exact (college, dept, year, subject) to support clean replacement
  const existingBooks = db.prepare(`
    SELECT id, file_path FROM reference_books
    WHERE college_id = ? AND dept_id = ? AND year_id = ? AND subject_id = ?
  `).all(collegeId, deptId, yearId, subjectId);

  for (const oldBook of existingBooks) {
    db.prepare('DELETE FROM reference_books WHERE id = ?').run(oldBook.id);
    if (oldBook.file_path && oldBook.file_path !== filePath && fs.existsSync(oldBook.file_path)) {
      try { fs.unlinkSync(oldBook.file_path); } catch {}
    }
  }

  const bookId = `book-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  // Try Gemini embeddings in batches of 25 if GEMINI_API_KEY is available
  const geminiKey = process.env.GEMINI_API_KEY || '';
  let geminiVectors = null;
  let embeddingModel = 'local-tfidf-sparse-v1';

  if (geminiKey) {
    const allVecs = [];
    for (let i = 0; i < chunks.length; i += 25) {
      const batch = chunks.slice(i, i + 25).map(c => c.content);
      const res = await embedWithGemini(batch, geminiKey);
      if (!res) {
        allVecs.length = 0;
        break;
      }
      allVecs.push(...res);
    }
    if (allVecs.length === chunks.length) {
      geminiVectors = allVecs;
      embeddingModel = allVecs[0].model;
    }
  }

  db.prepare(`
    INSERT INTO reference_books (
      id, college_id, dept_id, year_id, subject_id, filename, original_name,
      file_path, file_size, page_count, chunk_count, embedding_model, status, uploaded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Indexed', ?)
  `).run(bookId, collegeId, deptId, yearId, subjectId, filename, originalName, filePath, fileSize || buffer.length, pageCount, chunks.length, embeddingModel, now);

  const insertChunk = db.prepare(`
    INSERT INTO book_chunks (id, book_id, college_id, dept_id, year_id, subject_id, page_number, chunk_index, content, token_count)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertVec = db.prepare(`
    INSERT INTO vector_embeddings (id, chunk_id, college_id, dept_id, year_id, subject_id, model, vector_json, norm)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    chunks.forEach((c, idx) => {
      const chunkId = `${bookId}-chk-${idx + 1}`;
      const tokens = tokenize(c.content);
      insertChunk.run(chunkId, bookId, collegeId, deptId, yearId, subjectId, c.pageNumber, c.chunkIndex, c.content, tokens.length);

      if (geminiVectors) {
        insertVec.run(`${chunkId}-vec`, chunkId, collegeId, deptId, yearId, subjectId, geminiVectors[idx].model, JSON.stringify(geminiVectors[idx].vector), 1.0);
      } else {
        const local = buildLocalSparseVector(c.content);
        insertVec.run(`${chunkId}-vec`, chunkId, collegeId, deptId, yearId, subjectId, local.model, JSON.stringify(local.vector), local.norm);
      }
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return {
    bookId,
    originalName,
    pageCount,
    chunkCount: chunks.length,
    embeddingModel,
    uploadedAt: now
  };
}

/**
 * STRICT ISOLATED RETRIEVAL:
 * Filters exclusively by (collegeId, deptId, yearId, subjectId).
 * Never retrieves chunks from another college, department, year, or subject.
 */
export async function retrieveRelevantChunks({ collegeId, deptId, yearId, subjectId, query, topK = 4 }) {
  const rows = db.prepare(`
    SELECT
      bc.id as chunkId,
      bc.book_id as bookId,
      bc.page_number as pageNumber,
      bc.chunk_index as chunkIndex,
      bc.content as content,
      ve.model as model,
      ve.vector_json as vectorJson,
      rb.original_name as bookName
    FROM book_chunks bc
    JOIN vector_embeddings ve ON ve.chunk_id = bc.id
    JOIN reference_books rb ON rb.id = bc.book_id
    WHERE bc.college_id = ? AND bc.dept_id = ? AND bc.year_id = ? AND bc.subject_id = ?
  `).all(collegeId, deptId, yearId, subjectId);

  if (rows.length === 0) {
    return { chunks: [], hasBook: false, topScore: 0 };
  }

  const queryTokens = new Set(tokenize(query));
  const localQueryVec = buildLocalSparseVector(query).vector;

  let denseQueryVec = null;
  const geminiKey = process.env.GEMINI_API_KEY || '';
  const usesDense = rows[0].model?.startsWith('gemini-');
  if (usesDense && geminiKey) {
    const qEmb = await embedWithGemini([query], geminiKey);
    if (qEmb?.[0]?.vector) denseQueryVec = qEmb[0].vector;
  }

  const scored = rows.map(row => {
    const storedVec = JSON.parse(row.vectorJson);
    let vecScore = 0;
    if (usesDense && denseQueryVec && Array.isArray(storedVec)) {
      vecScore = denseCosineSimilarity(denseQueryVec, storedVec);
    } else if (!Array.isArray(storedVec)) {
      vecScore = sparseCosineSimilarity(localQueryVec, storedVec);
    } else {
      // Query fallback using sparse lexical match
      vecScore = sparseCosineSimilarity(localQueryVec, buildLocalSparseVector(row.content).vector);
    }

    const chunkTokens = tokenize(row.content);
    const overlapCount = chunkTokens.filter(t => queryTokens.has(t)).length;
    const lexicalRatio = queryTokens.size > 0 ? Math.min(1, overlapCount / Math.min(queryTokens.size, 8)) : 0;
    const combinedScore = Number((0.65 * vecScore + 0.35 * lexicalRatio).toFixed(4));

    return {
      chunkId: row.chunkId,
      bookId: row.bookId,
      bookName: row.bookName,
      pageNumber: row.pageNumber,
      chunkIndex: row.chunkIndex,
      content: row.content,
      score: combinedScore
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, topK);

  return {
    chunks: top,
    hasBook: true,
    topScore: top[0]?.score || 0
  };
}

function parseJsonFromGemini(text) {
  if (!text) return null;
  const cleaned = text.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
      try { return JSON.parse(m[0]); } catch { return null; }
    }
    return null;
  }
}

async function callGeminiJson(prompt, apiKey) {
  if (!apiKey) return null;
  const model = 'gemini-2.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  return parseJsonFromGemini(data?.candidates?.[0]?.content?.parts?.[0]?.text);
}

/**
 * Scale 6-criterion allocations to match question maxMarks cleanly
 */
function buildCriteriaTemplate(maxMarks = 10, hasDiagram = false) {
  // Proportions summing to 10: Content 3, Concept 2, Explanation 2, Example 1, Diagram 1, Completeness 1
  const scale = maxMarks / 10;
  const raw = [
    { key: 'contentAccuracy', label: 'Content Accuracy', max: Number((3 * scale).toFixed(1)) },
    { key: 'conceptualUnderstanding', label: 'Conceptual Understanding', max: Number((2 * scale).toFixed(1)) },
    { key: 'explanationReasoning', label: 'Explanation and Reasoning', max: Number((2 * scale).toFixed(1)) },
    { key: 'relevantExamples', label: 'Relevant Examples', max: Number((1 * scale).toFixed(1)) },
    { key: 'diagramAccuracy', label: 'Diagram / Flowchart Accuracy', max: Number(((hasDiagram ? 1.5 : 1) * scale).toFixed(1)) },
    { key: 'completeness', label: 'Completeness of Answer', max: Number(((hasDiagram ? 0.5 : 1) * scale).toFixed(1)) }
  ];
  // Adjust rounding difference on Content Accuracy
  const sum = raw.reduce((s, c) => s + c.max, 0);
  raw[0].max = Number((raw[0].max + (maxMarks - sum)).toFixed(1));
  return raw;
}

/**
 * Evaluate a single question using Priority 1 (College RAG) -> Priority 2 (Gemini Conceptual)
 * + Anti-Hallucination & Safety Checks
 */
export async function evaluateQuestionWithRAG({
  collegeId,
  deptId,
  yearId,
  subjectId,
  subjectName,
  question,
  diagrams = [],
  ocrConfidence = 90
}) {
  const qNum = question.qNumber || 'Q1';
  const qPrompt = question.prompt || `Question ${qNum}`;
  const studentAnswer = String(question.answerText || '').trim();
  const maxMarks = Number(question.maxMarks) || 10;
  const hasDiagram = diagrams.length > 0;
  const criteriaTemplate = buildCriteriaTemplate(maxMarks, hasDiagram);
  const geminiKey = process.env.GEMINI_API_KEY || '';

  // Step 1: Retrieve isolated college reference passages
  const queryText = `${qPrompt}\n${studentAnswer}\n${diagrams.map(d => `${d.diagramType} ${d.visualDescription} ${(d.nodes || []).map(n => n.label).join(' ')}`).join(' ')}`;
  const retrieval = await retrieveRelevantChunks({
    collegeId,
    deptId,
    yearId,
    subjectId,
    query: queryText,
    topK: 4
  });

  const validChunkMap = new Map(retrieval.chunks.map(c => [c.chunkId, c]));
  const avgDiagramConf = hasDiagram
    ? diagrams.reduce((s, d) => s + (Number(d.confidence) || 85), 0) / diagrams.length
    : 100;

  const safetyFlags = [];
  if (ocrConfidence < 60) {
    safetyFlags.push(`Low OCR confidence (${ocrConfidence}%) — verify handwritten transcription.`);
  }
  if (hasDiagram && avgDiagramConf < 60) {
    safetyFlags.push(`Low diagram extraction confidence (${Math.round(avgDiagramConf)}%) — manual review recommended.`);
  }

  const diagramSummaryText = hasDiagram
    ? diagrams.map(d => `Diagram (${d.diagramType} on page ${d.pageNumber}): Nodes=[${(d.nodes || []).map(n => n.label || n).join(', ')}], Relationships=[${(d.relationships || []).join('; ')}], Description=${d.visualDescription || ''}`).join('\n')
    : 'No diagrams attached to this question.';

  let result = null;

  // PRIORITY 1: College-Specific RAG Evaluation
  const ragThreshold = 0.16;
  if (retrieval.hasBook && retrieval.topScore >= ragThreshold) {
    if (geminiKey) {
      const passagesText = retrieval.chunks
        .map(c => `[chunkId="${c.chunkId}" | book="${c.bookName}" | page=${c.pageNumber} | score=${c.score}]\n${c.content}`)
        .join('\n\n');

      const ragPrompt = `You are a strict university examination evaluator grading strictly from the uploaded College Reference Book passages.
ANTI-HALLUCINATION RULES:
- Cite ONLY chunkIds and page numbers from the PROVIDED PASSAGES below. Never invent page numbers or book text.
- If the provided passages do NOT contain enough information to verify the student's answer, set "sufficientInBook": false.
- Do not double-count the same concept across multiple criteria.

Subject: ${subjectName}
Question (${qNum}, Max ${maxMarks}): ${qPrompt}
Student Written Answer (OCR confidence ${ocrConfidence}%): ${studentAnswer || '(Empty)'}
Student Extracted Diagrams: ${diagramSummaryText}

PROVIDED COLLEGE REFERENCE PASSAGES:
${passagesText}

Criteria Max Marks:
${criteriaTemplate.map(c => `- ${c.label}: max ${c.max}`).join('\n')}

Return STRICT JSON ONLY:
{
  "sufficientInBook": true/false,
  "criteria": [
    { "label": "Content Accuracy", "max": 3, "awarded": 2.5, "reason": "..." }
  ],
  "citations": [
    { "chunkId": "exact chunkId from above", "pageNumber": 1, "quote": "short exact excerpt" }
  ],
  "explanation": "Clear justification referencing exact retrieved evidence.",
  "referenceAnswerSummary": "Concise reference answer derived strictly from the passages."
}`;

      try {
        const aiRag = await callGeminiJson(ragPrompt, geminiKey);
        if (aiRag && aiRag.sufficientInBook === true && Array.isArray(aiRag.criteria)) {
          // Validate citations strictly against actually retrieved chunks (Anti-Hallucination)
          const verifiedCitations = (aiRag.citations || [])
            .filter(cit => validChunkMap.has(cit.chunkId))
            .map(cit => {
              const realChunk = validChunkMap.get(cit.chunkId);
              return {
                chunkId: realChunk.chunkId,
                bookName: realChunk.bookName,
                pageNumber: realChunk.pageNumber,
                quote: cit.quote || realChunk.content.slice(0, 180)
              };
            });

          if (verifiedCitations.length === 0 && retrieval.chunks[0]) {
            verifiedCitations.push({
              chunkId: retrieval.chunks[0].chunkId,
              bookName: retrieval.chunks[0].bookName,
              pageNumber: retrieval.chunks[0].pageNumber,
              quote: retrieval.chunks[0].content.slice(0, 180)
            });
          }

          const criteria = criteriaTemplate.map((tpl, idx) => {
            const match = aiRag.criteria.find(c => c.label?.toLowerCase() === tpl.label.toLowerCase()) || aiRag.criteria[idx];
            const awarded = Math.max(0, Math.min(tpl.max, Number(match?.awarded ?? 0)));
            return {
              criterion: tpl.label,
              max: tpl.max,
              aiMarks: Number(awarded.toFixed(1)),
              facultyMarks: Number(awarded.toFixed(1)),
              reason: match?.reason || 'Evaluated against college reference passage.'
            };
          });

          const totalAwarded = Number(Math.min(maxMarks, criteria.reduce((s, c) => s + c.aiMarks, 0)).toFixed(1));
          result = {
            qNumber: qNum,
            prompt: qPrompt,
            maxMarks,
            studentAnswer,
            diagrams,
            evaluationMethod: 'COLLEGE_RAG',
            evidenceStatus: safetyFlags.length ? 'FACULTY_REVIEW_RECOMMENDED' : 'RAG_EVIDENCE_VERIFIED',
            requiresFacultyReview: safetyFlags.length > 0,
            safetyFlags,
            retrievedPassages: retrieval.chunks,
            citations: verifiedCitations,
            referenceAnswerSummary: aiRag.referenceAnswerSummary || retrieval.chunks[0].content.slice(0, 260),
            explanation: aiRag.explanation || 'Evaluated using college-specific RAG reference passages.',
            criteria,
            aiMarks: totalAwarded,
            facultyMarks: totalAwarded
          };
        }
      } catch (err) {
        safetyFlags.push(`Gemini RAG call fallback triggered: ${err.message}`);
      }
    }

    // Deterministic College-RAG evidence scoring if Gemini API key is not set
    if (!result && !geminiKey) {
      const answerTokens = new Set(tokenize(`${studentAnswer} ${diagramSummaryText}`));
      const refCorpus = retrieval.chunks.map(c => c.content).join(' ');
      const refTokens = Array.from(new Set(tokenize(refCorpus)));
      const matched = refTokens.filter(t => answerTokens.has(t));
      const coverage = refTokens.length ? Math.min(1, matched.length / Math.min(refTokens.length, 18)) : 0;
      const topChunk = retrieval.chunks[0];

      if (coverage >= 0.2 && studentAnswer.length >= 15) {
        const criteria = criteriaTemplate.map(tpl => {
          let ratio = coverage;
          if (tpl.key === 'diagramAccuracy') {
            ratio = hasDiagram ? Math.min(1, (avgDiagramConf / 100) * 0.9) : 0;
          } else if (tpl.key === 'relevantExamples') {
            ratio = /example|e\.g\.|for instance|such as|\[\d+/i.test(studentAnswer) ? Math.max(0.7, coverage) : coverage * 0.6;
          }
          const awarded = Number((tpl.max * Math.min(0.95, Math.max(0.25, ratio))).toFixed(1));
          return {
            criterion: tpl.label,
            max: tpl.max,
            aiMarks: awarded,
            facultyMarks: awarded,
            reason: tpl.key === 'diagramAccuracy' && !hasDiagram
              ? 'No supporting diagram attached for this question.'
              : `Matched ${matched.length} domain concepts from ${topChunk.bookName} (Page ${topChunk.pageNumber}).`
          };
        });
        const totalAwarded = Number(Math.min(maxMarks, criteria.reduce((s, c) => s + c.aiMarks, 0)).toFixed(1));
        result = {
          qNumber: qNum,
          prompt: qPrompt,
          maxMarks,
          studentAnswer,
          diagrams,
          evaluationMethod: 'COLLEGE_RAG',
          evidenceStatus: safetyFlags.length ? 'FACULTY_REVIEW_RECOMMENDED' : 'RAG_EVIDENCE_VERIFIED',
          requiresFacultyReview: safetyFlags.length > 0,
          safetyFlags,
          retrievedPassages: retrieval.chunks,
          citations: retrieval.chunks.slice(0, 2).map(c => ({
            chunkId: c.chunkId,
            bookName: c.bookName,
            pageNumber: c.pageNumber,
            quote: c.content.slice(0, 200)
          })),
          referenceAnswerSummary: topChunk.content.slice(0, 280),
          explanation: `Primary College-Specific RAG evaluation matched ${matched.length} reference concepts in "${topChunk.bookName}" (Page ${topChunk.pageNumber}, Chunk ${topChunk.chunkId}).`,
          criteria,
          aiMarks: totalAwarded,
          facultyMarks: totalAwarded
        };
      }
    }
  }

  // PRIORITY 2: Conceptual Understanding Evaluation using Gemini API
  if (!result && geminiKey && (studentAnswer.length >= 10 || hasDiagram)) {
    const conceptualPrompt = `You are an academic examiner performing SECONDARY CONCEPTUAL UNDERSTANDING EVALUATION because the uploaded college reference book did not have a direct matching passage.
STRICT SAFETY RULES:
- Restrict evaluation strictly to this question, subject ("${subjectName}"), and verified academic syllabus knowledge.
- Do NOT fabricate book page numbers or claim a college textbook supports this when it does not.
- If the student's answer is gibberish, off-topic, or cannot be reliably verified, set "evidenceSufficient": false.

Subject: ${subjectName}
Question (${qNum}, Max ${maxMarks}): ${qPrompt}
Student Written Answer: ${studentAnswer || '(Empty)'}
Student Extracted Diagrams: ${diagramSummaryText}

Criteria Max Marks:
${criteriaTemplate.map(c => `- ${c.label}: max ${c.max}`).join('\n')}

Return STRICT JSON ONLY:
{
  "evidenceSufficient": true/false,
  "conceptualCorrectnessNote": "...",
  "criteria": [
    { "label": "Content Accuracy", "max": 3, "awarded": 2.0, "reason": "..." }
  ],
  "explanation": "..."
}`;

    try {
      const aiConcept = await callGeminiJson(conceptualPrompt, geminiKey);
      if (aiConcept && aiConcept.evidenceSufficient && Array.isArray(aiConcept.criteria)) {
        const criteria = criteriaTemplate.map((tpl, idx) => {
          const match = aiConcept.criteria.find(c => c.label?.toLowerCase() === tpl.label.toLowerCase()) || aiConcept.criteria[idx];
          const awarded = Math.max(0, Math.min(tpl.max, Number(match?.awarded ?? 0)));
          return {
            criterion: tpl.label,
            max: tpl.max,
            aiMarks: Number(awarded.toFixed(1)),
            facultyMarks: Number(awarded.toFixed(1)),
            reason: match?.reason || 'Evaluated via Gemini Conceptual Understanding.'
          };
        });
        const totalAwarded = Number(Math.min(maxMarks, criteria.reduce((s, c) => s + c.aiMarks, 0)).toFixed(1));
        result = {
          qNumber: qNum,
          prompt: qPrompt,
          maxMarks,
          studentAnswer,
          diagrams,
          evaluationMethod: 'GEMINI_CONCEPTUAL',
          evidenceStatus: 'CONCEPTUAL_VERIFIED_FALLBACK',
          requiresFacultyReview: true,
          safetyFlags: [...safetyFlags, 'Direct college book passage insufficient; graded via Gemini Conceptual Understanding.'],
          retrievedPassages: retrieval.chunks,
          citations: [],
          referenceAnswerSummary: aiConcept.conceptualCorrectnessNote || 'No direct textbook match; evaluated on syllabus conceptual correctness.',
          explanation: aiConcept.explanation || 'Evaluated using Gemini conceptual understanding restricted to syllabus context.',
          criteria,
          aiMarks: totalAwarded,
          facultyMarks: totalAwarded
        };
      }
    } catch (err) {
      safetyFlags.push(`Gemini Conceptual evaluation failed: ${err.message}`);
    }
  }

  // SAFE FALLBACK: INSUFFICIENT EVIDENCE – FACULTY REVIEW REQUIRED (never fabricate!)
  if (!result) {
    const reasonMsg = !retrieval.hasBook
      ? 'No college reference book uploaded for this subject yet, and Gemini conceptual API key is unavailable.'
      : 'Insufficient matching evidence in uploaded college reference book to grade reliably without hallucination.';

    const criteria = criteriaTemplate.map(tpl => ({
      criterion: tpl.label,
      max: tpl.max,
      aiMarks: 0,
      facultyMarks: 0,
      reason: 'INSUFFICIENT EVIDENCE – FACULTY REVIEW REQUIRED'
    }));

    result = {
      qNumber: qNum,
      prompt: qPrompt,
      maxMarks,
      studentAnswer,
      diagrams,
      evaluationMethod: 'INSUFFICIENT_EVIDENCE',
      evidenceStatus: 'INSUFFICIENT EVIDENCE – FACULTY REVIEW REQUIRED',
      requiresFacultyReview: true,
      safetyFlags: [...safetyFlags, reasonMsg],
      retrievedPassages: retrieval.chunks,
      citations: [],
      referenceAnswerSummary: 'INSUFFICIENT EVIDENCE – FACULTY REVIEW REQUIRED',
      explanation: `${reasonMsg} Please review the student script and enter faculty marks manually (or upload the subject reference PDF / configure GEMINI_API_KEY).`,
      criteria,
      aiMarks: 0,
      facultyMarks: 0
    };
  }

  return result;
}
