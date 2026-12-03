import React, { useState, useEffect, useMemo, useRef } from "react";
import Tesseract from "tesseract.js";
import {
  LayoutDashboard, Upload as UploadIcon, ScanLine, ClipboardCheck, GraduationCap,
  BarChart3, Users, Database, Plug, User, Bell, Search, ChevronDown, LogOut,
  Settings, FileText, CheckCircle2, XCircle, Clock, TrendingUp, Download,
  Filter, MoreHorizontal, Eye, EyeOff, Lock, Activity, Building2, BookOpen, Link2,
  RefreshCw, AlertTriangle, ChevronRight, Menu, X, Plus, Pencil, Trash2,
  Mail, Award, PieChart as PieChartIcon, FileCheck2, UploadCloud, ShieldCheck,
  KeyRound, ArrowUpRight, ArrowDownRight, ChevronLeft, SlidersHorizontal,
  Sun, Moon, Copy, Check, Sparkles, HelpCircle, School, Zap, ArrowRight,
  Shield, CheckCircle, GitBranch, Network, Share2, Layers, Cpu
} from "lucide-react";
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from "recharts";
import {
  analyzeDiagramFromImage,
  buildMermaidCode,
  generateSampleDiagramFile
} from "./utils/diagramAnalyzer";
import {
  AnnotatedImageOverlay,
  DiagramGraphSVG
} from "./components/DiagramVisualizer";
import { CollegeLoginModal, CollegeDashboard } from "./components/CollegePortal";
import { QuestionPaperUpload } from "./components/QuestionPaperUpload";
import { AnswerSheetWorkspace } from "./components/AnswerSheetWorkspace";
import { RagEvaluationDesk } from "./components/RagEvaluationDesk";
import { AdminCollegeManager, ErpIntegrationConsole } from "./components/ErpAndAdminPanel";

/* ----------------------------------------------------------------------- */
/* DESIGN TOKENS & STYLES (ACADEMIC UNIVERSITY ERP THEME)                  */
/* ----------------------------------------------------------------------- */

