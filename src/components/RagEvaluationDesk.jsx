import React, { useState, useEffect } from "react";
import {
  CheckCircle2, AlertTriangle, BookOpen, Sparkles, Save, Lock,
  Download, RefreshCw, ChevronLeft, ChevronDown, ChevronUp, Eye, FileSpreadsheet, ExternalLink
} from "lucide-react";
import { DiagramGraphSVG } from "./DiagramVisualizer";

const methodBadge = (method, citations = []) => {
  if (method === "COLLEGE_RAG") {
    const pageInfo = citations?.[0]?.pageNumber ? ` (Pg ${citations[0].pageNumber})` : "";
    return { label: `Reference Book RAG${pageInfo}`, cls: "erp-badge-success", icon: BookOpen };
  }
  if (method === "GEMINI_CONCEPTUAL") {
    return { label: "Gemini AI Conceptual", cls: "erp-badge-primary", icon: Sparkles };
  }
  return { label: "Faculty Review Required", cls: "erp-badge-danger", icon: AlertTriangle };
};

export const RagEvaluationDesk = ({ evaluation, user, onBackToExtraction, onReEvaluate }) => {
  const [questions, setQuestions] = useState(evaluation?.questionResults || []);
  const [passMark, setPassMark] = useState(Number(evaluation?.passMark ?? 35));
  const [approvalStatus, setApprovalStatus] = useState(evaluation?.approvalStatus || "Draft");
  const [locked, setLocked] = useState(Boolean(evaluation?.locked));
  const [approvedRecordId, setApprovedRecordId] = useState(null);
  const [erpSyncInfo, setErpSyncInfo] = useState(null);
  const [expandedQ, setExpandedQ] = useState({});
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (evaluation) {
      setQuestions(evaluation.questionResults || []);
      setPassMark(Number(evaluation.passMark ?? 35));
      setApprovalStatus(evaluation.approvalStatus || "Draft");
      setLocked(Boolean(evaluation.locked));
      setApprovedRecordId(null);
      setErpSyncInfo(null);
      setStatusMsg("");
    }
  }, [evaluation]);

  if (!evaluation) {
    return (
      <div className="erp-card" style={{ padding: 30, textAlign: "center" }}>
        <h3 style={{ margin: "0 0 8px" }}>No Answer Sheet Evaluated Yet</h3>
        <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 14px" }}>
          Start from Step 1 (Question Paper) → Step 2 (Answer Sheet) to evaluate.
        </p>
        {onBackToExtraction && (
          <button type="button" className="erp-btn erp-btn-primary" onClick={onBackToExtraction}>
            Go to Evaluation Workflow
          </button>
        )}
      </div>
    );
  }

  const aiTotal = Number(questions.reduce((s, q) => s + Number(q.aiMarks || 0), 0).toFixed(1));
  const facultyTotal = Number(questions.reduce((s, q) => s + Number(q.facultyMarks ?? q.aiMarks ?? 0), 0).toFixed(1));
  const maxTotal = Number(questions.reduce((s, q) => s + Number(q.maxMarks || 0), 0).toFixed(1));
  const finalResult = facultyTotal >= passMark ? "PASS" : "FAIL";

  const handleCriterionMarkChange = (qIdx, cIdx, val) => {
    if (locked) return;
    setQuestions(prev => prev.map((q, qi) => {
      if (qi !== qIdx) return q;
      const nextCriteria = q.criteria.map((c, ci) => {
        if (ci !== cIdx) return c;
        const clamped = Math.max(0, Math.min(c.max, Number(val) || 0));
        return { ...c, facultyMarks: clamped };
      });
      const nextQTotal = Number(nextCriteria.reduce((s, c) => s + Number(c.facultyMarks ?? c.aiMarks ?? 0), 0).toFixed(1));
      return { ...q, criteria: nextCriteria, facultyMarks: Math.min(q.maxMarks, nextQTotal) };
    }));
  };

  const handleQuestionDirectMarkChange = (qIdx, val) => {
    if (locked) return;
    setQuestions(prev => prev.map((q, qi) => {
      if (qi !== qIdx) return q;
      const clamped = Math.max(0, Math.min(q.maxMarks, Number(val) || 0));
      return { ...q, facultyMarks: clamped };
    }));
  };

  const handleQuestionCommentChange = (qIdx, val) => {
    if (locked) return;
    setQuestions(prev => prev.map((q, qi) => qi === qIdx ? { ...q, overrideReason: val } : q));
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch(`/api/evaluations/${evaluation.id}/save-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionMarks: questions, passMark, facultyName: user?.name || "Faculty" })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || "Failed to save draft.");
      setApprovalStatus("Draft");
      setStatusMsg(`Draft saved (${data.totalMarks}/${maxTotal} · ${data.resultStatus}).`);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleApproveFinal = async () => {
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const corrections = questions
        .filter(q => Math.abs((q.facultyMarks ?? q.aiMarks) - q.aiMarks) > 0.01 || q.overrideReason)
        .map(q => ({ qNumber: q.qNumber, reason: q.overrideReason || "Faculty mark verification" }));

      const res = await fetch(`/api/evaluations/${evaluation.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionMarks: questions,
          corrections,
          passMark,
          facultyId: user?.id || "usr-fac-1",
          facultyName: user?.name || "Faculty Examiner"
        })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || "Approval failed.");
      setApprovalStatus("Approved");
      setLocked(true);
      setApprovedRecordId(data.approvedMark?.id);
      setErpSyncInfo(data.erpSync);
      if (data.erpSync?.status === "Pending Config") {
        setStatusMsg(`✓ Approved (${data.approvedMark.totalMarks}/${maxTotal}), but port 5000 is running an older backend process — restart "npm run dev" once to sync live to SSAPMS ERP.`);
      } else {
        setStatusMsg(`✓ Approved (${data.approvedMark.totalMarks}/${maxTotal} · ${data.approvedMark.resultStatus}) and stored in SSAPMS ERP!`);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const exportUrl = (fmt) => {
    const idParam = approvedRecordId ? `&ids=${encodeURIComponent(approvedRecordId)}` : `&collegeId=${encodeURIComponent(evaluation.collegeId)}`;
    return `/api/evaluations/export?format=${fmt}${idParam}`;
  };

  return (
    <div className="fade-in">
      {/* Compact 3-Step Flow Stepper */}
      <div className="erp-card" style={{ padding: "12px 18px", marginBottom: 16 }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3" style={{ fontSize: 13 }}>
            <span className="erp-badge erp-badge-success">✓ 1. Question Paper</span>
            <span style={{ color: "var(--text-dim)" }}>→</span>
            <span className="erp-badge erp-badge-success">✓ 2. Answer Sheet</span>
            <span style={{ color: "var(--text-dim)" }}>→</span>
            <span className="erp-badge erp-badge-primary">3. Evaluate &amp; Approve (SSAPMS ERP)</span>
          </div>
          <div className="flex items-center gap-2">
            {onBackToExtraction && (
              <button type="button" className="erp-btn erp-btn-secondary erp-btn-sm" onClick={onBackToExtraction}>
                <ChevronLeft size={14} /> Answer Sheet
              </button>
            )}
            {evaluation.fileUrl && (
              <a href={evaluation.fileUrl} target="_blank" rel="noreferrer" className="erp-btn erp-btn-secondary erp-btn-sm">
                <Eye size={14} /> View PDF
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Compact Student & Subject Summary Bar */}
      <div className="erp-card" style={{ padding: "14px 18px", marginBottom: 16 }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>
              {evaluation.studentName} <span style={{ fontFamily: "var(--font-mono)", color: "var(--primary)", fontSize: 15 }}>({evaluation.studentReg})</span>
            </h1>
            <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "2px 0 0" }}>
              {evaluation.subjectName} · {evaluation.examType} · {evaluation.collegeName}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {locked ? (
              <span className="erp-badge erp-badge-success"><Lock size={12} /> Approved &amp; Synced</span>
            ) : (
              <span className="erp-badge erp-badge-warning">{approvalStatus}</span>
            )}
          </div>
        </div>
      </div>

      {statusMsg && (
        <div style={{ padding: "10px 14px", borderRadius: 8, background: "var(--success-soft)", color: "var(--success-text)", fontSize: 13, fontWeight: 700, marginBottom: 14, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <span>{statusMsg}</span>
          {erpSyncInfo && (
            <a
              href="http://localhost:5174/examination"
              target="_blank"
              rel="noreferrer"
              className="erp-btn erp-btn-primary erp-btn-sm"
            >
              <ExternalLink size={13} /> Open SSAPMS ERP (Examination Marks)
            </a>
          )}
        </div>
      )}
      {errorMsg && (
        <div style={{ padding: "10px 14px", borderRadius: 8, background: "var(--danger-soft)", color: "var(--danger-text)", fontSize: 12.5, fontWeight: 700, marginBottom: 14 }}>
          {errorMsg}
        </div>
      )}

      {/* Clean, Compact Question Evaluation List */}
      <div className="flex flex-col gap-3" style={{ marginBottom: 18 }}>
        {questions.map((q, qIdx) => {
          const badge = methodBadge(q.evaluationMethod, q.citations);
          const BadgeIcon = badge.icon;
          const isModified = Math.abs((q.facultyMarks ?? q.aiMarks) - q.aiMarks) > 0.01;
          const isExpanded = Boolean(expandedQ[q.qNumber]);

          return (
            <div key={q.qNumber + qIdx} className="erp-card" style={{ padding: 16 }}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div style={{ flex: "1 1 360px" }}>
                  <div className="flex flex-wrap items-center gap-2" style={{ marginBottom: 4 }}>
                    <span style={{ fontWeight: 800, fontSize: 14, color: "var(--primary)" }}>{q.qNumber}</span>
                    <span className={`erp-badge ${badge.cls}`}><BadgeIcon size={11} /> {badge.label}</span>
                    {isModified && <span className="erp-badge erp-badge-warning">Edited</span>}
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 4 }}>{q.prompt}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.45 }}>
                    {q.explanation}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div style={{ textAlign: "center" }}>
                    <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 700 }}>AI</div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{q.aiMarks}/{q.maxMarks}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 700, marginBottom: 2 }}>Marks</div>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={q.maxMarks}
                      disabled={locked}
                      className="erp-input"
                      style={{ width: 72, padding: "5px 8px", fontWeight: 800, fontSize: 14, textAlign: "center" }}
                      value={q.facultyMarks ?? q.aiMarks}
                      onChange={e => handleQuestionDirectMarkChange(qIdx, e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="erp-btn erp-btn-ghost erp-btn-sm"
                    onClick={() => setExpandedQ(prev => ({ ...prev, [q.qNumber]: !prev[q.qNumber] }))}
                  >
                    {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    <span>{isExpanded ? "Hide" : "Details"}</span>
                  </button>
                </div>
              </div>

              {/* Optional Collapsible Details (Answer, Diagrams, Book Quote & Criteria Breakdown) */}
              {isExpanded && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border-subtle)" }} className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div style={{ padding: 10, borderRadius: 8, background: "var(--bg-card-alt)", fontSize: 12, whiteSpace: "pre-wrap" }}>
                      <b>Student Answer:</b>{"\n"}{q.studentAnswer || "(No text)"}
                    </div>
                    <div style={{ padding: 10, borderRadius: 8, background: "var(--bg-card-alt)", fontSize: 12 }}>
                      <b>Reference / Evidence:</b>
                      {q.citations?.length > 0 ? (
                        q.citations.map((c, ci) => (
                          <div key={ci} style={{ marginTop: 4 }}>
                            <span style={{ color: "var(--success-text)", fontWeight: 700 }}>{c.bookName} (Page {c.pageNumber}):</span>{" "}
                            <span style={{ color: "var(--text-muted)" }}>{c.quote}</span>
                          </div>
                        ))
                      ) : (
                        <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>{q.referenceAnswerSummary}</p>
                      )}
                    </div>
                  </div>

                  {q.diagrams?.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {q.diagrams.map((d, di) => (
                        <div key={di} style={{ padding: 8, borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
                          <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 4 }}>{d.title} ({d.diagramType})</div>
                          <DiagramGraphSVG nodes={d.nodes || []} edges={d.edges || []} height={135} />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                    {(q.criteria || []).map((c, cIdx) => (
                      <div key={cIdx} style={{ padding: 8, borderRadius: 6, background: "var(--bg-card-alt)", fontSize: 11 }}>
                        <div style={{ fontWeight: 700, marginBottom: 4 }}>{c.criterion}</div>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={c.max}
                            disabled={locked}
                            className="erp-input"
                            style={{ width: 54, padding: "2px 4px", fontSize: 11.5 }}
                            value={c.facultyMarks ?? c.aiMarks}
                            onChange={e => handleCriterionMarkChange(qIdx, cIdx, e.target.value)}
                          />
                          <span style={{ color: "var(--text-muted)" }}>/ {c.max}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div>
                    <input
                      className="erp-input"
                      style={{ fontSize: 12 }}
                      disabled={locked}
                      value={q.overrideReason || ""}
                      onChange={e => handleQuestionCommentChange(qIdx, e.target.value)}
                      placeholder="Optional faculty comment / mark change reason..."
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Clean Final Total, Pass/Fail & Approve -> SSAPMS ERP */}
      <div className="erp-card" style={{ padding: 18 }}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 700 }}>Final Total</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: "var(--primary)" }}>
                {facultyTotal} <span style={{ fontSize: 15, color: "var(--text-muted)" }}>/ {maxTotal}</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 700 }}>AI Suggested</div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>{aiTotal} / {maxTotal}</div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 700 }}>Pass Mark</div>
              <input
                type="number"
                disabled={locked}
                className="erp-input"
                style={{ width: 68, padding: "4px 6px", fontWeight: 700 }}
                value={passMark}
                onChange={e => setPassMark(Number(e.target.value) || 0)}
              />
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 700 }}>Result</div>
              <span className={`erp-badge ${finalResult === "PASS" ? "erp-badge-success" : "erp-badge-danger"}`} style={{ fontSize: 13 }}>
                {finalResult}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onReEvaluate && !locked && (
              <button type="button" className="erp-btn erp-btn-secondary btn-sm" onClick={onReEvaluate}>
                <RefreshCw size={14} /> Re-evaluate
              </button>
            )}
            <button type="button" className="erp-btn erp-btn-secondary" disabled={saving || locked} onClick={handleSaveDraft}>
              <Save size={15} /> Save Draft
            </button>
            <button type="button" className="erp-btn erp-btn-success" disabled={saving || locked} onClick={handleApproveFinal}>
              <CheckCircle2 size={15} /> {locked ? "Approved & Stored in SSAPMS" : "Approve Marks"}
            </button>
            <a
              href={exportUrl("xlsx")}
              className={`erp-btn erp-btn-primary erp-btn-sm ${!locked ? "opacity-60" : ""}`}
              style={{ pointerEvents: locked ? "auto" : "none" }}
            >
              <FileSpreadsheet size={14} /> Excel
            </a>
            <a
              href={exportUrl("csv")}
              className={`erp-btn erp-btn-secondary erp-btn-sm ${!locked ? "opacity-60" : ""}`}
              style={{ pointerEvents: locked ? "auto" : "none" }}
            >
              <Download size={14} /> CSV
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
