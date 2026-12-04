import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { processAnswerSheet, parseQuestionsFromText, evaluateDiagram, getDiagramBenchmarksList } from './ocr.js';
import db, { verifyPassword } from './db.js';
import { createPlatformRouter } from './routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isVercel = Boolean(process.env.VERCEL);

const envFilePath = path.resolve(__dirname, '..', '.env');
if (!isVercel && fs.existsSync(envFilePath) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envFilePath);
  } catch (err) {
    console.warn('Could not load .env file:', err.message);
  }
}

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Serve uploaded files statically (use writable /tmp on Vercel)
const uploadsDir = isVercel ? path.join(os.tmpdir(), 'evalsuite-uploads') : path.join(__dirname, 'uploads');
try {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
} catch (err) {
  console.warn('Could not create uploadsDir:', err.message);
}
app.use('/uploads', express.static(uploadsDir));
app.use('/uploads', express.static(path.join(__dirname, '..', 'public')));

// Paths to persistent data (copy bundled JSON to writable /tmp on Vercel)
const bundledDataDir = path.join(__dirname, 'data');
const writableDataDir = isVercel ? path.join(os.tmpdir(), 'evalsuite-data') : bundledDataDir;
if (isVercel) {
  try {
    if (!fs.existsSync(writableDataDir)) {
      fs.mkdirSync(writableDataDir, { recursive: true });
    }
    for (const file of ['users.json', 'evaluations.json']) {
      const src = path.join(bundledDataDir, file);
      const dst = path.join(writableDataDir, file);
      if (fs.existsSync(src) && !fs.existsSync(dst)) {
        fs.copyFileSync(src, dst);
      }
    }
  } catch (err) {
    console.warn('Could not prepare tmp data dir:', err.message);
  }
}

const usersFilePath = path.join(writableDataDir, 'users.json');
const evaluationsFilePath = path.join(writableDataDir, 'evaluations.json');

function loadJson(filePath, fallback = []) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.error(`Error reading ${filePath}:`, err);
  }
  return fallback;
}

function saveJson(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error(`Error writing ${filePath}:`, err);
  }
}

// Configure Multer for Answer Sheet & Reference Book uploads
const booksDir = isVercel ? path.join(os.tmpdir(), 'evalsuite-books') : path.join(__dirname, 'books');
try {
  if (!fs.existsSync(booksDir)) fs.mkdirSync(booksDir, { recursive: true });
} catch {}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
    cb(null, uploadsDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, uniqueSuffix + '-' + cleanName);
  }
});

const booksStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    if (!fs.existsSync(booksDir)) fs.mkdirSync(booksDir, { recursive: true });
    cb(null, booksDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, uniqueSuffix + '-' + cleanName);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 40 * 1024 * 1024 }, // 40 MB max
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tiff'];
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF and image files (PNG, JPG, WEBP) are supported.'));
    }
  }
});

const booksUpload = multer({
  storage: booksStorage,
  limits: { fileSize: 60 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF documents are supported for college reference books.'));
    }
  }
});

// Real-time Server-Sent Events (SSE) clients for instant SSAPMS ERP sync
const evaluationSseClients = new Set();
const notifyEvaluationsChanged = (payload = {}) => {
  const msg = `event: evaluation-updated\ndata: ${JSON.stringify({ ts: Date.now(), ...payload })}\n\n`;
  for (const clientRes of evaluationSseClients) {
    try {
      clientRes.write(msg);
    } catch {
      evaluationSseClients.delete(clientRes);
    }
  }
};

app.use('/api', createPlatformRouter({ upload, booksUpload, uploadsDir, evaluationsFilePath, onEvaluationsChanged: notifyEvaluationsChanged }));

/* ----------------------------------------------------------------------- */
/* AUTH & USERS API                                                        */
/* ----------------------------------------------------------------------- */

