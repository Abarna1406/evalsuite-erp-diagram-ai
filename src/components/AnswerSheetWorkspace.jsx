import React, { useState, useEffect, useRef } from "react";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  UploadCloud, FileText, RefreshCw, CheckCircle2, AlertTriangle, ZoomIn, ZoomOut,
  ChevronLeft, ChevronRight, ScanLine, GitBranch, ClipboardCheck, Save, Eye, Sparkles, Plus
} from "lucide-react";
import { DiagramGraphSVG } from "./DiagramVisualizer";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Render PDF page thumbnails/previews directly in browser before upload & processing (Module 5)
 */
async function renderPdfPreviewPages(file, maxPreviewPages = 6) {
  const arrayBuf = await file.arrayBuffer();
  const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuf }).promise;
  const totalPages = pdfDoc.numPages;
  const previews = [];
  const limit = Math.min(totalPages, maxPreviewPages);

  for (let p = 1; p <= limit; p++) {
    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 1.15 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    await page.render({ canvasContext: ctx, viewport }).promise;
    previews.push({ pageNumber: p, dataUrl: canvas.toDataURL("image/png") });
  }
  return { totalPages, previews };
}

export const AnswerSheetWorkspace = ({ user, questionPaper, onEvaluationReady, onBack }) => {
  // Academic cascading selectors (Module 5)
  const [colleges, setColleges] = useState([]);
  const [collegeId, setCollegeId] = useState(questionPaper?.collegeId || user?.collegeId || "col-msec");
  const [structure, setStructure] = useState({ departments: [], years: [], subjects: [] });
  const [deptId, setDeptId] = useState(questionPaper?.deptId || "");
  const [yearId, setYearId] = useState(questionPaper?.yearId || "");
  const [subjectId, setSubjectId] = useState(questionPaper?.subjectId || "");
  const [studentReg, setStudentReg] = useState("21CS041");
  const [studentName, setStudentName] = useState("Aravind Krishnan");
  const [examType, setExamType] = useState(questionPaper?.examType || "Internal");
  const [minPages, setMinPages] = useState(1);

  // File & PDF Previews
  const [selectedFile, setSelectedFile] = useState(null);
  const [localPreviews, setLocalPreviews] = useState([]);
  const [detectedPdfPages, setDetectedPdfPages] = useState(0);
  const [fileError, setFileError] = useState("");

  // Workflow step: 'upload' | 'extracting' | 'review' | 'evaluating'
  const [stage, setStage] = useState("upload");
  const [uploadedSheet, setUploadedSheet] = useState(null);
  const [extraction, setExtraction] = useState(null);
  const [editablePages, setEditablePages] = useState([]);
  const [editableQuestions, setEditableQuestions] = useState([]);
  const [editableDiagrams, setEditableDiagrams] = useState([]);
  const [savedFlag, setSavedFlag] = useState(false);

  // Split-screen viewer controls
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [rightSection, setRightSection] = useState("unified"); // 'unified' | 'text' | 'diagrams'
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetch("/api/colleges")
      .then(r => r.json())
      .then(d => {
        if (d.success && d.colleges?.length) {
          setColleges(d.colleges);
          if (!collegeId) setCollegeId(d.colleges[0].id);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (questionPaper) {
      if (questionPaper.collegeId) setCollegeId(questionPaper.collegeId);
      if (questionPaper.deptId) setDeptId(questionPaper.deptId);
      if (questionPaper.yearId) setYearId(questionPaper.yearId);
      if (questionPaper.subjectId) setSubjectId(questionPaper.subjectId);
      if (questionPaper.examType) setExamType(questionPaper.examType);
    }
  }, [questionPaper]);

  useEffect(() => {
    if (!collegeId) return;
    fetch(`/api/colleges/${collegeId}/structure`)
      .then(r => r.json())
      .then(d => {
        if (d.success) {
          setStructure(d);
          const d0 = deptId && d.departments.some(x => x.id === deptId) ? deptId : (d.departments[0]?.id || "");
          setDeptId(d0);
          const y0 = yearId && d.years.some(x => x.id === yearId && x.deptId === d0) ? yearId : (d.years.find(y => y.deptId === d0)?.id || "");
          setYearId(y0);
          const s0 = subjectId && d.subjects.some(x => x.id === subjectId && x.yearId === y0) ? subjectId : (d.subjects.find(s => s.deptId === d0 && s.yearId === y0)?.id || "");
          setSubjectId(s0);
        }
      })
      .catch(() => {});
  }, [collegeId]);

  const deptYears = structure.years.filter(y => y.deptId === deptId);
  const yearSubjects = structure.subjects.filter(s => s.deptId === deptId && s.yearId === yearId);
  const activeSubject = yearSubjects.find(s => s.id === subjectId);

  const handleDeptChange = (nextDept) => {
    setDeptId(nextDept);
    const y0 = structure.years.find(y => y.deptId === nextDept)?.id || "";
    setYearId(y0);
    const s0 = structure.subjects.find(s => s.deptId === nextDept && s.yearId === y0)?.id || "";
    setSubjectId(s0);
  };

  const handleYearChange = (nextYear) => {
    setYearId(nextYear);
    const s0 = structure.subjects.find(s => s.deptId === deptId && s.yearId === nextYear)?.id || "";
    setSubjectId(s0);
  };

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError("");
    setLocalPreviews([]);
    setDetectedPdfPages(0);

    if (file.size === 0) {
      setFileError("Selected file is empty (0 bytes).");
      return;
    }

    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith(".pdf");
    const isImage = /\.(png|jpg|jpeg|webp|bmp|tiff)$/.test(lower);
    if (!isPdf && !isImage) {
      setFileError("Unsupported file format. Upload a scanned PDF booklet (primary) or page image (PNG/JPG/WEBP).");
      return;
    }

    setSelectedFile(file);

    if (isPdf) {
      try {
        const { totalPages, previews } = await renderPdfPreviewPages(file, 6);
        setDetectedPdfPages(totalPages);
        setLocalPreviews(previews);
        if (totalPages < minPages) {
          setFileError(`PDF contains ${totalPages} page(s), which is below minimum required pages (${minPages}). Adjust minimum pages or upload a multi-page booklet.`);
        } else if (totalPages > 42) {
          setFileError(`PDF has ${totalPages} pages; maximum supported booklet size is 42 pages.`);
        }
      } catch (err) {
        setFileError(`Corrupted or unreadable PDF: ${err.message}`);
      }
    } else {
      setDetectedPdfPages(1);
      setLocalPreviews([{ pageNumber: 1, dataUrl: URL.createObjectURL(file) }]);
    }
  };

  const handleUploadAndExtract = async () => {
    if (!selectedFile) {
      setFileError("Please upload a scanned PDF answer booklet or page image first.");
      return;
    }
    if (!collegeId || !deptId || !yearId || !subjectId || !studentReg.trim() || !studentName.trim()) {
      setFileError("Complete all academic metadata and student details before processing.");
      return;
    }

    setFileError("");
    setStage("extracting");

    try {
      // 1. Upload & validate on backend
      const fd = new FormData();
      fd.append("answerSheet", selectedFile);
      fd.append("collegeId", collegeId);
      fd.append("deptId", deptId);
      fd.append("yearId", yearId);
      fd.append("subjectId", subjectId);
      fd.append("studentReg", studentReg.trim());
      fd.append("studentName", studentName.trim());
      fd.append("examType", examType);
      fd.append("minPages", String(minPages));
      fd.append("uploadedBy", user?.name || "Faculty");

      const upRes = await fetch("/api/answer-sheets/upload", { method: "POST", body: fd });
      const upData = await upRes.json();
      if (!upData.success) {
        throw new Error(upData.message || "Answer sheet upload failed validation.");
      }
      setUploadedSheet(upData.answerSheet);

      // 2. Run Page-wise Handwritten OCR + Separate Diagram Extraction
      const exRes = await fetch(`/api/answer-sheets/${upData.answerSheet.id}/extract`, {
        method: "POST",
        headers: { "Content-Type": "application/json" }
      });
      const exData = await exRes.json();
      if (!exData.success) {
        throw new Error(exData.message || "OCR & Diagram extraction failed.");
      }

      const ext = exData.extraction;
      setExtraction(ext);
      setEditablePages(ext.pages || []);
      const extractedQs = ext.questions || [];
      if (questionPaper?.questions?.length) {
        const merged = questionPaper.questions.map((qp, idx) => {
          const matchedAns = extractedQs.find(eq => eq.qNumber?.toLowerCase() === qp.qNumber?.toLowerCase()) || extractedQs[idx];
          return {
            qNumber: qp.qNumber || `Q${idx + 1}`,
            prompt: qp.prompt,
            maxMarks: Number(qp.maxMarks) || 10,
            answerText: matchedAns?.answerText || (idx === 0 ? (ext.combinedText || "") : "")
          };
        });
        setEditableQuestions(merged);
      } else {
        setEditableQuestions(
          extractedQs.map(q => ({ ...q, maxMarks: q.maxMarks || 10 }))
        );
      }
      setEditableDiagrams(ext.diagrams || []);
      setCurrentPageIdx(0);
      setStage("review");
    } catch (err) {
      setFileError(err.message);
      setStage("upload");
    }
  };

  const handleSaveExtractionEdits = async () => {
    if (!uploadedSheet) return;
    await fetch(`/api/answer-sheets/${uploadedSheet.id}/extraction`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pages: editablePages, diagrams: editableDiagrams })
    });
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 2000);
  };

  const handleEvaluateClick = async () => {
    if (!uploadedSheet) return;
    setStage("evaluating");
    setFileError("");
    try {
      await handleSaveExtractionEdits();
      const res = await fetch("/api/evaluations/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answerSheetId: uploadedSheet.id,
          questions: editableQuestions,
          pagesOverride: editablePages,
          diagramsOverride: editableDiagrams
        })
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.message || "RAG Evaluation failed.");
      }
      onEvaluationReady(data.evaluation);
    } catch (err) {
      setFileError(err.message);
      setStage("review");
    }
  };

  const activePage = editablePages[currentPageIdx] || {};
  const activePreviewUrl = activePage.previewUrl || localPreviews[currentPageIdx]?.dataUrl || uploadedSheet?.fileUrl || "";

  if (stage === "upload" || stage === "extracting") {
    return (
      <div className="fade-in">
        {/* Clean 3-Step Flow Stepper */}
        <div className="erp-card" style={{ padding: "12px 18px", marginBottom: 18 }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3" style={{ fontSize: 13 }}>
              <span className="erp-badge erp-badge-success">✓ 1. Question Paper ({questionPaper?.questions?.length || 0} Qs)</span>
              <span style={{ color: "var(--text-dim)" }}>→</span>
              <span className="erp-badge erp-badge-primary">2. Answer Sheet Upload &amp; OCR</span>
              <span style={{ color: "var(--text-dim)" }}>→</span>
              <span className="erp-badge erp-badge-neutral">3. Evaluate &amp; Sync to SSAPMS ERP</span>
            </div>
            {onBack && (
              <button type="button" className="erp-btn erp-btn-secondary erp-btn-sm" onClick={onBack}>
                <ChevronLeft size={14} /> Change Question Paper
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3" style={{ marginBottom: 18 }}>
          <div>
            <h1 style={{ fontSize: 23, fontWeight: 800, margin: 0 }}>Step 2: Upload Student Answer Sheet</h1>
            <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "4px 0 0" }}>
              Enter student details and upload the scanned answer booklet PDF/image for OCR &amp; diagram extraction.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: Academic Metadata Form */}
          <div className="erp-card" style={{ padding: 18 }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 12px" }}>1. College &amp; Student Mapping</h3>

            <div style={{ marginBottom: 10 }}>
              <label className="erp-label">1. College (Virudhunagar District)</label>
              <select className="erp-input" value={collegeId} onChange={e => setCollegeId(e.target.value)}>
                {colleges.map(c => (
                  <option key={c.id} value={c.id}>{c.name} ({c.city})</option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: 10 }}>
              <label className="erp-label">2. Department</label>
              <select className="erp-input" value={deptId} onChange={e => handleDeptChange(e.target.value)}>
                {structure.departments.map(d => (
                  <option key={d.id} value={d.id}>{d.code} — {d.name}</option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: 10 }}>
              <label className="erp-label">3. Academic Year</label>
              <select className="erp-input" value={yearId} onChange={e => handleYearChange(e.target.value)}>
                {deptYears.map(y => (
                  <option key={y.id} value={y.id}>{y.label}</option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: 10 }}>
              <label className="erp-label">4. Subject / Paper</label>
              <select className="erp-input" value={subjectId} onChange={e => setSubjectId(e.target.value)}>
                {yearSubjects.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name} {s.bookId ? "✓ [Book Indexed]" : "(No Book)"}
                  </option>
                ))}
              </select>
              {activeSubject && (
                <div style={{ marginTop: 6, fontSize: 11.5 }}>
                  {activeSubject.bookId ? (
                    <span className="erp-badge erp-badge-success">
                      <CheckCircle2 size={11} /> RAG Book Ready: {activeSubject.bookName} ({activeSubject.chunkCount} chunks)
                    </span>
                  ) : (
                    <span className="erp-badge erp-badge-warning">
                      No college book uploaded for this subject (will use Gemini fallback / review)
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2" style={{ marginBottom: 10 }}>
              <div>
                <label className="erp-label">5. Register No.</label>
                <input className="erp-input" value={studentReg} onChange={e => setStudentReg(e.target.value)} />
              </div>
              <div>
                <label className="erp-label">7. Exam Type</label>
                <select className="erp-input" value={examType} onChange={e => setExamType(e.target.value)}>
                  <option value="Internal">Internal</option>
                  <option value="Semester">Semester</option>
                </select>
              </div>
            </div>

            <div style={{ marginBottom: 10 }}>
              <label className="erp-label">6. Student Name</label>
              <input className="erp-input" value={studentName} onChange={e => setStudentName(e.target.value)} />
            </div>

            <div>
              <label className="erp-label">Min PDF Pages (2–42 Booklet Range)</label>
              <input type="number" min={1} max={42} className="erp-input" value={minPages} onChange={e => setMinPages(Number(e.target.value) || 1)} />
              <p style={{ fontSize: 11, color: "var(--text-muted)", margin: "4px 0 0" }}>
                Recommended university booklet range: 40–42 pages (set 1–2 for single/short tests).
              </p>
            </div>
          </div>

          {/* Right: PDF Dropzone + Page Previews */}
          <div style={{ gridColumn: "span 2" }} className="flex flex-col gap-4">
            <div className="erp-card" style={{ padding: 24, textAlign: "center", border: "2px dashed var(--border-strong)", background: "var(--bg-card-alt)" }}>
              <UploadCloud size={34} color="var(--primary)" style={{ margin: "0 auto 10px" }} />
              <h3 style={{ fontSize: 16, fontWeight: 800, margin: "0 0 6px" }}>Upload Scanned PDF Answer Booklet</h3>
              <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "0 0 14px" }}>
                Primary: Multi-page PDF (2–42 pages) &middot; Secondary: Single-page PNG/JPG/WEBP scan
              </p>
              <input
                type="file"
                ref={fileInputRef}
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                style={{ display: "none" }}
                onChange={handleFileSelect}
              />
              <button type="button" className="erp-btn erp-btn-primary" onClick={() => fileInputRef.current?.click()}>
                <Plus size={15} /> Select Answer Sheet PDF / Image
              </button>

              {selectedFile && (
                <div style={{ marginTop: 14, fontSize: 12.5, fontWeight: 700, color: "var(--primary)" }}>
                  Selected: {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
                  {detectedPdfPages > 0 && ` · ${detectedPdfPages} page(s) detected`}
                </div>
              )}
            </div>

            {fileError && (
              <div style={{ padding: "10px 14px", borderRadius: 8, background: "var(--danger-soft)", color: "var(--danger-text)", fontSize: 12.5, fontWeight: 600 }}>
                <AlertTriangle size={14} style={{ display: "inline", marginRight: 6 }} />
                {fileError}
              </div>
            )}

            {localPreviews.length > 0 && (
              <div className="erp-card" style={{ padding: 16 }}>
                <h4 style={{ fontSize: 13.5, fontWeight: 700, margin: "0 0 10px" }}>
                  PDF Page Previews Before Processing (Showing {localPreviews.length} of {detectedPdfPages} pages)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {localPreviews.map(p => (
                    <div key={p.pageNumber} style={{ border: "1px solid var(--border-subtle)", borderRadius: 8, padding: 6, background: "var(--bg-card-alt)", textAlign: "center" }}>
                      <img src={p.dataUrl} alt={`Page ${p.pageNumber}`} style={{ maxHeight: 150, margin: "0 auto", objectFit: "contain", borderRadius: 4 }} />
                      <div style={{ fontSize: 11, fontWeight: 700, marginTop: 4, color: "var(--text-muted)" }}>Page {p.pageNumber}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              className="erp-btn erp-btn-primary"
              style={{ width: "100%", padding: 13, fontSize: 14 }}
              disabled={stage === "extracting" || !selectedFile || Boolean(fileError)}
              onClick={handleUploadAndExtract}
            >
              {stage === "extracting" ? <RefreshCw size={16} className="spin" /> : <ScanLine size={16} />}
              <span>
                {stage === "extracting"
                  ? "Running Multi-Page Handwritten OCR & Diagram Extraction…"
                  : "Upload & Start Handwritten OCR + Diagram Extraction"}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* --------------------------------------------------------------------- */
  /* SIDE-BY-SIDE EXTRACTION REVIEW (MODULES 6, 7 & 8)                     */
  /* --------------------------------------------------------------------- */
  return (
    <div className="fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3" style={{ marginBottom: 16 }}>
        <div>
          <span className="erp-badge erp-badge-success" style={{ marginBottom: 6 }}>
            <CheckCircle2 size={12} /> Modules 6–8 · Unified Extraction Verification
          </span>
          <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>
            {uploadedSheet?.studentName} ({uploadedSheet?.studentReg}) — {activeSubject?.name || "Answer Booklet"}
          </h1>
          <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "3px 0 0" }}>
            {extraction?.pageCount} page(s) · Avg OCR Confidence: {extraction?.avgConfidence}% · {editableDiagrams.length} diagram(s) detected
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="erp-btn erp-btn-secondary erp-btn-sm" onClick={() => setStage("upload")}>
            Upload Another
          </button>
          <button type="button" className="erp-btn erp-btn-secondary erp-btn-sm" onClick={handleSaveExtractionEdits}>
            <Save size={14} /> {savedFlag ? "Saved!" : "Save Corrections"}
          </button>
          <button
            type="button"
            className="erp-btn erp-btn-primary"
            disabled={stage === "evaluating"}
            onClick={handleEvaluateClick}
          >
            {stage === "evaluating" ? <RefreshCw size={15} className="spin" /> : <Sparkles size={15} />}
            <span>{stage === "evaluating" ? "Evaluating with College RAG…" : "EVALUATE ANSWER SHEET"}</span>
          </button>
        </div>
      </div>

      {fileError && (
        <div style={{ padding: "10px 14px", borderRadius: 8, background: "var(--danger-soft)", color: "var(--danger-text)", fontSize: 12.5, marginBottom: 14 }}>
          {fileError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* LEFT PANEL: Original PDF / Handwritten Page with Page Nav & Zoom */}
        <div className="erp-card" style={{ padding: 16 }}>
          <div className="flex flex-wrap items-center justify-between gap-2" style={{ marginBottom: 12 }}>
            <h3 style={{ fontSize: 14.5, fontWeight: 800, margin: 0 }}>
              Original Answer Sheet (Page {currentPageIdx + 1} of {editablePages.length || 1})
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="erp-btn erp-btn-secondary erp-btn-sm"
                disabled={currentPageIdx === 0}
                onClick={() => setCurrentPageIdx(i => Math.max(0, i - 1))}
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                className="erp-btn erp-btn-secondary erp-btn-sm"
                disabled={currentPageIdx >= editablePages.length - 1}
                onClick={() => setCurrentPageIdx(i => Math.min(editablePages.length - 1, i + 1))}
              >
                <ChevronRight size={14} />
              </button>
              <button type="button" className="erp-btn erp-btn-secondary erp-btn-sm" onClick={() => setZoom(z => Math.max(60, z - 20))}>
                <ZoomOut size={14} />
              </button>
              <span style={{ fontSize: 12, fontWeight: 700, minWidth: 42, textAlign: "center" }}>{zoom}%</span>
              <button type="button" className="erp-btn erp-btn-secondary erp-btn-sm" onClick={() => setZoom(z => Math.min(200, z + 20))}>
                <ZoomIn size={14} />
              </button>
            </div>
          </div>

          <div style={{
            height: 560, overflow: "auto", borderRadius: 8, background: "var(--bg-card-alt)",
            border: "1px solid var(--border-subtle)", display: "flex", justifyContent: "center", alignItems: "flex-start", padding: 12
          }}>
            {activePreviewUrl ? (
              <img
                src={activePreviewUrl}
                alt={`Answer sheet page ${currentPageIdx + 1}`}
                style={{ width: `${zoom}%`, maxWidth: "none", borderRadius: 4, boxShadow: "0 2px 8px rgba(0,0,0,0.15)" }}
              />
            ) : (
              <div style={{ padding: 40, color: "var(--text-muted)", fontSize: 13 }}>
                PDF preview image unavailable; inspect text in the right panel or open original PDF.
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Separate Text Extraction (Section A) & Diagram Extraction (Section B) */}
        <div className="erp-card" style={{ padding: 16 }}>
          <div className="flex flex-wrap items-center justify-between gap-2" style={{ marginBottom: 12 }}>
            <h3 style={{ fontSize: 14.5, fontWeight: 800, margin: 0 }}>Extracted Content (Editable Before Evaluation)</h3>
            <div className="flex gap-1">
              {[
                { id: "unified", label: "Unified View" },
                { id: "text", label: "Section A: Text" },
                { id: "diagrams", label: `Section B: Diagrams (${editableDiagrams.length})` }
              ].map(t => (
                <button
                  key={t.id}
                  type="button"
                  className={`erp-btn erp-btn-sm ${rightSection === t.id ? "erp-btn-primary" : "erp-btn-secondary"}`}
                  onClick={() => setRightSection(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ height: 560, overflowY: "auto", paddingRight: 4 }} className="flex flex-col gap-4">
            {/* SECTION A: EXTRACTED TEXT */}
            {(rightSection === "unified" || rightSection === "text") && (
              <div style={{ border: "1px solid var(--border-subtle)", borderRadius: 10, padding: 14, background: "var(--bg-card-alt)" }}>
                <div className="flex items-center justify-between gap-2" style={{ marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: "var(--primary)" }}>
                    SECTION A — HANDWRITTEN TEXT EXTRACTION (Page {activePage.pageNumber || 1})
                  </span>
                  <span className={`erp-badge ${(activePage.confidence || 0) >= 70 ? "erp-badge-success" : "erp-badge-warning"}`}>
                    {activePage.confidence || 0}% OCR Confidence · {activePage.engine}
                  </span>
                </div>

                <textarea
                  className="erp-input"
                  style={{ height: 170, fontFamily: "var(--font-mono)", fontSize: 12, lineHeight: 1.55 }}
                  value={activePage.editedText ?? activePage.rawText ?? ""}
                  onChange={e => {
                    const val = e.target.value;
                    setEditablePages(prev => prev.map((p, idx) => idx === currentPageIdx ? { ...p, editedText: val } : p));
                  }}
                />

                {activePage.uncertainSpans?.length > 0 && (
                  <div style={{ marginTop: 8, padding: 8, borderRadius: 6, background: "var(--warning-soft)", fontSize: 11.5 }}>
                    <b style={{ color: "var(--warning-text)" }}>⚠ Uncertain Handwriting (Verify Manually — Not Auto-Guessed):</b>
                    <div className="flex flex-wrap gap-1.5" style={{ marginTop: 4 }}>
                      {activePage.uncertainSpans.map((u, idx) => (
                        <span key={idx} className="erp-badge erp-badge-warning" style={{ fontFamily: "var(--font-mono)" }}>
                          "{u.text}" ({u.conf}%)
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ marginTop: 12 }}>
                  <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700 }}>Segmented Questions &amp; Max Marks ({editableQuestions.length})</span>
                    <button
                      type="button"
                      className="erp-btn erp-btn-secondary erp-btn-sm"
                      onClick={() => setEditableQuestions(q => [...q, { qNumber: `Q${q.length + 1}`, prompt: `Question ${q.length + 1}`, answerText: "", maxMarks: 10 }])}
                    >
                      <Plus size={12} /> Add Question
                    </button>
                  </div>
                  <div className="flex flex-col gap-2">
                    {editableQuestions.map((q, qIdx) => (
                      <div key={qIdx} style={{ padding: 10, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
                        <div className="flex items-center gap-2" style={{ marginBottom: 6 }}>
                          <input
                            className="erp-input"
                            style={{ width: 64, padding: "4px 6px", fontSize: 12, fontWeight: 700 }}
                            value={q.qNumber}
                            onChange={e => setEditableQuestions(prev => prev.map((x, i) => i === qIdx ? { ...x, qNumber: e.target.value } : x))}
                          />
                          <input
                            className="erp-input"
                            style={{ flex: 1, padding: "4px 8px", fontSize: 12 }}
                            value={q.prompt}
                            placeholder="Question prompt..."
                            onChange={e => setEditableQuestions(prev => prev.map((x, i) => i === qIdx ? { ...x, prompt: e.target.value } : x))}
                          />
                          <input
                            type="number"
                            className="erp-input"
                            style={{ width: 68, padding: "4px 6px", fontSize: 12 }}
                            value={q.maxMarks}
                            title="Max marks"
                            onChange={e => setEditableQuestions(prev => prev.map((x, i) => i === qIdx ? { ...x, maxMarks: Number(e.target.value) || 10 } : x))}
                          />
                        </div>
                        <textarea
                          className="erp-input"
                          rows={2}
                          style={{ fontSize: 12 }}
                          value={q.answerText}
                          onChange={e => setEditableQuestions(prev => prev.map((x, i) => i === qIdx ? { ...x, answerText: e.target.value } : x))}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* SECTION B: SEPARATE IMAGE & DIAGRAM EXTRACTION */}
            {(rightSection === "unified" || rightSection === "diagrams") && (
              <div style={{ border: "1px solid var(--border-subtle)", borderRadius: 10, padding: 14, background: "var(--bg-card-alt)" }}>
                <div className="flex items-center justify-between gap-2" style={{ marginBottom: 10 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: "var(--primary)" }}>
                    SECTION B — IMAGE, DIAGRAM &amp; FLOWCHART EXTRACTION ({editableDiagrams.length})
                  </span>
                  <span className="erp-badge erp-badge-neutral">Original Drawing Preserved</span>
                </div>

                {editableDiagrams.length === 0 ? (
                  <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: 0 }}>
                    No distinct diagrams detected automatically. Add a diagram entry or verify handwritten text above.
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {editableDiagrams.map((diag, dIdx) => (
                      <div key={diag.id || dIdx} style={{ padding: 12, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
                        <div className="flex flex-wrap items-center justify-between gap-2" style={{ marginBottom: 8 }}>
                          <div className="flex items-center gap-2">
                            <GitBranch size={15} color="var(--primary)" />
                            <span style={{ fontWeight: 800, fontSize: 13 }}>{diag.title}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="erp-badge erp-badge-primary">{diag.diagramType}</span>
                            <span className="erp-badge erp-badge-neutral">Page {diag.pageNumber}</span>
                            <span className="erp-badge erp-badge-success">{diag.confidence}% Conf</span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3" style={{ marginBottom: 10 }}>
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted)", marginBottom: 4 }}>Original Student Drawing (Preserved)</div>
                            {diag.imagePreviewUrl ? (
                              <img src={diag.imagePreviewUrl} alt={diag.title} style={{ maxHeight: 165, width: "100%", objectFit: "contain", borderRadius: 6, border: "1px solid var(--border-subtle)" }} />
                            ) : (
                              <div style={{ padding: 20, fontSize: 11.5, color: "var(--text-muted)" }}>Linked to PDF Page {diag.pageNumber}</div>
                            )}
                          </div>
                          <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted)", marginBottom: 4 }}>Reconstructed Diagram Structure</div>
                            <DiagramGraphSVG nodes={diag.nodes || []} edges={diag.edges || []} height={165} />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" style={{ fontSize: 12, marginBottom: 8 }}>
                          <div style={{ padding: 8, borderRadius: 6, background: "var(--bg-card-alt)" }}>
                            <b>Nodes / Objects:</b> {(diag.nodes || []).map(n => n.label || n).join(", ") || (diag.detectedObjects || []).join(", ")}
                          </div>
                          <div style={{ padding: 8, borderRadius: 6, background: "var(--bg-card-alt)" }}>
                            <b>Relationships:</b> {(diag.relationships || []).join(" · ") || "Sequential flow"}
                          </div>
                        </div>

                        <label className="erp-label">Structured Visual Description (Editable)</label>
                        <textarea
                          className="erp-input"
                          rows={2}
                          style={{ fontSize: 12 }}
                          value={diag.visualDescription || ""}
                          onChange={e => setEditableDiagrams(prev => prev.map((x, i) => i === dIdx ? { ...x, visualDescription: e.target.value } : x))}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
