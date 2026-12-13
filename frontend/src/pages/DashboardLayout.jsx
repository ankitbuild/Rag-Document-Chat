import { Menu, Sparkles } from "lucide-react";
import { useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { Sidebar } from "../components/Sidebar";
import { useAuth } from "../context/AuthContext";
import { useConversations } from "../hooks/useConversations";
import { useDocuments } from "../hooks/useDocuments";

export function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const documentsState = useDocuments();
  const conversationsState = useConversations();

  const handleNewChat = () => {
    navigate("/app", { state: { resetAt: Date.now() } });
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex h-screen overflow-hidden bg-[#111214] text-[#F5F5F5]">
      <Sidebar
        user={user}
        documents={documentsState.documents}
        readyDocumentCount={documentsState.readyDocuments.length}
        onToggleDocument={documentsState.toggleDocument}
        onUploadFiles={documentsState.uploadFiles}
        conversations={conversationsState.conversations}
        loadingConversations={conversationsState.loading}
        onNewChat={handleNewChat}
        onRenameConversation={conversationsState.renameConversation}
        onDeleteConversation={conversationsState.deleteConversation}
        onLogout={handleLogout}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#111214]">
        <header className="flex items-center justify-between border-b border-[#393A40] bg-[#1B1C1F] px-4 py-3 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#242529] hover:text-[#F5F5F5]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <span className="text-sm font-semibold text-[#F5F5F5]">DocuMind</span>
          </div>
          <div className="w-8" />
        </header>

        <main className="min-h-0 flex-1 overflow-hidden">
          <Outlet
            context={{
              ...documentsState,
              ...conversationsState,
            }}
          />
        </main>
      </div>
    </div>
  );
}