const GlobalStyles = ({ theme = "light" }) => {
  const isDark = theme === "dark";

  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap');

      :root {
        --font-main: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        --font-mono: 'JetBrains Mono', ui-monospace, monospace;
      }

      .erp-theme {
        --primary: ${isDark ? "#3B82F6" : "#1D4ED8"};
        --primary-hover: ${isDark ? "#60A5FA" : "#1E40AF"};
        --primary-soft: ${isDark ? "rgba(59, 130, 246, 0.15)" : "rgba(29, 78, 216, 0.08)"};
        --primary-border: ${isDark ? "rgba(59, 130, 246, 0.3)" : "rgba(29, 78, 216, 0.2)"};

        --bg-page: ${isDark ? "#0B0F19" : "#F8FAFC"};
        --bg-sidebar: ${isDark ? "#0F172A" : "#FFFFFF"};
        --bg-card: ${isDark ? "#111827" : "#FFFFFF"};
        --bg-card-alt: ${isDark ? "#1E293B" : "#F1F5F9"};
        --bg-input: ${isDark ? "#1E293B" : "#FFFFFF"};

        --border-subtle: ${isDark ? "#1E293B" : "#E2E8F0"};
        --border-strong: ${isDark ? "#334155" : "#CBD5E1"};

        --text-main: ${isDark ? "#F8FAFC" : "#0F172A"};
        --text-muted: ${isDark ? "#94A3B8" : "#475569"};
        --text-dim: ${isDark ? "#64748B" : "#94A3B8"};

        --success: #10B981;
        --success-soft: ${isDark ? "rgba(16, 185, 129, 0.15)" : "#ECFDF5"};
        --success-text: ${isDark ? "#34D399" : "#065F46"};

        --warning: #F59E0B;
        --warning-soft: ${isDark ? "rgba(245, 158, 11, 0.15)" : "#FFFBEB"};
        --warning-text: ${isDark ? "#FBBF24" : "#92400E"};

        --danger: #EF4444;
        --danger-soft: ${isDark ? "rgba(239, 68, 68, 0.15)" : "#FEF2F2"};
        --danger-text: ${isDark ? "#F87171" : "#991B1B"};

        --accent-gold: #D97706;
        --accent-gold-soft: ${isDark ? "rgba(217, 119, 6, 0.15)" : "#FEF3C7"};

        font-family: var(--font-main);
        background-color: var(--bg-page);
        color: var(--text-main);
        min-height: 100vh;
        -webkit-font-smoothing: antialiased;
      }

      .erp-theme * {
        box-sizing: border-box;
      }

      /* Subtle university paper watermark / rule grid */
      .erp-grid-bg {
        background-color: var(--bg-page);
        background-image: ${
          isDark
            ? "radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px)"
            : "radial-gradient(#CBD5E1 0.75px, transparent 0.75px)"
        };
        background-size: 20px 20px;
      }

      .erp-card {
        background: var(--bg-card);
        border: 1px solid var(--border-subtle);
        border-radius: 12px;
        box-shadow: ${
          isDark
            ? "0 4px 12px -2px rgba(0, 0, 0, 0.4)"
            : "0 1px 3px 0 rgba(0, 0, 0, 0.05), 0 1px 2px -1px rgba(0, 0, 0, 0.05)"
        };
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }

      .erp-card-hover:hover {
        border-color: var(--primary-border);
        box-shadow: ${
          isDark
            ? "0 8px 24px -4px rgba(0, 0, 0, 0.5)"
            : "0 10px 15px -3px rgba(0, 0, 0, 0.06), 0 4px 6px -4px rgba(0, 0, 0, 0.05)"
        };
      }

      .erp-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        font-weight: 600;
        font-size: 13.5px;
        border-radius: 8px;
        cursor: pointer;
        border: 1px solid transparent;
        transition: all 0.15s ease;
        padding: 8px 16px;
        line-height: 1.25;
        white-space: nowrap;
        font-family: var(--font-main);
      }
      .erp-btn:active { transform: scale(0.98); }
      .erp-btn:disabled { opacity: 0.5; cursor: not-allowed; }

      .erp-btn-primary {
        background: var(--primary);
        color: #FFFFFF;
      }
      .erp-btn-primary:hover:not(:disabled) {
        background: var(--primary-hover);
        box-shadow: 0 4px 12px rgba(29, 78, 216, 0.25);
      }

      .erp-btn-secondary {
        background: var(--bg-card);
        color: var(--text-main);
        border-color: var(--border-strong);
      }
      .erp-btn-secondary:hover:not(:disabled) {
        background: var(--bg-card-alt);
        border-color: var(--text-muted);
      }

      .erp-btn-ghost {
        background: transparent;
        color: var(--text-muted);
      }
      .erp-btn-ghost:hover:not(:disabled) {
        background: var(--primary-soft);
        color: var(--primary);
      }

      .erp-btn-success {
        background: var(--success);
        color: #FFFFFF;
      }
      .erp-btn-success:hover:not(:disabled) {
        background: #059669;
      }

      .erp-btn-danger {
        background: var(--danger-soft);
        color: var(--danger-text);
        border-color: rgba(239, 68, 68, 0.3);
      }
      .erp-btn-danger:hover:not(:disabled) {
        background: rgba(239, 68, 68, 0.25);
      }

      .erp-btn-sm {
        padding: 5px 10px;
        font-size: 12px;
        border-radius: 6px;
      }

      .erp-input {
        width: 100%;
        border: 1px solid var(--border-strong);
        border-radius: 8px;
        padding: 9px 12px;
        font-size: 13.5px;
        background: var(--bg-input);
        color: var(--text-main);
        outline: none;
        transition: all 0.15s ease;
        font-family: var(--font-main);
      }
      .erp-input:focus {
        border-color: var(--primary);
        box-shadow: 0 0 0 3px var(--primary-soft);
      }
      .erp-input::placeholder {
        color: var(--text-dim);
      }

      .erp-label {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--text-muted);
        margin-bottom: 5px;
        display: block;
      }

      .erp-badge {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11.5px;
        font-weight: 600;
        padding: 3px 8px;
        border-radius: 6px;
        border: 1px solid transparent;
        line-height: 1;
      }
      .erp-badge-success { background: var(--success-soft); color: var(--success-text); border-color: rgba(16, 185, 129, 0.2); }
      .erp-badge-warning { background: var(--warning-soft); color: var(--warning-text); border-color: rgba(245, 158, 11, 0.2); }
      .erp-badge-danger { background: var(--danger-soft); color: var(--danger-text); border-color: rgba(239, 68, 68, 0.2); }
      .erp-badge-primary { background: var(--primary-soft); color: var(--primary); border-color: var(--primary-border); }
      .erp-badge-neutral { background: var(--bg-card-alt); color: var(--text-muted); border-color: var(--border-subtle); }

      .erp-sidebar-link {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 12px;
        border-radius: 8px;
        font-size: 13.5px;
        font-weight: 500;
        color: var(--text-muted);
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .erp-sidebar-link:hover {
        background: var(--primary-soft);
        color: var(--primary);
      }
      .erp-sidebar-link.active {
        background: var(--primary);
        color: #FFFFFF;
        font-weight: 600;
      }

      .erp-table {
        width: 100%;
        border-collapse: collapse;
      }
      .erp-table th {
        position: sticky;
        top: 0;
        background: var(--bg-card-alt);
        text-align: left;
        font-size: 11px;
        font-weight: 700;
        color: var(--text-muted);
        text-transform: uppercase;
        letter-spacing: 0.05em;
        padding: 10px 14px;
        border-bottom: 1px solid var(--border-subtle);
      }
      .erp-table td {
        padding: 12px 14px;
        font-size: 13px;
        color: var(--text-main);
        border-bottom: 1px solid var(--border-subtle);
      }
      .erp-table tbody tr:hover {
        background: var(--primary-soft);
      }

      .erp-progress {
        height: 8px;
        border-radius: 999px;
        background: var(--border-subtle);
        overflow: hidden;
      }
      .erp-progress > div {
        height: 100%;
        border-radius: 999px;
        transition: width 0.4s ease;
      }

      .spin { animation: erpSpin 1s linear infinite; }
      @keyframes erpSpin { to { transform: rotate(360deg); } }

      .fade-in { animation: erpFadeIn 0.3s ease both; }
      @keyframes erpFadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }

      .erp-pulse-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #10B981;
        position: relative;
        display: inline-block;
      }
      .erp-pulse-dot::after {
        content: '';
        position: absolute;
        inset: -3px;
        border-radius: 50%;
        background: rgba(16, 185, 129, 0.45);
        animation: erpPulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
      }
      @keyframes erpPulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0; transform: scale(1.8); }
      }

      .login-split-container {
        display: grid;
        grid-template-columns: 1fr;
        max-width: 1120px;
        width: 100%;
        margin: 0 auto;
        gap: 28px;
        align-items: stretch;
      }
      @media (min-width: 920px) {
        .login-split-container {
          grid-template-columns: 1.15fr 1fr;
          gap: 36px;
        }
      }
    `}</style>
  );
};

/* ----------------------------------------------------------------------- */
/* CREDENTIALS & DEMO USERS (TAMIL / ENGLISH FRIENDLY HELPER)              */
/* ----------------------------------------------------------------------- */

const DEMO_ACCOUNTS = [
  {
    role: "Faculty",
    title: "👨‍🏫 Faculty (பேராசிரியர்)",
    name: "Dr. S. Meenakshi",
    dept: "Computer Science & Engineering",
    email: "faculty@evalsuite.edu",
    password: "faculty123",
    badge: "Evaluation & Grading"
  },
  {
    role: "Student",
    title: "🎓 Student (மாணவர்)",
    name: "Aravind Krishnan",
    dept: "Reg No: 21CS041 · Sem 5",
    email: "student@evalsuite.edu",
    password: "student123",
    badge: "Results & Report Card"
  },
  {
    role: "College",
    title: "🏛️ College (கல்லூரி)",
    name: "Virudhunagar District Colleges",
    dept: "Department · Year · Reference Books",
    email: "college@virudhunagar.edu",
    password: "",
    badge: "RAG Knowledge Vault"
  },
  {
    role: "Admin",
    title: "🛡️ Admin (தேர்வு கட்டுப்பாட்டாளர்)",
    name: "Rita Fernandez",
    dept: "Controller of Examinations",
    email: "admin@evalsuite.edu",
    password: "admin123",
    badge: "Console & ERP Sync"
  }
];

const NAV = [
  { key: "college", label: "College Books & Dept", icon: Building2, group: "College Setup", forRoles: ["College", "Admin"] },
  { key: "faculty", label: "Faculty Dashboard", icon: LayoutDashboard, group: "Overview", forRoles: ["Faculty", "Admin"] },
  { key: "question-paper", label: "1. Question Paper Upload", icon: FileCheck2, group: "Evaluation", forRoles: ["Faculty", "Admin"] },
  { key: "answer-pdf", label: "2. Answer Sheet Upload", icon: FileText, group: "Evaluation", forRoles: ["Faculty", "Admin"] },
  { key: "rag-eval", label: "3. Evaluate & SSAPMS Sync", icon: Sparkles, group: "Evaluation", forRoles: ["Faculty", "Admin"] },
  { key: "upload", label: "Quick Scan / Diagram", icon: UploadIcon, group: "Diagram Lab", forRoles: ["Faculty", "Admin"] },
  { key: "ocr", label: "OCR & Diagram View", icon: ScanLine, group: "Diagram Lab", forRoles: ["Faculty", "Admin"] },
  { key: "evaluate", label: "Diagram Evaluator", icon: ClipboardCheck, group: "Diagram Lab", forRoles: ["Faculty", "Admin"] },
  { key: "student", label: "Student Portal", icon: GraduationCap, group: "Student View", forRoles: ["Student", "Faculty", "Admin"] },
  { key: "analytics", label: "Analytics", icon: BarChart3, group: "Insights", forRoles: ["Faculty", "Admin"] },
  { key: "admin", label: "Admin & Colleges", icon: Users, group: "Administration", forRoles: ["Admin"] },
  { key: "knowledge", label: "Knowledge Base", icon: Database, group: "Administration", forRoles: ["Faculty", "College", "Admin"] },
  { key: "erp", label: "ERP & Excel Export", icon: Plug, group: "Administration", forRoles: ["Faculty", "College", "Admin"] },
  { key: "profile", label: "Profile & Settings", icon: User, group: "Account", forRoles: ["Faculty", "Student", "College", "Admin"] },
];

/* ----------------------------------------------------------------------- */
/* SHARED UI COMPONENTS                                                    */
/* ----------------------------------------------------------------------- */

const Badge = ({ tone = "neutral", children, icon: Icon }) => (
  <span className={`erp-badge erp-badge-${tone}`}>{Icon && <Icon size={12} />}{children}</span>
);

const statusTone = (status) => ({
  Approved: "success", Active: "success", Success: "success", Indexed: "success",
  Pending: "warning", "Indexing…": "warning", Suspended: "warning",
  Flagged: "danger", Failed: "danger", Rejected: "danger",
}[status] || "neutral");

const Btn = ({ variant = "primary", size, icon: Icon, children, className = "", ...rest }) => (
  <button className={`erp-btn erp-btn-${variant} ${size === "sm" ? "erp-btn-sm" : ""} ${className}`} {...rest}>
    {Icon && <Icon size={15} />}{children}
  </button>
);

const StatCard = ({ label, value, delta, up, icon: Icon, tone = "primary" }) => (
  <div className="erp-card erp-card-hover" style={{ padding: 18 }}>
    <div className="flex items-start justify-between">
      <div>
        <p style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>{label}</p>
        <p style={{ fontSize: 24, fontWeight: 800, color: "var(--text-main)", marginTop: 6, letterSpacing: "-0.02em" }}>{value}</p>
      </div>
      <div style={{
        width: 38, height: 38, borderRadius: 8,
        background: tone === "success" ? "var(--success-soft)" : tone === "warning" ? "var(--warning-soft)" : "var(--primary-soft)",
        display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0
      }}>
        <Icon size={19} color={tone === "success" ? "var(--success)" : tone === "warning" ? "var(--warning)" : "var(--primary)"} />
      </div>
    </div>
    {delta && (
      <div className="flex items-center gap-1" style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: up ? "var(--success)" : "var(--danger)" }}>
        {up ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
        {delta}
        <span style={{ color: "var(--text-dim)", fontWeight: 400, marginLeft: 2 }}>vs previous cycle</span>
      </div>
    )}
  </div>
);

const PageHeader = ({ eyebrow, title, subtitle, children }) => (
  <div className="flex items-start justify-between flex-wrap gap-4" style={{ marginBottom: 20 }}>
    <div>
      {eyebrow && (
        <div className="flex items-center gap-2" style={{ marginBottom: 4 }}>
          <span style={{ width: 12, height: 2, background: "var(--primary)", display: "inline-block", borderRadius: 2 }} />
          <p style={{ fontSize: 11.5, fontWeight: 700, color: "var(--primary)", letterSpacing: "0.05em", textTransform: "uppercase" }}>{eyebrow}</p>
        </div>
      )}
      <h1 style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.015em", color: "var(--text-main)", margin: 0 }}>{title}</h1>
      {subtitle && <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4, maxWidth: 680, lineHeight: 1.5 }}>{subtitle}</p>}
    </div>
    <div className="flex items-center gap-2">{children}</div>
  </div>
);

const SectionCard = ({ title, action, children, style }) => (
  <div className="erp-card" style={{ padding: 18, ...style }}>
    {title && (
      <div className="flex items-center justify-between" style={{ marginBottom: 14 }}>
        <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--text-main)", margin: 0 }}>{title}</h3>
        {action}
      </div>
    )}
    {children}
  </div>
);

const Avatar = ({ name = "User", size = 32 }) => {
  const initials = name.split(" ").map(w => w[0]).slice(0, 2).join("");
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%",
      background: "linear-gradient(135deg, #1E3A8A, #2563EB)",
      color: "#FFFFFF",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.38, fontWeight: 700, flexShrink: 0,
      border: "1.5px solid var(--border-subtle)"
    }}>{initials}</div>
  );
};

/* ----------------------------------------------------------------------- */
/* LOGIN PAGE                                                              */
/* ----------------------------------------------------------------------- */

const LoginPage = ({ onLogin, theme, toggleTheme }) => {
  const [role, setRole] = useState("Faculty");
  const [email, setEmail] = useState("faculty@evalsuite.edu");
  const [password, setPassword] = useState("faculty123");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [showCollegeModal, setShowCollegeModal] = useState(false);

  const handleRoleSelect = (selectedRole) => {
    setRole(selectedRole);
    setErrorMsg("");
    if (selectedRole === "College") {
      setShowCollegeModal(true);
      return;
    }
    const matched = DEMO_ACCOUNTS.find(a => a.role === selectedRole);
    if (matched) {
      setEmail(matched.email);
      setPassword(matched.password);
    }
  };

  const activeAccount = useMemo(() => {
    return DEMO_ACCOUNTS.find(a => a.role === role) || DEMO_ACCOUNTS[0];
  }, [role]);

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!email || !password) {
      setErrorMsg("Please enter both email and password.");
      return;
    }
    setLoading(true);
    setErrorMsg("");

    try {
      // Connect to real backend /api/auth/login
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, role })
      });
      const data = await res.json();

      if (data.success && data.user) {
        onLogin(data.user);
      } else {
        // Fallback demo matching
        const match = DEMO_ACCOUNTS.find(a => a.email.toLowerCase() === email.toLowerCase() && a.password === password);
        if (match) {
          onLogin({ name: match.name, role: match.role, email: match.email, dept: match.dept });
        } else {
          setErrorMsg(data.message || "Invalid credentials. Please verify your email and password.");
        }
      }
    } catch (err) {
      // Backend offline fallback
      const match = DEMO_ACCOUNTS.find(a => a.email.toLowerCase() === email.toLowerCase());
      if (match) {
        onLogin({ name: match.name, role: match.role, email: match.email, dept: match.dept });
      } else {
        onLogin({
          name: role === "Admin" ? "Rita Fernandez" : role === "Student" ? "Aravind Krishnan" : "Dr. S. Meenakshi",
          role,
          email,
          dept: role === "Admin" ? "Office of the CoE" : role === "Student" ? "Reg No: 21CS041 · Sem 5" : "Computer Science & Engineering"
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="erp-theme erp-grid-bg fade-in" style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      {/* Top Navbar Header */}
      <header style={{
        height: 64, borderBottom: "1px solid var(--border-subtle)", background: "var(--bg-card)",
        display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 28px",
        position: "sticky", top: 0, zIndex: 30
      }}>
        <div className="flex items-center gap-3">
          <div style={{
            width: 38, height: 38, borderRadius: 10,
            background: "linear-gradient(135deg, #1D4ED8, #3B82F6)",
            display: "flex", alignItems: "center", justifyContent: "center", color: "#fff",
            boxShadow: "0 2px 8px rgba(29, 78, 216, 0.35)"
          }}>
            <School size={20} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 style={{ fontSize: 16, fontWeight: 800, margin: 0, color: "var(--text-main)", letterSpacing: "-0.01em" }}>
                EvalSuite ERP
              </h1>
              <span className="erp-badge erp-badge-primary" style={{ fontSize: 10, padding: "2px 6px" }}>
                v2.5 Enterprise
              </span>
            </div>
            <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
              University Autonomous Examination Evaluation Suite
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2" style={{
            padding: "4px 10px", borderRadius: 20, background: "var(--bg-card-alt)",
            border: "1px solid var(--border-subtle)", fontSize: 12, color: "var(--text-muted)"
          }}>
            <span className="erp-pulse-dot" />
            <span style={{ fontWeight: 600, color: "var(--text-main)" }}>CoE Gateway:</span> Active
          </div>

          <button
            onClick={toggleTheme}
            className="erp-btn erp-btn-secondary erp-btn-sm"
            title="Toggle Light/Dark Theme"
            style={{ borderRadius: 8, padding: "7px 12px" }}
          >
            {theme === "dark" ? <Sun size={14} color="#F59E0B" /> : <Moon size={14} color="#64748B" />}
            <span style={{ fontSize: 12.5 }}>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "40px 20px" }}>
        <div className="login-split-container">

          {/* Left Column: University Platform Showcase */}
          <div style={{
            display: "flex", flexDirection: "column", justifyContent: "space-between",
            padding: "36px 32px", borderRadius: 16,
            background: theme === "dark"
              ? "linear-gradient(145deg, rgba(30, 41, 59, 0.7) 0%, rgba(15, 23, 42, 0.9) 100%)"
              : "linear-gradient(145deg, #EFF6FF 0%, #DBEAFE 100%)",
            border: `1px solid ${theme === "dark" ? "rgba(59, 130, 246, 0.25)" : "rgba(29, 78, 216, 0.15)"}`,
            boxShadow: theme === "dark" ? "0 12px 36px rgba(0, 0, 0, 0.3)" : "0 8px 24px rgba(29, 78, 216, 0.08)",
            position: "relative", overflow: "hidden"
          }}>
            {/* Ambient decorative glow */}
            <div style={{
              position: "absolute", top: -80, right: -80, width: 220, height: 220,
              background: "radial-gradient(circle, rgba(59, 130, 246, 0.25) 0%, transparent 70%)",
              borderRadius: "50%", pointerEvents: "none"
            }} />

            <div>
              <div className="flex items-center gap-2" style={{ marginBottom: 14 }}>
                <span style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  padding: "4px 10px", borderRadius: 20,
                  background: theme === "dark" ? "rgba(59, 130, 246, 0.2)" : "rgba(29, 78, 216, 0.1)",
                  color: "var(--primary)", fontSize: 11.5, fontWeight: 700, letterSpacing: "0.03em"
                }}>
                  <Sparkles size={13} />
                  OFFICIAL EXAMINATION PORTAL
                </span>
                <span style={{ fontSize: 11.5, color: "var(--text-dim)", fontWeight: 500 }}>
                  AY 2025–2026
                </span>
              </div>

              <h2 style={{
                fontSize: 26, fontWeight: 800, lineHeight: 1.25, letterSpacing: "-0.02em",
                color: "var(--text-main)", margin: "0 0 12px 0"
              }}>
                Intelligent Examination Evaluation &amp; Marks Governance
              </h2>
              <p style={{
                fontSize: 13.5, lineHeight: 1.6, color: "var(--text-muted)", margin: "0 0 26px 0"
              }}>
                Autonomous institutional ERP streamlining handwritten paper scanning, rubric-guided evaluation, and real-time university marks ledger synchronization.
              </p>

              {/* 3 Pillar Cards */}
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{
                  display: "flex", gap: 14, alignItems: "flex-start", padding: "14px 16px",
                  borderRadius: 12, background: "var(--bg-card)",
                  border: "1px solid var(--border-subtle)"
                }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: 10, background: "var(--primary-soft)",
                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                    color: "var(--primary)"
                  }}>
                    <ScanLine size={19} />
                  </div>
                  <div>
                    <h4 style={{ fontSize: 13.5, fontWeight: 700, margin: "0 0 2px 0", color: "var(--text-main)" }}>
                      Tesseract-Powered OCR Paper Ingestion
                    </h4>
                    <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0, lineHeight: 1.45 }}>
                      Automated question segmentation, student roll indexing, and rapid handwriting digitization.
                    </p>
                  </div>
                </div>

                <div style={{
                  display: "flex", gap: 14, alignItems: "flex-start", padding: "14px 16px",
                  borderRadius: 12, background: "var(--bg-card)",
                  border: "1px solid var(--border-subtle)"
                }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: 10,
                    background: theme === "dark" ? "rgba(16, 185, 129, 0.15)" : "#ECFDF5",
                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                    color: "#10B981"
                  }}>
                    <ClipboardCheck size={19} />
                  </div>
                  <div>
                    <h4 style={{ fontSize: 13.5, fontWeight: 700, margin: "0 0 2px 0", color: "var(--text-main)" }}>
                      Rubric-Calibrated Valuation &amp; Grading
                    </h4>
                    <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0, lineHeight: 1.45 }}>
                      Standardized AI-assisted grading aligned with official university answer keys and step-marking schemes.
                    </p>
                  </div>
                </div>

                <div style={{
                  display: "flex", gap: 14, alignItems: "flex-start", padding: "14px 16px",
                  borderRadius: 12, background: "var(--bg-card)",
                  border: "1px solid var(--border-subtle)"
                }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: 10,
                    background: theme === "dark" ? "rgba(245, 158, 11, 0.15)" : "#FFFBEB",
                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                    color: "#F59E0B"
                  }}>
                    <ShieldCheck size={19} />
                  </div>
                  <div>
                    <h4 style={{ fontSize: 13.5, fontWeight: 700, margin: "0 0 2px 0", color: "var(--text-main)" }}>
                      Instant CoE Ledger &amp; Student Result Sync
                    </h4>
                    <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0, lineHeight: 1.45 }}>
                      Direct export to institutional databases with complete cryptographic audit trails.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Institutional Metrics Bar */}
            <div style={{
              marginTop: 26, paddingTop: 18, borderTop: "1px solid var(--border-subtle)",
              display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, textAlign: "center"
            }}>
              <div>
                <p style={{ fontSize: 18, fontWeight: 800, margin: 0, color: "var(--primary)" }}>24,500+</p>
                <p style={{ fontSize: 11, color: "var(--text-dim)", margin: "2px 0 0", fontWeight: 600 }}>Scripts Evaluated</p>
              </div>
              <div>
                <p style={{ fontSize: 18, fontWeight: 800, margin: 0, color: "#10B981" }}>99.4%</p>
                <p style={{ fontSize: 11, color: "var(--text-dim)", margin: "2px 0 0", fontWeight: 600 }}>OCR Accuracy</p>
              </div>
              <div>
                <p style={{ fontSize: 18, fontWeight: 800, margin: 0, color: "var(--text-main)" }}>Zero</p>
                <p style={{ fontSize: 11, color: "var(--text-dim)", margin: "2px 0 0", fontWeight: 600 }}>Marks Tampering</p>
              </div>
            </div>
          </div>

          {/* Right Column: Clean, High-End Sign-In Card */}
          <div className="erp-card" style={{
            padding: "36px 32px", display: "flex", flexDirection: "column", justifyContent: "space-between",
            borderRadius: 16
          }}>
            <div>
              <div style={{ marginBottom: 20 }}>
                <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
                  <h3 style={{ fontSize: 21, fontWeight: 800, margin: 0, color: "var(--text-main)", letterSpacing: "-0.015em" }}>
                    Sign in to Portal
                  </h3>
                  <Badge tone="primary" icon={ShieldCheck}>Secure 256-bit</Badge>
                </div>
                <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
                  Select your role to access evaluation tools, results or CoE console.
                </p>
              </div>

              {errorMsg && (
                <div style={{
                  padding: "10px 14px", borderRadius: 8, background: "var(--danger-soft)",
                  color: "var(--danger-text)", fontSize: 12.5, marginBottom: 16,
                  border: "1px solid rgba(239, 68, 68, 0.2)", display: "flex", alignItems: "center", gap: 8
                }}>
                  <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Three Types of Login Cards: 1. Student, 2. Faculty, 3. College (+ Admin CoE shortcut) */}
              <div style={{ marginBottom: 16 }}>
                <label className="erp-label" style={{ marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span>Select Login Portal</span>
                  <button
                    type="button"
                    onClick={() => handleRoleSelect("Admin")}
                    style={{
                      background: role === "Admin" ? "var(--primary-soft)" : "none",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 6,
                      padding: "2px 8px",
                      fontSize: 11,
                      fontWeight: 700,
                      color: role === "Admin" ? "var(--primary)" : "var(--text-muted)",
                      cursor: "pointer"
                    }}
                  >
                    🛡️ Admin / CoE
                  </button>
                </label>
                <div style={{
                  display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8,
                  padding: 4, background: "var(--bg-card-alt)", borderRadius: 10,
                  border: "1px solid var(--border-subtle)"
                }}>
                  {[
                    { id: "Student", label: "1. Student", icon: "🎓", sub: "Results & Scripts" },
                    { id: "Faculty", label: "2. Faculty", icon: "👨‍🏫", sub: "RAG Evaluator" },
                    { id: "College", label: "3. College", icon: "🏛️", sub: "Virudhunagar Portal" }
                  ].map(tab => {
                    const isSelected = role === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => handleRoleSelect(tab.id)}
                        style={{
                          padding: "10px 6px", borderRadius: 8, border: isSelected ? "1.5px solid var(--primary)" : "1.5px solid transparent",
                          background: isSelected ? "var(--bg-card)" : "transparent",
                          boxShadow: isSelected ? "0 2px 8px rgba(0,0,0,0.08)" : "none",
                          color: isSelected ? "var(--primary)" : "var(--text-muted)",
                          cursor: "pointer", transition: "all 0.15s ease",
                          display: "flex", flexDirection: "column", alignItems: "center", gap: 3
                        }}
                      >
                        <span style={{ fontSize: 18 }}>{tab.icon}</span>
                        <span style={{ fontSize: 12.5, fontWeight: isSelected ? 800 : 600 }}>{tab.label}</span>
                        <span style={{ fontSize: 10, color: isSelected ? "var(--primary)" : "var(--text-dim)", fontWeight: 500 }}>
                          {tab.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {role === "College" && (
                <div style={{ marginBottom: 16, padding: 14, borderRadius: 10, background: "var(--primary-soft)", border: "1px solid var(--primary-border)", textAlign: "center" }}>
                  <p style={{ fontSize: 12.5, fontWeight: 700, margin: "0 0 8px", color: "var(--primary)" }}>
                    Virudhunagar District Colleges · Isolated RAG Book Vault
                  </p>
                  <Btn variant="primary" style={{ width: "100%" }} icon={Building2} onClick={() => setShowCollegeModal(true)}>
                    Select Virudhunagar College &amp; Sign In
                  </Btn>
                </div>
              )}

              {/* Active Persona Pill Info */}
              <div style={{
                marginBottom: 18, padding: "10px 14px", borderRadius: 10,
                background: "var(--primary-soft)", border: "1px solid var(--primary-border)",
                display: "flex", alignItems: "center", justifyContent: "space-between"
              }}>
                <div className="flex items-center gap-2.5">
                  <Avatar name={activeAccount.name} size={30} />
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text-main)", lineHeight: 1.2 }}>
                      {activeAccount.name}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      {activeAccount.dept}
                    </div>
                  </div>
                </div>
                <Badge tone="primary">{activeAccount.badge}</Badge>
              </div>

              {/* Login Form */}
              <form onSubmit={handleSubmit}>
                <div style={{ marginBottom: 14 }}>
                  <label className="erp-label">Institutional Email ID</label>
                  <div style={{ position: "relative" }}>
                    <div style={{
                      position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)",
                      color: "var(--text-muted)", pointerEvents: "none", display: "flex"
                    }}>
                      <Mail size={16} />
                    </div>
                    <input
                      type="email"
                      className="erp-input"
                      placeholder="e.g. faculty@evalsuite.edu"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      style={{ paddingLeft: 38 }}
                      required
                    />
                  </div>
                </div>

                <div style={{ marginBottom: 16 }}>
                  <div className="flex justify-between items-center" style={{ marginBottom: 5 }}>
                    <label className="erp-label" style={{ margin: 0 }}>Password</label>
                    <button
                      type="button"
                      onClick={() => setShowForgotModal(true)}
                      style={{
                        background: "none", border: "none", padding: 0,
                        fontSize: 12, color: "var(--primary)", fontWeight: 600, cursor: "pointer"
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div style={{ position: "relative" }}>
                    <div style={{
                      position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)",
                      color: "var(--text-muted)", pointerEvents: "none", display: "flex"
                    }}>
                      <Lock size={16} />
                    </div>
                    <input
                      type={showPassword ? "text" : "password"}
                      className="erp-input"
                      placeholder="Enter password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      style={{ paddingLeft: 38, paddingRight: 40 }}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(p => !p)}
                      title={showPassword ? "Hide password" : "Show password"}
                      style={{
                        position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
                        background: "none", border: "none", color: "var(--text-muted)",
                        cursor: "pointer", display: "flex", alignItems: "center", padding: 4
                      }}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {/* Remember Me Checkbox */}
                <div className="flex items-center justify-between" style={{ marginBottom: 20 }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 12.5, color: "var(--text-muted)" }}>
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={e => setRememberMe(e.target.checked)}
                      style={{ accentColor: "var(--primary)", cursor: "pointer" }}
                    />
                    <span>Remember on this workstation</span>
                  </label>
                  <span style={{ fontSize: 11.5, color: "var(--text-dim)" }}>Auto-fill enabled</span>
                </div>

                {/* Sign In Button */}
                <Btn
                  variant="primary"
                  style={{
                    width: "100%", padding: "12px", fontSize: 14, fontWeight: 700,
                    borderRadius: 10, letterSpacing: "0.01em"
                  }}
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <RefreshCw size={17} className="spin" />
                      <span>Verifying Institutional Credentials…</span>
                    </>
                  ) : (
                    <>
                      <span>Sign in to {role} Portal</span>
                      <ArrowRight size={17} />
                    </>
                  )}
                </Btn>
              </form>
            </div>

            {/* Footer Trust Badge */}
            <div style={{
              marginTop: 22, paddingTop: 16, borderTop: "1px solid var(--border-subtle)",
              display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8
            }}>
              <div className="flex items-center gap-1.5" style={{ fontSize: 11.5, color: "var(--text-dim)" }}>
                <Shield size={13} color="#10B981" />
                <span>Protected by Institutional SSO &amp; TLS 1.3</span>
              </div>
              <span style={{ fontSize: 11.5, color: "var(--text-dim)" }}>
                Exam Cell Helpdesk: ext 4021
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div style={{
          position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 20
        }}>
          <div className="erp-card fade-in" style={{ maxWidth: 440, width: "100%", padding: 24, borderRadius: 14 }}>
            <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
              <div className="flex items-center gap-2">
                <KeyRound size={18} color="var(--primary)" />
                <h3 style={{ fontSize: 16, fontWeight: 800, margin: 0 }}>Credential Assistance</h3>
              </div>
              <button
                onClick={() => setShowForgotModal(false)}
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)" }}
              >
                <X size={18} />
              </button>
            </div>
            <p style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.5, marginBottom: 16 }}>
              For institutional security, password reset requests are handled directly by the Office of the Controller of Examinations:
            </p>
            <div style={{
              padding: 12, borderRadius: 8, background: "var(--bg-card-alt)",
              fontSize: 12.5, color: "var(--text-main)", marginBottom: 18, lineHeight: 1.6
            }}>
              <div><b>CoE Office:</b> coe@evalsuite.edu</div>
              <div><b>Campus Helpline:</b> +91 (044) 2235-8000</div>
              <div><b>Location:</b> Examination Cell Block, Ground Floor</div>
            </div>
            <Btn variant="primary" style={{ width: "100%" }} onClick={() => setShowForgotModal(false)}>
              Got it, return to login
            </Btn>
          </div>
        </div>
      )}

      {showCollegeModal && (
        <CollegeLoginModal
          onCancel={() => { setShowCollegeModal(false); setRole("Faculty"); }}
          onSuccess={(collegeUser) => {
            setShowCollegeModal(false);
            onLogin(collegeUser);
          }}
        />
      )}

      {/* Bottom Global Copyright */}
      <footer style={{
        padding: "16px 28px", borderTop: "1px solid var(--border-subtle)", background: "var(--bg-card)",
        display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12,
        fontSize: 12, color: "var(--text-dim)"
      }}>
        <span>&copy; {new Date().getFullYear()} EvalSuite Autonomous Examination ERP &middot; All rights reserved</span>
        <div className="flex items-center gap-4">
          <span style={{ cursor: "pointer" }}>Privacy Policy</span>
          <span>&middot;</span>
          <span style={{ cursor: "pointer" }}>Exam Cell Guidelines</span>
          <span>&middot;</span>
          <span style={{ cursor: "pointer" }}>CoE Audit Portal</span>
        </div>
      </footer>
    </div>
  );
};

/* ----------------------------------------------------------------------- */
/* APP SIDEBAR                                                             */
/* ----------------------------------------------------------------------- */

const Sidebar = ({ page, setPage, user, mobileOpen, setMobileOpen, onLogout }) => {
  const userRole = user?.role || "Faculty";
  const filteredNav = NAV.filter(n => n.forRoles.includes(userRole));
  const groups = [...new Set(filteredNav.map(n => n.group))];

  return (
    <>
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 40 }}
          className="sidebar-overlay"
        />
      )}
      <aside
        id="erp-sidebar"
        style={{
          width: 240, height: "100vh", position: "fixed", left: 0, top: 0,
          background: "var(--bg-sidebar)", borderRight: "1px solid var(--border-subtle)",
          overflowY: "auto", padding: "16px 12px", zIndex: 50, display: "flex", flexDirection: "column"
        }}
      >
        {/* Brand */}
        <div className="flex items-center justify-between" style={{ padding: "6px 8px 18px", borderBottom: "1px solid var(--border-subtle)" }}>
          <div className="flex items-center gap-2.5">
            <div style={{
              width: 32, height: 32, borderRadius: 8, background: "var(--primary)",
              display: "flex", alignItems: "center", justifyContent: "center", color: "#fff"
            }}>
              <School size={18} />
            </div>
            <div>
              <span style={{ fontSize: 14, fontWeight: 800, color: "var(--text-main)", display: "block", lineHeight: 1.1 }}>EvalSuite ERP</span>
              <span style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 600 }}>Exam Cell Portal</span>
            </div>
          </div>
          <X size={18} style={{ cursor: "pointer" }} className="mobile-only" onClick={() => setMobileOpen(false)} />
        </div>

        {/* Nav Groups */}
        <div style={{ marginTop: 14, flex: 1 }}>
          {groups.map(g => (
            <div key={g} style={{ marginBottom: 16 }}>
              <p style={{
                fontSize: 10, fontWeight: 800, color: "var(--text-dim)", textTransform: "uppercase",
                letterSpacing: "0.06em", padding: "0 10px", marginBottom: 6
              }}>{g}</p>
              <div className="flex flex-col gap-1">
                {filteredNav.filter(n => n.group === g).map(n => (
                  <div
                    key={n.key}
                    className={`erp-sidebar-link ${page === n.key ? "active" : ""}`}
                    onClick={() => { setPage(n.key); setMobileOpen(false); }}
                  >
                    <n.icon size={16} />
                    <span>{n.label}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Current User Card */}
        <div style={{
          padding: 12, borderRadius: 10, background: "var(--bg-card-alt)",
          border: "1px solid var(--border-subtle)", marginTop: "auto"
        }}>
          <div className="flex items-center gap-2.5">
            <Avatar name={user?.name || "Dr. S. Meenakshi"} size={32} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <p style={{ fontSize: 12.5, fontWeight: 700, margin: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {user?.name || "Dr. S. Meenakshi"}
              </p>
              <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
                {userRole} &middot; CSE
              </p>
            </div>
            <button
              onClick={onLogout}
              className="erp-btn erp-btn-ghost erp-btn-sm"
              style={{ padding: 6 }}
              title="Sign Out"
            >
              <LogOut size={15} color="var(--danger)" />
            </button>
          </div>
        </div>
      </aside>

      <style>{`
        @media (max-width: 900px) {
          #erp-sidebar { transform: translateX(${mobileOpen ? "0" : "-100%"}); transition: transform .25s ease; }
          .mobile-only { display: block !important; }
        }
        @media (min-width: 901px) {
          .sidebar-overlay { display: none; }
          .mobile-only { display: none; }
        }
      `}</style>
    </>
  );
};

/* ----------------------------------------------------------------------- */
/* APP TOPBAR                                                              */
/* ----------------------------------------------------------------------- */

const Topbar = ({ title, user, setMobileOpen, onLogout, theme, toggleTheme }) => {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header style={{
      height: 60, borderBottom: "1px solid var(--border-subtle)", background: "var(--bg-sidebar)",
      display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 24px",
      position: "sticky", top: 0, zIndex: 30
    }}>
      <div className="flex items-center gap-3">
        <Menu size={20} className="mobile-only" style={{ cursor: "pointer", display: "none" }} onClick={() => setMobileOpen(true)} />
        <div style={{ position: "relative", width: 280 }} className="topbar-search">
          <Search size={15} color="var(--text-dim)" style={{ position: "absolute", left: 10, top: 10 }} />
          <input className="erp-input" placeholder="Search students, subject code, reg no…" style={{ paddingLeft: 32, fontSize: 12.5 }} />
        </div>
      </div>

      <div className="flex items-center gap-3">
        {/* Theme Toggle */}
        <button
          onClick={toggleTheme}
          className="erp-btn erp-btn-secondary erp-btn-sm"
          style={{ padding: "6px 10px" }}
          title={theme === "dark" ? "Switch to University Light Mode" : "Switch to Executive Dark Mode"}
        >
          {theme === "dark" ? <Sun size={15} color="#F59E0B" /> : <Moon size={15} color="#64748B" />}
          <span style={{ fontSize: 12 }}>{theme === "dark" ? "Light" : "Dark"}</span>
        </button>

        {/* Notifications */}
        <button className="erp-btn erp-btn-ghost erp-btn-sm" style={{ padding: 8, position: "relative" }}>
          <Bell size={17} />
          <span style={{ position: "absolute", top: 6, right: 6, width: 7, height: 7, borderRadius: "50%", background: "var(--danger)" }} />
        </button>

        <div style={{ width: 1, height: 22, background: "var(--border-subtle)" }} />

        {/* User Menu */}
        <div style={{ position: "relative" }}>
          <div className="flex items-center gap-2" style={{ cursor: "pointer" }} onClick={() => setMenuOpen(!menuOpen)}>
            <Avatar name={user?.name || "Dr. S. Meenakshi"} size={30} />
            <div style={{ display: "none" }} className="user-label-desktop">
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>{user?.name?.split(" ")[0]}</span>
            </div>
            <ChevronDown size={14} color="var(--text-muted)" />
          </div>

          {menuOpen && (
            <div className="erp-card fade-in" style={{
              position: "absolute", right: 0, top: 40, width: 200, padding: 6, zIndex: 60,
              boxShadow: "0 10px 25px -5px rgba(0,0,0,0.15)"
            }}>
              <div style={{ padding: "8px 10px", borderBottom: "1px solid var(--border-subtle)" }}>
                <p style={{ fontSize: 12.5, fontWeight: 700, margin: 0 }}>{user?.name}</p>
                <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>{user?.role}</p>
              </div>
              <div className="erp-sidebar-link" onClick={() => setMenuOpen(false)}><User size={15} />Profile</div>
              <div className="erp-sidebar-link" onClick={() => setMenuOpen(false)}><Settings size={15} />Settings</div>
              <div style={{ height: 1, background: "var(--border-subtle)", margin: "4px 0" }} />
              <div className="erp-sidebar-link" style={{ color: "var(--danger)" }} onClick={onLogout}>
                <LogOut size={15} />Sign out
              </div>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @media (max-width: 900px) {
          .topbar-search { display: none; }
          .mobile-only { display: block !important; }
        }
        @media (min-width: 700px) {
          .user-label-desktop { display: block !important; }
        }
      `}</style>
    </header>
  );
};

