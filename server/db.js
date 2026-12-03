import { DatabaseSync } from 'node:sqlite';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isVercel = Boolean(process.env.VERCEL);

const bundledDbPath = path.join(__dirname, 'data', 'evalsuite.db');
const dbPath = isVercel ? path.join(os.tmpdir(), 'evalsuite.db') : bundledDbPath;

if (!fs.existsSync(path.dirname(dbPath))) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}
if (isVercel && fs.existsSync(bundledDbPath) && !fs.existsSync(dbPath)) {
  fs.copyFileSync(bundledDbPath, dbPath);
}

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS colleges (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_code TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT NOT NULL DEFAULT 'Virudhunagar',
      state TEXT NOT NULL DEFAULT 'Tamil Nadu',
      password_hash TEXT NOT NULL,
      pass_threshold INTEGER NOT NULL DEFAULT 35,
      total_marks INTEGER NOT NULL DEFAULT 50,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      alt_email TEXT,
      role TEXT NOT NULL,
      college_id TEXT REFERENCES colleges(id) ON DELETE SET NULL,
      dept TEXT,
      reg_no TEXT,
      designation TEXT,
      password_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academic_years (
      id TEXT PRIMARY KEY,
      college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      dept_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      year_number INTEGER NOT NULL,
      label TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      dept_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      paper_number INTEGER NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      max_marks INTEGER NOT NULL DEFAULT 50,
      pass_marks INTEGER NOT NULL DEFAULT 25
    );

    CREATE TABLE IF NOT EXISTS reference_books (
      id TEXT PRIMARY KEY,
      college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      dept_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      year_id TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 1,
      chunk_count INTEGER NOT NULL DEFAULT 0,
      embedding_model TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Indexed',
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS book_chunks (
      id TEXT PRIMARY KEY,
      book_id TEXT NOT NULL REFERENCES reference_books(id) ON DELETE CASCADE,
      college_id TEXT NOT NULL,
      dept_id TEXT NOT NULL,
      year_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      page_number INTEGER NOT NULL,
      chunk_index INTEGER NOT NULL,
      content TEXT NOT NULL,
      token_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS vector_embeddings (
      id TEXT PRIMARY KEY,
      chunk_id TEXT NOT NULL REFERENCES book_chunks(id) ON DELETE CASCADE,
      college_id TEXT NOT NULL,
      dept_id TEXT NOT NULL,
      year_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      model TEXT NOT NULL,
      vector_json TEXT NOT NULL,
      norm REAL NOT NULL DEFAULT 1.0
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      dept_id TEXT,
      year_id TEXT,
      reg_no TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS answer_sheets (
      id TEXT PRIMARY KEY,
      college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      dept_id TEXT NOT NULL,
      year_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      student_reg TEXT NOT NULL,
      student_name TEXT NOT NULL,
      exam_type TEXT NOT NULL,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      page_count INTEGER NOT NULL DEFAULT 1,
      min_pages_required INTEGER NOT NULL DEFAULT 2,
      status TEXT NOT NULL DEFAULT 'Uploaded',
      uploaded_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS extracted_texts (
      id TEXT PRIMARY KEY,
      answer_sheet_id TEXT NOT NULL REFERENCES answer_sheets(id) ON DELETE CASCADE,
      college_id TEXT NOT NULL,
      page_number INTEGER NOT NULL,
      raw_text TEXT NOT NULL,
      edited_text TEXT,
      confidence REAL NOT NULL DEFAULT 0,
      uncertain_spans_json TEXT NOT NULL DEFAULT '[]',
      questions_json TEXT NOT NULL DEFAULT '[]',
      engine TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS extracted_diagrams (
      id TEXT PRIMARY KEY,
      answer_sheet_id TEXT NOT NULL REFERENCES answer_sheets(id) ON DELETE CASCADE,
      college_id TEXT NOT NULL,
      page_number INTEGER NOT NULL,
      diagram_type TEXT NOT NULL,
      title TEXT NOT NULL,
      nodes_json TEXT NOT NULL DEFAULT '[]',
      edges_json TEXT NOT NULL DEFAULT '[]',
      relationships_json TEXT NOT NULL DEFAULT '[]',
      visual_description TEXT,
      mermaid_code TEXT,
      coordinates_json TEXT NOT NULL DEFAULT '{}',
      image_preview_url TEXT,
      confidence REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS question_papers (
      id TEXT PRIMARY KEY,
      college_id TEXT NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      exam_type TEXT NOT NULL,
      q_number TEXT NOT NULL,
      prompt TEXT NOT NULL,
      max_marks REAL NOT NULL DEFAULT 10,
      rubric_json TEXT NOT NULL DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS ai_evaluations (
      id TEXT PRIMARY KEY,
      answer_sheet_id TEXT NOT NULL REFERENCES answer_sheets(id) ON DELETE CASCADE,
      college_id TEXT NOT NULL,
      dept_id TEXT NOT NULL,
      year_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      question_results_json TEXT NOT NULL,
      ai_total REAL NOT NULL,
      max_total REAL NOT NULL,
      pass_mark REAL NOT NULL,
      ai_result TEXT NOT NULL,
      evaluation_summary TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS faculty_corrections (
      id TEXT PRIMARY KEY,
      evaluation_id TEXT NOT NULL REFERENCES ai_evaluations(id) ON DELETE CASCADE,
      college_id TEXT NOT NULL,
      q_number TEXT NOT NULL,
      original_ai_marks REAL NOT NULL,
      faculty_marks REAL NOT NULL,
      reason TEXT NOT NULL,
      faculty_id TEXT,
      faculty_name TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS approved_marks (
      id TEXT PRIMARY KEY,
      evaluation_id TEXT NOT NULL REFERENCES ai_evaluations(id) ON DELETE CASCADE,
      answer_sheet_id TEXT NOT NULL REFERENCES answer_sheets(id) ON DELETE CASCADE,
      college_id TEXT NOT NULL,
      dept_id TEXT NOT NULL,
      year_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      student_reg TEXT NOT NULL,
      student_name TEXT NOT NULL,
      exam_type TEXT NOT NULL,
      question_marks_json TEXT NOT NULL,
      total_marks REAL NOT NULL,
      max_marks REAL NOT NULL,
      pass_mark REAL NOT NULL,
      result_status TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'Draft',
      locked INTEGER NOT NULL DEFAULT 0,
      approved_by TEXT,
      approved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS erp_config (
      id TEXT PRIMARY KEY,
      college_id TEXT NOT NULL UNIQUE REFERENCES colleges(id) ON DELETE CASCADE,
      endpoint_url TEXT DEFAULT '',
      auth_type TEXT DEFAULT 'Bearer',
      auth_header TEXT DEFAULT 'Authorization',
      api_token TEXT DEFAULT '',
      retry_limit INTEGER NOT NULL DEFAULT 3,
      auto_sync INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS erp_logs (
      id TEXT PRIMARY KEY,
      approved_mark_id TEXT NOT NULL,
      college_id TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      response_status INTEGER,
      response_body TEXT,
      attempt_count INTEGER NOT NULL DEFAULT 1,
      idempotency_key TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

const VIRUDHUNAGAR_COLLEGES = [
  { id: 'col-msec', name: 'Mepco Schlenk Engineering College', short_code: 'MSEC', city: 'Sivakasi' },
  { id: 'col-kcet', name: 'Kamaraj College of Engineering and Technology', short_code: 'KCET', city: 'Virudhunagar' },
  { id: 'col-kare', name: 'Kalasalingam Academy of Research and Education', short_code: 'KARE', city: 'Krishnankoil' },
  { id: 'col-sit', name: 'Sethu Institute of Technology', short_code: 'SIT', city: 'Kariapatti' },
  { id: 'col-svcet', name: 'Sri Vidya College of Engineering & Technology', short_code: 'SVCET', city: 'Virudhunagar' },
  { id: 'col-aaacet', name: 'AAA College of Engineering and Technology', short_code: 'AAACET', city: 'Sivakasi' },
  { id: 'col-vhnsnc', name: 'Virudhunagar Hindu Nadars Senthikumara Nadar College', short_code: 'VHNSNC', city: 'Virudhunagar' },
  { id: 'col-anjac', name: 'Ayya Nadar Janaki Ammal College', short_code: 'ANJAC', city: 'Sivakasi' },
  { id: 'col-sfrc', name: 'Standard Fireworks Rajaratnam College for Women', short_code: 'SFRC', city: 'Sivakasi' },
  { id: 'col-rit', name: 'Ramco Institute of Technology', short_code: 'RIT', city: 'Rajapalayam' }
];

const DEFAULT_DEPARTMENTS = [
  { code: 'CSE', name: 'Computer Science and Engineering' },
  { code: 'IT', name: 'Information Technology' },
  { code: 'ECE', name: 'Electronics and Communication Engineering' }
];

const DEFAULT_SUBJECTS_BY_DEPT_YEAR = {
  CSE: {
    1: [
      { code: 'MA101', name: 'Paper 1 – Mathematics' },
      { code: 'PH102', name: 'Paper 2 – Physics' },
      { code: 'CS103', name: 'Paper 3 – Programming in C & Python' },
      { code: 'EN104', name: 'Paper 4 – Technical English' },
      { code: 'EV105', name: 'Paper 5 – Environmental Science (EVS)' }
    ],
    2: [
      { code: 'CS201', name: 'Paper 1 – Data Structures & Algorithms' },
      { code: 'CS202', name: 'Paper 2 – Digital Logic & Computer Organization' },
      { code: 'CS203', name: 'Paper 3 – Object Oriented Programming' },
      { code: 'CS204', name: 'Paper 4 – Discrete Mathematics' },
      { code: 'CS205', name: 'Paper 5 – Database Management Systems' }
    ],
    3: [
      { code: 'CS301', name: 'Paper 1 – Operating Systems' },
      { code: 'CS302', name: 'Paper 2 – Computer Networks' },
      { code: 'CS303', name: 'Paper 3 – Design & Analysis of Algorithms' },
      { code: 'CS304', name: 'Paper 4 – Software Engineering' },
      { code: 'CS305', name: 'Paper 5 – Artificial Intelligence' },
      { code: 'CS306', name: 'Paper 6 – Compiler Design' },
      { code: 'CS307', name: 'Paper 7 – Cloud & Distributed Computing' }
    ]
  },
  IT: {
    1: [
      { code: 'MA101', name: 'Paper 1 – Mathematics' },
      { code: 'PH102', name: 'Paper 2 – Applied Physics' },
      { code: 'IT103', name: 'Paper 3 – Problem Solving & Programming' },
      { code: 'EN104', name: 'Paper 4 – Communicative English' },
      { code: 'EV105', name: 'Paper 5 – Environmental Science (EVS)' }
    ],
    2: [
      { code: 'IT201', name: 'Paper 1 – Data Structures' },
      { code: 'IT202', name: 'Paper 2 – Database Systems' },
      { code: 'IT203', name: 'Paper 3 – Web Technologies' },
      { code: 'IT204', name: 'Paper 4 – Computer Architecture' },
      { code: 'IT205', name: 'Paper 5 – Probability & Statistics' }
    ],
    3: [
      { code: 'IT301', name: 'Paper 1 – Operating Systems' },
      { code: 'IT302', name: 'Paper 2 – Computer Networks' },
      { code: 'IT303', name: 'Paper 3 – Machine Learning' },
      { code: 'IT304', name: 'Paper 4 – Information Security' },
      { code: 'IT305', name: 'Paper 5 – Software Testing' },
      { code: 'IT306', name: 'Paper 6 – Full Stack Engineering' },
      { code: 'IT307', name: 'Paper 7 – Data Mining' }
    ]
  },
  ECE: {
    1: [
      { code: 'MA101', name: 'Paper 1 – Engineering Mathematics' },
      { code: 'PH102', name: 'Paper 2 – Engineering Physics' },
      { code: 'EC103', name: 'Paper 3 – Basic Electrical & Electronics' },
      { code: 'EN104', name: 'Paper 4 – English Communication' },
      { code: 'EV105', name: 'Paper 5 – Environmental Science (EVS)' }
    ],
    2: [
      { code: 'EC201', name: 'Paper 1 – Circuit Theory' },
      { code: 'EC202', name: 'Paper 2 – Electronic Devices' },
      { code: 'EC203', name: 'Paper 3 – Signals and Systems' },
      { code: 'EC204', name: 'Paper 4 – Digital Electronics' },
      { code: 'EC205', name: 'Paper 5 – Electromagnetic Fields' }
    ],
    3: [
      { code: 'EC301', name: 'Paper 1 – Analog & Digital Communication' },
      { code: 'EC302', name: 'Paper 2 – Microprocessors & Microcontrollers' },
      { code: 'EC303', name: 'Paper 3 – Digital Signal Processing' },
      { code: 'EC304', name: 'Paper 4 – Control Systems' },
      { code: 'EC305', name: 'Paper 5 – VLSI Design' },
      { code: 'EC306', name: 'Paper 6 – Embedded Systems' },
      { code: 'EC307', name: 'Paper 7 – Antenna & Wave Propagation' }
    ]
  }
};

export function seedCollegeStructure(collegeId) {
  const now = new Date().toISOString();
  const insertDept = db.prepare('INSERT OR IGNORE INTO departments (id, college_id, code, name, created_at) VALUES (?, ?, ?, ?, ?)');
  const insertYear = db.prepare('INSERT OR IGNORE INTO academic_years (id, college_id, dept_id, year_number, label) VALUES (?, ?, ?, ?, ?)');
  const insertSubj = db.prepare('INSERT OR IGNORE INTO subjects (id, college_id, dept_id, year_id, paper_number, code, name, max_marks, pass_marks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const insertErp = db.prepare('INSERT OR IGNORE INTO erp_config (id, college_id, endpoint_url, auth_type, auth_header, api_token, retry_limit, auto_sync, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');

  insertErp.run(`erp-${collegeId}`, collegeId, '', 'Bearer', 'Authorization', '', 3, 0, now);

  for (const dept of DEFAULT_DEPARTMENTS) {
    const deptId = `${collegeId}-${dept.code.toLowerCase()}`;
    insertDept.run(deptId, collegeId, dept.code, dept.name, now);

    const yearLabels = [
      { num: 1, label: 'First Year' },
      { num: 2, label: 'Second Year' },
      { num: 3, label: 'Third Year' }
    ];

    for (const yr of yearLabels) {
      const yearId = `${deptId}-y${yr.num}`;
      insertYear.run(yearId, collegeId, deptId, yr.num, yr.label);

      const subjList = DEFAULT_SUBJECTS_BY_DEPT_YEAR[dept.code]?.[yr.num] || [];
      subjList.forEach((s, idx) => {
        const subjId = `${yearId}-p${idx + 1}`;
        insertSubj.run(subjId, collegeId, deptId, yearId, idx + 1, s.code, s.name, 50, 25);
      });
    }
  }
}

function seedInitialData() {
  const now = new Date().toISOString();
  const collegeCount = db.prepare('SELECT COUNT(*) as cnt FROM colleges').get().cnt;
  if (collegeCount === 0) {
    const demoPassHash = hashPassword('123456');
    const insertCol = db.prepare(`
      INSERT INTO colleges (id, name, short_code, city, district, state, password_hash, pass_threshold, total_marks, status, created_at)
      VALUES (?, ?, ?, ?, 'Virudhunagar', 'Tamil Nadu', ?, 35, 50, 'Active', ?)
    `);
    for (const col of VIRUDHUNAGAR_COLLEGES) {
      insertCol.run(col.id, col.name, col.short_code, col.city, demoPassHash, now);
      seedCollegeStructure(col.id);
    }
  }

  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get().cnt;
  if (userCount === 0) {
    const usersJsonPath = path.join(__dirname, 'data', 'users.json');
    let seedUsers = [];
    try {
      if (fs.existsSync(usersJsonPath)) {
        seedUsers = JSON.parse(fs.readFileSync(usersJsonPath, 'utf8'));
      }
    } catch {}

    if (seedUsers.length === 0) {
      seedUsers = [
        { id: 'usr-fac-1', name: 'Dr. S. Meenakshi', role: 'Faculty', dept: 'Computer Science and Engineering', email: 'faculty@evalsuite.edu', altEmail: 'meenakshi@college.edu', password: 'faculty123', designation: 'Associate Professor' },
        { id: 'usr-stu-1', name: 'Aravind Krishnan', role: 'Student', dept: 'Computer Science and Engineering', regNo: '21CS041', email: 'student@evalsuite.edu', altEmail: 'aravind@college.edu', password: 'student123' },
        { id: 'usr-adm-1', name: 'Rita Fernandez', role: 'Admin', dept: 'Controller of Examinations', email: 'admin@evalsuite.edu', altEmail: 'admin@college.edu', password: 'admin123', designation: 'Chief Exam Administrator' }
      ];
    }

    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (id, name, email, alt_email, role, college_id, dept, reg_no, designation, password_hash, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?)
    `);

    for (const u of seedUsers) {
      insertUser.run(
        u.id,
        u.name,
        u.email,
        u.altEmail || null,
        u.role,
        u.role === 'Admin' ? null : 'col-msec',
        u.dept || null,
        u.regNo || null,
        u.designation || null,
        hashPassword(u.password || '123456'),
        now
      );
    }
  }
}

initSchema();
seedInitialData();

export default db;