app.get('/api/users', (req, res) => {
  const dbUsers = db.prepare('SELECT id, name, email, alt_email as altEmail, role, college_id as collegeId, dept, reg_no as regNo, designation, status FROM users').all();
  res.json({ success: true, users: dbUsers });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = (email || '').trim().toLowerCase();

  const dbUser = db.prepare('SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(alt_email) = ?').get(normalizedEmail, normalizedEmail);
  if (dbUser && verifyPassword(password || '', dbUser.password_hash)) {
    const { password_hash, ...safeUser } = dbUser;
    return res.json({
      success: true,
      message: 'Authentication successful',
      user: {
        id: safeUser.id,
        name: safeUser.name,
        role: safeUser.role,
        collegeId: safeUser.college_id,
        dept: safeUser.dept,
        regNo: safeUser.reg_no,
        designation: safeUser.designation,
        email: safeUser.email,
        status: safeUser.status
      },
      token: `erp-token-${dbUser.id}-${Date.now()}`
    });
  }

  const users = loadJson(usersFilePath);
  const user = users.find(u =>
    (u.email.toLowerCase() === normalizedEmail || u.altEmail?.toLowerCase() === normalizedEmail) &&
    u.password === password
  );

  if (user) {
    const { password: _pw, ...safeUser } = user;
    return res.json({
      success: true,
      message: 'Authentication successful',
      user: safeUser,
      token: `erp-token-${user.id}-${Date.now()}`
    });
  }

  return res.status(401).json({
    success: false,
    message: 'Invalid email or password. Please use the credentials provided or click one of the quick demo accounts.'
  });
});

/* ----------------------------------------------------------------------- */
/* UPLOAD & OCR API                                                        */
/* ----------------------------------------------------------------------- */

app.post('/api/upload', upload.single('answerSheet'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, message: 'No file uploaded' });
  }

  const fileUrl = `/uploads/${req.file.filename}`;
  res.json({
    success: true,
    file: {
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: (req.file.size / (1024 * 1024)).toFixed(2) + ' MB',
      path: req.file.path,
      url: fileUrl,
      mimetype: req.file.mimetype
    }
  });
});