/* ----------------------------------------------------------------------- */
/* FACULTY DASHBOARD                                                        */
/* ----------------------------------------------------------------------- */

const FacultyDashboard = ({ go, user }) => {
  const [evalList, setEvalList] = useState([
    { id: "EV-2482", student: "Aravind Krishnan", reg: "21CS041", subject: "Data Structures (CS301)", marks: 43, total: 50, status: "Approved" },
    { id: "EV-2481", student: "Aravind Krishnan", reg: "21CS041", subject: "Data Structures (CS301)", marks: 42, total: 50, status: "Approved" },
    { id: "EV-2480", student: "Meena Sundaram", reg: "21CS017", subject: "Operating Systems (CS305)", marks: 37, total: 50, status: "Pending" },
    { id: "EV-2479", student: "Rahul Varma", reg: "21CS063", subject: "DBMS (CS304)", marks: 45, total: 50, status: "Approved" },
    { id: "EV-2478", student: "Priya Ramesh", reg: "21CS029", subject: "Computer Networks (CS402)", marks: 29, total: 50, status: "Flagged" },
  ]);

  useEffect(() => {
    fetch("/api/evaluations")
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.evaluations) && data.evaluations.length > 0) {
          setEvalList(data.evaluations);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <div className="fade-in">
      <PageHeader
        eyebrow="Evaluation Management"
        title={`Welcome back, ${user?.name || "Dr. Meenakshi"}`}
        subtitle="Department of Computer Science & Engineering · College-Specific RAG & Gemini Evaluation"
      >
        <Btn variant="secondary" icon={Download} onClick={() => go("erp")}>Export Marks / ERP</Btn>
        <Btn variant="secondary" icon={UploadIcon} onClick={() => go("upload")}>Quick Diagram Scan</Btn>
        <Btn variant="primary" icon={FileCheck2} onClick={() => go("question-paper")}>Start Evaluation (Question Paper → Answer Sheet)</Btn>
      </PageHeader>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" style={{ marginBottom: 20 }}>
        <StatCard label="Pending Evaluations" value="18" delta="4 new" up={false} icon={Clock} tone="warning" />
        <StatCard label="Completed This Week" value="146" delta="+12.4%" up icon={CheckCircle2} tone="success" />
        <StatCard label="Students Assessed" value="459" delta="+3.1%" up icon={Users} />
        <StatCard label="Class Average Score" value="76.8%" delta="+1.8%" up icon={Award} tone="primary" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5" style={{ marginBottom: 20 }}>
        <div style={{ gridColumn: "span 2" }}>
          <SectionCard title="Evaluation Volume (Last 7 Days)" action={<Badge tone="primary">+18% this week</Badge>}>
            <ResponsiveContainer width="100%" height={230}>
              <AreaChart data={[
                { day: "Mon", sheets: 42 }, { day: "Tue", sheets: 68 }, { day: "Wed", sheets: 51 },
                { day: "Thu", sheets: 77 }, { day: "Fri", sheets: 63 }, { day: "Sat", sheets: 24 }, { day: "Sun", sheets: 12 }
              ]}>
                <defs>
                  <linearGradient id="volGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1D4ED8" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#1D4ED8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid var(--border-subtle)", fontSize: 12, background: "var(--bg-card)", color: "var(--text-main)" }} />
                <Area type="monotone" dataKey="sheets" stroke="#1D4ED8" strokeWidth={2.5} fill="url(#volGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </SectionCard>
        </div>

        <SectionCard title="Active Courses" action={<Btn variant="ghost" size="sm">Manage</Btn>}>
          <div className="flex flex-col gap-3">
            {[
              { code: "CS301", name: "Data Structures & Algorithms", students: 118, avg: "38.4/50" },
              { code: "CS304", name: "Database Management Systems", students: 112, avg: "41.1/50" },
              { code: "CS305", name: "Operating Systems", students: 120, avg: "33.7/50" },
            ].map(c => (
              <div key={c.code} style={{ padding: "10px 12px", borderRadius: 8, background: "var(--bg-card-alt)", border: "1px solid var(--border-subtle)" }}>
                <div className="flex justify-between items-center">
                  <span style={{ fontSize: 13, fontWeight: 700 }}>{c.name}</span>
                  <Badge tone="primary">{c.code}</Badge>
                </div>
                <div className="flex justify-between items-center" style={{ marginTop: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
                  <span>{c.students} Students Enrolled</span>
                  <span style={{ fontWeight: 600 }}>Avg: {c.avg}</span>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      {/* Recent Evaluations Table */}
      <SectionCard title="Recent Answer Sheet Evaluations" action={<Btn variant="primary" size="sm" icon={ChevronRight} onClick={() => go("evaluate")}>View Evaluation Desk</Btn>}>
        <div style={{ overflowX: "auto" }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Student Name</th>
                <th>Register No.</th>
                <th>Subject</th>
                <th>Marks</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {evalList.slice(0, 8).map(r => (
                <tr key={r.id}>
                  <td>
                    <div className="flex items-center gap-2">
                      <Avatar name={r.student} size={24} />
                      <span style={{ fontWeight: 600 }}>{r.student}</span>
                    </div>
                  </td>
                  <td style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>{r.reg}</td>
                  <td>{r.subject}</td>
                  <td><span style={{ fontWeight: 700 }}>{r.marks}</span><span style={{ color: "var(--text-dim)" }}>/{r.total}</span></td>
                  <td><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                  <td>
                    <Btn variant="ghost" size="sm" icon={Eye} onClick={() => go("evaluate")}>Evaluate</Btn>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
};

/* ----------------------------------------------------------------------- */
/* QUESTION & SEGMENTATION HELPER                                          */
/* ----------------------------------------------------------------------- */

function parseClientQuestions(rawText) {
  if (!rawText || typeof rawText !== "string") return [];

  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const questions = [];
  let currentQ = null;

  // Header regex: Q1, Q.1, Question 1, 1), 1., Part A - Q1
  const qHeaderRegex = /^(?:Q(?:uestion)?\.?\s*(\d+|[A-Za-z])|(\d+)[\.\)]\s+)(.*)$/i;

  for (const line of lines) {
    const match = line.match(qHeaderRegex);
    if (match) {
      if (currentQ) {
        questions.push(currentQ);
      }
      const qNum = match[1] || match[2] || `Q${questions.length + 1}`;
      const titleOrContent = match[3] || "";
      currentQ = {
        qNumber: `Q${qNum}`,
        prompt: titleOrContent.length > 5 ? titleOrContent : `Question ${qNum}`,
        answerText: titleOrContent.length > 5 ? "" : titleOrContent,
        rawLines: [line]
      };
    } else {
      if (currentQ) {
        currentQ.answerText = (currentQ.answerText ? currentQ.answerText + "\n" : "") + line;
        currentQ.rawLines.push(line);
      }
    }
  }

  if (currentQ) {
    questions.push(currentQ);
  }

  // Fallback: chunk into paragraphs if no distinct Q1 headers
  if (questions.length === 0) {
    const paragraphs = rawText.split(/\n\s*\n/).filter(p => p.trim().length > 15);
    if (paragraphs.length > 0) {
      paragraphs.forEach((p, idx) => {
        questions.push({
          qNumber: `Q${idx + 1}`,
          prompt: `Question ${idx + 1} (Auto-detected segment)`,
          answerText: p.trim(),
          rawLines: p.split("\n")
        });
      });
    } else {
      questions.push({
        qNumber: "Q1",
        prompt: "General Handwritten Answer Content",
        answerText: rawText.trim(),
        rawLines: lines
      });
    }
  }

  return questions;
}

/* ----------------------------------------------------------------------- */
/* MULTIMODAL EXTRACTION MODES, VISION CONFIG & TSV SPATIAL HELPER         */
/* ----------------------------------------------------------------------- */

const EXTRACTION_MODES = [
  { id: "auto", label: "Auto-Detect (Text + Diagram / Flowchart)" },
  { id: "flowchart", label: "Flowchart (Terminals, Process, Decisions)" },
  { id: "node_pattern", label: "Node Pattern / Graph / Tree Diagram" },
  { id: "diagram", label: "General Block / Architecture Diagram" },
  { id: "text", label: "Handwritten Text Only" }
];

const BENCHMARK_OPTIONS = [
  { id: "auto_general", label: "Auto-Rubric (Any Diagram / Flowchart / Node Pattern)" },
  { id: "merge_sort", label: "Merge Sort Partitioning & Merge Tree (CS301)" },
  { id: "flowchart_binary_search", label: "Binary Search Control Flowchart (CS301)" },
  { id: "avl_rotation", label: "AVL Tree / BST Node Pattern (CS301)" },
  { id: "concept_node_map", label: "Hierarchical Concept / Node-Link Map" }
];

function getSavedVisionConfig() {
  try {
    const raw = localStorage.getItem("evalsuite_vision_cfg");
    return raw ? JSON.parse(raw) : { provider: "gemini", geminiApiKey: "", openaiApiKey: "" };
  } catch {
    return { provider: "gemini", geminiApiKey: "", openaiApiKey: "" };
  }
}

function saveVisionConfig(cfg) {
  try {
    localStorage.setItem("evalsuite_vision_cfg", JSON.stringify(cfg));
  } catch {}
}

function parseClientTsvSpatialData(tsvText) {
  if (!tsvText || typeof tsvText !== "string") return { imageWidth: 0, imageHeight: 0, words: [], lines: [] };
  const rows = tsvText.split(/\r?\n/).filter(Boolean);
  let imageWidth = 0;
  let imageHeight = 0;
  const words = [];
  for (const row of rows) {
    const cols = row.split("\t");
    if (cols.length < 12) continue;
    const level = Number(cols[0]);
    const left = Number(cols[6]);
    const top = Number(cols[7]);
    const width = Number(cols[8]);
    const height = Number(cols[9]);
    const conf = Number(cols[10]);
    const text = cols.slice(11).join("\t").trim();
    if (level === 1 && width > 0 && height > 0) {
      imageWidth = width;
      imageHeight = height;
    } else if (level === 5 && text && width > 0 && height > 0) {
      words.push({
        text,
        conf: Number.isFinite(conf) && conf >= 0 ? Math.round(conf) : 75,
        x0: left,
        y0: top,
        x1: left + width,
        y1: top + height,
        width,
        height,
        cx: left + width / 2,
        cy: top + height / 2,
        blockNum: Number(cols[2]),
        parNum: Number(cols[3]),
        lineNum: Number(cols[4])
      });
    }
  }
  return { imageWidth, imageHeight, words, lines: [] };
}

/* ----------------------------------------------------------------------- */
/* UPLOAD ANSWER SHEETS PAGE                                                */
/* ----------------------------------------------------------------------- */

const UploadPage = ({ go, setOcrTarget }) => {
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [subject, setSubject] = useState("Data Structures & Algorithms — CS301");
  const [examType, setExamType] = useState("Unit Test 3");
  const [extractionMode, setExtractionMode] = useState("auto");
  const [diagramBenchmark, setDiagramBenchmark] = useState("auto_general");
  const [customPrompt, setCustomPrompt] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      setStatusMsg(`Selected: ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`);
    }
  };

  const handleUseDemoSample = () => {
    setSelectedFile({
      name: "sample_answersheet.jpg",
      size: "1.24 MB",
      isDemo: true,
      url: "/sample_answersheet.jpg"
    });
    setPreviewUrl("/sample_answersheet.jpg");
    setExtractionMode("auto");
    setDiagramBenchmark("merge_sort");
    setStatusMsg("Sample university answer booklet loaded (Handwritten Text + Merge Sort Diagram).");
  };

  const handleUseDiagramDemo = async (sampleKind) => {
    const { file, url, filename } = await generateSampleDiagramFile(sampleKind);
    setSelectedFile(file);
    setPreviewUrl(url);
    if (sampleKind === "flowchart_binary_search") {
      setExtractionMode("flowchart");
      setDiagramBenchmark("flowchart_binary_search");
      setStatusMsg(`Loaded sample Flowchart (${filename}) for shape, branch & flow extraction.`);
    } else {
      setExtractionMode("node_pattern");
      setDiagramBenchmark("avl_rotation");
      setStatusMsg(`Loaded sample Node Pattern (${filename}) for node-edge hierarchy extraction.`);
    }
  };

  const handleStartOCR = async () => {
    if (!selectedFile) {
      alert("Please select a file or load one of the sample sheets!");
      return;
    }

    setUploading(true);
    setUploadProgress(25);

    let targetFilename = selectedFile.name;
    let finalPreviewUrl = previewUrl;

    if (!selectedFile.isDemo && selectedFile instanceof File) {
      try {
        setUploadProgress(50);
        const formData = new FormData();
        formData.append("answerSheet", selectedFile);
        const uploadRes = await fetch("/api/upload", {
          method: "POST",
          body: formData
        });
        const uploadData = await uploadRes.json();
        if (uploadData.success && uploadData.file) {
          targetFilename = uploadData.file.filename;
          finalPreviewUrl = uploadData.file.url;
        }
      } catch (err) {
        console.warn("Server upload skipped or errored, will use local file for OCR:", err);
      }
    }

    setUploadProgress(100);
    setTimeout(() => {
      setUploading(false);
      setOcrTarget({
        file: selectedFile,
        previewUrl: finalPreviewUrl || previewUrl,
        filename: targetFilename,
        originalName: selectedFile.name,
        isDemo: !!selectedFile.isDemo,
        subject,
        examType,
        extractionMode,
        diagramBenchmark,
        customPrompt,
        studentReg: "21CS041",
        studentName: "Aravind Krishnan"
      });
      go("ocr");
    }, 250);
  };

  return (
    <div className="fade-in">
      <PageHeader
        eyebrow="Examination Cell Intake"
        title="Upload Answer Sheets & Diagrams"
        subtitle="Upload scanned handwritten booklets, flowcharts, node-pattern graphs, or mixed diagrams for multimodal OCR & structural evaluation."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div style={{ gridColumn: "span 2" }}>
          {/* Sample Loaders Banner */}
          <div className="erp-card" style={{ padding: 16, marginBottom: 16, background: "var(--primary-soft)", borderColor: "var(--primary-border)" }}>
            <div className="flex items-start justify-between flex-wrap gap-3">
              <div className="flex items-start gap-3">
                <School size={22} color="var(--primary)" style={{ marginTop: 2, flexShrink: 0 }} />
                <div>
                  <h4 style={{ fontSize: 13.5, fontWeight: 700, margin: 0, color: "var(--primary)" }}>Quick Test Samples (Handwritten + Flowchart + Node Pattern)</h4>
                  <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "4px 0 0" }}>
                    Test mixed text+diagram extraction or standalone flowchart &amp; node-pattern recognition immediately.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Btn variant="primary" size="sm" icon={FileCheck2} onClick={handleUseDemoSample}>
                  Text + Merge Tree
                </Btn>
                <Btn variant="secondary" size="sm" icon={GitBranch} onClick={() => handleUseDiagramDemo("flowchart_binary_search")}>
                  Sample Flowchart
                </Btn>
                <Btn variant="secondary" size="sm" icon={Network} onClick={() => handleUseDiagramDemo("node_pattern_bst")}>
                  Sample Node Pattern
                </Btn>
              </div>
            </div>
          </div>

          {/* Upload Dropzone */}
          <div
            className="erp-card"
            style={{
              padding: 30, textAlign: "center", border: "2px dashed var(--border-strong)",
              background: "var(--bg-card-alt)", borderRadius: 12
            }}
          >
            <div style={{
              width: 50, height: 50, borderRadius: 12, background: "var(--primary-soft)",
              display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px"
            }}>
              <UploadCloud size={26} color="var(--primary)" />
            </div>
            <h3 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 6px" }}>Upload Answer Sheet, Flowchart or Node Diagram</h3>
            <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "0 0 16px" }}>
              Supports handwritten notes, ANSI flowcharts, tree/node-pattern diagrams &middot; PDF, PNG, JPG, WEBP
            </p>

            <input
              type="file"
              ref={fileInputRef}
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              style={{ display: "none" }}
              onChange={handleFileChange}
            />

            <div className="flex justify-center flex-wrap gap-2">
              <Btn variant="primary" icon={Plus} onClick={() => fileInputRef.current?.click()}>
                Select Local File
              </Btn>
              <Btn variant="secondary" icon={FileCheck2} onClick={handleUseDemoSample}>
                Use Sample Booklet
              </Btn>
            </div>

            {previewUrl && (
              <div style={{ marginTop: 20, padding: 12, background: "var(--bg-card)", borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
                <p style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", margin: "0 0 8px" }}>Selected Scan Preview:</p>
                <img
                  src={previewUrl}
                  alt="Uploaded answer paper preview"
                  style={{ maxHeight: 220, maxWidth: "100%", borderRadius: 6, objectFit: "contain", border: "1px solid var(--border-subtle)" }}
                />
              </div>
            )}
          </div>

          {selectedFile && (
            <div className="erp-card fade-in" style={{ padding: 16, marginTop: 16 }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div style={{
                    width: 40, height: 40, borderRadius: 8, background: "var(--primary-soft)",
                    display: "flex", alignItems: "center", justifyContent: "center"
                  }}>
                    <FileText size={20} color="var(--primary)" />
                  </div>
                  <div>
                    <p style={{ fontSize: 13.5, fontWeight: 700, margin: 0 }}>{selectedFile.name}</p>
                    <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: "2px 0 0" }}>
                      {selectedFile.size ? (typeof selectedFile.size === "number" ? (selectedFile.size / 1024 / 1024).toFixed(2) + " MB" : selectedFile.size) : "Ready"} &middot; Mode: {EXTRACTION_MODES.find(m => m.id === extractionMode)?.label}
                    </p>
                  </div>
                </div>
                <Badge tone="success">Ready for Extraction</Badge>
              </div>

              {uploading && (
                <div style={{ marginTop: 12 }}>
                  <div className="flex justify-between items-center" style={{ marginBottom: 4, fontSize: 12 }}>
                    <span>Uploading &amp; preparing spatial + diagram analyzer…</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="erp-progress">
                    <div style={{ width: `${uploadProgress}%`, background: "var(--primary)" }} />
                  </div>
                </div>
              )}
            </div>
          )}

          {statusMsg && (
            <div style={{ marginTop: 12, padding: "8px 12px", borderRadius: 8, background: "var(--success-soft)", color: "var(--success-text)", fontSize: 12 }}>
              ✓ {statusMsg}
            </div>
          )}
        </div>

        {/* Batch & Extraction Configuration */}
        <div>
          <SectionCard title="Extraction & Exam Configuration">
            <div style={{ marginBottom: 12 }}>
              <label className="erp-label">Extraction Mode (Text / Diagram)</label>
              <select className="erp-input" value={extractionMode} onChange={e => setExtractionMode(e.target.value)}>
                {EXTRACTION_MODES.map(m => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label className="erp-label">Reference Diagram / Answer Rubric</label>
              <select className="erp-input" value={diagramBenchmark} onChange={e => setDiagramBenchmark(e.target.value)}>
                {BENCHMARK_OPTIONS.map(b => (
                  <option key={b.id} value={b.id}>{b.label}</option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label className="erp-label">Expected Nodes / Question Key (Optional)</label>
              <input
                type="text"
                className="erp-input"
                value={customPrompt}
                onChange={e => setCustomPrompt(e.target.value)}
                placeholder="e.g. Start, low <= high, mid, Return -1, Stop"
              />
            </div>

            <div style={{ marginBottom: 12 }}>
              <label className="erp-label">Subject &amp; Course Code</label>
              <select className="erp-input" value={subject} onChange={e => setSubject(e.target.value)}>
                <option>Data Structures & Algorithms — CS301</option>
                <option>Database Management Systems — CS304</option>
                <option>Operating Systems — CS305</option>
                <option>Computer Networks — CS402</option>
                <option>General Academic / Humanities</option>
              </select>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label className="erp-label">Examination Type</label>
              <select className="erp-input" value={examType} onChange={e => setExamType(e.target.value)}>
                <option>Unit Test 3</option>
                <option>Mid Semester Exam</option>
                <option>End Semester Theory Examination</option>
              </select>
            </div>

            <div style={{
              padding: 12, borderRadius: 8, background: "var(--bg-card-alt)",
              border: "1px solid var(--border-subtle)", marginBottom: 14
            }}>
              <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: 0, lineHeight: 1.5 }}>
                💡 <b>Multimodal Pipeline:</b> Extracts handwritten paragraphs AND reconstructs flowchart shapes (oval, diamond, box), node patterns, and directional arrows into an editable graph + Mermaid diagram.
              </p>
            </div>

            <Btn
              variant="primary"
              style={{ width: "100%", padding: "11px" }}
              icon={ScanLine}
              disabled={uploading || !selectedFile}
              onClick={handleStartOCR}
            >
              {uploading ? <RefreshCw size={15} className="spin" /> : <ScanLine size={15} />}
              {uploading ? "Initializing Extraction…" : "Start OCR & Diagram Extraction"}
            </Btn>
          </SectionCard>
        </div>
      </div>
    </div>
  );
};

/* ----------------------------------------------------------------------- */
/* OCR & DIAGRAM / FLOWCHART / NODE-PATTERN EXTRACTION PAGE                */
/* ----------------------------------------------------------------------- */

const OCRPage = ({ go, ocrTarget, setEvaluationData }) => {
  const [loading, setLoading] = useState(false);
  const [ocrData, setOcrData] = useState(null);
  const [editedText, setEditedText] = useState("");
  const [diagramData, setDiagramData] = useState(null);
  const [editedMermaid, setEditedMermaid] = useState("");
  const [activeTab, setActiveTab] = useState("diagram");
  const [textSubTab, setTextSubTab] = useState("raw");
  const [showOverlay, setShowOverlay] = useState(true);
  const [progressStep, setProgressStep] = useState(1);
  const [statusText, setStatusText] = useState("Ready for OCR & Diagram processing");
  const [errorMessage, setErrorMessage] = useState("");
  const [extractionMode, setExtractionMode] = useState(ocrTarget?.extractionMode || "auto");
  const [diagramBenchmark, setDiagramBenchmark] = useState(ocrTarget?.diagramBenchmark || "auto_general");
  const [showVisionModal, setShowVisionModal] = useState(false);
  const [visionCfg, setVisionCfg] = useState(() => getSavedVisionConfig());
  const [copiedMermaid, setCopiedMermaid] = useState(false);

  const [newNodeLabel, setNewNodeLabel] = useState("");
  const [newNodeShape, setNewNodeShape] = useState("rectangle");
  const [newEdgeFrom, setNewEdgeFrom] = useState("");
  const [newEdgeTo, setNewEdgeTo] = useState("");
  const [newEdgeLabel, setNewEdgeLabel] = useState("");

  const [currentFile, setCurrentFile] = useState(ocrTarget?.file || null);
  const [previewSrc, setPreviewSrc] = useState(
    ocrTarget?.previewUrl ||
    (ocrTarget?.filename && !ocrTarget.filename.startsWith("blob:") ? `/uploads/${ocrTarget.filename}` : "") ||
    (ocrTarget?.isDemo ? "/sample_answersheet.jpg" : "")
  );
  const [fileName, setFileName] = useState(
    ocrTarget?.originalName || ocrTarget?.filename || (ocrTarget?.isDemo ? "sample_answersheet.jpg" : "No file selected")
  );

  const directFileInputRef = useRef(null);

  const processOCR = async (fileToProcess, targetMeta, overrideMode) => {
    const modeToUse = overrideMode || targetMeta?.extractionMode || extractionMode || "auto";
    setLoading(true);
    setProgressStep(1);
    setStatusText("Preparing scan for optical & structural recognition…");
    setErrorMessage("");
    const startTime = Date.now();

    try {
      let rawExtractedText = "";
      let confidence = 90;
      let parsedQues = [];
      let spatialData = { imageWidth: 0, imageHeight: 0, words: [], lines: [] };
      let sparseWords = [];
      let visionDiagram = null;
      let engineUsed = "Tesseract Spatial + Canvas CV";
      let serverFilename = targetMeta?.filename;
      const imgUrlForCanvas = targetMeta?.previewUrl || previewSrc || (targetMeta?.isDemo ? "/sample_answersheet.jpg" : "");

      // 1. Upload to backend if it's a File
      if (fileToProcess instanceof File) {
        setProgressStep(2);
        setStatusText("Uploading to Evaluation OCR Server…");
        try {
          const fd = new FormData();
          fd.append("answerSheet", fileToProcess);
          const upRes = await fetch("/api/upload", { method: "POST", body: fd });
          const upData = await upRes.json();
          if (upData.success && upData.file?.filename) {
            serverFilename = upData.file.filename;
          }
        } catch (e) {
          console.warn("Backend upload error, will fallback to client OCR:", e);
        }
      }

      // 2. Run server spatial OCR + optional Vision AI
      let serverSuccess = false;
      const activeVision = getSavedVisionConfig();
      if (serverFilename && !serverFilename.startsWith("blob:") && !serverFilename.startsWith("data:")) {
        try {
          setProgressStep(2);
          setStatusText("Running spatial OCR & diagram segmentation on server…");
          const procRes = await fetch("/api/ocr/process", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              filename: serverFilename,
              subject: targetMeta?.subject || "Data Structures & Algorithms",
              studentReg: targetMeta?.studentReg || "21CS041",
              extractionMode: modeToUse,
              visionConfig: activeVision
            })
          });
          const procData = await procRes.json();
          if (procData.success && procData.data) {
            rawExtractedText = procData.data.rawText || "";
            confidence = procData.data.confidence || 90;
            parsedQues = procData.data.questions || [];
            spatialData = procData.data.spatialData || spatialData;
            sparseWords = procData.data.sparseWords || [];
            visionDiagram = procData.data.visionDiagram || null;
            engineUsed = procData.data.engine || engineUsed;
            serverSuccess = Boolean(rawExtractedText || spatialData?.words?.length || visionDiagram);
          }
        } catch (procErr) {
          console.warn("Server OCR call failed, trying browser-side Tesseract:", procErr);
        }
      }

      // 3. Browser-side Tesseract fallback if server didn't return OCR data
      if (!serverSuccess && (fileToProcess || imgUrlForCanvas)) {
        setProgressStep(2);
        setStatusText("Running spatial recognition in browser (Tesseract)…");
        try {
          const inputSource = fileToProcess || imgUrlForCanvas;
          const worker = await Tesseract.createWorker("eng", 1, {
            logger: m => {
              if (m.status === "recognizing text") {
                setStatusText(`Recognizing text & node labels: ${Math.round((m.progress || 0) * 100)}%`);
              }
            }
          });
          const result = await worker.recognize(inputSource, {}, { tsv: true, text: true });
          if (result?.data?.text) {
            rawExtractedText = result.data.text;
            confidence = Math.round(result.data.confidence) || 86;
          }
          if (result?.data?.tsv) {
            spatialData = parseClientTsvSpatialData(result.data.tsv);
          }
          await worker.terminate();
        } catch (browserErr) {
          console.error("Browser Tesseract failed:", browserErr);
        }
      }

      // 4. Analyze Diagram / Flowchart / Node Pattern using Canvas Geometry + Spatial OCR
      let extractedDiagram = null;
      if (modeToUse !== "text") {
        setProgressStep(3);
        setStatusText("Reconstructing diagram shapes, node patterns & directional edges…");
        extractedDiagram = await analyzeDiagramFromImage({
          imageSrc: imgUrlForCanvas,
          spatialData,
          sparseWords,
          visionDiagram,
          extractionMode: modeToUse,
          rawText: rawExtractedText
        });
      }

      if (rawExtractedText.trim().length > 0 || (extractedDiagram?.nodes?.length > 0)) {
        setProgressStep(4);
        setStatusText("Text, diagram nodes & directional flow extraction complete!");
        if ((!parsedQues || parsedQues.length === 0) && rawExtractedText.trim()) {
          parsedQues = parseClientQuestions(rawExtractedText);
        }
        const words = rawExtractedText.trim() ? rawExtractedText.trim().split(/\s+/).filter(Boolean).length : 0;
        const chars = rawExtractedText.length;
        const duration = Date.now() - startTime;

        setOcrData({
          filename: targetMeta?.originalName || fileName,
          serverFilename,
          rawText: rawExtractedText,
          questions: parsedQues,
          confidence,
          durationMs: duration,
          wordCount: words,
          charCount: chars,
          engine: engineUsed
        });
        setEditedText(rawExtractedText || (extractedDiagram?.nodes?.map(n => n.label).join("\n") || ""));
        setDiagramData(extractedDiagram);
        setEditedMermaid(extractedDiagram?.mermaidCode || "");

        if (modeToUse === "text") {
          setActiveTab("text");
        } else if (extractedDiagram?.nodes?.length >= 2) {
          setActiveTab("diagram");
        } else {
          setActiveTab("text");
        }
      } else {
        setErrorMessage("Could not detect legible text or diagram nodes in this image. Ensure clear lighting and contrast.");
        setEditedText("");
        setDiagramData(null);
      }
    } catch (err) {
      console.error("OCR Pipeline failure:", err);
      setErrorMessage(`Extraction encountered an error: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (ocrTarget) {
      const targetFile = ocrTarget.file || null;
      const targetPreview =
        ocrTarget.previewUrl ||
        (ocrTarget.filename && !ocrTarget.filename.startsWith("blob:") ? `/uploads/${ocrTarget.filename}` : "") ||
        (ocrTarget.isDemo ? "/sample_answersheet.jpg" : "");
      const targetName = ocrTarget.originalName || ocrTarget.filename || "Uploaded File";

      setCurrentFile(targetFile);
      setPreviewSrc(targetPreview);
      setFileName(targetName);
      if (ocrTarget.extractionMode) setExtractionMode(ocrTarget.extractionMode);
      if (ocrTarget.diagramBenchmark) setDiagramBenchmark(ocrTarget.diagramBenchmark);

      if (targetFile || ocrTarget.filename || ocrTarget.isDemo) {
        processOCR(targetFile, ocrTarget, ocrTarget.extractionMode || "auto");
      }
    }
  }, [ocrTarget]);

  const handleDirectFileUpload = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const url = URL.createObjectURL(file);
      setCurrentFile(file);
      setPreviewSrc(url);
      setFileName(file.name);

      const targetMeta = {
        file,
        previewUrl: url,
        filename: file.name,
        originalName: file.name,
        subject: ocrTarget?.subject || "Data Structures & Algorithms",
        studentReg: ocrTarget?.studentReg || "21CS041",
        studentName: ocrTarget?.studentName || "Aravind Krishnan",
        extractionMode,
        diagramBenchmark
      };

      processOCR(file, targetMeta, extractionMode);
    }
  };

  const syncDiagramGraph = (nextNodes, nextEdges) => {
    const category = diagramData?.diagramCategory || "Flowchart";
    const nextMermaid = buildMermaidCode(nextNodes, nextEdges, category);
    setDiagramData(prev => ({
      ...(prev || { detected: true, diagramCategory: category }),
      nodes: nextNodes,
      edges: nextEdges,
      mermaidCode: nextMermaid,
      detected: nextNodes.length > 0
    }));
    setEditedMermaid(nextMermaid);
  };

  const handleNodeEdit = (idx, field, val) => {
    if (!diagramData) return;
    const nextNodes = diagramData.nodes.map((n, i) =>
      i === idx ? { ...n, [field]: field === "level" ? Number(val) : val } : n
    );
    syncDiagramGraph(nextNodes, diagramData.edges || []);
  };

  const handleDeleteNode = (nodeId) => {
    if (!diagramData) return;
    const nextNodes = diagramData.nodes.filter(n => n.id !== nodeId);
    const nextEdges = (diagramData.edges || []).filter(e => e.from !== nodeId && e.to !== nodeId);
    syncDiagramGraph(nextNodes, nextEdges);
  };

  const handleAddNode = () => {
    if (!newNodeLabel.trim()) return;
    const existing = diagramData?.nodes || [];
    const maxLevel = existing.length ? Math.max(...existing.map(n => Number(n.level) || 0)) : 0;
    const nextId = `N${existing.length + 1}`;
    const nextNodes = [
      ...existing,
      {
        id: nextId,
        label: newNodeLabel.trim(),
        shape: newNodeShape,
        role: newNodeShape === "diamond" ? "decision" : newNodeShape === "oval" ? "terminal" : "process",
        level: maxLevel + (existing.length ? 1 : 0),
        confidence: 100
      }
    ];
    syncDiagramGraph(nextNodes, diagramData?.edges || []);
    setNewNodeLabel("");
  };

  const handleAddEdge = () => {
    if (!newEdgeFrom || !newEdgeTo || newEdgeFrom === newEdgeTo) return;
    const existingEdges = diagramData?.edges || [];
    const nextEdges = [
      ...existingEdges,
      {
        id: `E${existingEdges.length + 1}`,
        from: newEdgeFrom,
        to: newEdgeTo,
        label: newEdgeLabel.trim(),
        directed: true
      }
    ];
    syncDiagramGraph(diagramData?.nodes || [], nextEdges);
    setNewEdgeLabel("");
  };

  const handleDeleteEdge = (idx) => {
    if (!diagramData) return;
    const nextEdges = (diagramData.edges || []).filter((_, i) => i !== idx);
    syncDiagramGraph(diagramData.nodes || [], nextEdges);
  };

  const handleProceedToEval = () => {
    if (setEvaluationData) {
      setEvaluationData({
        student: ocrTarget?.studentName || "Aravind Krishnan",
        reg: ocrTarget?.studentReg || "21CS041",
        subject: ocrTarget?.subject || "Data Structures & Algorithms — CS301",
        rawOcrText: editedText,
        questions: ocrData?.questions || [],
        previewUrl: previewSrc,
        filename: ocrData?.serverFilename || ocrTarget?.filename || fileName,
        extractionMode,
        diagramBenchmark,
        customPrompt: ocrTarget?.customPrompt || "",
        extractedDiagram: diagramData
          ? { ...diagramData, mermaidCode: editedMermaid || diagramData.mermaidCode }
          : null
      });
    }
    go("evaluate");
  };

  const steps = [
    { label: "Image uploaded & ink mask prepared", step: 1 },
    { label: "Tesseract Spatial OCR (text + word boxes)", step: 2 },
    { label: "Shape, node pattern & edge reconstruction", step: 3 },
    { label: "Graph & text verification ready", step: 4 }
  ];

  const canProceed = !loading && (Boolean(editedText?.trim()) || (diagramData?.nodes?.length || 0) > 0);

  return (
    <div className="fade-in">
      <PageHeader
        eyebrow="Multimodal OCR & Diagram Pipeline"
        title="Text, Flowchart & Node Pattern Extraction"
        subtitle={`${ocrTarget?.studentName || "Aravind Krishnan"} · Reg: ${ocrTarget?.studentReg || "21CS041"} · ${ocrTarget?.subject || "Data Structures CS301"}`}
      >
        <Badge tone={ocrData?.confidence > 75 ? "success" : "warning"} icon={CheckCircle2}>
          {loading ? "Extracting…" : `${ocrData?.confidence || 90}% Confidence`}
        </Badge>

        <Btn variant="secondary" size="sm" icon={Cpu} onClick={() => setShowVisionModal(true)}>
          Vision AI Key
        </Btn>

        <input
          type="file"
          ref={directFileInputRef}
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          style={{ display: "none" }}
          onChange={handleDirectFileUpload}
        />

        <Btn variant="secondary" size="sm" icon={UploadCloud} onClick={() => directFileInputRef.current?.click()}>
          Upload Sheet / Diagram
        </Btn>

        <Btn variant="primary" icon={ClipboardCheck} onClick={handleProceedToEval} disabled={!canProceed}>
          Send to Evaluation Desk
        </Btn>
      </PageHeader>

      {/* Mode Switcher Bar */}
      <div className="erp-card" style={{ padding: "10px 14px", marginBottom: 16 }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)" }}>Extraction Mode:</span>
            <select
              className="erp-input"
              style={{ width: "auto", padding: "5px 10px", fontSize: 12.5 }}
              value={extractionMode}
              onChange={e => setExtractionMode(e.target.value)}
            >
              {EXTRACTION_MODES.map(m => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
            <Btn
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              disabled={loading || (!currentFile && !ocrTarget?.filename && !previewSrc)}
              onClick={() => processOCR(currentFile, { ...ocrTarget, previewUrl: previewSrc, extractionMode }, extractionMode)}
            >
              Re-Extract
            </Btn>
          </div>
          <div className="flex items-center gap-2">
            {diagramData?.detected && (
              <Badge tone="primary" icon={GitBranch}>
                {diagramData.diagramCategory}: {diagramData.nodes.length} Nodes · {diagramData.edges.length} Edges
              </Badge>
            )}
            <Badge tone="neutral">{ocrData?.engine || "Tesseract Spatial + Canvas CV"}</Badge>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Pipeline Progress */}
        <SectionCard title="Extraction Pipeline">
          <div className="flex flex-col gap-3.5">
            {steps.map(s => {
              const done = progressStep > s.step || (!loading && canProceed);
              const active = progressStep === s.step && loading;
              return (
                <div key={s.step} className="flex items-center gap-3">
                  <div style={{
                    width: 26, height: 26, borderRadius: "50%", display: "flex", alignItems: "center",
                    justifyContent: "center", flexShrink: 0,
                    background: done ? "var(--success)" : active ? "var(--primary)" : "var(--border-subtle)",
                    color: "#FFFFFF"
                  }}>
                    {done ? <CheckCircle2 size={15} /> : active ? <RefreshCw size={14} className="spin" /> : <div style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--text-dim)" }} />}
                  </div>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 600, color: done || active ? "var(--text-main)" : "var(--text-muted)", margin: 0 }}>
                      {s.label}
                    </p>
                    {active && <span style={{ fontSize: 11, color: "var(--primary)" }}>{statusText}</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ marginTop: 18, paddingTop: 14, borderTop: "1px solid var(--border-subtle)" }}>
            <div className="flex justify-between items-center" style={{ marginBottom: 6, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>Engine</span>
              <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)", fontSize: 11 }}>{ocrData?.engine || "Spatial + Canvas CV"}</span>
            </div>
            <div className="flex justify-between items-center" style={{ marginBottom: 6, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>Diagram Graph</span>
              <span style={{ fontFamily: "var(--font-mono)", color: "var(--primary)" }}>
                {diagramData?.nodes?.length || 0} nodes / {diagramData?.edges?.length || 0} edges
              </span>
            </div>
            <div className="flex justify-between items-center" style={{ marginBottom: 6, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>Duration</span>
              <span style={{ fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                {ocrData?.durationMs ? `${(ocrData.durationMs / 1000).toFixed(1)}s` : "—"}
              </span>
            </div>
            <div className="flex justify-between items-center" style={{ fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>Active File</span>
              <span style={{ fontFamily: "var(--font-mono)", color: "var(--primary)", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {fileName}
              </span>
            </div>
          </div>

          {/* Shape Legend */}
          <div style={{ marginTop: 14, padding: 10, borderRadius: 8, background: "var(--bg-card-alt)", fontSize: 11 }}>
            <p style={{ fontWeight: 700, margin: "0 0 6px", color: "var(--text-muted)" }}>Overlay Shape Color Key:</p>
            <div className="flex flex-wrap gap-2">
              <span style={{ color: "#10B981", fontWeight: 700 }}>● Oval (Start/End)</span>
              <span style={{ color: "#F59E0B", fontWeight: 700 }}>◆ Diamond (Decision)</span>
              <span style={{ color: "#3B82F6", fontWeight: 700 }}>■ Box (Process)</span>
              <span style={{ color: "#8B5CF6", fontWeight: 700 }}>◯ Circle (Node)</span>
            </div>
          </div>
        </SectionCard>

        {/* Scanned Image Preview with Bounding Box & Edge Overlay */}
        <SectionCard
          title="Scan Preview & Detected Overlay"
          action={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className={`erp-btn erp-btn-sm ${showOverlay ? "erp-btn-primary" : "erp-btn-secondary"}`}
                onClick={() => setShowOverlay(v => !v)}
                title="Toggle detected node bounding boxes and arrows"
              >
                <Layers size={13} />
                <span>{showOverlay ? "Overlay On" : "Overlay Off"}</span>
              </button>
              <label className="erp-btn erp-btn-secondary erp-btn-sm" style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}>
                <UploadCloud size={13} />
                <span>Replace</span>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  style={{ display: "none" }}
                  onChange={handleDirectFileUpload}
                />
              </label>
            </div>
          }
        >
          {previewSrc ? (
            <AnnotatedImageOverlay
              previewSrc={previewSrc}
              fileName={fileName}
              diagram={diagramData}
              showOverlay={showOverlay}
              height={340}
              onFallback={(e) => { e.target.src = "/sample_answersheet.jpg"; }}
            />
          ) : (
            <div style={{
              height: 340, borderRadius: 8, border: "1px solid var(--border-subtle)",
              background: "var(--bg-card-alt)", display: "flex", flexDirection: "column",
              alignItems: "center", justifyContent: "center", textAlign: "center", padding: 20
            }}>
              <FileText size={40} color="var(--primary)" style={{ marginBottom: 8 }} />
              <p style={{ fontSize: 13, fontWeight: 700, margin: "0 0 6px" }}>No Answer Sheet or Diagram Loaded</p>
              <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 12px" }}>Upload a handwritten script, flowchart, or node diagram</p>
              <Btn variant="primary" size="sm" onClick={() => directFileInputRef.current?.click()}>
                Upload Image / PDF
              </Btn>
            </div>
          )}

          <div className="flex justify-between items-center" style={{ marginTop: 10, fontSize: 12, color: "var(--text-muted)" }}>
            <span style={{ fontWeight: 600, color: "var(--text-main)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 220 }}>
              📄 {fileName}
            </span>
            <span style={{ fontFamily: "var(--font-mono)" }}>REG: {ocrTarget?.studentReg || "21CS041"}</span>
          </div>
        </SectionCard>

        {/* Extracted Diagram + Text Tabs */}
        <SectionCard
          title="Extracted Structure & Text"
          action={
            <div className="flex flex-wrap gap-1">
              <button
                className={`erp-btn erp-btn-sm ${activeTab === "diagram" ? "erp-btn-primary" : "erp-btn-secondary"}`}
                onClick={() => setActiveTab("diagram")}
              >
                Diagram ({diagramData?.nodes?.length || 0})
              </button>
              <button
                className={`erp-btn erp-btn-sm ${activeTab === "nodes" ? "erp-btn-primary" : "erp-btn-secondary"}`}
                onClick={() => setActiveTab("nodes")}
              >
                Nodes/Edges
              </button>
              <button
                className={`erp-btn erp-btn-sm ${activeTab === "mermaid" ? "erp-btn-primary" : "erp-btn-secondary"}`}
                onClick={() => setActiveTab("mermaid")}
              >
                Mermaid
              </button>
              <button
                className={`erp-btn erp-btn-sm ${activeTab === "text" ? "erp-btn-primary" : "erp-btn-secondary"}`}
                onClick={() => setActiveTab("text")}
              >
                Text/Q&amp;A
              </button>
            </div>
          }
        >
          {loading ? (
            <div style={{ height: 300, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
              <RefreshCw size={28} className="spin" color="var(--primary)" />
              <p style={{ fontSize: 13, fontWeight: 700, color: "var(--text-main)", margin: 0, textAlign: "center" }}>{statusText}</p>
              <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>Detecting text, shapes, node patterns &amp; directional edges…</p>
            </div>
          ) : errorMessage ? (
            <div style={{ padding: 16, background: "var(--danger-soft)", color: "var(--danger-text)", borderRadius: 8, fontSize: 12.5 }}>
              <p style={{ fontWeight: 700, margin: "0 0 6px" }}>Extraction Issue</p>
              <p style={{ margin: "0 0 12px" }}>{errorMessage}</p>
              <Btn variant="secondary" size="sm" icon={UploadCloud} onClick={() => directFileInputRef.current?.click()}>
                Select Another File
              </Btn>
            </div>
          ) : activeTab === "diagram" ? (
            <div>
              <DiagramGraphSVG
                nodes={diagramData?.nodes || []}
                edges={diagramData?.edges || []}
                height={285}
              />
              <p style={{ fontSize: 11.5, color: "var(--text-muted)", margin: "8px 0 0" }}>
                {diagramData?.summary || "Switch to Nodes/Edges tab to edit or add missing nodes before evaluation."}
              </p>
            </div>
          ) : activeTab === "nodes" ? (
            <div style={{ height: 310, overflowY: "auto", paddingRight: 4 }} className="flex flex-col gap-2.5">
              <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)" }}>
                Extracted Nodes ({diagramData?.nodes?.length || 0})
              </div>
              {(diagramData?.nodes || []).map((n, idx) => (
                <div key={n.id} className="flex items-center gap-1.5" style={{ padding: 6, borderRadius: 6, background: "var(--bg-card-alt)", border: "1px solid var(--border-subtle)" }}>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, fontWeight: 700, color: "var(--primary)", minWidth: 26 }}>{n.id}</span>
                  <input
                    className="erp-input"
                    style={{ flex: 1, padding: "4px 6px", fontSize: 12 }}
                    value={n.label}
                    onChange={e => handleNodeEdit(idx, "label", e.target.value)}
                  />
                  <select
                    className="erp-input"
                    style={{ width: 92, padding: "4px 4px", fontSize: 11 }}
                    value={n.shape || "rectangle"}
                    onChange={e => handleNodeEdit(idx, "shape", e.target.value)}
                  >
                    <option value="rectangle">Box</option>
                    <option value="diamond">Diamond</option>
                    <option value="oval">Oval</option>
                    <option value="circle">Circle</option>
                    <option value="open_node">Open</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleDeleteNode(n.id)}
                    style={{ background: "none", border: "none", color: "var(--danger)", cursor: "pointer", padding: 2 }}
                    title="Remove node"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}

              {/* Quick Add Node */}
              <div className="flex items-center gap-1.5">
                <input
                  className="erp-input"
                  style={{ flex: 1, padding: "5px 8px", fontSize: 12 }}
                  placeholder="Add missing node label…"
                  value={newNodeLabel}
                  onChange={e => setNewNodeLabel(e.target.value)}
                />
                <select
                  className="erp-input"
                  style={{ width: 88, padding: "5px 4px", fontSize: 11 }}
                  value={newNodeShape}
                  onChange={e => setNewNodeShape(e.target.value)}
                >
                  <option value="rectangle">Box</option>
                  <option value="diamond">Diamond</option>
                  <option value="oval">Oval</option>
                  <option value="circle">Circle</option>
                </select>
                <Btn variant="secondary" size="sm" icon={Plus} onClick={handleAddNode}>Add</Btn>
              </div>

              <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)", marginTop: 6 }}>
                Edges / Flow Arrows ({diagramData?.edges?.length || 0})
              </div>
              {(diagramData?.edges || []).map((e, idx) => (
                <div key={e.id || idx} className="flex items-center justify-between gap-2" style={{ padding: "5px 8px", borderRadius: 6, background: "var(--bg-card-alt)", fontSize: 12 }}>
                  <span>
                    <b>{e.from}</b> → <b>{e.to}</b> {e.label && <Badge tone="primary">{e.label}</Badge>}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteEdge(idx)}
                    style={{ background: "none", border: "none", color: "var(--danger)", cursor: "pointer" }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}

              {(diagramData?.nodes?.length || 0) >= 2 && (
                <div className="flex items-center gap-1.5">
                  <select className="erp-input" style={{ width: 68, padding: "4px", fontSize: 11 }} value={newEdgeFrom} onChange={e => setNewEdgeFrom(e.target.value)}>
                    <option value="">From</option>
                    {diagramData.nodes.map(n => <option key={n.id} value={n.id}>{n.id}</option>)}
                  </select>
                  <select className="erp-input" style={{ width: 68, padding: "4px", fontSize: 11 }} value={newEdgeTo} onChange={e => setNewEdgeTo(e.target.value)}>
                    <option value="">To</option>
                    {diagramData.nodes.map(n => <option key={n.id} value={n.id}>{n.id}</option>)}
                  </select>
                  <input
                    className="erp-input"
                    style={{ flex: 1, padding: "4px 6px", fontSize: 11 }}
                    placeholder="Label (Yes/No)"
                    value={newEdgeLabel}
                    onChange={e => setNewEdgeLabel(e.target.value)}
                  />
                  <Btn variant="secondary" size="sm" icon={Plus} onClick={handleAddEdge}>Link</Btn>
                </div>
              )}
            </div>
          ) : activeTab === "mermaid" ? (
            <div>
              <div className="flex justify-between items-center" style={{ marginBottom: 6 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)" }}>Generated Mermaid Diagram Syntax</span>
                <Btn
                  variant="ghost"
                  size="sm"
                  icon={copiedMermaid ? Check : Copy}
                  onClick={() => {
                    navigator.clipboard?.writeText(editedMermaid);
                    setCopiedMermaid(true);
                    setTimeout(() => setCopiedMermaid(false), 1500);
                  }}
                >
                  {copiedMermaid ? "Copied" : "Copy"}
                </Btn>
              </div>
              <textarea
                className="erp-input"
                style={{ height: 265, fontFamily: "var(--font-mono)", fontSize: 12, lineHeight: 1.55 }}
                value={editedMermaid}
                onChange={e => setEditedMermaid(e.target.value)}
              />
            </div>
          ) : (
            <div>
              <div className="flex gap-1.5" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  className={`erp-btn erp-btn-sm ${textSubTab === "raw" ? "erp-btn-primary" : "erp-btn-secondary"}`}
                  onClick={() => setTextSubTab("raw")}
                >
                  Raw Text
                </button>
                <button
                  type="button"
                  className={`erp-btn erp-btn-sm ${textSubTab === "questions" ? "erp-btn-primary" : "erp-btn-secondary"}`}
                  onClick={() => setTextSubTab("questions")}
                >
                  Questions ({ocrData?.questions?.length || 0})
                </button>
              </div>
              {textSubTab === "raw" ? (
                <>
                  <textarea
                    className="erp-input"
                    style={{ height: 235, fontFamily: "var(--font-mono)", fontSize: 12, lineHeight: 1.6 }}
                    value={editedText}
                    onChange={e => setEditedText(e.target.value)}
                    placeholder="Extracted handwritten text appears here…"
                  />
                  <div className="flex justify-between items-center" style={{ marginTop: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
                    <span>{ocrData?.wordCount || (editedText ? editedText.trim().split(/\s+/).filter(Boolean).length : 0)} words recognized</span>
                    <span style={{ color: "var(--success-text)", fontWeight: 600 }}>✓ Editable before evaluation</span>
                  </div>
                </>
              ) : (
                <div style={{ height: 260, overflowY: "auto" }} className="flex flex-col gap-2">
                  {(ocrData?.questions && ocrData.questions.length > 0) ? (
                    ocrData.questions.map((q, idx) => (
                      <div key={idx} style={{ padding: 10, borderRadius: 8, background: "var(--bg-card-alt)", border: "1px solid var(--border-subtle)" }}>
                        <div className="flex justify-between items-center" style={{ marginBottom: 4 }}>
                          <span style={{ fontWeight: 700, fontSize: 12.5, color: "var(--primary)" }}>{q.qNumber}</span>
                          <Badge tone="success">{q.confidence || 90}%</Badge>
                        </div>
                        <p style={{ fontSize: 12, color: "var(--text-main)", margin: 0, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                          {q.answerText || q.prompt}
                        </p>
                      </div>
                    ))
                  ) : (
                    <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>
                      No Q1/Q2 headers found. View full transcription in Raw Text.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div style={{ marginTop: 12 }}>
            <Btn
              variant="primary"
              style={{ width: "100%" }}
              icon={ClipboardCheck}
              onClick={handleProceedToEval}
              disabled={!canProceed}
            >
              Send to Evaluation Desk
            </Btn>
          </div>
        </SectionCard>
      </div>

      {/* Optional Vision AI Key Configuration Modal */}
      {showVisionModal && (
        <div style={{
          position: "fixed", inset: 0, zIndex: 9999, background: "rgba(15, 23, 42, 0.6)",
          backdropFilter: "blur(5px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16
        }}>
          <div className="erp-card" style={{ width: "100%", maxWidth: 460, padding: 22, position: "relative" }}>
            <button
              onClick={() => setShowVisionModal(false)}
              style={{ position: "absolute", top: 14, right: 14, background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
            >
              <X size={18} />
            </button>
            <h3 style={{ fontSize: 16, fontWeight: 800, margin: "0 0 6px" }}>Optional Multimodal Vision AI Config</h3>
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "0 0 14px", lineHeight: 1.5 }}>
              Built-in Tesseract Spatial + Canvas CV works completely offline with no key. Optionally add a Gemini or OpenAI key for dense handwritten diagrams.
            </p>
            <div style={{ marginBottom: 12 }}>
              <label className="erp-label">Vision Provider</label>
              <select
                className="erp-input"
                value={visionCfg.provider}
                onChange={e => setVisionCfg(prev => ({ ...prev, provider: e.target.value }))}
              >
                <option value="gemini">Google Gemini Vision (gemini-2.5-flash)</option>
                <option value="openai">OpenAI Vision (gpt-4o-mini)</option>
              </select>
            </div>
            {visionCfg.provider === "gemini" ? (
              <div style={{ marginBottom: 14 }}>
                <label className="erp-label">Gemini API Key</label>
                <input
                  type="password"
                  className="erp-input"
                  value={visionCfg.geminiApiKey || ""}
                  onChange={e => setVisionCfg(prev => ({ ...prev, geminiApiKey: e.target.value }))}
                  placeholder="AIza..."
                />
              </div>
            ) : (
              <div style={{ marginBottom: 14 }}>
                <label className="erp-label">OpenAI API Key</label>
                <input
                  type="password"
                  className="erp-input"
                  value={visionCfg.openaiApiKey || ""}
                  onChange={e => setVisionCfg(prev => ({ ...prev, openaiApiKey: e.target.value }))}
                  placeholder="sk-..."
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Btn variant="secondary" size="sm" onClick={() => {
                const cleared = { provider: "gemini", geminiApiKey: "", openaiApiKey: "" };
                setVisionCfg(cleared);
                saveVisionConfig(cleared);
                setShowVisionModal(false);
              }}>Clear Key</Btn>
              <Btn variant="primary" size="sm" onClick={() => {
                saveVisionConfig(visionCfg);
                setShowVisionModal(false);
              }}>Save Config</Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ----------------------------------------------------------------------- */
/* AI EVALUATION PAGE (TEXT + DIAGRAM + FLOWCHART + NODE-PATTERN GRADING)  */
/* ----------------------------------------------------------------------- */

const EvaluationPage = ({ evaluationData, go }) => {
  const hasDiagram = Boolean(evaluationData?.extractedDiagram?.nodes?.length > 0);
  const [selectedBenchmark, setSelectedBenchmark] = useState(
    evaluationData?.diagramBenchmark || "auto_general"
  );
  const [customPrompt, setCustomPrompt] = useState(evaluationData?.customPrompt || "");
  const [evaluating, setEvaluating] = useState(false);
  const [diagramEval, setDiagramEval] = useState(null);
  const [aiFeedbackText, setAiFeedbackText] = useState(
    "Awaiting structural & semantic evaluation…"
  );

  const [rubric, setRubric] = useState([
    { criterion: "Correct identification of algorithm / concept approach", max: 5, ai: 4.5, faculty: 4.5 },
    { criterion: "Structural completeness & node hierarchy", max: 5, ai: 4.5, faculty: 4.5 },
    { criterion: "Flow connectivity & edge/branch accuracy", max: 5, ai: 4.0, faculty: 4.0 },
    { criterion: "Clarity of written explanation", max: 5, ai: 4.5, faculty: 4.5 }
  ]);

  const [facultyFeedback, setFacultyFeedback] = useState(
    "Clear structure and logical progression across extracted steps."
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [countdown, setCountdown] = useState(4);
  const [showRejectModal, setShowRejectModal] = useState(false);

  const runDynamicEvaluation = async (benchmarkId = selectedBenchmark, promptText = customPrompt) => {
    const diagram = evaluationData?.extractedDiagram;
    const rawText = evaluationData?.rawOcrText || "";

    if (diagram && Array.isArray(diagram.nodes) && diagram.nodes.length > 0) {
      setEvaluating(true);
      try {
        const res = await fetch("/api/diagram/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            diagramType: benchmarkId,
            filename: evaluationData?.filename,
            studentReg: evaluationData?.reg || "21CS041",
            questionId: evaluationData?.questions?.[0]?.qNumber || "Q1",
            customPrompt: promptText,
            extractedDiagram: diagram,
            rawText,
            visionConfig: getSavedVisionConfig()
          })
        });
        const data = await res.json();
        if (data.success && data.evaluation) {
          const ev = data.evaluation;
          setDiagramEval(ev);
          const criteria = (ev.metrics?.criteriaScores || []).map(c => ({
            criterion: c.criterion,
            max: c.max,
            ai: c.score,
            faculty: c.score,
            comment: c.comment,
            status: c.status
          }));

          // Add text explanation criterion if substantial handwritten prose was also extracted
          const wordCount = rawText.trim() ? rawText.trim().split(/\s+/).filter(Boolean).length : 0;
          if (wordCount >= 18) {
            const textScore = Number(Math.min(5, Math.max(2.5, (wordCount / 35) * 4.5)).toFixed(1));
            criteria.push({
              criterion: `Written Handwritten Explanation (${wordCount} words extracted)`,
              max: 5,
              ai: textScore,
              faculty: textScore,
              comment: "Evaluated alongside diagram labels and technical phrasing.",
              status: textScore >= 4 ? "High Accuracy" : "Partial Credit"
            });
          }

          if (criteria.length > 0) {
            setRubric(criteria);
          }
          const fb = ev.metrics?.diagnosticFeedback || "Diagram and node structure evaluated.";
          setAiFeedbackText(fb);
          setFacultyFeedback(fb);
          setEvaluating(false);
          return;
        }
      } catch (e) {
        console.warn("Backend diagram evaluate failed, using client scoring fallback:", e);
      }
      setEvaluating(false);
    }

    // Text-only / fallback dynamic rubric scoring
    if (rawText.trim().length > 0) {
      const words = rawText.trim().split(/\s+/).filter(Boolean);
      const qCount = evaluationData?.questions?.length || 1;
      const depthRatio = Math.min(1, words.length / 80);
      const expectedTokens = (promptText || "").toLowerCase().split(/[\s,]+/).filter(w => w.length > 2);
      const lowerText = rawText.toLowerCase();
      const matched = expectedTokens.filter(t => lowerText.includes(t));
      const kwRatio = expectedTokens.length ? matched.length / expectedTokens.length : 0.85;

      const c1 = Number((4 + depthRatio * 5.5).toFixed(1));
      const c2 = Number((3 + kwRatio * 6.5).toFixed(1));
      const c3 = Number((3 + Math.min(1, qCount / 2) * 2).toFixed(1));
      const nextRubric = [
        { criterion: "Conceptual depth & completeness of written answer", max: 10, ai: c1, faculty: c1 },
        { criterion: expectedTokens.length ? `Keyword & rubric alignment (${matched.length}/${expectedTokens.length} matched)` : "Terminology & technical precision", max: 10, ai: c2, faculty: c2 },
        { criterion: "Answer structure & clarity", max: 5, ai: c3, faculty: c3 }
      ];
      setRubric(nextRubric);
      const msg = `Evaluated ${words.length} handwritten words across ${qCount} answer segment(s).`;
      setAiFeedbackText(msg);
      setFacultyFeedback(msg);
    }
  };

  useEffect(() => {
    if (evaluationData) {
      setSelectedBenchmark(evaluationData.diagramBenchmark || "auto_general");
      setCustomPrompt(evaluationData.customPrompt || "");
      runDynamicEvaluation(
        evaluationData.diagramBenchmark || "auto_general",
        evaluationData.customPrompt || ""
      );
    }
  }, [evaluationData]);

  const totalFacultyMarks = Number(rubric.reduce((sum, r) => sum + Number(r.faculty || 0), 0).toFixed(1));
  const totalAiMarks = Number(rubric.reduce((sum, r) => sum + Number(r.ai || 0), 0).toFixed(1));
  const maxMarks = rubric.reduce((sum, r) => sum + r.max, 0);
  const agreementPct = maxMarks > 0
    ? Math.max(0, Math.round((1 - Math.abs(totalFacultyMarks - totalAiMarks) / maxMarks) * 100))
    : 100;

  const handleMarkChange = (index, val) => {
    const updated = [...rubric];
    const clamped = Math.max(0, Math.min(updated[index].max, Number(val) || 0));
    updated[index].faculty = clamped;
    setRubric(updated);
  };

  const handleApprove = async () => {
    if (submitting || submitted) return;
    setSubmitting(true);
    try {
      await fetch("/api/evaluations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student: evaluationData?.student || "Aravind Krishnan",
          reg: evaluationData?.reg || "21CS041",
          subject: evaluationData?.subject || "Data Structures & Algorithms (CS301)",
          marks: totalFacultyMarks,
          total: maxMarks,
          status: "Approved",
          diagramType: evaluationData?.extractedDiagram?.diagramCategory || (hasDiagram ? "Diagram" : "Handwritten Text"),
          diagramMetrics: diagramEval?.metrics
            ? {
                structuralSimilarity: diagramEval.metrics.structuralSimilarity,
                labelAccuracy: diagramEval.metrics.labelAccuracy,
                flowCorrectness: diagramEval.metrics.flowCorrectness,
                patternCompliance: diagramEval.metrics.patternCompliance
              }
            : null,
          rubric,
          aiFeedback: aiFeedbackText,
          facultyFeedback
        })
      });
    } catch (e) {
      console.warn("Offline fallback", e);
    } finally {
      setSubmitting(false);
      setSubmitted(true);
      setShowSuccessModal(true);
      setCountdown(4);
    }
  };

  const handleRejectConfirm = async (reason) => {
    try {
      await fetch("/api/evaluations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student: evaluationData?.student || "Aravind Krishnan",
          reg: evaluationData?.reg || "21CS041",
          subject: evaluationData?.subject || "Data Structures & Algorithms (CS301)",
          marks: 0,
          total: maxMarks,
          status: "Flagged",
          facultyFeedback: reason || "Flagged for manual re-evaluation / re-scanning."
        })
      });
    } catch (e) {}
    setShowRejectModal(false);
    if (go) go("ocr");
  };

  useEffect(() => {
    if (!showSuccessModal) return;
    if (countdown <= 0) {
      if (go) go("faculty");
      return;
    }
    const timer = setTimeout(() => {
      setCountdown(c => c - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [showSuccessModal, countdown, go]);

  const diagramMetrics = diagramEval?.metrics;

  return (
    <div className="fade-in">
      <PageHeader
        eyebrow="Multimodal Evaluation Desk"
        title={hasDiagram ? `Diagram & Script Assessment — ${evaluationData?.extractedDiagram?.diagramCategory || "Diagram"}` : "Student Paper Assessment"}
        subtitle={`${evaluationData?.student || "Aravind Krishnan"} · Reg: ${evaluationData?.reg || "21CS041"} · ${evaluationData?.subject || "Data Structures (CS301)"}`}
      >
        {hasDiagram && (
          <Badge tone="primary" icon={GitBranch}>
            {evaluationData.extractedDiagram.nodes.length} Nodes · {evaluationData.extractedDiagram.edges?.length || 0} Edges
          </Badge>
        )}
        <Btn variant="secondary" size="sm" icon={ChevronLeft} onClick={() => go && go("ocr")}>Back to Extraction</Btn>
        <Btn variant="secondary" size="sm" icon={ChevronRight} onClick={() => go && go("faculty")}>Faculty Dashboard</Btn>
      </PageHeader>

      {submitted && (
        <div style={{
          padding: "12px 16px", borderRadius: 8, background: "var(--success-soft)",
          color: "var(--success-text)", fontSize: 13, fontWeight: 700, marginBottom: 16,
          border: "1px solid rgba(16, 185, 129, 0.3)", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10
        }}>
          <div className="flex items-center gap-2">
            <CheckCircle2 size={18} />
            <span>✓ Evaluation successfully approved &amp; submitted to university grading records!</span>
          </div>
          <Btn variant="primary" size="sm" icon={ArrowRight} onClick={() => go && go("faculty")}>
            View in Dashboard
          </Btn>
        </div>
      )}

      {/* Rubric & Reference Key Selector Bar */}
      <div className="erp-card" style={{ padding: "12px 16px", marginBottom: 16 }}>
        <div className="flex flex-wrap items-end gap-3">
          <div style={{ flex: "1 1 240px" }}>
            <label className="erp-label">Evaluation Benchmark / Diagram Rubric</label>
            <select
              className="erp-input"
              style={{ padding: "6px 10px", fontSize: 12.5 }}
              value={selectedBenchmark}
              onChange={e => setSelectedBenchmark(e.target.value)}
            >
              {BENCHMARK_OPTIONS.map(b => (
                <option key={b.id} value={b.id}>{b.label}</option>
              ))}
            </select>
          </div>
          <div style={{ flex: "2 1 280px" }}>
            <label className="erp-label">Expected Nodes / Keywords / Reference Prompt</label>
            <input
              type="text"
              className="erp-input"
              style={{ padding: "6px 10px", fontSize: 12.5 }}
              value={customPrompt}
              onChange={e => setCustomPrompt(e.target.value)}
              placeholder="Optional: e.g. Start, low <= high, mid, Return -1, Stop (comma or space separated)"
            />
          </div>
          <Btn
            variant="primary"
            size="sm"
            icon={evaluating ? RefreshCw : Sparkles}
            disabled={evaluating}
            onClick={() => runDynamicEvaluation(selectedBenchmark, customPrompt)}
          >
            {evaluating ? "Evaluating…" : "Re-Evaluate with AI Rubric"}
          </Btn>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div style={{ gridColumn: "span 2" }} className="flex flex-col gap-4">
          {/* Diagram / Flowchart / Node-Pattern Comparison & Metrics */}
          {hasDiagram && (
            <SectionCard
              title={`Extracted ${evaluationData.extractedDiagram.diagramCategory || "Diagram"} Evaluation`}
              action={
                <Badge tone="success">
                  {diagramEval?.evaluationEngine || "Topological Graph Evaluator"}
                </Badge>
              }
            >
              {/* 4 Structural Metrics */}
              {diagramMetrics && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" style={{ marginBottom: 14 }}>
                  {[
                    { label: "Structure & Hierarchy", val: diagramMetrics.structuralSimilarity },
                    { label: "Node Label Precision", val: diagramMetrics.labelAccuracy },
                    { label: "Flow & Edge Continuity", val: diagramMetrics.flowCorrectness },
                    { label: "Pattern Compliance", val: diagramMetrics.patternCompliance }
                  ].map(m => (
                    <div key={m.label} style={{ padding: 10, borderRadius: 8, background: "var(--bg-card-alt)", border: "1px solid var(--border-subtle)" }}>
                      <p style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted)", margin: 0 }}>{m.label}</p>
                      <p style={{ fontSize: 20, fontWeight: 800, color: m.val >= 75 ? "var(--success)" : "var(--warning)", margin: "4px 0" }}>
                        {m.val}%
                      </p>
                      <div className="erp-progress" style={{ height: 5 }}>
                        <div style={{ width: `${m.val}%`, background: m.val >= 75 ? "var(--success)" : "var(--warning)" }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Side by side Scan Overlay vs Reconstructed SVG */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <p style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)", margin: "0 0 6px" }}>
                    Original Scan (Detected Nodes &amp; Links)
                  </p>
                  {evaluationData.previewUrl ? (
                    <AnnotatedImageOverlay
                      previewSrc={evaluationData.previewUrl}
                      fileName={evaluationData.filename || "diagram"}
                      diagram={evaluationData.extractedDiagram}
                      showOverlay={true}
                      height={240}
                    />
                  ) : (
                    <div style={{ height: 240, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg-card-alt)", borderRadius: 8, fontSize: 12, color: "var(--text-muted)" }}>
                      Preview unavailable
                    </div>
                  )}
                </div>
                <div>
                  <p style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)", margin: "0 0 6px" }}>
                    Reconstructed Graph ({evaluationData.extractedDiagram.nodes.length} Nodes · {evaluationData.extractedDiagram.edges?.length || 0} Edges)
                  </p>
                  <DiagramGraphSVG
                    nodes={evaluationData.extractedDiagram.nodes}
                    edges={evaluationData.extractedDiagram.edges || []}
                    height={240}
                  />
                </div>
              </div>

              {/* Strengths & Issues */}
              {(diagramMetrics?.strengths?.length > 0 || diagramMetrics?.issues?.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3" style={{ marginTop: 12 }}>
                  <div style={{ padding: 10, borderRadius: 8, background: "var(--success-soft)", fontSize: 12 }}>
                    <p style={{ fontWeight: 700, color: "var(--success-text)", margin: "0 0 4px" }}>✓ Verified Structural Strengths</p>
                    <ul style={{ margin: 0, paddingLeft: 16, color: "var(--success-text)", lineHeight: 1.5 }}>
                      {(diagramMetrics.strengths || []).map((s, i) => <li key={i}>{s}</li>)}
                    </ul>
                  </div>
                  <div style={{ padding: 10, borderRadius: 8, background: diagramMetrics.issues?.length ? "var(--warning-soft)" : "var(--bg-card-alt)", fontSize: 12 }}>
                    <p style={{ fontWeight: 700, color: diagramMetrics.issues?.length ? "var(--warning-text)" : "var(--text-muted)", margin: "0 0 4px" }}>
                      {diagramMetrics.issues?.length ? "⚠ Detected Gaps / Warnings" : "✓ No Structural Warnings"}
                    </p>
                    {diagramMetrics.issues?.length ? (
                      <ul style={{ margin: 0, paddingLeft: 16, color: "var(--warning-text)", lineHeight: 1.5 }}>
                        {diagramMetrics.issues.map((s, i) => <li key={i}>{s}</li>)}
                      </ul>
                    ) : (
                      <p style={{ margin: 0, color: "var(--text-muted)" }}>All extracted nodes, labels, and flow links passed topology checks.</p>
                    )}
                  </div>
                </div>
              )}
            </SectionCard>
          )}

          {/* Student's Answer / Extracted Labels from OCR */}
          <SectionCard
            title={hasDiagram ? "Extracted Handwritten Text & Node Corpus" : "Student's Answer (Extracted via OCR)"}
            action={<Badge tone="success">{diagramMetrics ? `${diagramMetrics.overallConfidence}% Match` : "OCR Extracted"}</Badge>}
          >
            <div style={{
              padding: 14, borderRadius: 8, background: "var(--bg-card-alt)",
              fontFamily: "var(--font-mono)", fontSize: 12, lineHeight: 1.65, color: "var(--text-main)",
              maxHeight: 180, overflowY: "auto", whiteSpace: "pre-wrap"
            }}>
              {evaluationData?.rawOcrText || (
                `Merge Sort is a "Divide and Conquer" sorting algorithm.\n1. Divide: Split the array into two halves.\n2. Conquer: Recursively sort the two halves.\n3. Combine: Merge the sorted halves back together.`
              )}
            </div>
          </SectionCard>

          {/* Rubric Scoring Table */}
          <SectionCard title="Rubric-based Mark Allocation">
            <div style={{ overflowX: "auto" }}>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Evaluation Criterion</th>
                    <th style={{ width: 70 }}>Max</th>
                    <th style={{ width: 85 }}>AI Marks</th>
                    <th style={{ width: 105 }}>Faculty Marks</th>
                  </tr>
                </thead>
                <tbody>
                  {rubric.map((r, i) => (
                    <tr key={i}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{r.criterion}</div>
                        {r.comment && (
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>{r.comment}</div>
                        )}
                      </td>
                      <td style={{ color: "var(--text-muted)" }}>{r.max}</td>
                      <td><Badge tone="primary">{r.ai}</Badge></td>
                      <td>
                        <input
                          type="number"
                          step="0.5"
                          className="erp-input"
                          style={{ width: 74, padding: "4px 8px" }}
                          value={r.faculty}
                          min={0}
                          max={r.max}
                          onChange={e => handleMarkChange(i, e.target.value)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>

        {/* Right Column: Scoring Summary & Submission */}
        <div className="flex flex-col gap-4">
          <SectionCard title="Score Summary">
            <div style={{ textAlign: "center", padding: "12px 0" }}>
              <span style={{ fontSize: 36, fontWeight: 900, color: "var(--primary)" }}>{totalFacultyMarks}</span>
              <span style={{ fontSize: 18, color: "var(--text-muted)", fontWeight: 600 }}> / {maxMarks}</span>
              <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "4px 0 0" }}>Faculty Evaluated Score</p>
            </div>

            <div className="flex justify-between items-center" style={{ padding: "8px 0", borderTop: "1px solid var(--border-subtle)", fontSize: 12.5 }}>
              <span>AI Suggested Score</span>
              <span style={{ fontWeight: 700 }}>{totalAiMarks} / {maxMarks}</span>
            </div>

            <div className="flex justify-between items-center" style={{ padding: "8px 0", borderTop: "1px solid var(--border-subtle)", fontSize: 12.5 }}>
              <span>Agreement Rating</span>
              <Badge tone={agreementPct >= 85 ? "success" : "warning"}>{agreementPct}% Match</Badge>
            </div>
          </SectionCard>

          <SectionCard title="AI Diagnostic Feedback">
            <p style={{ fontSize: 12.5, color: "var(--text-muted)", lineHeight: 1.6, margin: 0 }}>
              {aiFeedbackText}
            </p>
          </SectionCard>

          <SectionCard title="Faculty Examiner Feedback">
            <textarea
              className="erp-input"
              rows={4}
              value={facultyFeedback}
              onChange={e => setFacultyFeedback(e.target.value)}
              placeholder="Enter specific constructive feedback for the student report card…"
            />
          </SectionCard>

          {/* Action buttons with live status banner */}
          <div className="flex flex-col gap-2.5">
            {submitted && (
              <div style={{
                padding: "10px 14px", borderRadius: 8, background: "var(--success-soft)",
                color: "var(--success-text)", fontSize: 12.5, fontWeight: 700,
                display: "flex", alignItems: "center", justifyContent: "space-between",
                border: "1px solid rgba(16, 185, 129, 0.3)"
              }}>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 size={16} /> Marks Approved ({totalFacultyMarks}/{maxMarks})
                </span>
                <button
                  type="button"
                  onClick={() => setShowSuccessModal(true)}
                  style={{
                    textDecoration: "underline", background: "none", border: "none",
                    color: "inherit", cursor: "pointer", fontWeight: 700, fontSize: 12
                  }}
                >
                  View Details &amp; Next
                </button>
              </div>
            )}

            <div className="flex gap-2">
              <Btn
                variant="danger"
                style={{ flex: 1 }}
                icon={XCircle}
                onClick={() => setShowRejectModal(true)}
                disabled={submitting}
              >
                Reject / Re-scan
              </Btn>
              <Btn
                variant="success"
                style={{ flex: 1 }}
                icon={submitting ? RefreshCw : CheckCircle2}
                onClick={handleApprove}
                disabled={submitting || submitted}
              >
                {submitting ? "Submitting…" : submitted ? "✓ Approved" : "Approve Marks"}
              </Btn>
            </div>
          </div>
        </div>
      </div>

      {/* SUCCESS MODAL POPUP */}
      {showSuccessModal && (
        <div style={{
          position: "fixed", inset: 0, zIndex: 9999,
          background: "rgba(15, 23, 42, 0.65)", backdropFilter: "blur(6px)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 16
        }}>
          <div style={{
            background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border-subtle)",
            boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.4)", width: "100%", maxWidth: 480,
            padding: 28, textAlign: "center", position: "relative"
          }}>
            <button
              onClick={() => setShowSuccessModal(false)}
              style={{
                position: "absolute", top: 16, right: 16, background: "none", border: "none",
                color: "var(--text-muted)", cursor: "pointer", padding: 4
              }}
            >
              <X size={20} />
            </button>

            <div style={{
              width: 68, height: 68, borderRadius: "50%", background: "var(--success-soft)",
              border: "2px solid var(--success)", display: "flex", alignItems: "center",
              justifyContent: "center", margin: "0 auto 16px"
            }}>
              <CheckCircle2 size={38} color="var(--success)" />
            </div>

            <h3 style={{ fontSize: 20, fontWeight: 800, margin: "0 0 6px", color: "var(--text-main)" }}>
              Marks Approved &amp; Published!
            </h3>
            <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 20px" }}>
              Assessment successfully recorded into university examination records and live ERP database.
            </p>

            <div style={{
              background: "var(--bg-card-alt)", borderRadius: 10, padding: 14,
              border: "1px solid var(--border-subtle)", marginBottom: 18, textAlign: "left"
            }}>
              <div className="flex justify-between items-center" style={{ marginBottom: 8, fontSize: 13 }}>
                <span style={{ color: "var(--text-muted)" }}>Student:</span>
                <span style={{ fontWeight: 700 }}>{evaluationData?.student || "Aravind Krishnan"} ({evaluationData?.reg || "21CS041"})</span>
              </div>
              <div className="flex justify-between items-center" style={{ marginBottom: 8, fontSize: 13 }}>
                <span style={{ color: "var(--text-muted)" }}>Subject:</span>
                <span style={{ fontWeight: 600 }}>{evaluationData?.subject || "Data Structures (CS301)"}</span>
              </div>
              <div className="flex justify-between items-center" style={{ marginBottom: 8, fontSize: 13 }}>
                <span style={{ color: "var(--text-muted)" }}>Score Awarded:</span>
                <span style={{ fontWeight: 800, fontSize: 16, color: "var(--primary)" }}>
                  {totalFacultyMarks} / {maxMarks} <span style={{ fontSize: 12, color: "var(--text-muted)" }}>({Math.round((totalFacultyMarks / maxMarks) * 100)}%)</span>
                </span>
              </div>
              <div className="flex justify-between items-center" style={{ fontSize: 13 }}>
                <span style={{ color: "var(--text-muted)" }}>Status:</span>
                <Badge tone="success">Synced with Campus ERP</Badge>
              </div>
            </div>

            <div style={{
              fontSize: 12, color: "var(--primary)", fontWeight: 600, marginBottom: 16,
              background: "var(--primary-soft)", padding: "8px 12px", borderRadius: 6
            }}>
              Redirecting to Faculty Dashboard in {countdown}s…
            </div>

            <div className="flex flex-col gap-2">
              <Btn
                variant="primary"
                style={{ width: "100%" }}
                icon={ArrowRight}
                onClick={() => go && go("faculty")}
              >
                Go to Faculty Dashboard Now
              </Btn>
              <div className="flex gap-2">
                <Btn
                  variant="secondary"
                  style={{ flex: 1 }}
                  icon={UploadCloud}
                  onClick={() => go && go("upload")}
                >
                  Evaluate Next Paper
                </Btn>
                <Btn
                  variant="ghost"
                  style={{ flex: 1 }}
                  icon={GraduationCap}
                  onClick={() => go && go("student")}
                >
                  Student Portal
                </Btn>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* REJECT / RE-SCAN MODAL POPUP */}
      {showRejectModal && (
        <div style={{
          position: "fixed", inset: 0, zIndex: 9999,
          background: "rgba(15, 23, 42, 0.65)", backdropFilter: "blur(6px)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: 16
        }}>
          <div style={{
            background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border-subtle)",
            boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.4)", width: "100%", maxWidth: 440,
            padding: 24, textAlign: "center", position: "relative"
          }}>
            <button
              onClick={() => setShowRejectModal(false)}
              style={{
                position: "absolute", top: 16, right: 16, background: "none", border: "none",
                color: "var(--text-muted)", cursor: "pointer", padding: 4
              }}
            >
              <X size={20} />
            </button>

            <div style={{
              width: 56, height: 56, borderRadius: "50%", background: "var(--danger-soft)",
              border: "2px solid var(--danger)", display: "flex", alignItems: "center",
              justifyContent: "center", margin: "0 auto 14px"
            }}>
              <AlertTriangle size={30} color="var(--danger)" />
            </div>

            <h3 style={{ fontSize: 18, fontWeight: 800, margin: "0 0 6px", color: "var(--text-main)" }}>
              Reject or Re-scan Paper?
            </h3>
            <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "0 0 18px", lineHeight: 1.5 }}>
              Choose an action for this answer script. You can either re-scan with OCR or flag it for moderation.
            </p>

            <div className="flex flex-col gap-2">
              <Btn
                variant="primary"
                style={{ width: "100%" }}
                icon={ScanLine}
                onClick={() => {
                  setShowRejectModal(false);
                  if (go) go("ocr");
                }}
              >
                Re-scan Answer Booklet (OCR)
              </Btn>
              <Btn
                variant="danger"
                style={{ width: "100%" }}
                icon={XCircle}
                onClick={() => handleRejectConfirm("Flagged by faculty for unclear handwriting")}
              >
                Flag for Head Examiner Moderation
              </Btn>
              <Btn
                variant="ghost"
                style={{ width: "100%" }}
                onClick={() => setShowRejectModal(false)}
              >
                Cancel
              </Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ----------------------------------------------------------------------- */
/* STUDENT PORTAL                                                          */
/* ----------------------------------------------------------------------- */

const StudentDashboard = () => (
  <div className="fade-in">
    <PageHeader
      eyebrow="Academic Portal"
      title="Student Gradebook & Evaluated Papers"
      subtitle="Aravind Krishnan · Register No: 21CS041 · Semester 5 · B.E. Computer Science & Engineering"
    >
      <Btn variant="primary" icon={Download}>Download Official Grade Card</Btn>
    </PageHeader>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" style={{ marginBottom: 20 }}>
      <StatCard label="Current CGPA" value="8.42" delta="+0.18" up icon={Award} tone="primary" />
      <StatCard label="Average Score" value="78.5%" delta="+2.4%" up icon={TrendingUp} tone="success" />
      <StatCard label="Enrolled Courses" value="6" icon={BookOpen} />
      <StatCard label="Department Rank" value="#12" delta="3 ranks" up icon={GraduationCap} />
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5" style={{ marginBottom: 20 }}>
      <div style={{ gridColumn: "span 2" }}>
        <SectionCard title="Semester 5 Test Score Progression">
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={[
              { test: "Unit Test 1", score: 32 }, { test: "Unit Test 2", score: 36 },
              { test: "Mid Sem", score: 34 }, { test: "Unit Test 3", score: 42 }
            ]}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-subtle)" />
              <XAxis dataKey="test" tick={{ fontSize: 12, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
              <YAxis domain={[0, 50]} tick={{ fontSize: 12, fill: "var(--text-muted)" }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-card)", fontSize: 12 }} />
              <Line type="monotone" dataKey="score" stroke="#1D4ED8" strokeWidth={2.5} dot={{ r: 4, fill: "#1D4ED8" }} />
            </LineChart>
          </ResponsiveContainer>
        </SectionCard>
      </div>

      <SectionCard title="Evaluated Course Breakdown">
        <div className="flex flex-col gap-2.5">
          {[
            { subject: "Data Structures & Algorithms", marks: "42/50", grade: "A", status: "Published" },
            { subject: "Database Management Systems", marks: "45/50", grade: "A+", status: "Published" },
            { subject: "Operating Systems", marks: "31/50", grade: "B", status: "Published" },
            { subject: "Computer Networks", marks: "38/50", grade: "A-", status: "Published" },
          ].map(s => (
            <div key={s.subject} className="flex items-center justify-between" style={{ padding: "8px 10px", borderRadius: 8, background: "var(--bg-card-alt)" }}>
              <div>
                <p style={{ fontSize: 12.5, fontWeight: 700, margin: 0 }}>{s.subject}</p>
                <p style={{ fontSize: 11, color: "var(--text-muted)", margin: "2px 0 0" }}>{s.marks}</p>
              </div>
              <Badge tone="primary">{s.grade}</Badge>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>

    <SectionCard title="Evaluated Answer Sheets & Teacher Remarks">
      <div style={{ overflowX: "auto" }}>
        <table className="erp-table">
          <thead>
            <tr>
              <th>Course Name</th>
              <th>Marks</th>
              <th>Grade</th>
              <th>Faculty Feedback</th>
              <th>Answer Script</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={{ fontWeight: 600 }}>Data Structures & Algorithms (CS301)</td>
              <td><b>42</b>/50</td>
              <td><Badge tone="success">A</Badge></td>
              <td style={{ color: "var(--text-muted)" }}>Good grasp of the recurrence and complexity derivation.</td>
              <td><Btn variant="ghost" size="sm" icon={Eye}>View OCR Script</Btn></td>
            </tr>
            <tr>
              <td style={{ fontWeight: 600 }}>Database Management Systems (CS304)</td>
              <td><b>45</b>/50</td>
              <td><Badge tone="success">A+</Badge></td>
              <td style={{ color: "var(--text-muted)" }}>Comprehensive B+ Tree analysis and clear disk I/O steps.</td>
              <td><Btn variant="ghost" size="sm" icon={Eye}>View OCR Script</Btn></td>
            </tr>
          </tbody>
        </table>
      </div>
    </SectionCard>
  </div>
);

/* ----------------------------------------------------------------------- */
/* ADMIN CONSOLE                                                           */
/* ----------------------------------------------------------------------- */

const AdminPage = () => (
  <div className="fade-in">
    <PageHeader
      eyebrow="Administration"
      title="Examination Controller Console"
      subtitle="University-wide evaluation management, faculty allocations, and system audit logs."
    >
      <Btn variant="primary" icon={Plus}>Add Faculty / Student</Btn>
    </PageHeader>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" style={{ marginBottom: 20 }}>
      <StatCard label="Total Faculty" value="86" icon={Users} />
      <StatCard label="Registered Students" value="3,214" icon={GraduationCap} />
      <StatCard label="Active Exam Papers" value="42" icon={BookOpen} />
      <StatCard label="OCR System Uptime" value="99.98%" icon={Activity} tone="success" />
    </div>

    <SectionCard title="Institutional User Directory">
      <div style={{ overflowX: "auto" }}>
        <table className="erp-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Department</th>
              <th>Email</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {DEMO_ACCOUNTS.map(u => (
              <tr key={u.email}>
                <td>
                  <div className="flex items-center gap-2">
                    <Avatar name={u.name} size={24} />
                    <span style={{ fontWeight: 600 }}>{u.name}</span>
                  </div>
                </td>
                <td><Badge tone={u.role === "Admin" ? "danger" : u.role === "Faculty" ? "primary" : "neutral"}>{u.role}</Badge></td>
                <td style={{ color: "var(--text-muted)" }}>{u.dept}</td>
                <td style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>{u.email}</td>
                <td><Badge tone="success">Active</Badge></td>
                <td>
                  <div className="flex gap-2">
                    <Pencil size={14} color="var(--text-muted)" style={{ cursor: "pointer" }} />
                    <Trash2 size={14} color="var(--danger)" style={{ cursor: "pointer" }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>

    <AdminCollegeManager />
  </div>
);

/* ----------------------------------------------------------------------- */
/* ANALYTICS, KNOWLEDGE BASE, ERP, PROFILE                                 */
/* ----------------------------------------------------------------------- */

const AnalyticsPage = () => (
  <div className="fade-in">
    <PageHeader eyebrow="Institutional Insights" title="Performance & Pass Analytics" subtitle="Semester 5 Regulation R21 Evaluation Statistics." />
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" style={{ marginBottom: 20 }}>
      <StatCard label="Average Marks" value="36.8 / 50" delta="+2.1%" up icon={BarChart3} />
      <StatCard label="Pass Percentage" value="82.0%" delta="+1.4%" up icon={CheckCircle2} tone="success" />
      <StatCard label="Scripts Evaluated" value="4,238" delta="+9.6%" up icon={FileText} />
      <StatCard label="OCR Accuracy" value="96.4%" delta="+0.8%" up icon={Award} tone="primary" />
    </div>
  </div>
);

const KnowledgePage = () => (
  <div className="fade-in">
    <PageHeader eyebrow="Course Material" title="Knowledge Base & Rubrics Index" subtitle="Indexed syllabus documents, model answers, and textbook references." />
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div style={{ gridColumn: "span 2" }}>
        <SectionCard title="Indexed Evaluation Rubrics">
          <table className="erp-table">
            <thead><tr><th>Document</th><th>Subject</th><th>Status</th></tr></thead>
            <tbody>
              <tr><td>CS301_Rubric_UnitTest3.pdf</td><td>Data Structures</td><td><Badge tone="success">Indexed</Badge></td></tr>
              <tr><td>CS304_DBMS_RegulationR21.pdf</td><td>DBMS</td><td><Badge tone="success">Indexed</Badge></td></tr>
              <tr><td>CS305_OperatingSystems_Key.pdf</td><td>Operating Systems</td><td><Badge tone="success">Indexed</Badge></td></tr>
            </tbody>
          </table>
        </SectionCard>
      </div>
      <SectionCard title="Search Knowledge Base">
        <input className="erp-input" placeholder="e.g. Master Theorem Case 2…" style={{ marginBottom: 12 }} />
        <Btn variant="primary" style={{ width: "100%" }} icon={Search}>Search Reference Index</Btn>
      </SectionCard>
    </div>
  </div>
);

const ERPPage = ({ user }) => <ErpIntegrationConsole user={user} />;

const ProfilePage = ({ user, theme, toggleTheme }) => (
  <div className="fade-in">
    <PageHeader eyebrow="Account" title="Profile & Security Settings" subtitle="Institutional identity and preferences." />
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <SectionCard title="Personal Identity">
        <div style={{ textAlign: "center", padding: "12px 0" }}>
          <Avatar name={user?.name || "Dr. S. Meenakshi"} size={64} />
          <h3 style={{ fontSize: 16, fontWeight: 800, margin: "10px 0 2px" }}>{user?.name || "Dr. S. Meenakshi"}</h3>
          <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: 0 }}>{user?.role} &middot; Computer Science</p>
          <Badge tone="primary" style={{ marginTop: 8 }}>{user?.email || "faculty@evalsuite.edu"}</Badge>
        </div>
      </SectionCard>

      <div style={{ gridColumn: "span 2" }} className="flex flex-col gap-4">
        <SectionCard title="Appearance & Preferences">
          <div className="flex justify-between items-center" style={{ padding: "8px 0" }}>
            <div>
              <p style={{ fontSize: 13, fontWeight: 700, margin: 0 }}>Interface Theme</p>
              <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "2px 0 0" }}>
                Switch between University Campus Clean Light mode and Executive Dark Slate mode.
              </p>
            </div>
            <button onClick={toggleTheme} className="erp-btn erp-btn-secondary erp-btn-sm">
              {theme === "dark" ? <Sun size={14} color="#F59E0B" /> : <Moon size={14} />}
              <span>{theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}</span>
            </button>
          </div>
        </SectionCard>
      </div>
    </div>
  </div>
);

/* ----------------------------------------------------------------------- */
/* MAIN APP COMPONENT                                                      */
/* ----------------------------------------------------------------------- */

export default function App() {
  const [authed, setAuthed] = useState(false);
  const [user, setUser] = useState(null);
  const [page, setPage] = useState("faculty");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState("light"); // Default to clean University Light theme!
  const [ocrTarget, setOcrTarget] = useState(null);
  const [evaluationData, setEvaluationData] = useState(null);
  const [questionPaperData, setQuestionPaperData] = useState(null);
  const [ragEvaluation, setRagEvaluation] = useState(null);

  const toggleTheme = () => {
    setTheme(t => (t === "light" ? "dark" : "light"));
  };

  const handleLogin = (authenticatedUser) => {
    setUser(authenticatedUser);
    setAuthed(true);
    if (authenticatedUser.role === "Student") {
      setPage("student");
    } else if (authenticatedUser.role === "College") {
      setPage("college");
    } else if (authenticatedUser.role === "Admin") {
      setPage("admin");
    } else {
      setPage("faculty");
    }
  };

  const handleLogout = () => {
    setAuthed(false);
    setUser(null);
  };

  if (!authed) {
    return (
      <div className="erp-theme">
        <GlobalStyles theme={theme} />
        <LoginPage onLogin={handleLogin} theme={theme} toggleTheme={toggleTheme} />
      </div>
    );
  }

  const renderPage = () => {
    switch (page) {
      case "college": return <CollegeDashboard user={user} />;
      case "faculty": return <FacultyDashboard go={setPage} user={user} />;
      case "question-paper": return (
        <QuestionPaperUpload
          user={user}
          initialData={questionPaperData}
          onNextStep={(qp) => {
            setQuestionPaperData(qp);
            setPage("answer-pdf");
          }}
        />
      );
      case "answer-pdf": return (
        <AnswerSheetWorkspace
          user={user}
          questionPaper={questionPaperData}
          onBack={() => setPage("question-paper")}
          onEvaluationReady={(ev) => {
            setRagEvaluation(ev);
            setPage("rag-eval");
          }}
        />
      );
      case "rag-eval": return (
        <RagEvaluationDesk
          evaluation={ragEvaluation}
          user={user}
          onBackToExtraction={() => setPage("answer-pdf")}
          onReEvaluate={() => setPage("answer-pdf")}
        />
      );
      case "upload": return <UploadPage go={setPage} setOcrTarget={setOcrTarget} />;
      case "ocr": return <OCRPage go={setPage} ocrTarget={ocrTarget} setEvaluationData={setEvaluationData} />;
      case "evaluate": return <EvaluationPage evaluationData={evaluationData} go={setPage} />;
      case "student": return <StudentDashboard go={setPage} />;
      case "analytics": return <AnalyticsPage />;
      case "admin": return <AdminPage />;
      case "knowledge": return <KnowledgePage />;
      case "erp": return <ERPPage user={user} />;
      case "profile": return <ProfilePage user={user} theme={theme} toggleTheme={toggleTheme} />;
      default: return <FacultyDashboard go={setPage} user={user} />;
    }
  };

  return (
    <div className="erp-theme erp-grid-bg">
      <GlobalStyles theme={theme} />
      <Sidebar
        page={page}
        setPage={setPage}
        user={user}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
        onLogout={handleLogout}
      />
      <div style={{ marginLeft: 0 }} id="erp-main">
        <Topbar
          title="EvalSuite ERP"
          user={user}
          setMobileOpen={setMobileOpen}
          onLogout={handleLogout}
          theme={theme}
          toggleTheme={toggleTheme}
        />
        <main style={{ padding: "24px 20px", maxWidth: 1360, margin: "0 auto" }}>
          {renderPage()}
        </main>
      </div>
      <style>{`
        @media (min-width: 901px) {
          #erp-main { margin-left: 240px !important; }
        }
      `}</style>
    </div>
  );
}
