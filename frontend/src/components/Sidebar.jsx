import {
  Check,
  FileText,
  LogOut,
  MessageSquare,
  Pencil,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { NavLink, useNavigate, useParams } from "react-router-dom";

export function Sidebar({
  user,
  documents = [],
  readyDocumentCount,
  onToggleDocument,
  onUploadFiles,
  conversations,
  loadingConversations,
  onNewChat,
  onRenameConversation,
  onDeleteConversation,
  onLogout,
  mobileOpen,
  onCloseMobile,
}) {
  const navigate = useNavigate();
  const { conversationId } = useParams();
  const [editingId, setEditingId] = useState(null);
  const [draftTitle, setDraftTitle] = useState("");
  const fileInputRef = useRef(null);

  const startRename = (conv, e) => {
    e.preventDefault();
    e.stopPropagation();
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitRename = async (id) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      await onRenameConversation(id, trimmed);
    }
    setEditingId(null);
  };

  const handleDelete = async (conv, e) => {
    e.preventDefault();
    e.stopPropagation();
    await onDeleteConversation(conv.id);
    if (conversationId === conv.id) {
      navigate("/app");
    }
  };

  const handleSidebarUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      await onUploadFiles?.(files);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const navLinkClass = ({ isActive }) =>
    `flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition ${
      isActive
        ? "bg-[#242529] text-[#F5F5F5]"
        : "text-[#9CA3AF] hover:bg-[#242529]/70 hover:text-[#F5F5F5]"
    }`;

  const readyDocs = documents.filter((d) => d.status === "ready");
  const processingDocs = documents.filter((d) => d.status === "processing");

  const sidebarBody = (
    <aside className="flex h-full w-72 flex-col border-r border-[#393A40] bg-[#1B1C1F] text-[#F5F5F5]">
      <div className="flex items-center justify-between px-4 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <span className="block text-sm font-semibold tracking-tight text-[#F5F5F5]">
              DocuMind
            </span>
            <span className="block text-[11px] text-[#9CA3AF]">Document RAG</span>
          </div>
        </div>
        {mobileOpen && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-[#9CA3AF] hover:bg-[#242529] hover:text-[#F5F5F5] lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile?.();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#393A40] bg-[#242529] px-3.5 py-2.5 text-sm font-medium text-[#F5F5F5] transition hover:border-indigo-400/50 hover:bg-[#2C2D33]"
        >
          <Plus className="h-4 w-4 text-indigo-400" />
          New Chat
        </button>
      </div>

      <nav className="space-y-1 px-3" aria-label="Primary navigation">
        <NavLink to="/app" end className={navLinkClass} onClick={onCloseMobile}>
          <span className="flex items-center gap-2.5">
            <MessageSquare className="h-4 w-4" />
            AI Chat
          </span>
        </NavLink>
        <NavLink to="/app/documents" className={navLinkClass} onClick={onCloseMobile}>
          <span className="flex items-center gap-2.5">
            <FileText className="h-4 w-4" />
            Documents
          </span>
          <span className="rounded-full border border-[#393A40] bg-[#111214] px-2 py-0.5 text-[11px] font-medium text-[#9CA3AF]">
            {readyDocumentCount}
          </span>
        </NavLink>
        <NavLink to="/app/settings" className={navLinkClass} onClick={onCloseMobile}>
          <span className="flex items-center gap-2.5">
            <Settings className="h-4 w-4" />
            Settings
          </span>
        </NavLink>
      </nav>

      {/* Compact PDF selector right in the sidebar */}
      <div className="mt-4 border-t border-[#393A40]/70 px-3 pt-3">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            PDF Sources
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            className="hidden"
            onChange={handleSidebarUpload}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-indigo-300 transition hover:bg-[#242529] hover:text-indigo-200"
          >
            <Upload className="h-3 w-3" />
            Upload
          </button>
        </div>

        <div className="max-h-36 space-y-0.5 overflow-y-auto pr-1">
          {readyDocs.length === 0 && processingDocs.length === 0 ? (
            <p className="px-1.5 py-1.5 text-xs text-[#9CA3AF]">No PDFs uploaded yet.</p>
          ) : (
            <>
              {processingDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between rounded-lg px-2 py-1.5 text-xs text-amber-300"
                >
                  <span className="truncate">{doc.filename}</span>
                  <span className="ml-2 shrink-0 text-[10px]">Processing</span>
                </div>
              ))}
              {readyDocs.map((doc) => (
                <label
                  key={doc.id}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-[#E5E7EB] transition hover:bg-[#242529]/70"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(doc.selected)}
                    onChange={(e) => onToggleDocument?.(doc.id, e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[#393A40] bg-[#111214] text-indigo-500 focus:ring-indigo-500/40"
                  />
                  <span className="flex-1 truncate" title={doc.filename}>
                    {doc.filename}
                  </span>
                </label>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Persisted conversation history */}
      <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-[#393A40]/70 pt-3">
        <div className="px-4 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
          Conversations
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto px-3 pb-3">
          {loadingConversations ? (
            <div className="space-y-2 px-1">
              <div className="h-8 animate-pulse rounded-lg bg-[#242529]" />
              <div className="h-8 animate-pulse rounded-lg bg-[#242529]" />
            </div>
          ) : conversations.length === 0 ? (
            <p className="px-2 py-2 text-xs text-[#9CA3AF]">
              No conversations yet.
            </p>
          ) : (
            conversations.map((conv) => {
              const isActive = conversationId === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs transition ${
                    isActive
                      ? "bg-[#242529] font-medium text-[#F5F5F5]"
                      : "text-[#9CA3AF] hover:bg-[#242529]/60 hover:text-[#F5F5F5]"
                  }`}
                >
                  {editingId === conv.id ? (
                    <div className="flex flex-1 items-center gap-1">
                      <input
                        type="text"
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename(conv.id);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        autoFocus
                        className="w-full rounded-lg border border-indigo-400/50 bg-[#111214] px-2 py-1 text-xs text-[#F5F5F5] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => commitRename(conv.id)}
                        aria-label="Save conversation title"
                        className="rounded p-1 text-emerald-400 hover:bg-[#242529]"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/app/chat/${conv.id}`);
                          onCloseMobile?.();
                        }}
                        className="flex-1 truncate text-left"
                        title={conv.title}
                      >
                        {conv.title}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => startRename(conv, e)}
                        aria-label={`Rename ${conv.title}`}
                        className="hidden rounded p-1 text-[#9CA3AF] hover:bg-[#111214] hover:text-[#F5F5F5] group-hover:inline-flex"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDelete(conv, e)}
                        aria-label={`Delete ${conv.title}`}
                        className="hidden rounded p-1 text-[#9CA3AF] hover:bg-[#111214] hover:text-rose-400 group-hover:inline-flex"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="border-t border-[#393A40] p-3">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#242529] px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#F5F5F5]">{user?.name}</p>
            <p className="truncate text-[11px] text-[#9CA3AF]">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-1.5 text-[#9CA3AF] transition hover:bg-[#393A40] hover:text-[#F5F5F5]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block">{sidebarBody}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
