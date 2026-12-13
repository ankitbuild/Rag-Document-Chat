import { Activity, LogOut, ShieldCheck, User as UserIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { systemApi } from "../services/api";

export function SettingsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { documents, readyDocuments, conversations } = useOutletContext();
  const [health, setHealth] = useState(null);

  useEffect(() => {
    systemApi
      .health()
      .then(setHealth)
      .catch(() => setHealth({ status: "unreachable" }));
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="h-full overflow-y-auto bg-[#111214] px-4 py-7 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-[#F5F5F5]">Account & Settings</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Manage your profile, workspace counts, and service health status.
          </p>
        </div>

        <div className="rounded-2xl border border-[#393A40] bg-[#242529] p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300">
                <UserIcon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#F5F5F5]">{user?.name}</h2>
                <p className="text-sm text-[#9CA3AF]">{user?.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#393A40] bg-[#1B1C1F] px-3.5 py-2 text-xs font-semibold text-[#F5F5F5] transition hover:bg-[#393A40]/60"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-4 border-t border-[#393A40] pt-5">
            <div>
              <p className="text-xs text-[#9CA3AF]">Total PDFs</p>
              <p className="mt-1 text-lg font-semibold text-[#F5F5F5]">{documents.length}</p>
            </div>
            <div>
              <p className="text-xs text-[#9CA3AF]">Ready for RAG</p>
              <p className="mt-1 text-lg font-semibold text-[#F5F5F5]">
                {readyDocuments.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#9CA3AF]">Conversations</p>
              <p className="mt-1 text-lg font-semibold text-[#F5F5F5]">
                {conversations.length}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#393A40] bg-[#242529] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F5F5]">
            <ShieldCheck className="h-4 w-4 text-indigo-400" />
            Security & Data Isolation
          </div>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#9CA3AF]">
            <li>• Sessions use HttpOnly, SameSite=Lax JWT cookies with CSRF token verification.</li>
            <li>• Uploaded PDFs are stored outside public directories and streamed per-user.</li>
            <li>• Vector search pre-filters chunks by your authenticated user ID and selected documents.</li>
          </ul>
        </div>

        <div className="rounded-2xl border border-[#393A40] bg-[#242529] p-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F5F5]">
            <Activity className="h-4 w-4 text-indigo-400" />
            Service Diagnostics
          </div>
          {health ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[#393A40] bg-[#1B1C1F] p-3">
                <p className="text-[11px] font-medium text-[#9CA3AF]">Express API</p>
                <p className="mt-1 text-xs font-semibold text-[#F5F5F5]">{health.status}</p>
              </div>
              <div className="rounded-xl border border-[#393A40] bg-[#1B1C1F] p-3">
                <p className="text-[11px] font-medium text-[#9CA3AF]">MongoDB Atlas</p>
                <p className="mt-1 text-xs font-semibold text-[#F5F5F5]">
                  {health.database || "unknown"}
                </p>
              </div>
              <div className="rounded-xl border border-[#393A40] bg-[#1B1C1F] p-3">
                <p className="text-[11px] font-medium text-[#9CA3AF]">FastAPI AI Service</p>
                <p className="mt-1 text-xs font-semibold text-[#F5F5F5]">
                  {health.aiService || "unknown"}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-4 h-14 animate-pulse rounded-xl bg-[#1B1C1F]" />
          )}
        </div>
      </div>
    </div>
  );
}
