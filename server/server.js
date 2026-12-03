import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url';
import { processAnswerSheet, parseQuestionsFromText, evaluateDiagram, getDiagramBenchmarksList } from './ocr.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isVercel = Boolean(process.env.VERCEL);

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

// Configure Multer for Answer Sheet uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir);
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

/* ----------------------------------------------------------------------- */
/* AUTH & USERS API                                                        */
/* ----------------------------------------------------------------------- */

app.get('/api/users', (req, res) => {
  const users = loadJson(usersFilePath);
  // Return users without passwords
  const sanitized = users.map(({ password, ...rest }) => rest);
  res.json({ success: true, users: sanitized });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password, role } = req.body;
  const users = loadJson(usersFilePath);

  // Match by email and password, or role demo fallback
  const user = users.find(u => 
    (u.email.toLowerCase() === (email || '').toLowerCase() || u.altEmail?.toLowerCase() === (email || '').toLowerCase()) &&
    u.password === password
  );

  if (user) {
    const { password, ...safeUser } = user;
    return res.json({
      success: true,
      message: 'Authentication successful',
      user: safeUser,
      token: `erp-token-${user.id}-${Date.now()}`
    });
  }

  // If user enters invalid credentials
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

app.get('/api/evaluations', (req, res) => {
  const evaluations = loadJson(evaluationsFilePath);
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

  res.status(201).json({ success: true, evaluation: newEval });
});

app.put('/api/evaluations/:id', (req, res) => {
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

if (!isVercel) {
  app.listen(PORT, () => {
    console.log(`[EvalSuite ERP Backend] running on http://localhost:${PORT}`);
  });
}

export default app;
