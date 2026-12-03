import React, { useState, useEffect } from "react";
import {
  Building2, Plus, Trash2, Plug, RefreshCw, Send, FileSpreadsheet, Download, CheckCircle2, KeyRound
} from "lucide-react";

/**
 * Admin College Management for Virudhunagar District Colleges (Module 2)
 */
export const AdminCollegeManager = () => {
  const [colleges, setColleges] = useState([]);
  const [name, setName] = useState("");
  const [shortCode, setShortCode] = useState("");
  const [city, setCity] = useState("Virudhunagar");
  const [password, setPassword] = useState("123456");
  const [passThreshold, setPassThreshold] = useState(35);
  const [msg, setMsg] = useState("");

  const loadColleges = async () => {
    const res = await fetch("/api/colleges");
    const data = await res.json();
    if (data.success) setColleges(data.colleges || []);
  };

  useEffect(() => {
    loadColleges();
  }, []);

  const handleAddCollege = async (e) => {
    e.preventDefault();
    if (!name.trim() || !city.trim()) return;
    const res = await fetch("/api/colleges", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, shortCode, city, district: "Virudhunagar", password, passThreshold })
    });
    const data = await res.json();
    if (data.success) {
      setName("");
      setShortCode("");
      setMsg(`Added college "${data.college.name}" with default academic hierarchy.`);
      loadColleges();
    }
  };

  const handleResetPass = async (col) => {
    const nextPass = prompt(`Enter new access password for ${col.name}:`, "123456");
    if (!nextPass) return;
    await fetch(`/api/colleges/${col.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newPassword: nextPass })
    });
    setMsg(`Updated hashed access password for ${col.shortCode}.`);
  };

  const handleDelete = async (id) => {
    await fetch(`/api/colleges/${id}`, { method: "DELETE" });
    loadColleges();
  };

  return (
    <div className="erp-card" style={{ padding: 18, marginTop: 18 }}>
      <div className="flex flex-wrap items-center justify-between gap-2" style={{ marginBottom: 14 }}>
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0, display: "flex", alignItems: "center", gap: 6 }}>
            <Building2 size={18} color="var(--primary)" /> Virudhunagar District Colleges Registry ({colleges.length})
          </h3>
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "2px 0 0" }}>
            Manage colleges, pass thresholds, and college login passwords (stored securely with scrypt hashing).
          </p>
        </div>
      </div>

      {msg && (
        <div style={{ padding: "8px 12px", borderRadius: 8, background: "var(--success-soft)", color: "var(--success-text)", fontSize: 12, marginBottom: 12 }}>
          {msg}
        </div>
      )}

      <form onSubmit={handleAddCollege} className="grid grid-cols-1 sm:grid-cols-6 gap-2" style={{ marginBottom: 14 }}>
        <input className="erp-input sm:col-span-2" placeholder="College Name" value={name} onChange={e => setName(e.target.value)} />
        <input className="erp-input" placeholder="Code (e.g. MSEC)" value={shortCode} onChange={e => setShortCode(e.target.value)} />
        <input className="erp-input" placeholder="City / Town" value={city} onChange={e => setCity(e.target.value)} />
        <input className="erp-input" type="password" placeholder="Access Password" value={password} onChange={e => setPassword(e.target.value)} />
        <button type="submit" className="erp-btn erp-btn-primary">
          <Plus size={14} /> Add College
        </button>
      </form>

      <div style={{ overflowX: "auto" }}>
        <table className="erp-table">
          <thead>
            <tr><th>Code</th><th>College Name</th><th>Location</th><th>Pass Threshold</th><th>Actions</th></tr>
          </thead>
          <tbody>
            {colleges.map(c => (
              <tr key={c.id}>
                <td style={{ fontFamily: "var(--font-mono)", fontWeight: 700, color: "var(--primary)" }}>{c.shortCode}</td>
                <td style={{ fontWeight: 600 }}>{c.name}</td>
                <td>{c.city}, {c.district}</td>
                <td>{c.passThreshold} / {c.totalMarks}</td>
                <td>
                  <div className="flex gap-1.5">
                    <button type="button" className="erp-btn erp-btn-secondary erp-btn-sm" onClick={() => handleResetPass(c)}>
                      <KeyRound size={12} /> Password
                    </button>
                    <button type="button" className="erp-btn erp-btn-ghost erp-btn-sm" style={{ color: "var(--danger)" }} onClick={() => handleDelete(c.id)}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/**
 * Configurable External ERP Integration & Batch Spreadsheet Export Console (Modules 16 & 17)
 */
export const ErpIntegrationConsole = ({ user }) => {
  const [colleges, setColleges] = useState([]);
  const [collegeId, setCollegeId] = useState(user?.collegeId || "col-msec");
  const [config, setConfig] = useState({ endpointUrl: "", authType: "Bearer", authHeader: "Authorization", apiToken: "", retryLimit: 3, autoSync: false, tokenStatus: "" });
  const [records, setRecords] = useState([]);
  const [logs, setLogs] = useState([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/colleges").then(r => r.json()).then(d => {
      if (d.success) setColleges(d.colleges || []);
    }).catch(() => {});
  }, []);

  const loadErpData = async () => {
    if (!collegeId) return;
    const [cRes, rRes, lRes] = await Promise.all([
      fetch(`/api/erp/config?collegeId=${collegeId}`).then(r => r.json()),
      fetch(`/api/evaluations/records?collegeId=${collegeId}&approvalStatus=Approved`).then(r => r.json()),
      fetch(`/api/erp/logs?collegeId=${collegeId}`).then(r => r.json())
    ]);
    if (cRes.success && cRes.config) {
      setConfig(prev => ({ ...prev, ...cRes.config, apiToken: "" }));
    }
    if (rRes.success) setRecords(rRes.records || []);
    if (lRes.success) setLogs(lRes.logs || []);
  };

  useEffect(() => {
    loadErpData();
  }, [collegeId]);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    const res = await fetch("/api/erp/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ collegeId, ...config })
    });
    const data = await res.json();
    if (data.success) {
      setMsg("ERP endpoint & authentication configuration saved.");
      loadErpData();
    }
  };

  const handleSyncRecord = async (recordId) => {
    const res = await fetch(`/api/erp/sync/${recordId}`, { method: "POST" });
    const data = await res.json();
    setMsg(`Sync result: ${data.status} — ${data.message || `HTTP ${data.responseStatus}`}`);
    loadErpData();
  };

  return (
    <div className="fade-in flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="erp-badge erp-badge-primary" style={{ marginBottom: 6 }}>Modules 16 &amp; 17 · External ERP &amp; Reports</span>
          <h1 style={{ fontSize: 23, fontWeight: 800, margin: 0 }}>ERP Integration &amp; Approved Marks Export</h1>
          <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "4px 0 0" }}>
            Only faculty-approved marks are transmitted to your external college ERP. Configure your live endpoint when ready.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select className="erp-input" style={{ width: 260, padding: "6px 10px", fontSize: 12.5 }} value={collegeId} onChange={e => setCollegeId(e.target.value)}>
            {colleges.map(c => <option key={c.id} value={c.id}>{c.shortCode} — {c.name}</option>)}
          </select>
          <a href={`/api/evaluations/export?format=xlsx&collegeId=${encodeURIComponent(collegeId)}`} className="erp-btn erp-btn-primary erp-btn-sm">
            <FileSpreadsheet size={14} /> Export Class Excel (.xlsx)
          </a>
          <a href={`/api/evaluations/export?format=csv&collegeId=${encodeURIComponent(collegeId)}`} className="erp-btn erp-btn-secondary erp-btn-sm">
            <Download size={14} /> Export CSV
          </a>
        </div>
      </div>

      {msg && (
        <div style={{ padding: "10px 14px", borderRadius: 8, background: "var(--primary-soft)", color: "var(--primary)", fontSize: 12.5, fontWeight: 700 }}>
          {msg}
        </div>
      )}

      {/* Configurable ERP Endpoint Form */}
      <form onSubmit={handleSaveConfig} className="erp-card" style={{ padding: 18 }}>
        <h3 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 12px", display: "flex", alignItems: "center", gap: 6 }}>
          <Plug size={16} color="var(--primary)" /> Configurable External ERP API Settings
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3" style={{ marginBottom: 12 }}>
          <div className="md:col-span-2">
            <label className="erp-label">External ERP Marks Webhook / REST Endpoint URL</label>
            <input
              className="erp-input"
              value={config.endpointUrl || ""}
              onChange={e => setConfig(prev => ({ ...prev, endpointUrl: e.target.value }))}
              placeholder="https://your-college-erp.edu/api/marks/ingest (leave blank until provided)"
            />
          </div>
          <div>
            <label className="erp-label">Auth Header &amp; Scheme</label>
            <div className="flex gap-1.5">
              <input className="erp-input" value={config.authHeader || "Authorization"} onChange={e => setConfig(prev => ({ ...prev, authHeader: e.target.value }))} />
              <select className="erp-input" style={{ width: 95 }} value={config.authType || "Bearer"} onChange={e => setConfig(prev => ({ ...prev, authType: e.target.value }))}>
                <option value="Bearer">Bearer</option>
                <option value="ApiKey">Raw Key</option>
              </select>
            </div>
          </div>
          <div>
            <label className="erp-label">API Token {config.tokenStatus ? `(${config.tokenStatus})` : ""}</label>
            <input
              type="password"
              className="erp-input"
              value={config.apiToken || ""}
              onChange={e => setConfig(prev => ({ ...prev, apiToken: e.target.value }))}
              placeholder="Enter ERP API secret token"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2" style={{ fontSize: 12.5, fontWeight: 600 }}>
              <input type="checkbox" checked={Boolean(config.autoSync)} onChange={e => setConfig(prev => ({ ...prev, autoSync: e.target.checked }))} />
              Auto-sync immediately when faculty approves final marks
            </label>
            <div className="flex items-center gap-1.5" style={{ fontSize: 12.5 }}>
              <span>Retries:</span>
              <input type="number" min={1} max={5} className="erp-input" style={{ width: 60, padding: "3px 6px" }} value={config.retryLimit || 3} onChange={e => setConfig(prev => ({ ...prev, retryLimit: Number(e.target.value) || 3 }))} />
            </div>
          </div>
          <button type="submit" className="erp-btn erp-btn-primary erp-btn-sm">Save ERP Configuration</button>
        </div>
      </form>

      {/* Approved Records Ready for Sync / Export */}
      <div className="erp-card" style={{ padding: 18 }}>
        <h3 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 10px" }}>Approved Student Marks ({records.length})</h3>
        {records.length === 0 ? (
          <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: 0 }}>No faculty-approved records for this college yet.</p>
        ) : (
          <table className="erp-table">
            <thead>
              <tr><th>Reg No</th><th>Student</th><th>Subject</th><th>Total</th><th>Result</th><th>Approved By</th><th>ERP Action</th></tr>
            </thead>
            <tbody>
              {records.map(r => (
                <tr key={r.id}>
                  <td style={{ fontFamily: "var(--font-mono)", fontWeight: 700 }}>{r.studentReg}</td>
                  <td style={{ fontWeight: 600 }}>{r.studentName}</td>
                  <td>{r.subjectName}</td>
                  <td><b>{r.totalMarks}</b> / {r.maxMarks}</td>
                  <td><span className={`erp-badge ${r.resultStatus === "PASS" ? "erp-badge-success" : "erp-badge-danger"}`}>{r.resultStatus}</span></td>
                  <td>{r.approvedBy}</td>
                  <td>
                    <button type="button" className="erp-btn erp-btn-secondary erp-btn-sm" onClick={() => handleSyncRecord(r.id)}>
                      <Send size={12} /> Sync to ERP
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Integration Logs */}
      <div className="erp-card" style={{ padding: 18 }}>
        <h3 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 10px" }}>ERP Transmission &amp; Idempotency Logs ({logs.length})</h3>
        {logs.length === 0 ? (
          <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: 0 }}>No ERP sync attempts recorded yet.</p>
        ) : (
          <table className="erp-table">
            <thead>
              <tr><th>Student</th><th>Endpoint</th><th>Idempotency Key</th><th>Attempts</th><th>Status</th><th>Response</th><th>Time</th></tr>
            </thead>
            <tbody>
              {logs.map(l => (
                <tr key={l.id}>
                  <td>{l.studentName} ({l.studentReg})</td>
                  <td style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{l.endpoint}</td>
                  <td style={{ fontFamily: "var(--font-mono)", fontSize: 11 }}>{l.idempotencyKey}</td>
                  <td>{l.attemptCount}</td>
                  <td><span className={`erp-badge ${l.status === "Synced" ? "erp-badge-success" : l.status === "Pending Config" ? "erp-badge-warning" : "erp-badge-danger"}`}>{l.status}</span></td>
                  <td style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{l.responseBody}</td>
                  <td style={{ fontSize: 11 }}>{new Date(l.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
