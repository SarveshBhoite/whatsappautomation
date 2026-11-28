"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2, Plus, Shield, Check, X, Copy, RefreshCw, Layers, Users, Search,
  Edit3, Trash2, Power, CheckCircle2, AlertCircle, ArrowLeft, Key, Lock, Mail,
  ExternalLink, Sparkles, LifeBuoy, Clock, Send
} from "lucide-react";

interface User {
  id: string;
  email: string;
  name: string | null;
  role: string;
}

interface Organization {
  id: string;
  name: string;
  enabledModules: string[];
  status: string;
  users: User[];
  waConfig?: { phoneNumberId: string; wabaId: string } | null;
  gmbConfig?: { locationId: string; accountId: string } | null;
  gmailConfig?: { emailAddress: string } | null;
  linkedInConfig?: { memberName: string; companyName: string } | null;
}

const MODULE_CATEGORIES = [
  {
    category: "Messaging & AI Automation",
    modules: [
      { key: "whatsapp", label: "WhatsApp Automation & Chats", desc: "Official WABA, broadcasts & inbox" },
      { key: "instagram", label: "Instagram Direct Messaging", desc: "DM automation & comment replies" },
      { key: "flows", label: "Interactive Flow Builder", desc: "No-code chatbot flow visualizer" },
      { key: "ai_agent", label: "AI Agent Studio", desc: "Autonomous AI knowledge base & support agent" },
    ]
  },
  {
    category: "Google Ecosystem & Reviews",
    modules: [
      { key: "gmb", label: "Google Business Profile", desc: "Location sync & local SEO post manager" },
      { key: "reviews", label: "Google Reviews & AI Reply", desc: "Review sentiment analysis & auto-replies" },
      { key: "gmail", label: "Gmail Auto-Reply Engine", desc: "Email thread tracking & smart responder" },
      { key: "youtube", label: "YouTube Video Comments", desc: "Channel comments sync & automated replies" },
    ]
  },
  {
    category: "Paid Advertising & Growth Suite",
    modules: [
      { key: "google_ads", label: "Google Ads Campaign Manager", desc: "Search, PMax, Display & Video ad wizards" },
      { key: "meta_ads", label: "Meta Ads Manager", desc: "Facebook & Instagram campaign launcher" },
      { key: "linkedin", label: "LinkedIn Scheduler", desc: "Company & member post publisher" },
      { key: "tools", label: "Growth Tools Suite", desc: "Marketing utility apps & SEO toolkits" },
    ]
  }
];

const ALL_MODULE_KEYS = MODULE_CATEGORIES.flatMap(c => c.modules.map(m => m.key));
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || (typeof window !== "undefined" && window.location.hostname.includes("jisnudigital.com") ? "https://crmapi.jisnudigital.com" : "http://localhost:5000");