// Process OCR + Spatial Extraction on an uploaded file
app.post('/api/ocr/process', async (req, res) => {
  try {
    const { filename, subject, studentReg, examType, extractionMode, visionConfig } = req.body;
    let targetPath = '';

    if (filename) {
      const candidate = path.join(uploadsDir, path.basename(filename));
      const publicCandidate = path.join(__dirname, '..', 'public', path.basename(filename));
      targetPath = fs.existsSync(candidate) ? candidate : (fs.existsSync(publicCandidate) ? publicCandidate : '');
    }

    if (!targetPath || !fs.existsSync(targetPath)) {
      return res.status(404).json({ success: false, message: 'File not found on server' });
    }

    const ocrResult = await processAnswerSheet(targetPath, path.basename(filename), undefined, {
      extractionMode: extractionMode || 'auto',
      visionConfig: visionConfig || {}
    });

    res.json({
      success: true,
      data: {
        ...ocrResult,
        subject: subject || 'Data Structures & Algorithms',
        studentReg: studentReg || '21CS041',
        examType: examType || 'Unit Test 3',
        previewUrl: `/uploads/${path.basename(filename)}`
      }
    });
  } catch (err) {
    console.error('OCR Process endpoint error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/ocr/vision-status', (req, res) => {
  res.json({
    success: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY)
  });
});

// Demo Sample Answer Sheet (Instant OCR test without needing a scanner)
app.get('/api/ocr/sample', (req, res) => {
  const sampleData = {
    success: true,
    filename: 'Sample_AnnaUniv_AnswerSheet_CS301.png',
    confidence: 94.6,
    wordCount: 142,
    charCount: 968,
    durationMs: 420,
    rawText: `Q1. Explain the time complexity of Merge Sort with recurrence relation.
Merge sort follows divide and conquer approach. The array is divided into two halves recursively until single elements remain, then merged in sorted order. The recurrence relation is T(n) = 2T(n/2) + O(n), which by the Master theorem gives T(n) = O(n log n) for all cases — best, average and worst case. The merge step itself takes O(n) time for combining two sorted halves, and there are log n levels of recursion.

Q2. What is a balanced binary search tree? Explain AVL tree rotations.
An AVL tree is a self-balancing binary search tree where the difference between heights of left and right subtrees (balance factor) cannot be more than one for all nodes. When an imbalance occurs during insertion or deletion, four types of rotations are used to restore balance: LL rotation (Single right), RR rotation (Single left), LR rotation (Left-Right double rotation), and RL rotation (Right-Left double rotation).`,
    questions: [
      {
        qNumber: "Q1",
        prompt: "Explain the time complexity of Merge Sort with recurrence relation. (15 marks)",
        answerText: "Merge sort follows divide and conquer approach. The array is divided into two halves recursively until single elements remain, then merged in sorted order. The recurrence relation is T(n) = 2T(n/2) + O(n), which by the Master theorem gives T(n) = O(n log n) for all cases — best, average and worst case. The merge step itself takes O(n) time for combining two sorted halves, and there are log n levels of recursion.",
        confidence: 96
      },
      {
        qNumber: "Q2",
        prompt: "What is a balanced binary search tree? Explain AVL tree rotations. (15 marks)",
        answerText: "An AVL tree is a self-balancing binary search tree where the difference between heights of left and right subtrees (balance factor) cannot be more than one for all nodes. When an imbalance occurs during insertion or deletion, four types of rotations are used to restore balance: LL rotation (Single right), RR rotation (Single left), LR rotation (Left-Right double rotation), and RL rotation (Right-Left double rotation).",
        confidence: 93
      }
    ]
  };

  res.json(sampleData);
});

/* ----------------------------------------------------------------------- */
/* DIAGRAM AI EVALUATION API                                               */
/* ----------------------------------------------------------------------- */

app.get('/api/diagram/benchmarks', (req, res) => {
  try {
    const list = getDiagramBenchmarksList();
    res.json({ success: true, count: list.length, benchmarks: list });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/diagram/evaluate', async (req, res) => {
  try {
    const {
      diagramType,
      filename,
      studentReg,
      questionId,
      customPrompt,
      extractedDiagram,
      rawText,
      visionConfig
    } = req.body;
    let imagePath = '';
    if (filename) {
      const candidate = path.join(uploadsDir, path.basename(filename));
      const publicCandidate = path.join(__dirname, '..', 'public', path.basename(filename));
      imagePath = fs.existsSync(candidate) ? candidate : (fs.existsSync(publicCandidate) ? publicCandidate : '');
    }

    const result = await evaluateDiagram({
      imagePath,
      filename,
      diagramType: diagramType || 'auto_general',
      studentReg: studentReg || '21CS041',
      questionId: questionId || 'Q1',
      customPrompt,
      extractedDiagram,
      rawText,
      visionConfig: visionConfig || {}
    });

    res.json({ success: true, evaluation: result });
  } catch (err) {
    console.error('Diagram evaluate error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/diagram/upload', upload.single('diagramImage'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No diagram image uploaded' });
    }

    const { diagramType, studentReg, questionId } = req.body;
    const fileUrl = `/uploads/${req.file.filename}`;

    const result = await evaluateDiagram({
      imagePath: req.file.path,
      filename: req.file.filename,
      diagramType: diagramType || 'merge_sort',
      studentReg: studentReg || '21CS041',
      questionId: questionId || 'Q1'
    });

    res.json({
      success: true,
      file: {
        filename: req.file.filename,
        originalName: req.file.originalname,
        url: fileUrl,
        size: (req.file.size / 1024).toFixed(1) + ' KB'
      },
      evaluation: result
    });
  } catch (err) {
    console.error('Diagram upload & evaluate error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

/* ----------------------------------------------------------------------- */
/* EVALUATIONS API                                                         */
/* ----------------------------------------------------------------------- */

app.get('/api/evaluations/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*'
  });
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, ts: Date.now() })}\n\n`);
  evaluationSseClients.add(res);
  const heartbeat = setInterval(() => {
    try { res.write(': keepalive\n\n'); } catch {}
  }, 25000);
  req.on('close', () => {
    clearInterval(heartbeat);
    evaluationSseClients.delete(res);
  });
});

app.get('/api/evaluations', (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  const legacyEvaluations = loadJson(evaluationsFilePath);

  // Merge SQLite approved_marks so SSAPMS (http://localhost:5174) receives newly approved marks immediately
  let dbApproved = [];
  try {
    const rows = db.prepare(`
      SELECT am.id, am.student_name as student, am.student_reg as reg, am.exam_type as examType,
             am.total_marks as marks, am.max_marks as total, am.result_status as resultStatus,
             am.approval_status as status, am.approved_at as approvedAt,
             s.name as subjectName, s.code as subjectCode, ae.evaluation_summary as aiFeedback
      FROM approved_marks am
      LEFT JOIN subjects s ON s.id = am.subject_id
      LEFT JOIN ai_evaluations ae ON ae.id = am.evaluation_id
      WHERE am.approval_status = 'Approved'
      ORDER BY am.approved_at DESC
    `).all();

    dbApproved = rows.map(r => ({
      id: r.id,
      date: (r.approvedAt || new Date().toISOString()).split('T')[0],
      status: r.status || 'Approved',
      student: r.student,
      reg: r.reg,
      subject: r.subjectCode ? `${r.subjectName} (${r.subjectCode})` : (r.subjectName || 'Subject'),
      subjectCode: r.subjectCode || '',
      examType: r.examType || 'Internal',
      marks: Number(r.marks ?? 0),
      total: Number(r.total ?? 50),
      aiFeedback: r.aiFeedback || `Result: ${r.resultStatus}`,
      facultyFeedback: `Approved (${r.resultStatus})`,
      updatedAt: r.approvedAt || new Date().toISOString()
    }));
  } catch (err) {
    console.warn('Could not merge SQLite approved_marks:', err.message);
  }

  const seenIds = new Set(dbApproved.map(x => x.id));
  const evaluations = [...dbApproved, ...legacyEvaluations.filter(e => !seenIds.has(e.id))];
  const { student, subject, status } = req.query;

  let filtered = evaluations;
  if (student) {
    filtered = filtered.filter(e => e.student.toLowerCase().includes(student.toLowerCase()) || e.reg === student);
  }
  if (subject) {
    filtered = filtered.filter(e => e.subject.toLowerCase().includes(subject.toLowerCase()));
  }
  if (status) {
    filtered = filtered.filter(e => e.status.toLowerCase() === status.toLowerCase());
  }

  res.json({ success: true, count: filtered.length, evaluations: filtered });
});

app.post('/api/evaluations', (req, res) => {
  const evaluations = loadJson(evaluationsFilePath);
  const newEval = {
    id: `EV-${2482 + evaluations.length}`,
    date: new Date().toISOString().split('T')[0],
    status: 'Pending',
    ...req.body
  };

  evaluations.unshift(newEval);
  saveJson(evaluationsFilePath, evaluations);
  notifyEvaluationsChanged({ action: 'created', id: newEval.id });

  res.status(201).json({ success: true, evaluation: newEval });
});

app.put('/api/evaluations/:id', (req, res) => {
  const dbRow = db.prepare('SELECT * FROM approved_marks WHERE id = ?').get(req.params.id);
  if (dbRow) {
    const nextMarks = Number(req.body.marks ?? dbRow.total_marks);
    const nextTotal = Number(req.body.total ?? dbRow.max_marks);
    const nextResult = nextMarks >= dbRow.pass_mark ? 'PASS' : 'FAIL';
    const now = new Date().toISOString();
    db.prepare('UPDATE approved_marks SET total_marks = ?, max_marks = ?, result_status = ?, approved_at = ? WHERE id = ?')
      .run(nextMarks, nextTotal, nextResult, now, dbRow.id);
    notifyEvaluationsChanged({ action: 'updated', id: dbRow.id });
    return res.json({
      success: true,
      evaluation: { id: dbRow.id, marks: nextMarks, total: nextTotal, status: dbRow.approval_status, updatedAt: now }
    });
  }

  const evaluations = loadJson(evaluationsFilePath);
  const index = evaluations.findIndex(e => e.id === req.params.id);

  if (index === -1) {
    return res.status(404).json({ success: false, message: 'Evaluation not found' });
  }

  evaluations[index] = { ...evaluations[index], ...req.body, updatedAt: new Date().toISOString() };
  saveJson(evaluationsFilePath, evaluations);

  res.json({ success: true, evaluation: evaluations[index] });
});

/* ----------------------------------------------------------------------- */
/* HEALTH & STATS                                                          */
/* ----------------------------------------------------------------------- */

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    system: 'EvalSuite Academic ERP Evaluation Server',
    version: '2.5.0',
    timestamp: new Date().toISOString()
  });
});

// Serve built Vite frontend in production (Render / single-service deployments)
const distDir = path.join(__dirname, '..', 'dist');
if (!isVercel && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^\/(?!api(?:\/|$)|uploads(?:\/|$)).*/, (req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err, req, res, next) => {
  if (err) {
    return res.status(400).json({ success: false, message: err.message || 'Request failed' });
  }
  next();
});

const isDirectRun = Boolean(process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename));
if (!isVercel && isDirectRun) {
  app.listen(PORT, () => {
    console.log(`[EvalSuite ERP Backend] running on http://localhost:${PORT}`);
  });
}

export default app;
