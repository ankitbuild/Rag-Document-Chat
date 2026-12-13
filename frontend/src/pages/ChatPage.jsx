import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  FileText,
  Loader2,
  Paperclip,
  Send,
  Sparkles,
  Square,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { CitationModal } from "../components/CitationModal";
import { MarkdownMessage } from "../components/MarkdownMessage";
import { conversationsApi, streamChatResponse } from "../services/api";

export function ChatPage() {
  const { conversationId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    documents,
    readyDocuments,
    selectedDocuments,
    toggleDocument,
    uploadFiles,
    uploadProgress,
    fetchConversations,
  } = useOutletContext();

  const [messages, setMessages] = useState([]);
  const [conversationTitle, setConversationTitle] = useState("New Chat");
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [chatError, setChatError] = useState("");
  const [activeCitation, setActiveCitation] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [docPickerOpen, setDocPickerOpen] = useState(false);

  const abortControllerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const docPickerRef = useRef(null);
  const activeConversationIdRef = useRef(conversationId || null);
  const justCreatedConversationIdRef = useRef(null);

  useEffect(() => {
    activeConversationIdRef.current = conversationId || null;
  }, [conversationId]);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      setConversationTitle("New Chat");
      setChatError("");
      setStreamingContent("");
      return;
    }

    if (justCreatedConversationIdRef.current === conversationId) {
      justCreatedConversationIdRef.current = null;
      return;
    }

    let cancelled = false;
    setLoadingMessages(true);
    setChatError("");

    conversationsApi
      .get(conversationId)
      .then((data) => {
        if (cancelled) return;
        setConversationTitle(data.conversation?.title || "Conversation");
        setMessages(data.messages || []);
      })
      .catch((err) => {
        if (!cancelled) {
          setChatError(err.message || "Could not load conversation.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingMessages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId, location.state?.resetAt]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent]);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (docPickerRef.current && !docPickerRef.current.contains(e.target)) {
        setDocPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleCopy = async (id, text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  const handleQuickUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setChatError("");
    try {
      await uploadFiles(files);
    } catch (err) {
      setChatError(err.message || "PDF upload failed.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsStreaming(false);
    setStreamingContent("");
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;

    if (selectedDocuments.length === 0) {
      setChatError(
        readyDocuments.length === 0
          ? "Upload and process at least one PDF before asking questions."
          : "Select at least one ready PDF document to search."
      );
      return;
    }

    setChatError("");
    setInput("");
    setIsStreaming(true);
    setStreamingContent("");

    const tempUserId = `temp-user-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: "user", content: trimmed, citations: [] },
    ]);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let resolvedConversationId = conversationId || null;
    let streamErrored = false;

    try {
      await streamChatResponse({
        conversationId: resolvedConversationId,
        question: trimmed,
        documentIds: selectedDocuments.map((d) => d.id),
        signal: controller.signal,
        onMeta: (meta) => {
          if (meta?.conversationId) {
            resolvedConversationId = meta.conversationId;
            activeConversationIdRef.current = meta.conversationId;
          }
          if (meta?.conversationTitle) {
            setConversationTitle(meta.conversationTitle);
          }
        },
        onToken: (text) => {
          setStreamingContent((prev) => prev + text);
        },
        onDone: (done) => {
          setStreamingContent("");
          setMessages((prev) => [
            ...prev,
            {
              id: done.messageId || `assistant-${Date.now()}`,
              role: "assistant",
              content: done.answer,
              citations: done.citations || [],
              insufficientEvidence: Boolean(done.insufficientEvidence),
            },
          ]);
          fetchConversations({ silent: true });
          if (!conversationId && done.conversationId) {
            justCreatedConversationIdRef.current = done.conversationId;
            navigate(`/app/chat/${done.conversationId}`, { replace: true });
          }
        },
        onError: (message) => {
          streamErrored = true;
          setChatError(message || "Streaming error occurred.");
        },
      });
    } catch (err) {
      if (err.name !== "AbortError" && !streamErrored) {
        setChatError(err.message || "Failed to generate an answer.");
      }
    } finally {
      abortControllerRef.current = null;
      setIsStreaming(false);
      setStreamingContent("");
    }
  };

  const processingCount = documents.filter((d) => d.status === "processing").length;
  const showEmptyWelcome = !loadingMessages && messages.length === 0 && !isStreaming;

  return (
    <div className="flex h-full flex-col bg-[#111214] text-[#F5F5F5]">
      {/* Minimal ChatGPT-style top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#393A40]/70 px-5 py-3">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold text-[#F5F5F5]">
            {conversationTitle}
          </h1>
          <p className="text-xs text-[#9CA3AF]">
            {selectedDocuments.length} of {readyDocuments.length} ready PDF
            {readyDocuments.length === 1 ? "" : "s"} selected
            {processingCount > 0 ? ` · ${processingCount} processing...` : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative" ref={docPickerRef}>
            <button
              type="button"
              onClick={() => setDocPickerOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#393A40] bg-[#242529] px-3 py-1.5 text-xs font-medium text-[#F5F5F5] transition hover:bg-[#2C2D33]"
            >
              <FileText className="h-3.5 w-3.5 text-indigo-400" />
              <span>Sources ({selectedDocuments.length})</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#9CA3AF]" />
            </button>

            {docPickerOpen && (
              <div className="absolute right-0 z-30 mt-2 w-80 rounded-2xl border border-[#393A40] bg-[#1B1C1F] p-3 shadow-2xl">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-[#F5F5F5]">
                    Active Documents
                  </span>
                  <Link
                    to="/app/documents"
                    onClick={() => setDocPickerOpen(false)}
                    className="text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
                  >
                    Manage all
                  </Link>
                </div>

                {readyDocuments.length === 0 ? (
                  <p className="px-1 py-3 text-xs text-[#9CA3AF]">
                    No ready PDFs yet. Upload a PDF to include it in chat queries.
                  </p>
                ) : (
                  <div className="max-h-60 space-y-1 overflow-y-auto">
                    {readyDocuments.map((doc) => (
                      <label
                        key={doc.id}
                        className="flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-2 text-xs transition hover:bg-[#242529]"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(doc.selected)}
                          onChange={(e) => toggleDocument(doc.id, e.target.checked)}
                          className="h-4 w-4 rounded border-[#393A40] bg-[#111214] text-indigo-500 focus:ring-indigo-500/40"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-[#F5F5F5]">
                            {doc.filename}
                          </p>
                          <p className="text-[11px] text-[#9CA3AF]">
                            {doc.pageCount} pages
                          </p>
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            className="hidden"
            onChange={handleQuickUpload}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/25"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload PDF
          </button>
        </div>
      </div>

      {/* Main chat scroll area */}
      <div
        className={`flex-1 overflow-y-auto px-4 sm:px-6 ${
          showEmptyWelcome ? "flex items-center justify-center py-8" : "py-8"
        }`}
      >
        <div className="mx-auto w-full max-w-3xl space-y-7">
          {loadingMessages ? (
            <div className="space-y-4">
              <div className="ml-auto h-12 w-2/3 animate-pulse rounded-3xl bg-[#242529]" />
              <div className="h-28 w-5/6 animate-pulse rounded-2xl bg-[#1B1C1F]" />
            </div>
          ) : showEmptyWelcome ? (
            <div className="mx-auto max-w-xl py-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#393A40] bg-[#242529] text-indigo-400">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="mt-5 text-2xl font-semibold tracking-tight text-[#F5F5F5]">
                {readyDocuments.length === 0
                  ? "Upload a PDF to get started"
                  : "What would you like to know?"}
              </h2>
              <p className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-[#9CA3AF]">
                {readyDocuments.length === 0
                  ? "Upload text-based or scanned PDFs. DocuMind extracts pages, indexes embeddings, and cites every answer."
                  : `Searching across ${selectedDocuments.length} selected document${
                      selectedDocuments.length === 1 ? "" : "s"
                    }. Answers stay strictly grounded in retrieved evidence.`}
              </p>

              {readyDocuments.length === 0 ? (
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-500"
                  >
                    <Upload className="h-4 w-4" />
                    Upload PDF
                  </button>
                  <Link
                    to="/app/documents"
                    className="inline-flex items-center gap-2 rounded-xl border border-[#393A40] bg-[#242529] px-4 py-2.5 text-xs font-semibold text-[#F5F5F5] transition hover:bg-[#2C2D33]"
                  >
                    Manage Documents
                  </Link>
                </div>
              ) : (
                <div className="mt-7 flex flex-wrap justify-center gap-2">
                  {[
                    "Summarize the main findings",
                    "What are the key takeaways?",
                    "Compare the selected documents",
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setInput(prompt)}
                      className="rounded-2xl border border-[#393A40] bg-[#242529] px-3.5 py-2 text-xs font-medium text-[#E5E7EB] transition hover:border-indigo-400/50 hover:bg-[#2C2D33]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.role === "user" ? "flex justify-end" : "flex justify-start"
                  }
                >
                  {msg.role === "user" ? (
                    <div className="max-w-[82%] rounded-3xl border border-[#393A40]/80 bg-[#242529] px-5 py-3 text-[15px] leading-relaxed text-[#F5F5F5]">
                      {msg.content}
                    </div>
                  ) : (
                    <div className="w-full space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-600/20 text-indigo-300 ring-1 ring-indigo-400/30">
                            <Sparkles className="h-3.5 w-3.5" />
                          </span>
                          <span className="text-xs font-semibold text-[#E5E7EB]">
                            DocuMind
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          aria-label="Copy answer"
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#9CA3AF] transition hover:bg-[#242529] hover:text-[#F5F5F5]"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>

                      <div className="pl-8">
                        <MarkdownMessage
                          content={msg.content}
                          citations={msg.citations || []}
                          onSelectCitation={setActiveCitation}
                        />

                        {Array.isArray(msg.citations) && msg.citations.length > 0 && (
                          <div className="mt-4 border-t border-[#393A40]/70 pt-3">
                            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                              <BookOpen className="h-3.5 w-3.5" />
                              Sources ({msg.citations.length})
                            </p>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {msg.citations.map((cit) => (
                                <button
                                  key={`${msg.id}-${cit.citationNumber}-${cit.chunkId}`}
                                  type="button"
                                  onClick={() => setActiveCitation(cit)}
                                  className="flex flex-col rounded-xl border border-[#393A40] bg-[#242529] p-3 text-left transition hover:border-indigo-400/60 hover:bg-[#2A2B31]"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1.5 truncate text-xs font-medium text-[#F5F5F5]">
                                      <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-300">
                                        [{cit.citationNumber}]
                                      </span>
                                      <span className="truncate">{cit.documentName}</span>
                                    </span>
                                    <span className="shrink-0 text-[11px] font-medium text-indigo-300">
                                      Page {cit.pageNumber}
                                    </span>
                                  </div>
                                  <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-[#9CA3AF]">
                                    {cit.excerpt}
                                  </p>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {isStreaming && (
                <div className="w-full space-y-3">
                  <div className="flex items-center gap-2 text-xs font-medium text-indigo-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Generating grounded answer...
                  </div>
                  <div className="pl-6">
                    {streamingContent ? (
                      <MarkdownMessage content={streamingContent} />
                    ) : (
                      <div className="space-y-2">
                        <div className="h-4 w-3/4 animate-pulse rounded bg-[#242529]" />
                        <div className="h-4 w-1/2 animate-pulse rounded bg-[#242529]" />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {chatError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{chatError}</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Large rounded bottom chat composer */}
      <div className="px-4 pb-5 pt-2 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-2">
          {uploadProgress !== null && (
            <div className="flex items-center justify-between rounded-xl border border-[#393A40] bg-[#1B1C1F] px-3.5 py-2 text-xs text-[#9CA3AF]">
              <span>Uploading PDF...</span>
              <span className="font-mono text-indigo-300">{uploadProgress}%</span>
            </div>
          )}

          <form
            onSubmit={handleSend}
            className="flex items-end gap-2.5 rounded-3xl border border-[#393A40] bg-[#242529] px-3.5 py-2.5 shadow-lg focus-within:border-indigo-400/70"
          >
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach PDF"
              aria-label="Attach PDF"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#9CA3AF] transition hover:bg-[#393A40]/60 hover:text-[#F5F5F5]"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                selectedDocuments.length > 0
                  ? "Ask a question about your selected PDFs..."
                  : "Upload or select a PDF document to ask a question..."
              }
              aria-label="Ask a question about your documents"
              className="max-h-36 min-h-[24px] flex-1 resize-none bg-transparent py-1.5 text-sm text-[#F5F5F5] placeholder:text-[#9CA3AF] focus:outline-none"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStopStreaming}
                aria-label="Stop generating"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-rose-600 px-3.5 text-xs font-semibold text-white transition hover:bg-rose-500"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label="Send question"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-[#393A40] disabled:text-[#9CA3AF]"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </form>

          <p className="text-center text-[11px] text-[#9CA3AF]">
            DocuMind answers strictly from selected PDF chunks with page citations.
          </p>
        </div>
      </div>

      <CitationModal citation={activeCitation} onClose={() => setActiveCitation(null)} />
    </div>
  );
}