export default function AdminPage() {
  const router = useRouter();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "PENDING_APPROVAL" | "SUSPENDED">("ALL");
  const [activeTab, setActiveTab] = useState<"organizations" | "approvals" | "tickets">("organizations");

  // Support Tickets State
  const [tickets, setTickets] = useState<any[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [replyingTicketId, setReplyingTicketId] = useState<string | null>(null);
  const [ticketReplyText, setTicketReplyText] = useState("");
  const [ticketStatusUpdate, setTicketStatusUpdate] = useState("RESOLVED");
  const [submittingReply, setSubmittingReply] = useState(false);

  // Onboard Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("admin123");
  const [selectedModules, setSelectedModules] = useState<string[]>(ALL_MODULE_KEYS);
  const [creating, setCreating] = useState(false);

  // Edit Org Modal State
  const [editingOrg, setEditingOrg] = useState<Organization | null>(null);
  const [editName, setEditName] = useState("");
  const [editStatus, setEditStatus] = useState("ACTIVE");
  const [editModules, setEditModules] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  // Toast State
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Auth Guard
  useEffect(() => {
    if (typeof window !== "undefined") {
      const role = localStorage.getItem("user_role");
      if (role !== "super_admin") {
        router.push("/login");
      }
    }
  }, [router]);

  const fetchOrganizations = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/organizations`);
      if (!res.ok) throw new Error("Failed to fetch organizations");
      const data = await res.json();
      setOrganizations(data);
    } catch (err: any) {
      setError(err.message || "Failed to load clients");
    } finally {
      setLoading(false);
    }
  };

  const fetchTickets = async () => {
    setTicketsLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/tickets`, {
        headers: { "x-user-role": "super_admin" }
      });
      const data = await res.json();
      if (data.success && data.tickets) {
        setTickets(data.tickets);
      }
    } catch (err: any) {
      console.error("Error fetching tickets in admin:", err);
    } finally {
      setTicketsLoading(false);
    }
  };

  useEffect(() => {
    fetchOrganizations();
    fetchTickets();
  }, []);

  const handleApproveOrg = async (org: Organization, customModules?: string[]) => {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/organizations/${org.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "ACTIVE",
          enabledModules: customModules || org.enabledModules || ALL_MODULE_KEYS
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to approve organization");

      showToast(`✓ Approved and activated "${org.name}"!`);
      fetchOrganizations();
    } catch (err: any) {
      alert("Error approving client: " + err.message);
    }
  };

  const handleRejectOrg = async (org: Organization) => {
    if (!confirm(`Reject registration for "${org.name}"?`)) return;

    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/organizations/${org.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "REJECTED" })
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Failed to reject organization");

      showToast(`Rejected registration for "${org.name}"`);
      fetchOrganizations();
    } catch (err: any) {
      alert("Error rejecting client: " + err.message);
    }
  };

  const handleSendTicketReply = async (ticketId: string) => {
    if (!ticketReplyText.trim()) return;

    setSubmittingReply(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/tickets/${ticketId}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminReply: ticketReplyText.trim(),
          status: ticketStatusUpdate,
          adminRepliedBy: "Super Admin"
        })
      });

      const data = await res.json();
      if (data.success) {
        showToast("✓ Reply sent and ticket status updated!");
        setReplyingTicketId(null);
        setTicketReplyText("");
        fetchTickets();
      } else {
        alert(data.error || "Failed to reply to ticket");
      }
    } catch (err: any) {
      alert("Error submitting reply: " + err.message);
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim() || !newAdminEmail.trim()) return;

    setCreating(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/organizations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newOrgName.trim(),
          adminEmail: newAdminEmail.trim(),
          adminName: newAdminName.trim() || "Client Admin",
          adminPassword: newAdminPassword.trim() || "admin123",
          enabledModules: selectedModules,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to create client organization");
      }

      showToast(`✓ Organization "${newOrgName}" onboarded successfully!`);
      setNewOrgName("");
      setNewAdminEmail("");
      setNewAdminName("");
      setNewAdminPassword("admin123");
      setShowCreateModal(false);
      fetchOrganizations();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (org: Organization) => {
    setEditingOrg(org);
    setEditName(org.name);
    setEditStatus(org.status || "ACTIVE");
    setEditModules(org.enabledModules || []);
  };

  const handleSaveEdit = async () => {
    if (!editingOrg) return;

    setSavingEdit(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/organizations/${editingOrg.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          status: editStatus,
          enabledModules: editModules,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to update organization");
      }

      showToast(`✓ Saved configuration for "${editName}"`);
      setEditingOrg(null);
      fetchOrganizations();
    } catch (err: any) {
      alert(err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteOrg = async (org: Organization) => {
    if (!confirm(`Are you sure you want to completely delete "${org.name}" and all associated platform data?`)) {
      return;
    }

    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/organizations/${org.id}`, {
        method: "DELETE",
      });

      if (!res.ok) throw new Error("Failed to delete organization");
      showToast(`Deleted organization "${org.name}"`);
      fetchOrganizations();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    showToast(`Copied ${label}: ${text}`);
  };

  // Filter organizations
  const filteredOrgs = organizations.filter(org => {
    const matchesSearch =
      org.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      org.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      org.users.some(u => u.email.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesStatus =
      statusFilter === "ALL" || org.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 p-4 sm:p-8 space-y-8 font-sans">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl shadow-xl animate-fadeIn font-bold text-xs">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Navigation Bar */}
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-2xl text-amber-600 shadow-sm">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black text-slate-900 tracking-tight">Super Admin Portal</h1>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-extrabold font-mono">
                  MASTER CONSOLE
                </span>
              </div>
              <p className="text-sm text-slate-500 mt-0.5">
                Manage client organizations, configure allowed features &amp; provision access
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push("/whatsapp")}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" /> Go to Workspace
          </button>

          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl shadow-md shadow-sky-500/20 transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Onboard New Client
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Main Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200">
          <button
            onClick={() => setActiveTab("organizations")}
            className={`pb-3 px-4 text-xs font-bold border-b-2 transition flex items-center gap-2 ${
              activeTab === "organizations"
                ? "border-sky-600 text-sky-600"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <Building2 className="w-4 h-4" />
            Client Organizations ({organizations.length})
          </button>

          <button
            onClick={() => setActiveTab("approvals")}
            className={`pb-3 px-4 text-xs font-bold border-b-2 transition flex items-center gap-2 ${
              activeTab === "approvals"
                ? "border-amber-500 text-amber-600"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <Clock className="w-4 h-4" />
            Pending Approvals
            {organizations.filter(o => o.status === "PENDING_APPROVAL").length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black animate-pulse">
                {organizations.filter(o => o.status === "PENDING_APPROVAL").length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("tickets")}
            className={`pb-3 px-4 text-xs font-bold border-b-2 transition flex items-center gap-2 ${
              activeTab === "tickets"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <LifeBuoy className="w-4 h-4" />
            Support Tickets
            {tickets.filter(t => t.status === "OPEN").length > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-black">
                {tickets.filter(t => t.status === "OPEN").length} new
              </span>
            )}
          </button>
        </div>

        {/* Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between shadow-xs">
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Client Organizations</p>
              <h3 className="text-2xl font-black text-slate-900 mt-1">{organizations.length}</h3>
            </div>
            <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl text-sky-600 shadow-2xs">
              <Building2 className="h-5 w-5" />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between shadow-xs">
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Active Deployments</p>
              <h3 className="text-2xl font-black text-emerald-700 mt-1">
                {organizations.filter(o => o.status === "ACTIVE").length}
              </h3>
            </div>
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 shadow-2xs">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between shadow-xs">
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Pending Registrations</p>
              <h3 className="text-2xl font-black text-amber-600 mt-1">
                {organizations.filter(o => o.status === "PENDING_APPROVAL").length}
              </h3>
            </div>
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-600 shadow-2xs">
              <Clock className="h-5 w-5" />
            </div>
          </div>
        </div>

        {/* Active Tab Views */}
        {activeTab === "approvals" ? (
          <div className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Clock className="w-5 h-5 text-amber-600" />
                <div>
                  <h4 className="text-sm font-bold text-amber-900">Pending Self-Signup Registrations</h4>
                  <p className="text-xs text-amber-700">Review new businesses that signed up and configure their allowed workspaces before activation.</p>
                </div>
              </div>
              <span className="px-3 py-1 bg-amber-200 text-amber-900 rounded-full text-xs font-black">
                {organizations.filter(o => o.status === "PENDING_APPROVAL").length} Pending
              </span>
            </div>

            {organizations.filter(o => o.status === "PENDING_APPROVAL").length === 0 ? (
              <div className="py-16 bg-white border border-slate-200 rounded-3xl text-center space-y-2 p-6">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                <h4 className="text-base font-bold text-slate-800">All Registrations Reviewed</h4>
                <p className="text-xs text-slate-500">No new client signups waiting for approval at this time.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {organizations.filter(o => o.status === "PENDING_APPROVAL").map(org => {
                  const adminUser = org.users?.[0];
                  return (
                    <div key={org.id} className="bg-white border-2 border-amber-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-lg font-bold text-slate-900">{org.name}</h3>
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
                              PENDING APPROVAL
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            Contact Admin: <strong className="text-slate-800">{adminUser?.name || "Client"}</strong> ({adminUser?.email})
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          <button
                            onClick={() => openEditModal(org)}
                            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition cursor-pointer"
                          >
                            Configure Modules First
                          </button>
                          <button
                            onClick={() => handleRejectOrg(org)}
                            className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold rounded-xl transition cursor-pointer"
                          >
                            Reject
                          </button>
                          <button
                            onClick={() => handleApproveOrg(org)}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md shadow-emerald-600/20 transition cursor-pointer"
                          >
                            Approve &amp; Activate Client
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 pt-1 flex flex-wrap gap-2 items-center">
                        <span className="text-xs font-bold text-slate-500">Default Assigned Workspaces:</span>
                        {(org.enabledModules || []).map(mod => (
                          <span key={mod} className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold border border-slate-200">
                            {mod}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === "tickets" ? (
          <div className="space-y-4">
            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <LifeBuoy className="w-5 h-5 text-indigo-600" />
                <div>
                  <h4 className="text-sm font-bold text-indigo-900">Client Support Tickets Hub</h4>
                  <p className="text-xs text-indigo-700">Review issues and module activation requests raised by clients, and reply directly.</p>
                </div>
              </div>
              <button
                onClick={fetchTickets}
                className="px-3 py-1.5 bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-800 text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ticketsLoading ? "animate-spin" : ""}`} /> Refresh
              </button>
            </div>

            {ticketsLoading ? (
              <div className="py-16 text-center text-slate-500 text-xs">Loading support tickets...</div>
            ) : tickets.length === 0 ? (
              <div className="py-16 bg-white border border-slate-200 rounded-3xl text-center space-y-2 p-6">
                <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                <h4 className="text-base font-bold text-slate-800">Inbox Zero</h4>
                <p className="text-xs text-slate-500">No support tickets currently submitted by any client organization.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {tickets.map(ticket => (
                  <div key={ticket.id} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                          ticket.status === "OPEN"
                            ? "bg-amber-50 border-amber-200 text-amber-700"
                            : ticket.status === "IN_PROGRESS"
                            ? "bg-sky-50 border-sky-200 text-sky-700"
                            : ticket.status === "RESOLVED"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                            : "bg-slate-100 border-slate-200 text-slate-600"
                        }`}>
                          {ticket.status}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-xs font-semibold">
                          {ticket.category}
                        </span>
                        <span className="text-xs font-bold text-slate-900 ml-1">
                          {ticket.organization?.name || "Client Org"}
                        </span>
                      </div>
                      <span className="text-xs text-slate-400">
                        {new Date(ticket.createdAt).toLocaleDateString()} at {new Date(ticket.createdAt).toLocaleTimeString()}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-base font-bold text-slate-900">{ticket.subject}</h4>
                      <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap bg-slate-50 p-3 rounded-xl border border-slate-100">
                        {ticket.description}
                      </p>
                      <div className="text-[11px] text-slate-400 mt-2 flex items-center gap-2">
                        <span>Submitted by: <strong className="text-slate-700">{ticket.clientName}</strong> ({ticket.clientEmail})</span>
                        <span>•</span>
                        <span className="font-mono">ID: #{ticket.id.slice(0, 8)}</span>
                      </div>
                    </div>

                    {/* Previous Admin Reply */}
                    {ticket.adminReply && (
                      <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-950 space-y-1">
                        <div className="flex items-center justify-between font-bold text-indigo-800">
                          <span>Admin Response (by {ticket.adminRepliedBy || "Super Admin"}):</span>
                          {ticket.adminRepliedAt && (
                            <span className="text-[10px] text-indigo-500 font-normal">
                              {new Date(ticket.adminRepliedAt).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <p className="whitespace-pre-wrap">{ticket.adminReply}</p>
                      </div>
                    )}

                    {/* Reply Form */}
                    {replyingTicketId === ticket.id ? (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 animate-fadeIn">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-slate-700">Write Admin Reply to Client:</label>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-500">Set Status:</span>
                            <select
                              value={ticketStatusUpdate}
                              onChange={(e) => setTicketStatusUpdate(e.target.value)}
                              className="text-xs bg-white border border-slate-200 rounded-lg px-2 py-1 font-bold text-slate-800"
                            >
                              <option value="IN_PROGRESS">IN_PROGRESS</option>
                              <option value="RESOLVED">RESOLVED</option>
                              <option value="CLOSED">CLOSED</option>
                              <option value="OPEN">OPEN</option>
                            </select>
                          </div>
                        </div>

                        <textarea
                          rows={3}
                          value={ticketReplyText}
                          onChange={(e) => setTicketReplyText(e.target.value)}
                          placeholder="Type your resolution or instructions for the client..."
                          className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                        />

                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReplyingTicketId(null)}
                            className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={submittingReply}
                            onClick={() => handleSendTicketReply(ticket.id)}
                            className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            {submittingReply ? "Sending..." : "Submit Reply & Update Status"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="pt-2 flex justify-end">
                        <button
                          onClick={() => {
                            setReplyingTicketId(ticket.id);
                            setTicketReplyText(ticket.adminReply || "");
                            setTicketStatusUpdate(ticket.status === "OPEN" ? "RESOLVED" : ticket.status);
                          }}
                          className="px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                        >
                          <LifeBuoy className="w-3.5 h-3.5" />
                          <span>{ticket.adminReply ? "Edit Reply / Change Status" : "Reply to Ticket"}</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div>
            {/* Filters & Search */}
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs mb-6">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by client name, email, or Organization ID..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-sky-500 text-slate-900 text-xs rounded-xl pl-10 pr-4 py-2.5 outline-none transition-colors font-medium"
                />
              </div>

              <div className="flex items-center gap-2">
                {(["ALL", "ACTIVE", "PENDING_APPROVAL", "SUSPENDED"] as const).map(status => (
                  <button
                    key={status}
                    onClick={() => setStatusFilter(status)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      statusFilter === status
                        ? "bg-slate-900 text-white shadow-xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {status}
                  </button>
                ))}

                <button
                  onClick={fetchOrganizations}
                  className="p-2.5 bg-slate-100 border border-slate-200 hover:bg-slate-200 text-slate-600 rounded-xl transition-colors cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-sky-600" : ""}`} />
                </button>
              </div>
            </div>

            {/* Organizations Grid */}
            {loading ? (
              <div className="py-20 flex flex-col items-center justify-center text-slate-500 gap-3">
                <RefreshCw className="h-7 w-7 animate-spin text-sky-600" />
                <p className="text-sm font-medium">Loading client organizations &amp; permission states...</p>
              </div>
            ) : filteredOrgs.length === 0 ? (
              <div className="py-20 bg-white border border-slate-200 rounded-3xl flex flex-col items-center justify-center text-center p-6 space-y-3 shadow-xs">
                <Building2 className="h-10 w-10 text-slate-400" />
                <h3 className="text-base font-bold text-slate-800">No organizations found</h3>
                <p className="text-xs text-slate-500 max-w-sm">
                  Try adjusting your search criteria or onboard a new client organization.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5">
                {filteredOrgs.map((org) => {
                  const adminUser = org.users.find(u => u.role === "admin") || org.users[0];
                  const enabledCount = org.enabledModules?.length || 0;

                  return (
                    <div
                      key={org.id}
                      className="bg-white border border-slate-200 rounded-3xl p-6 space-y-6 hover:border-sky-300 transition-all shadow-sm hover:shadow-md"
                    >
                      {/* Top Bar of Org Card */}
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-100">
                        <div className="flex items-center gap-4">
                          <div className="h-12 w-12 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700 font-extrabold text-lg shadow-2xs">
                            {org.name.slice(0, 2).toUpperCase()}
                          </div>

                          <div>
                            <div className="flex items-center gap-3">
                              <h2 className="text-lg font-bold text-slate-900 tracking-tight">{org.name}</h2>
                              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                org.status === "ACTIVE"
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                  : org.status === "PENDING_APPROVAL"
                                  ? "bg-amber-50 border-amber-200 text-amber-700"
                                  : "bg-rose-50 border-rose-200 text-rose-700"
                              }`}>
                                {org.status}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
                              <button
                                onClick={() => copyToClipboard(org.id, "Organization ID")}
                                className="hover:text-sky-600 transition-colors flex items-center gap-1 font-mono text-[11px] bg-slate-50 px-2 py-0.5 rounded-md border border-slate-200 font-semibold cursor-pointer"
                              >
                                <Copy className="h-3 w-3 text-slate-400" />
                                ID: {org.id}
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center gap-2 self-end sm:self-auto">
                          {org.status === "PENDING_APPROVAL" && (
                            <button
                              onClick={() => handleApproveOrg(org)}
                              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition cursor-pointer shadow-xs"
                            >
                              Approve
                            </button>
                          )}

                          <button
                            onClick={() => openEditModal(org)}
                            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors shadow-2xs cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5 text-sky-600" />
                            <span>Manage Modules &amp; Settings</span>
                          </button>

                          <button
                            onClick={() => handleDeleteOrg(org)}
                            className="p-2 bg-slate-50 border border-slate-200 hover:border-rose-300 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-xl transition-colors cursor-pointer"
                            title="Delete Organization"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {/* Body Content */}
                      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        
                        {/* Column 1: Client Admin & Credentials */}
                        <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                          <p className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-sky-600" /> Client Admin Credentials
                          </p>
                          
                          {adminUser ? (
                            <div className="space-y-2 text-xs">
                              <div className="flex justify-between items-center text-slate-600">
                                <span className="text-slate-500 font-medium">Name:</span>
                                <span className="font-bold text-slate-900">{adminUser.name || "Client Admin"}</span>
                              </div>
                              <div className="flex justify-between items-center text-slate-600">
                                <span className="text-slate-500 font-medium">Email:</span>
                                <span className="font-mono text-slate-900 font-bold flex items-center gap-1">
                                  {adminUser.email}
                                  <button onClick={() => copyToClipboard(adminUser.email, "Admin Email")} className="cursor-pointer">
                                    <Copy className="h-3 w-3 text-slate-400 hover:text-sky-600" />
                                  </button>
                                </span>
                              </div>
                              <div className="flex justify-between items-center text-slate-600">
                                <span className="text-slate-500 font-medium">Default Password:</span>
                                <span className="font-mono text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">admin123</span>
                              </div>
                            </div>
                          ) : (
                            <p className="text-xs text-slate-400 italic">No admin user assigned</p>
                          )}
                        </div>

                        {/* Column 2: Connected Platform Status */}
                        <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                          <p className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                            <Key className="h-3.5 w-3.5 text-amber-600" /> Integration Tokens
                          </p>
                          
                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div className={`p-2 rounded-xl border flex items-center justify-between font-bold ${
                              org.waConfig?.wabaId
                                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                : "bg-white border-slate-200 text-slate-400"
                            }`}>
                              <span>WhatsApp</span>
                              <span>{org.waConfig?.wabaId ? "✓" : "—"}</span>
                            </div>

                            <div className={`p-2 rounded-xl border flex items-center justify-between font-bold ${
                              org.gmbConfig?.accountId
                                ? "bg-blue-50 border-blue-200 text-blue-700"
                                : "bg-white border-slate-200 text-slate-400"
                            }`}>
                              <span>GMB</span>
                              <span>{org.gmbConfig?.accountId ? "✓" : "—"}</span>
                            </div>

                            <div className={`p-2 rounded-xl border flex items-center justify-between font-bold ${
                              org.gmailConfig?.emailAddress
                                ? "bg-purple-50 border-purple-200 text-purple-700"
                                : "bg-white border-slate-200 text-slate-400"
                            }`}>
                              <span>Gmail</span>
                              <span>{org.gmailConfig?.emailAddress ? "✓" : "—"}</span>
                            </div>

                            <div className={`p-2 rounded-xl border flex items-center justify-between font-bold ${
                              org.linkedInConfig?.memberName
                                ? "bg-sky-50 border-sky-200 text-sky-700"
                                : "bg-white border-slate-200 text-slate-400"
                            }`}>
                              <span>LinkedIn</span>
                              <span>{org.linkedInConfig?.memberName ? "✓" : "—"}</span>
                            </div>
                          </div>
                        </div>

                        {/* Column 3: Feature Authorization */}
                        <div className="space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                          <div className="flex justify-between items-center">
                            <p className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                              <Layers className="h-3.5 w-3.5 text-sky-600" /> Authorized Features
                            </p>
                            <span className="text-[11px] font-black text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200">
                              {enabledCount} / {ALL_MODULE_KEYS.length}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto no-scrollbar">
                            {(org.enabledModules || []).map((modKey) => (
                              <span
                                key={modKey}
                                className="px-2 py-0.5 bg-white border border-slate-200 text-slate-700 font-semibold text-[10px] rounded-md shadow-2xs"
                              >
                                {modKey}
                              </span>
                            ))}
                          </div>
                        </div>

                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

      </div>

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* MODAL 1: Onboard New Client Organization */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-6 shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-sky-600" /> Onboard New Client Organization
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-medium">
                  Create client account and assign allowed platform features
                </p>
              </div>
              <button onClick={() => setShowCreateModal(false)} className="text-slate-400 hover:text-slate-900 p-1.5 rounded-xl hover:bg-slate-100 transition-all cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateOrg} className="space-y-6 text-xs font-bold text-slate-700">
              
              {/* Org Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 text-xs font-bold mb-1.5">
                    Organization / Client Name <span className="text-sky-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Skyline Media Group"
                    value={newOrgName}
                    onChange={(e) => setNewOrgName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-sky-500 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 text-xs font-bold mb-1.5">
                    Client Admin Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. John Doe"
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-sky-500 text-xs"
                  />
                </div>
              </div>

              {/* Login Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 text-xs font-bold mb-1.5">
                    Client Admin Email (Login ID) <span className="text-sky-600">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="admin@skylinemedia.com"
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-sky-500 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 text-xs font-bold mb-1.5">
                    Default Password <span className="text-sky-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="admin123"
                    value={newAdminPassword}
                    onChange={(e) => setNewAdminPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-sky-500 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Module Selection by Category */}
              <div className="space-y-4 pt-2 border-t border-slate-100">
                <div className="flex justify-between items-center">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Assigned Platform Modules
                    </h4>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Select which sidebar tools this client organization is allowed to see and use
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedModules(ALL_MODULE_KEYS)}
                      className="text-[11px] text-sky-600 hover:underline font-bold cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedModules([])}
                      className="text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  {MODULE_CATEGORIES.map((cat) => (
                    <div key={cat.category} className="space-y-2">
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        {cat.category}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {cat.modules.map((m) => {
                          const isChecked = selectedModules.includes(m.key);
                          return (
                            <label
                              key={m.key}
                              className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                                isChecked
                                  ? "bg-sky-50 border-sky-200 text-slate-900 shadow-2xs"
                                  : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-white"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedModules([...selectedModules, m.key]);
                                  } else {
                                    setSelectedModules(selectedModules.filter(k => k !== m.key));
                                  }
                                }}
                                className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-0"
                              />
                              <div>
                                <p className="font-bold text-slate-900">{m.label}</p>
                                <p className="text-[10px] text-slate-500 font-normal">{m.desc}</p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-6 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold shadow-md shadow-sky-500/20 transition-all cursor-pointer"
                >
                  {creating ? "Onboarding Client..." : "Complete Onboarding"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ───────────────────────────────────────────────────────────────── */}
      {/* MODAL 2: Manage Modules & Edit Organization */}
      {/* ───────────────────────────────────────────────────────────────── */}
      {editingOrg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto space-y-6 shadow-2xl">
            <div className="flex justify-between items-center border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                  <Edit3 className="h-5 w-5 text-sky-600" /> Manage Client Permissions &amp; Modules
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 font-medium">
                  Update {editingOrg.name} permissions and access levels
                </p>
              </div>
              <button onClick={() => setEditingOrg(null)} className="text-slate-400 hover:text-slate-900 p-1.5 rounded-xl hover:bg-slate-100 transition-all cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-6 text-xs font-bold text-slate-700">
              
              {/* Org Details & Status Toggle */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 text-xs font-bold mb-1.5">
                    Organization Name
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 focus:bg-white focus:outline-none focus:border-sky-500 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 text-xs font-bold mb-1.5">
                    Account Deployment Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 focus:bg-white focus:outline-none focus:border-sky-500 text-xs cursor-pointer font-semibold"
                  >
                    <option value="ACTIVE">ACTIVE (Full Client Access)</option>
                    <option value="SUSPENDED">SUSPENDED (Block Login &amp; Access)</option>
                  </select>
                </div>
              </div>

              {/* Categorized Module Toggles */}
              <div className="space-y-4 pt-2 border-t border-slate-100">
                <div className="flex justify-between items-center">
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Module Access Matrix
                    </h4>
                    <p className="text-[11px] text-slate-500 font-medium">
                      Changes will reflect immediately in the client&apos;s dashboard sidebar
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditModules(ALL_MODULE_KEYS)}
                      className="text-[11px] text-sky-600 hover:underline font-bold cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setEditModules([])}
                      className="text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  {MODULE_CATEGORIES.map((cat) => (
                    <div key={cat.category} className="space-y-2">
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        {cat.category}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {cat.modules.map((m) => {
                          const isChecked = editModules.includes(m.key);
                          return (
                            <label
                              key={m.key}
                              className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                                isChecked
                                  ? "bg-sky-50 border-sky-200 text-slate-900 shadow-2xs"
                                  : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-white"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setEditModules([...editModules, m.key]);
                                  } else {
                                    setEditModules(editModules.filter(k => k !== m.key));
                                  }
                                }}
                                className="mt-0.5 rounded border-slate-300 text-sky-600 focus:ring-0"
                              />
                              <div>
                                <p className="font-bold text-slate-900">{m.label}</p>
                                <p className="text-[10px] text-slate-500 font-normal">{m.desc}</p>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingOrg(null)}
                  className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  onClick={handleSaveEdit}
                  disabled={savingEdit}
                  className="px-6 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold shadow-md shadow-sky-500/20 transition-all cursor-pointer"
                >
                  {savingEdit ? "Saving..." : "Save Configuration"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
