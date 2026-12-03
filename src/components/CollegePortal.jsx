import React, { useState, useEffect, useRef } from "react";
import {
  Building2, Lock, CheckCircle2, UploadCloud, FileText, Download, RefreshCw,
  Plus, Trash2, Search, BookOpen, Layers, ShieldCheck, ArrowRight, Eye, Database
} from "lucide-react";

/**
 * Virudhunagar District College Selector + Password Modal (Module 2)
 */
export const CollegeLoginModal = ({ onSuccess, onCancel }) => {
  const [colleges, setColleges] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedCollege, setSelectedCollege] = useState(null);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/colleges")
      .then(r => r.json())
      .then(d => {
        if (d.success) setColleges(d.colleges || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = colleges.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.city.toLowerCase().includes(search.toLowerCase()) ||
    c.shortCode.toLowerCase().includes(search.toLowerCase())
  );

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!selectedCollege || !password) {
      setError("Please select a college and enter the access password.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/auth/college-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collegeId: selectedCollege.id, password })
      });
      const data = await res.json();
      if (data.success && data.user) {
        onSuccess(data.user, data.college);
      } else {
        setError(data.message || "Invalid college access password.");
      }
    } catch (err) {
      setError("Unable to reach authentication server.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 9999, background: "rgba(15, 23, 42, 0.7)",
      backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16
    }}>
      <div className="erp-card" style={{ width: "100%", maxWidth: 820, maxHeight: "90vh", overflowY: "auto", padding: 24 }}>
        <div className="flex items-start justify-between gap-3" style={{ marginBottom: 16 }}>
          <div>
            <span className="erp-badge erp-badge-primary" style={{ marginBottom: 6 }}>Virudhunagar District · Tamil Nadu</span>
            <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>College Academic Portal Login</h2>
            <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "4px 0 0" }}>
              Select your institution to manage departments, academic years, and college-specific RAG reference textbooks.
            </p>
          </div>
          <button type="button" onClick={onCancel} className="erp-btn erp-btn-secondary erp-btn-sm">
            Close
          </button>
        </div>

        <div style={{ position: "relative", marginBottom: 14 }}>
          <Search size={15} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-dim)" }} />
          <input
            className="erp-input"
            style={{ paddingLeft: 36 }}
            placeholder="Search Virudhunagar district colleges by name, code or town (Sivakasi, Virudhunagar, Rajapalayam…)"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        {loading ? (
          <div style={{ padding: 30, textAlign: "center", color: "var(--text-muted)" }}>
            <RefreshCw size={22} className="spin" style={{ margin: "0 auto 8px" }} />
            Loading Virudhunagar colleges…
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" style={{ maxHeight: 300, overflowY: "auto", marginBottom: 18, paddingRight: 4 }}>
            {filtered.map(col => {
              const active = selectedCollege?.id === col.id;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => { setSelectedCollege(col); setError(""); }}
                  style={{
                    textAlign: "left", padding: 12, borderRadius: 10, cursor: "pointer",
                    background: active ? "var(--primary-soft)" : "var(--bg-card-alt)",
                    border: `2px solid ${active ? "var(--primary)" : "var(--border-subtle)"}`
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div style={{
                        width: 34, height: 34, borderRadius: 8, background: active ? "var(--primary)" : "var(--bg-card)",
                        color: active ? "#FFFFFF" : "var(--primary)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0
                      }}>
                        <Building2 size={17} />
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-main)", lineHeight: 1.3 }}>{col.name}</div>
                        <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                          {col.shortCode} · {col.city}, {col.district}
                        </div>
                      </div>
                    </div>
                    {active && <CheckCircle2 size={16} color="var(--primary)" />}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {selectedCollege && (
          <form onSubmit={handleLogin} className="erp-card" style={{ padding: 16, background: "var(--bg-card-alt)" }}>
            <div className="flex flex-wrap items-end gap-3">
              <div style={{ flex: "1 1 240px" }}>
                <label className="erp-label">
                  Access Password for {selectedCollege.shortCode} ({selectedCollege.city})
                </label>
                <div style={{ position: "relative" }}>
                  <Lock size={15} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "var(--text-dim)" }} />
                  <input
                    type="password"
                    className="erp-input"
                    style={{ paddingLeft: 34 }}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter college password (Demo: 123456)"
                  />
                </div>
              </div>
              <button type="submit" className="erp-btn erp-btn-primary" disabled={submitting}>
                {submitting ? <RefreshCw size={15} className="spin" /> : <ArrowRight size={15} />}
                <span>{submitting ? "Verifying…" : `Enter ${selectedCollege.shortCode} Dashboard`}</span>
              </button>
            </div>
            <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: "8px 0 0" }}>
              Demo access password: <code>123456</code> (hashed on server via scrypt; configurable in Admin Console).
            </p>
            {error && (
              <div style={{ marginTop: 8, padding: "6px 10px", borderRadius: 6, background: "var(--danger-soft)", color: "var(--danger-text)", fontSize: 12 }}>
                {error}
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};

/**
 * College Dashboard: Hierarchy (Dept -> Year -> Papers) & Predefined Reference Book Upload + RAG Indexing (Modules 3 & 4)
 */
export const CollegeDashboard = ({ user }) => {
  const collegeId = user?.collegeId || "col-msec";
  const [structure, setStructure] = useState({ college: null, departments: [], years: [], subjects: [] });
  const [selectedDeptId, setSelectedDeptId] = useState("");
  const [selectedYearId, setSelectedYearId] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploadingSubjId, setUploadingSubjId] = useState("");
  const [statusBanner, setStatusBanner] = useState("");
  const [errorBanner, setErrorBanner] = useState("");

  // Add Dept / Paper forms
  const [newDeptCode, setNewDeptCode] = useState("");
  const [newDeptName, setNewDeptName] = useState("");
  const [newPaperCode, setNewPaperCode] = useState("");
  const [newPaperName, setNewPaperName] = useState("");
  const [newPaperMax, setNewPaperMax] = useState(50);

  const fileInputRef = useRef(null);
  const targetSubjectRef = useRef(null);

  const loadStructure = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/colleges/${collegeId}/structure`);
      const data = await res.json();
      if (data.success) {
        setStructure(data);
        const defaultDept = selectedDeptId && data.departments.some(d => d.id === selectedDeptId)
          ? selectedDeptId
          : (data.departments[0]?.id || "");
        setSelectedDeptId(defaultDept);
        const deptYears = data.years.filter(y => y.deptId === defaultDept);
        const defaultYear = selectedYearId && deptYears.some(y => y.id === selectedYearId)
          ? selectedYearId
          : (deptYears[0]?.id || "");
        setSelectedYearId(defaultYear);
      }
    } catch (err) {
      setErrorBanner("Failed to load college academic structure.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStructure();
  }, [collegeId]);

  const deptYears = structure.years.filter(y => y.deptId === selectedDeptId);
  useEffect(() => {
    if (deptYears.length > 0 && !deptYears.some(y => y.id === selectedYearId)) {
      setSelectedYearId(deptYears[0].id);
    }
  }, [selectedDeptId, structure.years]);

  const currentPapers = structure.subjects.filter(
    s => s.deptId === selectedDeptId && s.yearId === selectedYearId
  );

  const handleTriggerUpload = (subject) => {
    targetSubjectRef.current = subject;
    fileInputRef.current?.click();
  };

  const handleBookFileSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const subject = targetSubjectRef.current;
    if (!file || !subject) return;

    setUploadingSubjId(subject.id);
    setStatusBanner("");
    setErrorBanner("");

    try {
      const fd = new FormData();
      fd.append("bookPdf", file);
      fd.append("collegeId", collegeId);
      fd.append("deptId", selectedDeptId);
      fd.append("yearId", selectedYearId);
      fd.append("subjectId", subject.id);

      const res = await fetch("/api/books/upload", { method: "POST", body: fd });
      const data = await res.json();
      if (data.success && data.book) {
        setStatusBanner(
          `✓ "${data.book.originalName}" uploaded & indexed for ${subject.name} (${data.book.pageCount} pages, ${data.book.chunkCount} RAG chunks via ${data.book.embeddingModel}).`
        );
        await loadStructure();
      } else {
        setErrorBanner(data.message || "Reference book upload failed.");
      }
    } catch (err) {
      setErrorBanner(`Upload error: ${err.message}`);
    } finally {
      setUploadingSubjId("");
    }
  };

  const handleAddDepartment = async (e) => {
    e.preventDefault();
    if (!newDeptCode.trim() || !newDeptName.trim()) return;
    const res = await fetch(`/api/colleges/${collegeId}/departments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: newDeptCode.trim(), name: newDeptName.trim() })
    });
    const data = await res.json();
    if (data.success) {
      setNewDeptCode("");
      setNewDeptName("");
      setSelectedDeptId(data.department.id);
      await loadStructure();
    }
  };

  const handleAddPaper = async (e) => {
    e.preventDefault();
    if (!newPaperName.trim() || !selectedDeptId || !selectedYearId) return;
    const res = await fetch(`/api/colleges/${collegeId}/subjects`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deptId: selectedDeptId,
        yearId: selectedYearId,
        code: newPaperCode.trim(),
        name: newPaperName.trim(),
        maxMarks: Number(newPaperMax) || 50
      })
    });
    const data = await res.json();
    if (data.success) {
      setNewPaperCode("");
      setNewPaperName("");
      await loadStructure();
    }
  };

  const handleDeletePaper = async (subjectId) => {
    await fetch(`/api/colleges/${collegeId}/subjects/${subjectId}`, { method: "DELETE" });
    await loadStructure();
  };

  const indexedCount = structure.subjects.filter(s => Boolean(s.bookId)).length;

  return (
    <div className="fade-in">
      <div className="flex flex-wrap items-start justify-between gap-4" style={{ marginBottom: 20 }}>
        <div>
          <span className="erp-badge erp-badge-primary" style={{ marginBottom: 6 }}>
            <ShieldCheck size={12} /> Isolated College Knowledge Vault · {structure.college?.city || "Virudhunagar"}, TN
          </span>
          <h1 style={{ fontSize: 23, fontWeight: 800, margin: 0 }}>
            {structure.college?.name || user?.collegeName || "College Dashboard"}
          </h1>
          <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "4px 0 0" }}>
            Configure Departments → Academic Years → Papers &amp; upload predefined college reference PDFs for RAG evaluation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="erp-badge erp-badge-success">
            <Database size={12} /> {indexedCount} / {structure.subjects.length} Books Indexed
          </span>
          <span className="erp-badge erp-badge-neutral">Pass Mark: {structure.college?.passThreshold || 35}/{structure.college?.totalMarks || 50}</span>
        </div>
      </div>

      <input
        type="file"
        ref={fileInputRef}
        accept=".pdf"
        style={{ display: "none" }}
        onChange={handleBookFileSelected}
      />

      {statusBanner && (
        <div style={{ padding: "10px 14px", borderRadius: 8, background: "var(--success-soft)", color: "var(--success-text)", fontSize: 12.5, fontWeight: 600, marginBottom: 14 }}>
          {statusBanner}
        </div>
      )}
      {errorBanner && (
        <div style={{ padding: "10px 14px", borderRadius: 8, background: "var(--danger-soft)", color: "var(--danger-text)", fontSize: 12.5, fontWeight: 600, marginBottom: 14 }}>
          {errorBanner}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Left: Hierarchy Selector (Departments + Years) */}
        <div className="flex flex-col gap-4">
          <div className="erp-card" style={{ padding: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 800, margin: "0 0 10px", display: "flex", alignItems: "center", gap: 6 }}>
              <Layers size={16} color="var(--primary)" /> 1. Departments
            </h3>
            <div className="flex flex-col gap-1.5" style={{ marginBottom: 12 }}>
              {structure.departments.map(d => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedDeptId(d.id)}
                  style={{
                    textAlign: "left", padding: "9px 12px", borderRadius: 8, cursor: "pointer",
                    background: selectedDeptId === d.id ? "var(--primary-soft)" : "var(--bg-card-alt)",
                    border: `1px solid ${selectedDeptId === d.id ? "var(--primary)" : "var(--border-subtle)"}`,
                    color: selectedDeptId === d.id ? "var(--primary)" : "var(--text-main)",
                    fontWeight: 700, fontSize: 12.5
                  }}
                >
                  <div>{d.code}</div>
                  <div style={{ fontSize: 11, fontWeight: 500, color: "var(--text-muted)" }}>{d.name}</div>
                </button>
              ))}
            </div>

            <form onSubmit={handleAddDepartment} style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 10 }}>
              <p style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)", margin: "0 0 6px" }}>Add Department</p>
              <div className="flex gap-1.5" style={{ marginBottom: 6 }}>
                <input className="erp-input" style={{ width: 70, padding: "5px 8px", fontSize: 12 }} placeholder="Code" value={newDeptCode} onChange={e => setNewDeptCode(e.target.value)} />
                <input className="erp-input" style={{ flex: 1, padding: "5px 8px", fontSize: 12 }} placeholder="Department Name" value={newDeptName} onChange={e => setNewDeptName(e.target.value)} />
              </div>
              <button type="submit" className="erp-btn erp-btn-secondary erp-btn-sm" style={{ width: "100%" }}>
                <Plus size={13} /> Add Department
              </button>
            </form>
          </div>

          <div className="erp-card" style={{ padding: 16 }}>
            <h3 style={{ fontSize: 14, fontWeight: 800, margin: "0 0 10px", display: "flex", alignItems: "center", gap: 6 }}>
              <BookOpen size={16} color="var(--primary)" /> 2. Academic Year
            </h3>
            <div className="flex flex-col gap-1.5">
              {deptYears.map(y => (
                <button
                  key={y.id}
                  type="button"
                  onClick={() => setSelectedYearId(y.id)}
                  style={{
                    textAlign: "left", padding: "9px 12px", borderRadius: 8, cursor: "pointer",
                    background: selectedYearId === y.id ? "var(--primary-soft)" : "var(--bg-card-alt)",
                    border: `1px solid ${selectedYearId === y.id ? "var(--primary)" : "var(--border-subtle)"}`,
                    color: selectedYearId === y.id ? "var(--primary)" : "var(--text-main)",
                    fontWeight: 700, fontSize: 12.5
                  }}
                >
                  {y.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Papers & Predefined Reference Book Table */}
        <div style={{ gridColumn: "span 3" }} className="flex flex-col gap-4">
          <div className="erp-card" style={{ padding: 18 }}>
            <div className="flex flex-wrap items-center justify-between gap-3" style={{ marginBottom: 14 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>
                  Predefined College Reference Books ({currentPapers.length} Papers)
                </h3>
                <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "2px 0 0" }}>
                  Upload subject-specific PDF textbooks. RAG strictly isolates chunks by College → Dept → Year → Subject.
                </p>
              </div>
            </div>

            {loading ? (
              <div style={{ padding: 30, textAlign: "center", color: "var(--text-muted)" }}>Loading papers…</div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Paper / Subject Name</th>
                      <th>Reference Document Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentPapers.map(paper => {
                      const isUploading = uploadingSubjId === paper.id;
                      return (
                        <tr key={paper.id}>
                          <td style={{ fontFamily: "var(--font-mono)", fontWeight: 700, color: "var(--primary)" }}>{paper.code}</td>
                          <td>
                            <div style={{ fontWeight: 700 }}>{paper.name}</div>
                            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Max: {paper.maxMarks} · Pass: {paper.passMarks}</div>
                          </td>
                          <td>
                            {paper.bookId ? (
                              <div>
                                <span className="erp-badge erp-badge-success" style={{ marginBottom: 4 }}>
                                  <CheckCircle2 size={11} /> Indexed in Vector Store
                                </span>
                                <div style={{ fontSize: 11.5, fontWeight: 600 }}>{paper.bookName}</div>
                                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                                  {paper.bookPages} pages · {paper.chunkCount} chunks · {paper.embeddingModel}
                                </div>
                              </div>
                            ) : (
                              <span className="erp-badge erp-badge-warning">No Reference Book Uploaded</span>
                            )}
                          </td>
                          <td>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                className={`erp-btn erp-btn-sm ${paper.bookId ? "erp-btn-secondary" : "erp-btn-primary"}`}
                                onClick={() => handleTriggerUpload(paper)}
                                disabled={isUploading}
                              >
                                {isUploading ? <RefreshCw size={13} className="spin" /> : <UploadCloud size={13} />}
                                <span>{isUploading ? "Indexing PDF…" : paper.bookId ? "Replace PDF" : "Upload PDF"}</span>
                              </button>
                              {paper.bookId && (
                                <a
                                  href={`/api/books/${paper.bookId}/download?collegeId=${encodeURIComponent(collegeId)}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="erp-btn erp-btn-ghost erp-btn-sm"
                                >
                                  <Eye size={13} /> View / Download
                                </a>
                              )}
                              <button
                                type="button"
                                className="erp-btn erp-btn-ghost erp-btn-sm"
                                style={{ color: "var(--danger)" }}
                                onClick={() => handleDeletePaper(paper.id)}
                                title="Remove paper"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Add Configurable Paper */}
            <form onSubmit={handleAddPaper} className="flex flex-wrap items-end gap-2" style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--border-subtle)" }}>
              <div style={{ width: 110 }}>
                <label className="erp-label">Paper Code</label>
                <input className="erp-input" style={{ padding: "6px 8px", fontSize: 12 }} placeholder="CS308" value={newPaperCode} onChange={e => setNewPaperCode(e.target.value)} />
              </div>
              <div style={{ flex: "1 1 220px" }}>
                <label className="erp-label">New Paper / Subject Title</label>
                <input className="erp-input" style={{ padding: "6px 8px", fontSize: 12 }} placeholder="e.g. Paper 8 – Deep Learning" value={newPaperName} onChange={e => setNewPaperName(e.target.value)} />
              </div>
              <div style={{ width: 90 }}>
                <label className="erp-label">Max Marks</label>
                <input type="number" className="erp-input" style={{ padding: "6px 8px", fontSize: 12 }} value={newPaperMax} onChange={e => setNewPaperMax(e.target.value)} />
              </div>
              <button type="submit" className="erp-btn erp-btn-primary erp-btn-sm">
                <Plus size={14} /> Add Paper
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
