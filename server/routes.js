import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import db, { hashPassword, verifyPassword, seedCollegeStructure } from './db.js';
import { ingestReferenceBook, retrieveRelevantChunks, evaluateQuestionWithRAG } from './rag.js';
import { inspectPdfMetadata, processMultiPageAnswerSheet, parseQuestionsFromText } from './ocr.js';
import { buildXlsxBuffer, buildCsvBuffer } from './export.js';

export function createPlatformRouter({ upload, booksUpload, uploadsDir, evaluationsFilePath, onEvaluationsChanged }) {
  const router = express.Router();
  const legacyEvalPath = evaluationsFilePath || path.join(path.dirname(uploadsDir || __dirname), 'data', 'evaluations.json');

  const toSsapmsEvalRecord = (row) => ({
    id: row.id,
    date: (row.approved_at || new Date().toISOString()).split('T')[0],
    status: row.approval_status || 'Approved',
    student: row.student_name,
    reg: row.student_reg,
    subject: row.subjectCode ? `${row.subjectName} (${row.subjectCode})` : (row.subjectName || 'Subject'),
    subjectCode: row.subjectCode || '',
    examType: row.exam_type || 'Internal',
    marks: Number(row.total_marks ?? 0),
    total: Number(row.max_marks ?? 50),
    aiFeedback: row.evaluation_summary || `Result: ${row.result_status}`,
    facultyFeedback: `Approved (${row.result_status})`,
    updatedAt: row.approved_at || new Date().toISOString()
  });

  const syncMarkToEvaluationsJson = (approvedMarkId = null) => {
    try {
      let existing = [];
      if (fs.existsSync(legacyEvalPath)) {
        existing = JSON.parse(fs.readFileSync(legacyEvalPath, 'utf8'));
        if (!Array.isArray(existing)) existing = [];
      }
      const querySql = `
        SELECT am.*, s.name as subjectName, s.code as subjectCode, ae.evaluation_summary
        FROM approved_marks am
        LEFT JOIN subjects s ON s.id = am.subject_id
        LEFT JOIN ai_evaluations ae ON ae.id = am.evaluation_id
        WHERE am.approval_status = 'Approved' ${approvedMarkId ? 'AND am.id = ?' : ''}
        ORDER BY am.approved_at DESC
      `;
      const rows = approvedMarkId ? db.prepare(querySql).all(approvedMarkId) : db.prepare(querySql).all();
      if (rows.length === 0) return;

      const byId = new Map(existing.map((item) => [item.id, item]));
      for (const row of rows) {
        byId.set(row.id, { ...byId.get(row.id), ...toSsapmsEvalRecord(row) });
      }
      const merged = [
        ...rows.map((r) => byId.get(r.id)),
        ...existing.filter((item) => !rows.some((r) => r.id === item.id))
      ];
      fs.writeFileSync(legacyEvalPath, JSON.stringify(merged, null, 2), 'utf8');
    } catch (err) {
      console.warn('Could not sync approved marks to evaluations.json:', err.message);
    }
  };

  // On router startup, reconcile existing approved marks into evaluations.json and upgrade legacy Pending Config ERP logs
  const reconcileSsapmsAndErpLogs = () => {
    try {
      syncMarkToEvaluationsJson(null);
      const staleLogs = db.prepare(`
        SELECT el.id, el.college_id
        FROM erp_logs el
        JOIN approved_marks am ON am.id = el.approved_mark_id
        WHERE am.approval_status = 'Approved' AND (el.status = 'Pending Config' OR el.endpoint = 'UNCONFIGURED')
      `).all();
      for (const row of staleLogs) {
        const cfg = db.prepare('SELECT endpoint_url FROM erp_config WHERE college_id = ?').get(row.college_id);
        if (!cfg?.endpoint_url?.trim()) {
          db.prepare(`
            UPDATE erp_logs
            SET endpoint = 'SSAPMS Live Feed (http://localhost:5174)',
                response_status = 200,
                response_body = 'Approved marks published to SSAPMS ERP (/api/evaluations).',
                status = 'Synced'
            WHERE id = ?
          `).run(row.id);
        }
      }
    } catch (err) {
      console.warn('Startup SSAPMS reconciliation warning:', err.message);
    }
  };
  reconcileSsapmsAndErpLogs();

  /* --------------------------------------------------------------------- */
  /* 1. AUTHENTICATION & COLLEGES (MODULES 1 & 2)                          */
  /* --------------------------------------------------------------------- */

  router.get('/colleges', (req, res) => {
    const colleges = db.prepare(`
      SELECT id, name, short_code as shortCode, city, district, state,
             pass_threshold as passThreshold, total_marks as totalMarks, status, created_at as createdAt
      FROM colleges
      ORDER BY name ASC
    `).all();
    res.json({ success: true, colleges });
  });

  router.post('/colleges', (req, res) => {
    const { name, shortCode, city, district, password, passThreshold, totalMarks } = req.body;
    if (!name || !city) {
      return res.status(400).json({ success: false, message: 'College name and city are required.' });
    }
    const id = `col-${crypto.randomUUID().slice(0, 8)}`;
    const code = (shortCode || name.replace(/[^A-Za-z]/g, '').slice(0, 5) || 'COL').toUpperCase();
    const passHash = hashPassword(password || '123456');
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO colleges (id, name, short_code, city, district, state, password_hash, pass_threshold, total_marks, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'Tamil Nadu', ?, ?, ?, 'Active', ?)
    `).run(id, name.trim(), code, city.trim(), district || 'Virudhunagar', passHash, Number(passThreshold) || 35, Number(totalMarks) || 50, now);

    seedCollegeStructure(id);
    const created = db.prepare('SELECT id, name, short_code as shortCode, city, district, state, pass_threshold as passThreshold, total_marks as totalMarks, status FROM colleges WHERE id = ?').get(id);
    res.status(201).json({ success: true, college: created });
  });

  router.put('/colleges/:id', (req, res) => {
    const { name, shortCode, city, passThreshold, totalMarks, status, newPassword } = req.body;
    const existing = db.prepare('SELECT * FROM colleges WHERE id = ?').get(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'College not found.' });
    }

    const passHash = newPassword ? hashPassword(newPassword) : existing.password_hash;
    db.prepare(`
      UPDATE colleges SET name = ?, short_code = ?, city = ?, pass_threshold = ?, total_marks = ?, status = ?, password_hash = ?
      WHERE id = ?
    `).run(
      name ?? existing.name,
      shortCode ?? existing.short_code,
      city ?? existing.city,
      Number(passThreshold ?? existing.pass_threshold),
      Number(totalMarks ?? existing.total_marks),
      status ?? existing.status,
      passHash,
      req.params.id
    );

    const updated = db.prepare('SELECT id, name, short_code as shortCode, city, district, state, pass_threshold as passThreshold, total_marks as totalMarks, status FROM colleges WHERE id = ?').get(req.params.id);
    res.json({ success: true, college: updated });
  });

  router.delete('/colleges/:id', (req, res) => {
    db.prepare('DELETE FROM colleges WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  });

  router.post('/auth/college-login', (req, res) => {
    const { collegeId, password } = req.body;
    if (!collegeId || !password) {
      return res.status(400).json({ success: false, message: 'College selection and access password are required.' });
    }
    const col = db.prepare('SELECT * FROM colleges WHERE id = ?').get(collegeId);
    if (!col) {
      return res.status(404).json({ success: false, message: 'Selected college not found.' });
    }
    if (!verifyPassword(password, col.password_hash)) {
      return res.status(401).json({ success: false, message: 'Invalid college access password.' });
    }

    const { password_hash, ...safeCollege } = col;
    res.json({
      success: true,
      token: `col-token-${col.id}-${Date.now()}`,
      user: {
        id: `usr-col-${col.id}`,
        name: `${col.short_code} Academic Cell`,
        role: 'College',
        collegeId: col.id,
        collegeName: col.name,
        city: col.city,
        district: col.district,
        dept: `${col.name} (${col.city})`,
        email: `${col.short_code.toLowerCase()}@virudhunagar.edu`
      },
      college: {
        id: safeCollege.id,
        name: safeCollege.name,
        shortCode: safeCollege.short_code,
        city: safeCollege.city,
        district: safeCollege.district,
        passThreshold: safeCollege.pass_threshold,
        totalMarks: safeCollege.total_marks
      }
    });
  });

  /* --------------------------------------------------------------------- */
  /* 2. COLLEGE ACADEMIC HIERARCHY (MODULE 3)                              */
  /* --------------------------------------------------------------------- */

  router.get('/colleges/:collegeId/structure', (req, res) => {
    const { collegeId } = req.params;
    const college = db.prepare('SELECT id, name, short_code as shortCode, city, district, pass_threshold as passThreshold, total_marks as totalMarks FROM colleges WHERE id = ?').get(collegeId);
    if (!college) {
      return res.status(404).json({ success: false, message: 'College not found.' });
    }

    const departments = db.prepare('SELECT id, college_id as collegeId, code, name FROM departments WHERE college_id = ? ORDER BY code ASC').all(collegeId);
    const years = db.prepare('SELECT id, college_id as collegeId, dept_id as deptId, year_number as yearNumber, label FROM academic_years WHERE college_id = ? ORDER BY year_number ASC').all(collegeId);
    const subjects = db.prepare(`
      SELECT s.id, s.college_id as collegeId, s.dept_id as deptId, s.year_id as yearId,
             s.paper_number as paperNumber, s.code, s.name, s.max_marks as maxMarks, s.pass_marks as passMarks,
             rb.id as bookId, rb.original_name as bookName, rb.page_count as bookPages,
             rb.chunk_count as chunkCount, rb.embedding_model as embeddingModel, rb.uploaded_at as bookUploadedAt, rb.status as bookStatus
      FROM subjects s
      LEFT JOIN reference_books rb
        ON rb.subject_id = s.id AND rb.college_id = s.college_id AND rb.dept_id = s.dept_id AND rb.year_id = s.year_id
      WHERE s.college_id = ?
      ORDER BY s.paper_number ASC
    `).all(collegeId);

    res.json({ success: true, college, departments, years, subjects });
  });

  router.post('/colleges/:collegeId/departments', (req, res) => {
    const { collegeId } = req.params;
    const { code, name } = req.body;
    if (!code || !name) {
      return res.status(400).json({ success: false, message: 'Department code and name are required.' });
    }
    const deptId = `${collegeId}-${code.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString().slice(-4)}`;
    const now = new Date().toISOString();
    db.prepare('INSERT INTO departments (id, college_id, code, name, created_at) VALUES (?, ?, ?, ?, ?)').run(deptId, collegeId, code.toUpperCase(), name.trim(), now);

    // Seed First, Second, Third Year for the new department
    const insertYear = db.prepare('INSERT INTO academic_years (id, college_id, dept_id, year_number, label) VALUES (?, ?, ?, ?, ?)');
    for (const yr of [{ n: 1, l: 'First Year' }, { n: 2, l: 'Second Year' }, { n: 3, l: 'Third Year' }]) {
      insertYear.run(`${deptId}-y${yr.n}`, collegeId, deptId, yr.n, yr.l);
    }

    res.status(201).json({ success: true, department: { id: deptId, collegeId, code: code.toUpperCase(), name: name.trim() } });
  });

  router.post('/colleges/:collegeId/years', (req, res) => {
    const { collegeId } = req.params;
    const { deptId, yearNumber, label } = req.body;
    if (!deptId || !label) {
      return res.status(400).json({ success: false, message: 'deptId and label are required.' });
    }
    const yearId = `${deptId}-y${yearNumber || Date.now().toString().slice(-3)}`;
    db.prepare('INSERT INTO academic_years (id, college_id, dept_id, year_number, label) VALUES (?, ?, ?, ?, ?)').run(yearId, collegeId, deptId, Number(yearNumber) || 4, label.trim());
    res.status(201).json({ success: true, year: { id: yearId, collegeId, deptId, yearNumber: Number(yearNumber) || 4, label: label.trim() } });
  });

  router.post('/colleges/:collegeId/subjects', (req, res) => {
    const { collegeId } = req.params;
    const { deptId, yearId, code, name, maxMarks, passMarks } = req.body;
    if (!deptId || !yearId || !name) {
      return res.status(400).json({ success: false, message: 'deptId, yearId, and paper name are required.' });
    }
    const existingCount = db.prepare('SELECT COUNT(*) as c FROM subjects WHERE college_id = ? AND dept_id = ? AND year_id = ?').get(collegeId, deptId, yearId).c;
    const paperNum = existingCount + 1;
    const subjId = `${yearId}-p${paperNum}-${Date.now().toString().slice(-3)}`;
    const subjCode = (code || `SUB${paperNum}0${paperNum}`).toUpperCase();
    db.prepare('INSERT INTO subjects (id, college_id, dept_id, year_id, paper_number, code, name, max_marks, pass_marks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      subjId, collegeId, deptId, yearId, paperNum, subjCode, name.trim(), Number(maxMarks) || 50, Number(passMarks) || 25
    );
    res.status(201).json({ success: true, subject: { id: subjId, collegeId, deptId, yearId, paperNumber: paperNum, code: subjCode, name: name.trim(), maxMarks: Number(maxMarks) || 50, passMarks: Number(passMarks) || 25 } });
  });

  router.delete('/colleges/:collegeId/subjects/:subjectId', (req, res) => {
    db.prepare('DELETE FROM subjects WHERE id = ? AND college_id = ?').run(req.params.subjectId, req.params.collegeId);
    res.json({ success: true });
  });

  /* --------------------------------------------------------------------- */
  /* 3. PREDEFINED COLLEGE BOOK UPLOAD & RAG INDEXING (MODULES 4 & 9)      */
  /* --------------------------------------------------------------------- */

  router.get('/books', (req, res) => {
    const { collegeId, deptId, yearId, subjectId } = req.query;
    if (!collegeId) {
      return res.status(400).json({ success: false, message: 'collegeId is required to enforce college isolation.' });
    }
    let sql = `
      SELECT id, college_id as collegeId, dept_id as deptId, year_id as yearId, subject_id as subjectId,
             filename, original_name as originalName, file_size as fileSize, page_count as pageCount,
             chunk_count as chunkCount, embedding_model as embeddingModel, status, uploaded_at as uploadedAt
      FROM reference_books
      WHERE college_id = ?
    `;
    const params = [collegeId];
    if (deptId) { sql += ' AND dept_id = ?'; params.push(deptId); }
    if (yearId) { sql += ' AND year_id = ?'; params.push(yearId); }
    if (subjectId) { sql += ' AND subject_id = ?'; params.push(subjectId); }
    sql += ' ORDER BY uploaded_at DESC';

    const books = db.prepare(sql).all(...params);
    res.json({ success: true, books });
  });

  router.post('/books/upload', booksUpload.single('bookPdf'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, message: 'No PDF file uploaded.' });
      }
      const { collegeId, deptId, yearId, subjectId } = req.body;
      if (!collegeId || !deptId || !yearId || !subjectId) {
        return res.status(400).json({ success: false, message: 'collegeId, deptId, yearId, and subjectId are required.' });
      }

      const meta = await inspectPdfMetadata(req.file.path);
      if (!meta.isPdf) {
        return res.status(400).json({ success: false, message: 'Only valid PDF documents are accepted for college reference books.' });
      }

      const result = await ingestReferenceBook({
        collegeId,
        deptId,
        yearId,
        subjectId,
        filePath: req.file.path,
        originalName: req.file.originalname,
        filename: req.file.filename,
        fileSize: req.file.size
      });

      res.json({ success: true, book: result });
    } catch (err) {
      console.error('Book upload & RAG indexing error:', err);
      res.status(400).json({ success: false, message: err.message });
    }
  });

  router.get('/books/:bookId/download', (req, res) => {
    const { collegeId } = req.query;
    const book = db.prepare('SELECT * FROM reference_books WHERE id = ?').get(req.params.bookId);
    if (!book) {
      return res.status(404).json({ success: false, message: 'Reference book not found.' });
    }
    if (collegeId && book.college_id !== collegeId) {
      return res.status(403).json({ success: false, message: 'Access denied: Cross-college document access is prohibited.' });
    }
    if (!fs.existsSync(book.file_path)) {
      return res.status(404).json({ success: false, message: 'Book PDF file not found on storage.' });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${book.original_name}"`);
    fs.createReadStream(book.file_path).pipe(res);
  });

  router.post('/rag/search', async (req, res) => {
    try {
      const { collegeId, deptId, yearId, subjectId, query, topK } = req.body;
      if (!collegeId || !deptId || !yearId || !subjectId || !query) {
        return res.status(400).json({ success: false, message: 'collegeId, deptId, yearId, subjectId, and query are required.' });
      }
      const result = await retrieveRelevantChunks({ collegeId, deptId, yearId, subjectId, query, topK: topK || 4 });
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  /* --------------------------------------------------------------------- */
  /* 3B. QUESTION PAPER UPLOAD & PARSING                                   */
  /* --------------------------------------------------------------------- */

  router.get('/question-papers', (req, res) => {
    const { collegeId, subjectId, examType } = req.query;
    let sql = 'SELECT id, college_id as collegeId, subject_id as subjectId, exam_type as examType, q_number as qNumber, prompt, max_marks as maxMarks FROM question_papers WHERE 1=1';
    const params = [];
    if (collegeId) { sql += ' AND college_id = ?'; params.push(collegeId); }
    if (subjectId) { sql += ' AND subject_id = ?'; params.push(subjectId); }
    if (examType) { sql += ' AND exam_type = ?'; params.push(examType); }
    const rows = db.prepare(sql).all(...params);
    res.json({ success: true, questions: rows });
  });

  router.post('/question-papers', (req, res) => {
    const { collegeId, subjectId, examType, questions } = req.body;
    if (!collegeId || !subjectId || !Array.isArray(questions)) {
      return res.status(400).json({ success: false, message: 'collegeId, subjectId, and questions array are required.' });
    }
    db.prepare('DELETE FROM question_papers WHERE college_id = ? AND subject_id = ? AND exam_type = ?')
      .run(collegeId, subjectId, examType || 'Internal');

    const ins = db.prepare('INSERT INTO question_papers (id, college_id, subject_id, exam_type, q_number, prompt, max_marks, rubric_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    questions.forEach((q, idx) => {
      ins.run(
        `qp-${crypto.randomUUID().slice(0, 8)}`,
        collegeId,
        subjectId,
        examType || 'Internal',
        q.qNumber || `Q${idx + 1}`,
        q.prompt || `Question ${idx + 1}`,
        Number(q.maxMarks) || 10,
        '{}'
      );
    });
    res.json({ success: true, count: questions.length });
  });

  router.post('/question-papers/upload', upload.single('questionPaper'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, message: 'No question paper file uploaded.' });
      }
      const extraction = await processMultiPageAnswerSheet({
        filePath: req.file.path,
        originalFilename: req.file.originalname,
        uploadsDir
      });
      const rawText = (extraction.pages || []).map(p => p.rawText).join('\n\n');
      const parsed = parseQuestionsFromText(rawText).map((q, idx) => {
        const markMatch = (q.prompt + ' ' + q.answerText).match(/(\d+)\s*marks?/i);
        return {
          qNumber: q.qNumber || `Q${idx + 1}`,
          prompt: q.prompt && q.prompt.length > 5 ? q.prompt : (q.answerText || `Question ${idx + 1}`),
          maxMarks: markMatch ? Number(markMatch[1]) : 10
        };
      });
      res.json({
        success: true,
        fileUrl: `/uploads/${req.file.filename}`,
        rawText,
        questions: parsed
      });
    } catch (err) {
      res.status(400).json({ success: false, message: err.message });
    }
  });

  /* --------------------------------------------------------------------- */
  /* 4. FACULTY ANSWER SHEET PDF UPLOAD & EXTRACTION (MODULES 5, 6, 7, 8)  */
  /* --------------------------------------------------------------------- */

  router.get('/answer-sheets', (req, res) => {
    const { collegeId } = req.query;
    let sql = `
      SELECT a.id, a.college_id as collegeId, a.dept_id as deptId, a.year_id as yearId, a.subject_id as subjectId,
             a.student_reg as studentReg, a.student_name as studentName, a.exam_type as examType,
             a.filename, a.original_name as originalName, a.mime_type as mimeType, a.file_size as fileSize,
             a.page_count as pageCount, a.status, a.created_at as createdAt,
             c.name as collegeName, d.name as departmentName, y.label as yearLabel, s.name as subjectName
      FROM answer_sheets a
      LEFT JOIN colleges c ON c.id = a.college_id
      LEFT JOIN departments d ON d.id = a.dept_id
      LEFT JOIN academic_years y ON y.id = a.year_id
      LEFT JOIN subjects s ON s.id = a.subject_id
    `;
    const params = [];
    if (collegeId) {
      sql += ' WHERE a.college_id = ?';
      params.push(collegeId);
    }
    sql += ' ORDER BY a.created_at DESC LIMIT 50';
    const sheets = db.prepare(sql).all(...params);
    res.json({ success: true, answerSheets: sheets });
  });

  router.post('/answer-sheets/upload', upload.single('answerSheet'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, message: 'No answer sheet file uploaded.' });
      }

      const { collegeId, deptId, yearId, subjectId, studentReg, studentName, examType, minPages, uploadedBy } = req.body;
      if (!collegeId || !deptId || !yearId || !subjectId || !studentReg || !studentName) {
        return res.status(400).json({ success: false, message: 'College, Department, Year, Subject, Register No, and Student Name are required.' });
      }

      const meta = await inspectPdfMetadata(req.file.path);
      const minReq = Number(minPages) || 1;
      const maxAllowed = 42;
      if (meta.isPdf && meta.pageCount < minReq) {
        return res.status(400).json({
          success: false,
          message: `PDF has ${meta.pageCount} page(s), which is below the configured minimum of ${minReq} page(s).`
        });
      }
      if (meta.isPdf && meta.pageCount > maxAllowed) {
        return res.status(400).json({
          success: false,
          message: `PDF has ${meta.pageCount} pages; maximum supported booklet size is ${maxAllowed} pages.`
        });
      }

      const id = `sheet-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO answer_sheets (
          id, college_id, dept_id, year_id, subject_id, student_reg, student_name, exam_type,
          filename, original_name, file_path, mime_type, file_size, page_count, min_pages_required, status, uploaded_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Uploaded', ?, ?)
      `).run(
        id, collegeId, deptId, yearId, subjectId, studentReg.trim(), studentName.trim(), examType || 'Internal',
        req.file.filename, req.file.originalname, req.file.path, req.file.mimetype, req.file.size,
        meta.pageCount, minReq, uploadedBy || 'Faculty', now
      );

      db.prepare('INSERT OR IGNORE INTO students (id, college_id, dept_id, year_id, reg_no, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        `stu-${collegeId}-${studentReg.trim()}`, collegeId, deptId, yearId, studentReg.trim(), studentName.trim(), now
      );

      res.status(201).json({
        success: true,
        answerSheet: {
          id,
          collegeId,
          deptId,
          yearId,
          subjectId,
          studentReg: studentReg.trim(),
          studentName: studentName.trim(),
          examType: examType || 'Internal',
          filename: req.file.filename,
          originalName: req.file.originalname,
          fileUrl: `/uploads/${req.file.filename}`,
          isPdf: meta.isPdf,
          pageCount: meta.pageCount,
          status: 'Uploaded'
        }
      });
    } catch (err) {
      console.error('Answer sheet upload validation error:', err);
      res.status(400).json({ success: false, message: err.message });
    }
  });

  router.post('/answer-sheets/:id/extract', async (req, res) => {
    try {
      const sheet = db.prepare(`
        SELECT a.*, s.name as subjectName
        FROM answer_sheets a
        LEFT JOIN subjects s ON s.id = a.subject_id
        WHERE a.id = ?
      `).get(req.params.id);

      if (!sheet) {
        return res.status(404).json({ success: false, message: 'Answer sheet record not found.' });
      }
      if (!fs.existsSync(sheet.file_path)) {
        return res.status(404).json({ success: false, message: 'Answer sheet file missing from storage.' });
      }

      const extraction = await processMultiPageAnswerSheet({
        filePath: sheet.file_path,
        originalFilename: sheet.original_name,
        uploadsDir,
        subjectName: sheet.subjectName || ''
      });

      const now = new Date().toISOString();
      db.prepare('DELETE FROM extracted_texts WHERE answer_sheet_id = ?').run(sheet.id);
      db.prepare('DELETE FROM extracted_diagrams WHERE answer_sheet_id = ?').run(sheet.id);

      const insText = db.prepare(`
        INSERT INTO extracted_texts (id, answer_sheet_id, college_id, page_number, raw_text, edited_text, confidence, uncertain_spans_json, questions_json, engine, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const p of extraction.pages) {
        insText.run(
          `txt-${sheet.id}-p${p.pageNumber}`,
          sheet.id,
          sheet.college_id,
          p.pageNumber,
          p.rawText,
          p.editedText,
          p.confidence,
          JSON.stringify(p.uncertainSpans || []),
          JSON.stringify(extraction.questions || []),
          p.engine,
          now
        );
      }

      const insDiag = db.prepare(`
        INSERT INTO extracted_diagrams (
          id, answer_sheet_id, college_id, page_number, diagram_type, title,
          nodes_json, edges_json, relationships_json, visual_description, mermaid_code,
          coordinates_json, image_preview_url, confidence, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const d of extraction.diagrams) {
        insDiag.run(
          `${sheet.id}-${d.id}`,
          sheet.id,
          sheet.college_id,
          d.pageNumber,
          d.diagramType,
          d.title,
          JSON.stringify(d.nodes || []),
          JSON.stringify(d.edges || []),
          JSON.stringify(d.relationships || []),
          d.visualDescription || '',
          d.mermaidCode || '',
          JSON.stringify(d.coordinates || {}),
          d.imagePreviewUrl || '',
          d.confidence || 80,
          now
        );
      }

      db.prepare("UPDATE answer_sheets SET status = 'Extracted', page_count = ? WHERE id = ?").run(extraction.pageCount, sheet.id);

      res.json({ success: true, extraction });
    } catch (err) {
      console.error('Multi-page extraction error:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  router.put('/answer-sheets/:id/extraction', (req, res) => {
    const { pages, diagrams } = req.body;
    const sheet = db.prepare('SELECT id, college_id FROM answer_sheets WHERE id = ?').get(req.params.id);
    if (!sheet) {
      return res.status(404).json({ success: false, message: 'Answer sheet not found.' });
    }

    if (Array.isArray(pages)) {
      const upd = db.prepare('UPDATE extracted_texts SET edited_text = ? WHERE answer_sheet_id = ? AND page_number = ?');
      for (const p of pages) {
        upd.run(p.editedText ?? p.rawText ?? '', sheet.id, p.pageNumber);
      }
    }

    if (Array.isArray(diagrams)) {
      const updD = db.prepare('UPDATE extracted_diagrams SET diagram_type = ?, title = ?, visual_description = ?, nodes_json = ?, relationships_json = ? WHERE answer_sheet_id = ? AND page_number = ?');
      for (const d of diagrams) {
        updD.run(
          d.diagramType || 'Diagram',
          d.title || 'Diagram',
          d.visualDescription || '',
          JSON.stringify(d.nodes || []),
          JSON.stringify(d.relationships || []),
          sheet.id,
          d.pageNumber || 1
        );
      }
    }

    db.prepare("UPDATE answer_sheets SET status = 'Verified' WHERE id = ?").run(sheet.id);
    res.json({ success: true });
  });

  /* --------------------------------------------------------------------- */
  /* 5. COLLEGE-SPECIFIC RAG + GEMINI EVALUATION (MODULES 9, 10, 11, 12)   */
  /* --------------------------------------------------------------------- */

  router.post('/evaluations/run', async (req, res) => {
    try {
      const { answerSheetId, questions: customQuestions, pagesOverride, diagramsOverride } = req.body;
      const sheet = db.prepare(`
        SELECT a.*, c.name as collegeName, c.pass_threshold as passThreshold, c.total_marks as collegeTotalMarks,
               d.name as departmentName, y.label as yearLabel, s.name as subjectName, s.max_marks as subjectMaxMarks, s.pass_marks as subjectPassMarks
        FROM answer_sheets a
        JOIN colleges c ON c.id = a.college_id
        JOIN departments d ON d.id = a.dept_id
        JOIN academic_years y ON y.id = a.year_id
        JOIN subjects s ON s.id = a.subject_id
        WHERE a.id = ?
      `).get(answerSheetId);

      if (!sheet) {
        return res.status(404).json({ success: false, message: 'Answer sheet not found.' });
      }

      const dbTexts = db.prepare('SELECT * FROM extracted_texts WHERE answer_sheet_id = ? ORDER BY page_number ASC').all(sheet.id);
      const dbDiagrams = db.prepare('SELECT * FROM extracted_diagrams WHERE answer_sheet_id = ? ORDER BY page_number ASC').all(sheet.id);

      const pagesToUse = Array.isArray(pagesOverride) && pagesOverride.length > 0
        ? pagesOverride
        : dbTexts.map(t => ({
            pageNumber: t.page_number,
            rawText: t.edited_text || t.raw_text,
            confidence: t.confidence
          }));

      const diagramsToUse = Array.isArray(diagramsOverride) && diagramsOverride.length > 0
        ? diagramsOverride
        : dbDiagrams.map(d => ({
            id: d.id,
            pageNumber: d.page_number,
            diagramType: d.diagram_type,
            title: d.title,
            nodes: JSON.parse(d.nodes_json || '[]'),
            edges: JSON.parse(d.edges_json || '[]'),
            relationships: JSON.parse(d.relationships_json || '[]'),
            visualDescription: d.visual_description,
            mermaidCode: d.mermaid_code,
            imagePreviewUrl: d.image_preview_url,
            confidence: d.confidence
          }));

      const combinedText = pagesToUse.map(p => p.editedText || p.rawText || '').join('\n\n');
      const avgOcrConfidence = pagesToUse.length
        ? Math.round(pagesToUse.reduce((s, p) => s + (Number(p.confidence) || 85), 0) / pagesToUse.length)
        : 85;

      const parsedQuestions = (Array.isArray(customQuestions) && customQuestions.length > 0)
        ? customQuestions
        : parseQuestionsFromText(combinedText);

      // Default total marks from college/subject (50) distributed across questions
      const totalPaperMax = Number(sheet.subjectMaxMarks || sheet.collegeTotalMarks || 50);
      const defaultPerQMax = parsedQuestions.length > 0 ? Number((totalPaperMax / parsedQuestions.length).toFixed(1)) : 10;

      const questionResults = [];
      for (let i = 0; i < parsedQuestions.length; i++) {
        const q = parsedQuestions[i];
        const qMax = Number(q.maxMarks) || defaultPerQMax;
        // Link diagrams to question (all on page or first question if unassigned)
        const linkedDiagrams = diagramsToUse.filter((d, dIdx) =>
          d.questionNumber ? d.questionNumber === q.qNumber : (i === 0 || dIdx === i)
        );

        const qEval = await evaluateQuestionWithRAG({
          collegeId: sheet.college_id,
          deptId: sheet.dept_id,
          yearId: sheet.year_id,
          subjectId: sheet.subject_id,
          subjectName: sheet.subjectName,
          question: { ...q, maxMarks: qMax },
          diagrams: linkedDiagrams,
          ocrConfidence: avgOcrConfidence
        });
        questionResults.push(qEval);
      }

      const aiTotal = Number(questionResults.reduce((s, q) => s + q.aiMarks, 0).toFixed(1));
      const maxTotal = Number(questionResults.reduce((s, q) => s + q.maxMarks, 0).toFixed(1));
      const passMark = Number(sheet.passThreshold || sheet.subjectPassMarks || Math.ceil(maxTotal * 0.5));
      const aiResult = aiTotal >= passMark ? 'PASS' : 'FAIL';

      const evalId = `eval-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO ai_evaluations (
          id, answer_sheet_id, college_id, dept_id, year_id, subject_id,
          question_results_json, ai_total, max_total, pass_mark, ai_result, evaluation_summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        evalId, sheet.id, sheet.college_id, sheet.dept_id, sheet.year_id, sheet.subject_id,
        JSON.stringify(questionResults), aiTotal, maxTotal, passMark, aiResult,
        `Evaluated ${questionResults.length} question(s) for ${sheet.collegeName} (${sheet.subjectName}).`, now
      );

      db.prepare("UPDATE answer_sheets SET status = 'Evaluated' WHERE id = ?").run(sheet.id);

      res.json({
        success: true,
        evaluation: {
          id: evalId,
          answerSheetId: sheet.id,
          collegeId: sheet.college_id,
          collegeName: sheet.collegeName,
          departmentName: sheet.departmentName,
          yearLabel: sheet.yearLabel,
          subjectId: sheet.subject_id,
          subjectName: sheet.subjectName,
          studentReg: sheet.student_reg,
          studentName: sheet.student_name,
          examType: sheet.exam_type,
          fileUrl: `/uploads/${sheet.filename}`,
          questionResults,
          aiTotal,
          maxTotal,
          passMark,
          aiResult,
          approvalStatus: 'Draft',
          locked: false,
          createdAt: now
        }
      });
    } catch (err) {
      console.error('RAG Evaluation error:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  /* --------------------------------------------------------------------- */
  /* 6. FACULTY CORRECTIONS, AUDIT LOGS & FINAL APPROVAL (MODULES 13-15)   */
  /* --------------------------------------------------------------------- */

  router.get('/evaluations/records', (req, res) => {
    const { collegeId, approvalStatus } = req.query;
    let sql = `
      SELECT am.id, am.evaluation_id as evaluationId, am.answer_sheet_id as answerSheetId,
             am.college_id as collegeId, am.dept_id as deptId, am.year_id as yearId, am.subject_id as subjectId,
             am.student_reg as studentReg, am.student_name as studentName, am.exam_type as examType,
             am.question_marks_json as questionMarksJson, am.total_marks as totalMarks,
             am.max_marks as maxMarks, am.pass_mark as passMark, am.result_status as resultStatus,
             am.approval_status as approvalStatus, am.locked, am.approved_by as approvedBy, am.approved_at as approvedAt,
             c.name as collegeName, d.name as departmentName, y.label as yearLabel, s.name as subjectName
      FROM approved_marks am
      LEFT JOIN colleges c ON c.id = am.college_id
      LEFT JOIN departments d ON d.id = am.dept_id
      LEFT JOIN academic_years y ON y.id = am.year_id
      LEFT JOIN subjects s ON s.id = am.subject_id
      WHERE 1=1
    `;
    const params = [];
    if (collegeId) { sql += ' AND am.college_id = ?'; params.push(collegeId); }
    if (approvalStatus) { sql += ' AND am.approval_status = ?'; params.push(approvalStatus); }
    sql += ' ORDER BY am.approved_at DESC';

    const records = db.prepare(sql).all(...params).map(r => ({
      ...r,
      questionMarks: JSON.parse(r.questionMarksJson || '[]')
    }));
    res.json({ success: true, records });
  });

  router.get('/evaluations/:evalId/audit', (req, res) => {
    const corrections = db.prepare(`
      SELECT id, q_number as qNumber, original_ai_marks as originalAiMarks,
             faculty_marks as facultyMarks, reason, faculty_id as facultyId,
             faculty_name as facultyName, created_at as createdAt
      FROM faculty_corrections
      WHERE evaluation_id = ?
      ORDER BY created_at DESC
    `).all(req.params.evalId);
    res.json({ success: true, corrections });
  });

  router.post('/evaluations/:evalId/save-draft', (req, res) => {
    try {
      const { questionMarks, passMark, facultyName } = req.body;
      const aiEval = db.prepare('SELECT * FROM ai_evaluations WHERE id = ?').get(req.params.evalId);
      if (!aiEval) return res.status(404).json({ success: false, message: 'Evaluation not found.' });

      const sheet = db.prepare('SELECT * FROM answer_sheets WHERE id = ?').get(aiEval.answer_sheet_id);
      const existingApproved = db.prepare('SELECT * FROM approved_marks WHERE evaluation_id = ?').get(aiEval.id);
      if (existingApproved?.locked) {
        return res.status(400).json({ success: false, message: 'Approved marks are locked and cannot be edited as draft.' });
      }

      const qList = Array.isArray(questionMarks) ? questionMarks : JSON.parse(aiEval.question_results_json);
      const totalMarks = Number(qList.reduce((s, q) => s + Number(q.facultyMarks ?? q.aiMarks ?? 0), 0).toFixed(1));
      const pMark = Number(passMark ?? aiEval.pass_mark);
      const resultStatus = totalMarks >= pMark ? 'PASS' : 'FAIL';
      const now = new Date().toISOString();

      if (existingApproved) {
        db.prepare(`
          UPDATE approved_marks SET question_marks_json = ?, total_marks = ?, pass_mark = ?, result_status = ?, approval_status = 'Draft', approved_by = ?, approved_at = ?
          WHERE id = ?
        `).run(JSON.stringify(qList), totalMarks, pMark, resultStatus, facultyName || 'Faculty', now, existingApproved.id);
        return res.json({ success: true, recordId: existingApproved.id, totalMarks, resultStatus, approvalStatus: 'Draft' });
      }

      const recId = `mark-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(`
        INSERT INTO approved_marks (
          id, evaluation_id, answer_sheet_id, college_id, dept_id, year_id, subject_id,
          student_reg, student_name, exam_type, question_marks_json, total_marks, max_marks,
          pass_mark, result_status, approval_status, locked, approved_by, approved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', 0, ?, ?)
      `).run(
        recId, aiEval.id, aiEval.answer_sheet_id, aiEval.college_id, aiEval.dept_id, aiEval.year_id, aiEval.subject_id,
        sheet.student_reg, sheet.student_name, sheet.exam_type, JSON.stringify(qList), totalMarks, aiEval.max_total,
        pMark, resultStatus, facultyName || 'Faculty', now
      );

      res.json({ success: true, recordId: recId, totalMarks, resultStatus, approvalStatus: 'Draft' });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  router.post('/evaluations/:evalId/approve', async (req, res) => {
    try {
      const { questionMarks, corrections, passMark, facultyId, facultyName } = req.body;
      const aiEval = db.prepare('SELECT * FROM ai_evaluations WHERE id = ?').get(req.params.evalId);
      if (!aiEval) return res.status(404).json({ success: false, message: 'Evaluation not found.' });

      const sheet = db.prepare('SELECT * FROM answer_sheets WHERE id = ?').get(aiEval.answer_sheet_id);
      const existingApproved = db.prepare('SELECT * FROM approved_marks WHERE evaluation_id = ?').get(aiEval.id);
      if (existingApproved?.locked) {
        return res.status(400).json({ success: false, message: 'This evaluation version is already approved and locked.' });
      }

      const now = new Date().toISOString();
      const qList = Array.isArray(questionMarks) ? questionMarks : JSON.parse(aiEval.question_results_json);

      // Record audit trail for every AI -> Faculty mark modification
      const insCorr = db.prepare(`
        INSERT INTO faculty_corrections (id, evaluation_id, college_id, q_number, original_ai_marks, faculty_marks, reason, faculty_id, faculty_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const q of qList) {
        const aiM = Number(q.aiMarks ?? 0);
        const facM = Number(q.facultyMarks ?? aiM);
        const customReason = (corrections || []).find(c => c.qNumber === q.qNumber)?.reason || q.facultyComment || '';
        if (Math.abs(aiM - facM) > 0.01 || customReason) {
          insCorr.run(
            `corr-${crypto.randomUUID().slice(0, 8)}`,
            aiEval.id,
            aiEval.college_id,
            q.qNumber,
            aiM,
            facM,
            customReason || 'Faculty mark adjustment',
            facultyId || 'usr-fac-1',
            facultyName || 'Faculty Examiner',
            now
          );
        }
      }

      const totalMarks = Number(qList.reduce((s, q) => s + Number(q.facultyMarks ?? q.aiMarks ?? 0), 0).toFixed(1));
      const pMark = Number(passMark ?? aiEval.pass_mark);
      const resultStatus = totalMarks >= pMark ? 'PASS' : 'FAIL';

      let recordId = existingApproved?.id;
      if (existingApproved) {
        db.prepare(`
          UPDATE approved_marks
          SET question_marks_json = ?, total_marks = ?, pass_mark = ?, result_status = ?, approval_status = 'Approved', locked = 1, approved_by = ?, approved_at = ?
          WHERE id = ?
        `).run(JSON.stringify(qList), totalMarks, pMark, resultStatus, facultyName || 'Faculty Examiner', now, existingApproved.id);
      } else {
        recordId = `mark-${crypto.randomUUID().slice(0, 8)}`;
        db.prepare(`
          INSERT INTO approved_marks (
            id, evaluation_id, answer_sheet_id, college_id, dept_id, year_id, subject_id,
            student_reg, student_name, exam_type, question_marks_json, total_marks, max_marks,
            pass_mark, result_status, approval_status, locked, approved_by, approved_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Approved', 1, ?, ?)
        `).run(
          recordId, aiEval.id, aiEval.answer_sheet_id, aiEval.college_id, aiEval.dept_id, aiEval.year_id, aiEval.subject_id,
          sheet.student_reg, sheet.student_name, sheet.exam_type, JSON.stringify(qList), totalMarks, aiEval.max_total,
          pMark, resultStatus, facultyName || 'Faculty Examiner', now
        );
      }

      db.prepare("UPDATE answer_sheets SET status = 'Approved' WHERE id = ?").run(sheet.id);

      // Persist approved marks to legacy evaluations.json and sync to SSAPMS / external ERP
      syncMarkToEvaluationsJson(recordId);
      const erpResult = await syncApprovedMarkToErp(recordId);
      onEvaluationsChanged?.({ action: 'approved', recordId, totalMarks, resultStatus });

      res.json({
        success: true,
        approvedMark: {
          id: recordId,
          totalMarks,
          maxMarks: aiEval.max_total,
          passMark: pMark,
          resultStatus,
          approvalStatus: 'Approved',
          locked: true,
          approvedAt: now
        },
        erpSync: erpResult
      });
    } catch (err) {
      console.error('Approval error:', err);
      res.status(500).json({ success: false, message: err.message });
    }
  });

  /* --------------------------------------------------------------------- */
  /* 7. SPREADSHEET EXPORT (.XLSX & .CSV) (MODULE 17)                      */
  /* --------------------------------------------------------------------- */

  router.get('/evaluations/export', (req, res) => {
    const { format = 'xlsx', collegeId, subjectId, ids } = req.query;
    let sql = `
      SELECT am.*, c.name as collegeName, d.name as departmentName, y.label as yearLabel, s.name as subjectName
      FROM approved_marks am
      LEFT JOIN colleges c ON c.id = am.college_id
      LEFT JOIN departments d ON d.id = am.dept_id
      LEFT JOIN academic_years y ON y.id = am.year_id
      LEFT JOIN subjects s ON s.id = am.subject_id
      WHERE am.approval_status = 'Approved'
    `;
    const params = [];
    if (collegeId) { sql += ' AND am.college_id = ?'; params.push(collegeId); }
    if (subjectId) { sql += ' AND am.subject_id = ?'; params.push(subjectId); }
    if (ids) {
      const idList = String(ids).split(',').map(s => s.trim()).filter(Boolean);
      if (idList.length > 0) {
        sql += ` AND am.id IN (${idList.map(() => '?').join(',')})`;
        params.push(...idList);
      }
    }
    sql += ' ORDER BY am.approved_at DESC';

    const rows = db.prepare(sql).all(...params).map(r => ({
      studentName: r.student_name,
      studentReg: r.student_reg,
      collegeName: r.collegeName,
      departmentName: r.departmentName,
      yearLabel: r.yearLabel,
      subjectName: r.subjectName,
      examType: r.exam_type,
      questionMarks: JSON.parse(r.question_marks_json || '[]'),
      totalMarks: r.total_marks,
      maxMarks: r.max_marks,
      passMark: r.pass_mark,
      resultStatus: r.result_status,
      approvalStatus: r.approval_status,
      approvedAt: r.approved_at
    }));

    if (format === 'csv') {
      const buf = buildCsvBuffer(rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="evalsuite_approved_marks.csv"');
      return res.send(buf);
    }

    const buf = buildXlsxBuffer(rows, 'Approved Marks');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="evalsuite_approved_marks.xlsx"');
    return res.send(buf);
  });

  /* --------------------------------------------------------------------- */
  /* 8. CONFIGURABLE ERP INTEGRATION & AUDIT LOGS (MODULE 16)              */
  /* --------------------------------------------------------------------- */

  async function syncApprovedMarkToErp(approvedMarkId) {
    const mark = db.prepare(`
      SELECT am.*, c.name as collegeName, d.code as deptCode, y.label as yearLabel, s.code as subjectCode, s.name as subjectName
      FROM approved_marks am
      LEFT JOIN colleges c ON c.id = am.college_id
      LEFT JOIN departments d ON d.id = am.dept_id
      LEFT JOIN academic_years y ON y.id = am.year_id
      LEFT JOIN subjects s ON s.id = am.subject_id
      WHERE am.id = ?
    `).get(approvedMarkId);

    if (!mark || mark.approval_status !== 'Approved' || !mark.locked) {
      return { status: 'BLOCKED_UNAPPROVED', message: 'Only faculty-approved marks can be sent to external ERP.' };
    }

    const idempotencyKey = `erp-sync-${mark.id}`;
    const alreadySynced = db.prepare("SELECT * FROM erp_logs WHERE idempotency_key = ? AND status = 'Synced'").get(idempotencyKey);
    if (alreadySynced) {
      return { status: 'DUPLICATE_PREVENTED', message: 'Already synced to ERP (duplicate submission prevented).', logId: alreadySynced.id };
    }

    const cfg = db.prepare('SELECT * FROM erp_config WHERE college_id = ?').get(mark.college_id);
    const endpoint = cfg?.endpoint_url?.trim() || process.env.ERP_API_ENDPOINT || '';
    const payload = {
      idempotencyKey,
      studentReg: mark.student_reg,
      studentName: mark.student_name,
      collegeId: mark.college_id,
      collegeName: mark.collegeName,
      department: mark.deptCode,
      academicYear: mark.yearLabel,
      subjectCode: mark.subjectCode,
      subjectName: mark.subjectName,
      examType: mark.exam_type,
      totalMarks: mark.total_marks,
      maxMarks: mark.max_marks,
      passMark: mark.pass_mark,
      resultStatus: mark.result_status,
      approvedBy: mark.approved_by,
      approvedAt: mark.approved_at
    };

    const now = new Date().toISOString();
    const logId = `log-${crypto.randomUUID().slice(0, 8)}`;

    // If no separate external webhook URL is configured, sync directly via live SSAPMS ERP Feed (/api/evaluations -> localhost:5174)
    if (!endpoint) {
      syncMarkToEvaluationsJson(mark.id);
      db.prepare(`
        INSERT OR REPLACE INTO erp_logs (id, approved_mark_id, college_id, endpoint, payload_json, response_status, response_body, attempt_count, idempotency_key, status, created_at)
        VALUES (?, ?, ?, 'SSAPMS Live Feed (http://localhost:5174)', ?, 200, 'Approved marks published to SSAPMS ERP (/api/evaluations).', 1, ?, 'Synced', ?)
      `).run(logId, mark.id, mark.college_id, JSON.stringify(payload), idempotencyKey, now);

      return {
        status: 'Synced',
        logId,
        responseStatus: 200,
        message: 'Approved marks saved & live-synced to SSAPMS ERP (http://localhost:5174).'
      };
    }

    const maxRetries = Math.max(1, Math.min(5, Number(cfg?.retry_limit || 3)));
    let lastStatus = 0;
    let lastBody = '';
    let attempts = 0;
    let synced = false;

    const headers = {
      'Content-Type': 'application/json',
      'X-Idempotency-Key': idempotencyKey
    };
    if (cfg?.api_token) {
      const headerName = cfg.auth_header || 'Authorization';
      headers[headerName] = cfg.auth_type === 'Bearer' ? `Bearer ${cfg.api_token}` : cfg.api_token;
    }

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      attempts = attempt;
      try {
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload)
        });
        lastStatus = resp.status;
        lastBody = (await resp.text()).slice(0, 500);
        if (resp.ok) {
          synced = true;
          break;
        }
      } catch (err) {
        lastBody = err.message;
      }
    }

    const finalStatus = synced ? 'Synced' : 'Failed';
    db.prepare(`
      INSERT OR REPLACE INTO erp_logs (id, approved_mark_id, college_id, endpoint, payload_json, response_status, response_body, attempt_count, idempotency_key, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(logId, mark.id, mark.college_id, endpoint, JSON.stringify(payload), lastStatus, lastBody, attempts, idempotencyKey, finalStatus, now);

    return { status: finalStatus, attempts, responseStatus: lastStatus, responseBody: lastBody, logId };
  }

  router.get('/erp/config', (req, res) => {
    const { collegeId } = req.query;
    if (!collegeId) return res.status(400).json({ success: false, message: 'collegeId required.' });
    const cfg = db.prepare('SELECT id, college_id as collegeId, endpoint_url as endpointUrl, auth_type as authType, auth_header as authHeader, retry_limit as retryLimit, auto_sync as autoSync, updated_at as updatedAt, CASE WHEN api_token != "" THEN "Configured" ELSE "" END as tokenStatus FROM erp_config WHERE college_id = ?').get(collegeId);
    res.json({ success: true, config: cfg || { collegeId, endpointUrl: '', authType: 'Bearer', authHeader: 'Authorization', retryLimit: 3, autoSync: 0, tokenStatus: '' } });
  });

  router.put('/erp/config', (req, res) => {
    const { collegeId, endpointUrl, authType, authHeader, apiToken, retryLimit, autoSync } = req.body;
    if (!collegeId) return res.status(400).json({ success: false, message: 'collegeId required.' });
    const existing = db.prepare('SELECT * FROM erp_config WHERE college_id = ?').get(collegeId);
    const now = new Date().toISOString();
    const tokenToStore = apiToken !== undefined && apiToken !== '' ? apiToken : (existing?.api_token || '');

    if (existing) {
      db.prepare(`
        UPDATE erp_config SET endpoint_url = ?, auth_type = ?, auth_header = ?, api_token = ?, retry_limit = ?, auto_sync = ?, updated_at = ?
        WHERE college_id = ?
      `).run(endpointUrl || '', authType || 'Bearer', authHeader || 'Authorization', tokenToStore, Number(retryLimit) || 3, autoSync ? 1 : 0, now, collegeId);
    } else {
      db.prepare(`
        INSERT INTO erp_config (id, college_id, endpoint_url, auth_type, auth_header, api_token, retry_limit, auto_sync, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(`erp-${collegeId}`, collegeId, endpointUrl || '', authType || 'Bearer', authHeader || 'Authorization', tokenToStore, Number(retryLimit) || 3, autoSync ? 1 : 0, now);
    }

    res.json({ success: true });
  });

  router.post('/erp/sync/:approvedMarkId', async (req, res) => {
    const result = await syncApprovedMarkToErp(req.params.approvedMarkId);
    res.json({ success: result.status === 'Synced' || result.status === 'DUPLICATE_PREVENTED', ...result });
  });

  router.get('/erp/logs', (req, res) => {
    const { collegeId } = req.query;
    let sql = `
      SELECT el.id, el.approved_mark_id as approvedMarkId, el.college_id as collegeId, el.endpoint,
             el.response_status as responseStatus, el.response_body as responseBody, el.attempt_count as attemptCount,
             el.idempotency_key as idempotencyKey, el.status, el.created_at as createdAt,
             am.student_reg as studentReg, am.student_name as studentName, am.total_marks as totalMarks, am.max_marks as maxMarks
      FROM erp_logs el
      LEFT JOIN approved_marks am ON am.id = el.approved_mark_id
    `;
    const params = [];
    if (collegeId) { sql += ' WHERE el.college_id = ?'; params.push(collegeId); }
    sql += ' ORDER BY el.created_at DESC LIMIT 50';
    const logs = db.prepare(sql).all(...params);
    res.json({ success: true, logs });
  });

  return router;
}
