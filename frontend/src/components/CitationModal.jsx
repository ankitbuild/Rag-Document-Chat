import { ExternalLink, FileText, X } from "lucide-react";
import { useEffect } from "react";
import { getDocumentFileUrl } from "../services/api";

export function CitationModal({ citation, onClose }) {
  useEffect(() => {
    if (!citation) return;
    const handleKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [citation, onClose]);

  if (!citation) return null;

  const pdfUrl = getDocumentFileUrl(citation.documentId, citation.pageNumber);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="citation-modal-title"
    >
      <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#393A40] bg-[#1B1C1F] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#393A40] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-xs font-semibold text-indigo-300 ring-1 ring-indigo-400/30">
              [{citation.citationNumber}]
            </span>
            <div className="min-w-0">
              <h2
                id="citation-modal-title"
                className="truncate text-sm font-semibold text-[#F5F5F5]"
              >
                {citation.documentName}
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                Page {citation.pageNumber}
                {typeof citation.score === "number" && citation.score > 0
                  ? ` · Relevance ${(citation.score * 100).toFixed(0)}%`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#393A40] bg-[#242529] px-3 py-1.5 text-xs font-medium text-[#F5F5F5] transition hover:bg-[#2E3036]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in New Tab
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close citation viewer"
              className="rounded-xl p-1.5 text-[#9CA3AF] transition hover:bg-[#242529] hover:text-[#F5F5F5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="border-b border-[#393A40] bg-[#242529] px-5 py-3">
          <div className="flex items-start gap-2.5">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-300">
                Retrieved Source Excerpt
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#E5E7EB]">
                “{citation.excerpt}”
              </p>
            </div>
          </div>
        </div>

        <div className="flex-1 bg-[#111214]">
          <iframe
            title={`${citation.documentName} page ${citation.pageNumber}`}
            src={pdfUrl}
            className="h-full w-full border-0"
          />
        </div>
      </div>
    </div>
  );
}
