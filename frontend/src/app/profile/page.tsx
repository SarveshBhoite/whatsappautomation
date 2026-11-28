"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2, User, Mail, Shield, CheckCircle2, LifeBuoy, Plus,
  Send, Clock, MessageSquare, AlertCircle, RefreshCw, Sparkles, Copy, ExternalLink, Lock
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

  // Tickets State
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
    const orgId = typeof window !== "undefined" ? localStorage.getItem("organization_id") : null;
    if (!orgId) {
      router.push("/login");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/organization/profile`, {
        headers: getHeaders()
      });
      const data = await res.json();
      if (data.success && data.organization) {
        setProfile(data.organization);
        
        // Resolve real user details from organization user record or localStorage
        const orgUsers = data.organization.users || [];
        const primaryUser = orgUsers[0];
        
        const localEmail = localStorage.getItem("user_email");
        const localName = localStorage.getItem("user_name");
        const localRole = localStorage.getItem("user_role");

        const matchedUser = localEmail 
          ? orgUsers.find((u: any) => u.email?.toLowerCase() === localEmail.toLowerCase())
          : null;

        const resolvedEmail = matchedUser?.email || localEmail || primaryUser?.email || "Not configured";
        const resolvedName = matchedUser?.name || localName || primaryUser?.name || "Client Admin";
        const resolvedRole = matchedUser?.role || localRole || primaryUser?.role || "admin";

        setUserEmail(resolvedEmail);
        setUserName(resolvedName);
        setUserRole(resolvedRole);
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
        showToast("Support ticket submitted! Super Admin will respond shortly.");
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

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast(`Copied: ${text}`);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "OPEN":
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">Open</span>;
      case "IN_PROGRESS":
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200">In Progress</span>;
      case "RESOLVED":
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">Resolved</span>;
      case "CLOSED":
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">Closed</span>;
      default:
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600">{status}</span>;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 p-4 sm:p-8 space-y-6 font-sans">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl shadow-xl animate-fadeIn font-bold text-xs">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-2xl text-sky-600 shadow-sm">
              <Building2 className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black text-slate-900 tracking-tight">Client Organization Profile</h1>
                <span className="px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-xs font-extrabold font-mono">
                  WORKSPACE ACCOUNT
                </span>
              </div>
              <p className="text-sm text-slate-500 mt-0.5 font-medium">
                View your company credentials, active workspace modules, and raise support tickets
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setTicketSubject("");
              setTicketDescription("");
              setShowNewTicketModal(true);
            }}
            className="flex items-center gap-2 px-5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold rounded-xl shadow-md shadow-sky-500/20 transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Raise Support Ticket
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto space-y-6">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200">
          <button
            onClick={() => setActiveTab("profile")}
            className={`pb-3 px-4 text-xs font-bold border-b-2 transition flex items-center gap-2 cursor-pointer ${
              activeTab === "profile"
                ? "border-sky-600 text-sky-600"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <Building2 className="w-4 h-4" />
            Company &amp; Workspaces
          </button>
          <button
            onClick={() => setActiveTab("tickets")}
            className={`pb-3 px-4 text-xs font-bold border-b-2 transition flex items-center gap-2 cursor-pointer ${
              activeTab === "tickets"
                ? "border-sky-600 text-sky-600"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <LifeBuoy className="w-4 h-4" />
            Support Tickets
            {tickets.length > 0 && (
              <span className="px-2 py-0.5 text-[10px] rounded-full bg-slate-200 text-slate-800 font-bold">
                {tickets.length}
              </span>
            )}
          </button>
        </div>

        {activeTab === "profile" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left Card: Company Profile & Credentials */}
            <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-6 shadow-sm">
              <div className="flex items-center gap-4 pb-4 border-b border-slate-100">
                <div className="h-14 w-14 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700 font-black text-xl shadow-2xs">
                  {profile?.name?.slice(0, 2).toUpperCase() || "JD"}
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900 tracking-tight">{profile?.name || "Client Workspace"}</h2>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {profile?.status || "ACTIVE"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-4 text-xs">
                <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                  <span className="text-slate-400 font-bold uppercase tracking-wider block text-[10px] mb-1">Organization ID</span>
                  <div className="flex items-center justify-between font-mono font-bold text-slate-800">
                    <span className="truncate mr-2 select-all">{profile?.id || "N/A"}</span>
                    {profile?.id && (
                      <button
                        onClick={() => copyToClipboard(profile.id)}
                        className="p-1 hover:text-sky-600 text-slate-400 cursor-pointer"
                        title="Copy Organization ID"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5 px-1">
                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">Logged-in User:</span>
                    <span className="font-bold text-slate-900">{userName}</span>
                  </div>

                  <div className="flex justify-between items-center py-1 border-b border-slate-100">
                    <span className="text-slate-500 font-medium">User Email:</span>
                    <span className="font-bold text-slate-900 font-mono flex items-center gap-1">
                      {userEmail}
                      <button onClick={() => copyToClipboard(userEmail)} className="cursor-pointer">
                        <Copy className="h-3 w-3 text-slate-400 hover:text-sky-600" />
                      </button>
                    </span>
                  </div>

                  <div className="flex justify-between items-center py-1">
                    <span className="text-slate-500 font-medium">Account Role:</span>
                    <span className="capitalize px-2.5 py-0.5 rounded-lg bg-sky-50 text-sky-700 font-bold border border-sky-200 text-xs">
                      {userRole}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 text-slate-500 text-[11px] leading-relaxed">
                Need to change company name or assign team member logins? Please submit a ticket to the Super Admin.
              </div>
            </div>

            {/* Right Card: Enabled Modules & Permissions */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-3xl p-6 space-y-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Shield className="w-5 h-5 text-sky-600" />
                    Authorized Workspaces &amp; Features
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    These modules are authorized and active on your CRM workspace by the Super Admin.
                  </p>
                </div>

                <span className="self-start sm:self-auto px-3 py-1 bg-sky-50 text-sky-800 rounded-full text-xs font-black border border-sky-200">
                  {(profile?.enabledModules || []).length} Modules Active
                </span>
              </div>

              {/* Grid of Modules */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(profile?.enabledModules || []).map((mod: string) => (
                  <div
                    key={mod}
                    className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0 font-bold">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-xs font-bold text-slate-800 capitalize">
                          {mod.replace(/_/g, " ")}
                        </span>
                        <span className="block text-[11px] text-slate-400 font-medium">Active &amp; Accessible</span>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 bg-white border border-slate-200 rounded-md text-[10px] font-bold text-emerald-700">
                      Unlocked
                    </span>
                  </div>
                ))}
              </div>

              {/* Notice Box with Request Access */}
              <div className="p-4 rounded-2xl bg-sky-50/70 border border-sky-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Lock className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-xs font-bold text-sky-900">Want additional features or channels unlocked?</span>
                    <p className="text-[11px] text-sky-700 mt-0.5">
                      Workspaces are controlled by the Super Admin. Clients cannot toggle modules directly; submit a request ticket to unlock extra channels.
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
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold shrink-0 transition shadow-xs cursor-pointer"
                >
                  Request Feature Access
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === "tickets" && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between shadow-2xs">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Support &amp; Feature Requests</h3>
                <p className="text-xs text-slate-500 font-medium">Submit issue reports or request extra workspaces from the Super Admin.</p>
              </div>
              <button
                onClick={fetchTickets}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                title="Refresh tickets"
              >
                <RefreshCw className={`w-4 h-4 ${ticketsLoading ? "animate-spin text-sky-600" : ""}`} />
              </button>
            </div>

            {ticketsLoading ? (
              <div className="text-center py-16 text-slate-500 text-xs font-medium">Loading tickets...</div>
            ) : tickets.length === 0 ? (
              <div className="text-center py-16 bg-white border border-slate-200 rounded-3xl p-8 space-y-3 shadow-xs">
                <LifeBuoy className="w-10 h-10 text-slate-400 mx-auto" />
                <h4 className="text-base font-bold text-slate-800">No Support Tickets Yet</h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Have questions, found a bug, or need extra channels enabled? Click the button below to reach the support team.
                </p>
                <button
                  onClick={() => setShowNewTicketModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold transition shadow-xs cursor-pointer"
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
                    className="p-6 rounded-3xl bg-white border border-slate-200 space-y-4 shadow-xs hover:border-sky-300 transition"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        {getStatusBadge(t.status)}
                        <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          {t.category}
                        </span>
                        <span className="text-xs text-slate-400 font-mono">
                          ID: #{t.id.slice(0, 8)}
                        </span>
                      </div>
                      <span className="text-xs text-slate-400">
                        {new Date(t.createdAt).toLocaleDateString()} at {new Date(t.createdAt).toLocaleTimeString()}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-base font-bold text-slate-900">{t.subject}</h4>
                      <p className="text-xs text-slate-600 mt-2 whitespace-pre-wrap bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
                        {t.description}
                      </p>
                    </div>

                    {t.adminReply && (
                      <div className="mt-3 p-4 rounded-2xl bg-sky-50/80 border border-sky-200 space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-sky-900 font-bold">
                          <span className="flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5 text-sky-600" />
                            Admin Reply by {t.adminRepliedBy || "Super Admin"}
                          </span>
                          {t.adminRepliedAt && (
                            <span className="text-slate-400 text-[11px] font-normal">
                              {new Date(t.adminRepliedAt).toLocaleString()}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">{t.adminReply}</p>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-lg w-full space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
                <LifeBuoy className="w-5 h-5 text-sky-600" />
                Submit Support Ticket
              </h3>
              <button
                onClick={() => setShowNewTicketModal(false)}
                className="text-slate-400 hover:text-slate-900 p-1.5 rounded-xl hover:bg-slate-100 transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateTicket} className="space-y-4 text-xs font-bold text-slate-700">
              <div>
                <label className="block text-slate-700 mb-1.5">
                  Subject / Summary *
                </label>
                <input
                  type="text"
                  required
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder="e.g. Request to unlock Meta Ads workspace, or WhatsApp inquiry"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-sky-500 text-xs font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 mb-1.5">
                    Category
                  </label>
                  <select
                    value={ticketCategory}
                    onChange={(e) => setTicketCategory(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:bg-white focus:outline-none focus:border-sky-500 text-xs font-medium"
                  >
                    <option value="TECHNICAL">Technical Issue</option>
                    <option value="FEATURE_REQUEST">Module / Workspace Request</option>
                    <option value="INTEGRATION">Channel / API Integration</option>
                    <option value="BILLING">Billing / Plan</option>
                    <option value="GENERAL">General Inquiry</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 mb-1.5">
                    Priority
                  </label>
                  <select
                    value={ticketPriority}
                    onChange={(e) => setTicketPriority(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-900 focus:bg-white focus:outline-none focus:border-sky-500 text-xs font-medium"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 mb-1.5">
                  Detailed Description *
                </label>
                <textarea
                  rows={4}
                  required
                  value={ticketDescription}
                  onChange={(e) => setTicketDescription(e.target.value)}
                  placeholder="Explain your problem or specify which modules you would like unlocked..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-sky-500 text-xs font-medium"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowNewTicketModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingTicket}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 transition shadow-xs cursor-pointer"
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
