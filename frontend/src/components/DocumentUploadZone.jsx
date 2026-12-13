import { AlertCircle, CheckCircle2, UploadCloud } from "lucide-react";
import { useRef, useState } from "react";

export function DocumentUploadZone({ onUpload, uploadProgress }) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const nonPdfs = files.filter(
      (f) => f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")
    );
    if (nonPdfs.length) {
      setFeedback({
        type: "error",
        message: `Only PDF files are allowed (${nonPdfs[0].name} is not a PDF).`,
      });
      return;
    }

    setFeedback(null);
    try {
      const result = await onUpload(files);
      const uploadedCount = result.documents?.length || 0;
      const rejected = result.rejected || [];
      if (rejected.length > 0) {
        setFeedback({
          type: uploadedCount > 0 ? "warning" : "error",
          message: `${uploadedCount} uploaded. Rejected: ${rejected
            .map((r) => `${r.filename} (${r.reason})`)
            .join("; ")}`,
        });
      } else {
        setFeedback({
          type: "success",
          message: `Uploaded ${uploadedCount} PDF${uploadedCount === 1 ? "" : "s"} for processing.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: "error",
        message: err.message || "Upload failed.",
      });
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="Upload PDF documents"
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
          isDragging
            ? "border-indigo-400 bg-indigo-500/10"
            : "border-[#393A40] bg-[#242529] hover:border-indigo-400/60 hover:bg-[#2A2B30]"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300">
          <UploadCloud className="h-6 w-6" />
        </div>
        <p className="mt-3 text-sm font-semibold text-[#F5F5F5]">
          Drag & drop PDFs here, or click to browse
        </p>
        <p className="mt-1 text-xs text-[#9CA3AF]">
          Supports text-based and scanned PDFs (OCR fallback) up to 10 MB per file.
        </p>

        {uploadProgress !== null && (
          <div className="mt-4 w-full max-w-xs">
            <div className="flex justify-between text-[11px] font-medium text-[#9CA3AF]">
              <span>Uploading...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#111214]">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {feedback && (
        <div
          role="alert"
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
            feedback.type === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}
    </div>
  );
}
