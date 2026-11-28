"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2, User, Mail, Shield, CheckCircle2, LifeBuoy, Plus,
  Send, Clock, MessageSquare, AlertCircle, RefreshCw, Sparkles, ExternalLink
} from "lucide-react";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || (typeof window !== "undefined" && window.location.hostname.includes("jisnudigital.com") ? "https://crmapi.jisnudigital.com" : "http://localhost:5000");

interface Ticket {
  id: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  description: string;
  adminReply: string | null;
  adminRepliedAt: string | null;
  adminRepliedBy: string | null;
  createdAt: string;
}

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [userName, setUserName] = useState<string>("");
  const [userEmail, setUserEmail] = useState<string>("");
  const [userRole, setUserRole] = useState<string>("");

  // Tickets
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [showNewTicketModal, setShowNewTicketModal] = useState(false);
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketCategory, setTicketCategory] = useState("TECHNICAL");
  const [ticketPriority, setTicketPriority] = useState("MEDIUM");
  const [ticketDescription, setTicketDescription] = useState("");
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [activeTab, setActiveTab] = useState<"profile" | "tickets">("profile");

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const getHeaders = () => {
    const orgId = typeof window !== "undefined" ? localStorage.getItem("organization_id") || "" : "";
    const role = typeof window !== "undefined" ? localStorage.getItem("user_role") || "" : "";
    return {
      "Content-Type": "application/json",
      "x-organization-id": orgId,
      "x-user-role": role
    };
  };

  const fetchProfileAndTickets = async () => {
    const orgId = localStorage.getItem("organization_id");
    if (!orgId) {
      router.push("/login");
      return;
    }

    setUserName(localStorage.getItem("user_name") || "Client User");
    setUserEmail(localStorage.getItem("user_email") || "client@workspace.com");
    setUserRole(localStorage.getItem("user_role") || "client");

    setLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/organization/profile`, {
        headers: getHeaders()
      });
      const data = await res.json();
      if (data.success && data.organization) {
        setProfile(data.organization);
      }
    } catch (err) {
      console.error("Failed to load profile", err);
    } finally {
      setLoading(false);
    }

    fetchTickets();
  };

  const fetchTickets = async () => {
    setTicketsLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/tickets`, {
        headers: getHeaders()
      });
      const data = await res.json();
      if (data.success && data.tickets) {
        setTickets(data.tickets);
      }
    } catch (err) {
      console.error("Failed to fetch tickets", err);
    } finally {
      setTicketsLoading(false);
    }
  };

  useEffect(() => {
    fetchProfileAndTickets();
  }, []);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !ticketDescription.trim()) return;

    setSubmittingTicket(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/tickets`, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          subject: ticketSubject,
          category: ticketCategory,
          priority: ticketPriority,
          description: ticketDescription,
          clientName: userName,
          clientEmail: userEmail
        })
      });

      const data = await res.json();
      if (data.success) {
        showToast("Support ticket submitted successfully! Admin will respond shortly.");
        setShowNewTicketModal(false);
        setTicketSubject("");
        setTicketDescription("");
        fetchTickets();
        setActiveTab("tickets");
      } else {
        alert(data.error || "Failed to submit ticket");
      }
    } catch (err: any) {
      alert("Error submitting ticket: " + err.message);
    } finally {
      setSubmittingTicket(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "OPEN":
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">Open</span>;
      case "IN_PROGRESS":
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-500/10 text-sky-400 border border-sky-500/20">In Progress</span>;
      case "RESOLVED":
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Resolved</span>;
      case "CLOSED":
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-500/10 text-slate-400 border border-slate-500/20">Closed</span>;
      default:
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-800 text-slate-400">{status}</span>;
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-6 md:p-10">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-500 text-white px-5 py-3 rounded-xl shadow-xl flex items-center gap-2 text-sm font-medium animate-in fade-in slide-in-from-bottom-5">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="max-w-6xl mx-auto space-y-8">
        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800/80 pb-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-400 text-xs font-medium mb-2 border border-indigo-500/20">
              <Sparkles className="w-3 h-3" /> Workspace Account & Support
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-white">Client Organization Profile</h1>
            <p className="text-sm text-slate-400 mt-1">
              View your organization credentials, active workspace modules, and access dedicated tech support.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowNewTicketModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 hover:opacity-90 font-medium text-sm text-white shadow-lg shadow-indigo-500/20 transition"
            >
              <Plus className="w-4 h-4" />
              <span>Raise Support Ticket</span>
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-800">
          <button
            onClick={() => setActiveTab("profile")}
            className={`pb-3 px-4 text-sm font-medium border-b-2 transition flex items-center gap-2 ${
              activeTab === "profile"
                ? "border-indigo-500 text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Building2 className="w-4 h-4" />
            Company & Modules
          </button>
          <button
            onClick={() => setActiveTab("tickets")}
            className={`pb-3 px-4 text-sm font-medium border-b-2 transition flex items-center gap-2 ${
              activeTab === "tickets"
                ? "border-indigo-500 text-white"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <LifeBuoy className="w-4 h-4" />
            Support Tickets
            {tickets.length > 0 && (
              <span className="px-2 py-0.5 text-xs rounded-full bg-slate-800 text-slate-300 font-semibold">
                {tickets.length}
              </span>
            )}
          </button>
        </div>

        {activeTab === "profile" && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Left Card: Company Details */}
            <div className="md:col-span-1 bg-slate-900/60 border border-slate-800 rounded-2xl p-6 space-y-6">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 font-bold text-xl">
                  {profile?.name?.charAt(0) || "C"}
                </div>
                <div>
                  <h3 className="font-semibold text-lg text-white">{profile?.name || "Client Organization"}</h3>
                  <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
                    Status: <span className="text-emerald-400 font-medium">{profile?.status || "ACTIVE"}</span>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-800/80 pt-4 space-y-3 text-sm">
                <div>
                  <label className="text-xs text-slate-500 block mb-0.5">Organization ID</label>
                  <span className="font-mono text-xs text-slate-300 select-all bg-slate-950 px-2 py-1 rounded block">
                    {profile?.id || "N/A"}
                  </span>
                </div>
                <div>
                  <label className="text-xs text-slate-500 block mb-0.5">Logged-in User</label>
                  <span className="text-slate-200 font-medium">{userName}</span>
                </div>
                <div>
                  <label className="text-xs text-slate-500 block mb-0.5">User Email</label>
                  <span className="text-slate-200">{userEmail}</span>
                </div>
                <div>
                  <label className="text-xs text-slate-500 block mb-0.5">Account Role</label>
                  <span className="capitalize px-2 py-0.5 rounded bg-slate-800 text-xs font-medium text-indigo-400 inline-block">
                    {userRole}
                  </span>
                </div>
              </div>
            </div>

            {/* Right Card: Enabled Modules */}
            <div className="md:col-span-2 bg-slate-900/60 border border-slate-800 rounded-2xl p-6 space-y-6">
              <div>
                <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                  <Shield className="w-5 h-5 text-indigo-400" />
                  Enabled Platform Features & Workspaces
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  These modules are authorized and active on your CRM workspace by the Super Admin.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(profile?.enabledModules || []).map((mod: string) => (
                  <div
                    key={mod}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center gap-3"
                  >
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center flex-shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-sm font-medium text-slate-200 capitalize">
                        {mod.replace(/_/g, " ")}
                      </span>
                      <span className="block text-[11px] text-slate-400">Active & Accessible</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-xl bg-slate-950/50 border border-slate-800/80 text-xs text-slate-400 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <LifeBuoy className="w-5 h-5 text-indigo-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="text-slate-300 font-medium">Want additional features or channels unlocked?</span>
                    <p className="mt-0.5">
                      Workspaces are controlled by the Super Admin. You cannot change modules directly; click here to request access for extra channels.
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setTicketSubject("Request access for additional workspace modules");
                    setTicketCategory("FEATURE_REQUEST");
                    setTicketDescription("Hello Admin, please unlock the following features for our workspace: ");
                    setShowNewTicketModal(true);
                  }}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shrink-0 transition"
                >
                  Request Feature Access
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === "tickets" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-white">Your Support Tickets</h3>
                <p className="text-xs text-slate-400">Track and view answers to system questions or issue reports.</p>
              </div>
              <button
                onClick={fetchTickets}
                className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition"
                title="Refresh tickets"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {ticketsLoading ? (
              <div className="text-center py-12 text-slate-500 text-sm">Loading tickets...</div>
            ) : tickets.length === 0 ? (
              <div className="text-center py-12 bg-slate-900/40 border border-slate-800 rounded-2xl p-8 space-y-3">
                <LifeBuoy className="w-12 h-12 text-slate-600 mx-auto" />
                <h4 className="text-base font-semibold text-slate-300">No Support Tickets Yet</h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Have questions, found a bug, or need extra channels enabled? Click the button below to reach the support team.
                </p>
                <button
                  onClick={() => setShowNewTicketModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-500 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Your First Ticket
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {tickets.map((t) => (
                  <div
                    key={t.id}
                    className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {getStatusBadge(t.status)}
                        <span className="text-xs font-medium text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
                          {t.category}
                        </span>
                        <span className="text-xs text-slate-500 font-mono">
                          ID: #{t.id.slice(0, 8)}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        {new Date(t.createdAt).toLocaleDateString()} at {new Date(t.createdAt).toLocaleTimeString()}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-base font-semibold text-white">{t.subject}</h4>
                      <p className="text-sm text-slate-300 mt-1 whitespace-pre-wrap">{t.description}</p>
                    </div>

                    {t.adminReply && (
                      <div className="mt-3 p-4 rounded-xl bg-indigo-950/40 border border-indigo-500/30 space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-indigo-300 font-medium">
                          <span className="flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5 text-indigo-400" />
                            Admin Reply by {t.adminRepliedBy || "Super Admin"}
                          </span>
                          {t.adminRepliedAt && (
                            <span className="text-slate-400 text-[11px]">
                              {new Date(t.adminRepliedAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-200 whitespace-pre-wrap">{t.adminReply}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* New Ticket Modal */}
      {showNewTicketModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h3 className="font-semibold text-lg text-white flex items-center gap-2">
                <LifeBuoy className="w-5 h-5 text-indigo-400" />
                Submit Support Ticket
              </h3>
              <button
                onClick={() => setShowNewTicketModal(false)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Subject / Summary *
                </label>
                <input
                  type="text"
                  required
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder="e.g. Need Meta Ads workspace activated, or WhatsApp connection issue"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={ticketCategory}
                    onChange={(e) => setTicketCategory(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="TECHNICAL">Technical Issue</option>
                    <option value="INTEGRATION">Channel / API Integration</option>
                    <option value="FEATURE_REQUEST">Module Activation Request</option>
                    <option value="BILLING">Billing / Plan</option>
                    <option value="GENERAL">General Inquiry</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Priority
                  </label>
                  <select
                    value={ticketPriority}
                    onChange={(e) => setTicketPriority(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Detailed Description *
                </label>
                <textarea
                  rows={4}
                  required
                  value={ticketDescription}
                  onChange={(e) => setTicketDescription(e.target.value)}
                  placeholder="Explain the problem or requirement in detail..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNewTicketModal(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTicket}
                  className="px-5 py-2.5 rounded-xl text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 transition"
                >
                  {submittingTicket ? "Submitting..." : "Submit Ticket"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
