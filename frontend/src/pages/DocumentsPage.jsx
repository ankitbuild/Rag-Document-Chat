import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { DocumentUploadZone } from "../components/DocumentUploadZone";
import { getDocumentFileUrl } from "../services/api";

function formatFileSize(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function DocumentsPage() {
  const {
    documents,
    loading,
    error,
    uploadProgress,
    uploadFiles,
    toggleDocument,
    deleteDocument,
  } = useOutletContext();

  const [deletingId, setDeletingId] = useState(null);

  const handleDelete = async (id) => {
    setDeletingId(id);
    try {
      await deleteDocument(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#111214] px-4 py-7 sm:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-[#F5F5F5]">Document Library</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Upload PDFs and choose which documents are active for question answering.
          </p>
        </div>

        <DocumentUploadZone onUpload={uploadFiles} uploadProgress={uploadProgress} />

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="rounded-2xl border border-[#393A40] bg-[#242529]">
          <div className="flex items-center justify-between border-b border-[#393A40] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#F5F5F5]">
              Uploaded PDFs ({documents.length})
            </h2>
            <span className="text-xs text-[#9CA3AF]">
              Checked documents are queried during chat
            </span>
          </div>

          {loading ? (
            <div className="space-y-3 p-5">
              <div className="h-16 animate-pulse rounded-xl bg-[#1B1C1F]" />
              <div className="h-16 animate-pulse rounded-xl bg-[#1B1C1F]" />
            </div>
          ) : documents.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <FileText className="mx-auto h-8 w-8 text-[#9CA3AF]/60" />
              <p className="mt-3 text-sm font-medium text-[#F5F5F5]">No PDFs uploaded yet</p>
              <p className="mt-1 text-xs text-[#9CA3AF]">
                Drop a PDF above to extract pages, generate embeddings, and start chatting.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#393A40]/70">
              {documents.map((doc) => (
                <li
                  key={doc.id}
                  className="flex flex-col gap-3 px-5 py-4 transition hover:bg-[#2A2B30]/60 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <input
                      type="checkbox"
                      checked={Boolean(doc.selected)}
                      disabled={doc.status !== "ready"}
                      onChange={(e) => toggleDocument(doc.id, e.target.checked)}
                      aria-label={`Select ${doc.filename} for Q&A`}
                      className="mt-1 h-4 w-4 rounded border-[#393A40] bg-[#111214] text-indigo-500 focus:ring-indigo-500/40 disabled:opacity-40"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-[#F5F5F5]">
                          {doc.filename}
                        </span>
                        {doc.status === "ready" && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            Ready
                          </span>
                        )}
                        {doc.status === "processing" && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Processing
                          </span>
                        )}
                        {doc.status === "failed" && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300">
                            <AlertCircle className="h-3 w-3" />
                            Failed
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-xs text-[#9CA3AF]">
                        {formatFileSize(doc.fileSize)}
                        {doc.pageCount > 0 ? ` · ${doc.pageCount} pages` : ""}
                        {doc.chunkCount > 0 ? ` · ${doc.chunkCount} chunks` : ""}
                        {doc.createdAt ? ` · Uploaded ${formatDate(doc.createdAt)}` : ""}
                      </p>

                      {doc.status === "processing" && (
                        <p className="mt-1.5 text-xs text-amber-300">
                          Extracting text and indexing pages (scanned PDFs may take longer)...
                        </p>
                      )}
                      {doc.status === "failed" && doc.errorMessage && (
                        <p className="mt-1.5 text-xs text-rose-300">{doc.errorMessage}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 pl-7 sm:pl-0">
                    {doc.status === "ready" && (
                      <a
                        href={getDocumentFileUrl(doc.id, 1)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#393A40] bg-[#1B1C1F] px-3 py-1.5 text-xs font-medium text-[#F5F5F5] transition hover:bg-[#393A40]/60"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open PDF
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(doc.id)}
                      disabled={deletingId === doc.id}
                      aria-label={`Delete ${doc.filename}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#393A40] bg-[#1B1C1F] px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 disabled:opacity-50"
                    >
                      {deletingId === doc.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
