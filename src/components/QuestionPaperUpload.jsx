import React, { useState, useEffect, useRef } from "react";
import {
  FileText, UploadCloud, Plus, Trash2, ArrowRight, CheckCircle2, RefreshCw, Sparkles, BookOpen
} from "lucide-react";

export const QuestionPaperUpload = ({ user, initialData, onNextStep }) => {
  const [colleges, setColleges] = useState([]);
  const [collegeId, setCollegeId] = useState(initialData?.collegeId || user?.collegeId || "col-msec");
  const [structure, setStructure] = useState({ departments: [], years: [], subjects: [] });
  const [deptId, setDeptId] = useState(initialData?.deptId || "");
  const [yearId, setYearId] = useState(initialData?.yearId || "");
  const [subjectId, setSubjectId] = useState(initialData?.subjectId || "");
  const [examType, setExamType] = useState(initialData?.examType || "Internal");

  const [questions, setQuestions] = useState(
    initialData?.questions?.length
      ? initialData.questions
      : [
          { qNumber: "Q1", prompt: "Explain the algorithm / core concept with neat diagram.", maxMarks: 10 },
          { qNumber: "Q2", prompt: "Derive time complexity or compare key approaches with example.", maxMarks: 10 }
        ]
  );
  const [fileName, setFileName] = useState(initialData?.fileName || "");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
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

  const handleQuestionPaperFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError("");
    setFileName(file.name);

    try {
      const fd = new FormData();
      fd.append("questionPaper", file);
      const res = await fetch("/api/question-papers/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || "Failed to parse question paper.");
      if (Array.isArray(data.questions) && data.questions.length > 0) {
        setQuestions(data.questions);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleProceed = async () => {
    if (!collegeId || !deptId || !yearId || !subjectId) {
      setError("Please select College, Department, Year, and Subject.");
      return;
    }
    const validQuestions = questions.filter(q => (q.prompt || "").trim().length > 0);
    if (validQuestions.length === 0) {
      setError("Please upload a Question Paper or enter at least one question.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await fetch("/api/question-papers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collegeId, subjectId, examType, questions: validQuestions })
      });
    } catch {}
    setSaving(false);

    onNextStep({
      collegeId,
      deptId,
      yearId,
      subjectId,
      examType,
      activeSubject,
      fileName,
      questions: validQuestions
    });
  };

  return (
    <div className="fade-in">
      {/* Clean 3-Step Flow Stepper */}
      <div className="erp-card" style={{ padding: "12px 18px", marginBottom: 18 }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3" style={{ fontSize: 13 }}>
            <span className="erp-badge erp-badge-primary">1. Question Paper Upload</span>
            <span style={{ color: "var(--text-dim)" }}>→</span>
            <span className="erp-badge erp-badge-neutral">2. Answer Sheet Upload &amp; OCR</span>
            <span style={{ color: "var(--text-dim)" }}>→</span>
            <span className="erp-badge erp-badge-neutral">3. Evaluate &amp; Sync to SSAPMS ERP</span>
          </div>
          {activeSubject && (
            <span className={`erp-badge ${activeSubject.bookId ? "erp-badge-success" : "erp-badge-primary"}`}>
              {activeSubject.bookId
                ? <><BookOpen size={12} /> Reference Book Ready ({activeSubject.bookName})</>
                : <><Sparkles size={12} /> No Book Uploaded → Gemini AI Conceptual Ready</>}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3" style={{ marginBottom: 16 }}>
        <div>
          <h1 style={{ fontSize: 23, fontWeight: 800, margin: 0 }}>Step 1: Upload Question Paper</h1>
          <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "3px 0 0" }}>
            Select subject and upload the question paper PDF/image (or edit questions), then proceed to answer sheet upload.
          </p>
        </div>
      </div>

      {error && (
        <div style={{ padding: "10px 14px", borderRadius: 8, background: "var(--danger-soft)", color: "var(--danger-text)", fontSize: 12.5, marginBottom: 14 }}>
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Subject Selection */}
        <div className="erp-card" style={{ padding: 18 }}>
          <h3 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 12px" }}>Subject &amp; Exam Details</h3>
          <div style={{ marginBottom: 10 }}>
            <label className="erp-label">College</label>
            <select className="erp-input" value={collegeId} onChange={e => setCollegeId(e.target.value)}>
              {colleges.map(c => <option key={c.id} value={c.id}>{c.name} ({c.city})</option>)}
            </select>
          </div>
          <div style={{ marginBottom: 10 }}>
            <label className="erp-label">Department</label>
            <select className="erp-input" value={deptId} onChange={e => handleDeptChange(e.target.value)}>
              {structure.departments.map(d => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
            </select>
          </div>
          <div style={{ marginBottom: 10 }}>
            <label className="erp-label">Academic Year</label>
            <select className="erp-input" value={yearId} onChange={e => handleYearChange(e.target.value)}>
              {deptYears.map(y => <option key={y.id} value={y.id}>{y.label}</option>)}
            </select>
          </div>
          <div style={{ marginBottom: 10 }}>
            <label className="erp-label">Subject / Paper</label>
            <select className="erp-input" value={subjectId} onChange={e => setSubjectId(e.target.value)}>
              {yearSubjects.map(s => (
                <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="erp-label">Examination Type</label>
            <select className="erp-input" value={examType} onChange={e => setExamType(e.target.value)}>
              <option value="Internal">Internal</option>
              <option value="Semester">Semester</option>
            </select>
          </div>
        </div>

        {/* Question Paper Upload + Editable Question List */}
        <div style={{ gridColumn: "span 2" }} className="flex flex-col gap-4">
          <div className="erp-card" style={{ padding: 20, border: "2px dashed var(--border-strong)", background: "var(--bg-card-alt)", textAlign: "center" }}>
            <input
              type="file"
              ref={fileInputRef}
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              style={{ display: "none" }}
              onChange={handleQuestionPaperFile}
            />
            <UploadCloud size={28} color="var(--primary)" style={{ margin: "0 auto 8px" }} />
            <h3 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 4px" }}>Upload Question Paper (PDF or Image)</h3>
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 12px" }}>
              Automatically extracts Q1, Q2… and marks allocation, or edit questions below.
            </p>
            <button
              type="button"
              className="erp-btn erp-btn-secondary erp-btn-sm"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? <RefreshCw size={14} className="spin" /> : <FileText size={14} />}
              <span>{uploading ? "Extracting Questions…" : fileName ? `Replace (${fileName})` : "Select Question Paper File"}</span>
            </button>
          </div>

          <div className="erp-card" style={{ padding: 18 }}>
            <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
              <h3 style={{ fontSize: 14.5, fontWeight: 800, margin: 0 }}>Questions &amp; Marks ({questions.length})</h3>
              <button
                type="button"
                className="erp-btn erp-btn-secondary erp-btn-sm"
                onClick={() => setQuestions(prev => [...prev, { qNumber: `Q${prev.length + 1}`, prompt: "", maxMarks: 10 }])}
              >
                <Plus size={13} /> Add Question
              </button>
            </div>

            <div className="flex flex-col gap-2" style={{ maxHeight: 260, overflowY: "auto" }}>
              {questions.map((q, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    className="erp-input"
                    style={{ width: 65, fontWeight: 700 }}
                    value={q.qNumber}
                    onChange={e => setQuestions(prev => prev.map((x, i) => i === idx ? { ...x, qNumber: e.target.value } : x))}
                  />
                  <input
                    className="erp-input"
                    style={{ flex: 1 }}
                    placeholder="Enter question text…"
                    value={q.prompt}
                    onChange={e => setQuestions(prev => prev.map((x, i) => i === idx ? { ...x, prompt: e.target.value } : x))}
                  />
                  <input
                    type="number"
                    className="erp-input"
                    style={{ width: 72 }}
                    value={q.maxMarks}
                    title="Max Marks"
                    onChange={e => setQuestions(prev => prev.map((x, i) => i === idx ? { ...x, maxMarks: Number(e.target.value) || 10 } : x))}
                  />
                  <button
                    type="button"
                    className="erp-btn erp-btn-ghost erp-btn-sm"
                    style={{ color: "var(--danger)" }}
                    onClick={() => setQuestions(prev => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              className="erp-btn erp-btn-primary"
              style={{ width: "100%", marginTop: 14, padding: 12, fontSize: 14 }}
              disabled={saving}
              onClick={handleProceed}
            >
              <span>{saving ? "Saving Question Paper…" : "Next: Upload Student Answer Sheet"}</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
