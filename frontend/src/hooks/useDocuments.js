import { useCallback, useEffect, useRef, useState } from "react";
import { documentsApi } from "../services/api";

export function useDocuments() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [uploadProgress, setUploadProgress] = useState(null);
  const pollTimerRef = useRef(null);

  const fetchDocuments = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const data = await documentsApi.list();
      setDocuments(data.documents || []);
      setError("");
    } catch (err) {
      setError(err.message || "Failed to load documents.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  // Poll automatically while any document is still processing.
  useEffect(() => {
    const hasProcessing = documents.some((doc) => doc.status === "processing");
    if (!hasProcessing) {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      return;
    }

    pollTimerRef.current = setInterval(() => {
      fetchDocuments({ silent: true });
    }, 1500);

    return () => {
      if (pollTimerRef.current) {
        clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [documents, fetchDocuments]);

  const uploadFiles = async (files) => {
    setError("");
    setUploadProgress(0);
    try {
      const result = await documentsApi.upload(files, setUploadProgress);
      await fetchDocuments({ silent: true });
      return result;
    } catch (err) {
      setError(err.message || "Failed to upload PDF.");
      throw err;
    } finally {
      setUploadProgress(null);
    }
  };

  const toggleDocument = async (id, selected) => {
    setDocuments((prev) =>
      prev.map((doc) => (doc.id === id ? { ...doc, selected } : doc))
    );
    try {
      await documentsApi.toggleSelect(id, selected);
    } catch (err) {
      // Revert optimistic update on failure
      setDocuments((prev) =>
        prev.map((doc) => (doc.id === id ? { ...doc, selected: !selected } : doc))
      );
      setError(err.message || "Could not update document selection.");
    }
  };

  const deleteDocument = async (id) => {
    setError("");
    try {
      await documentsApi.remove(id);
      setDocuments((prev) => prev.filter((doc) => doc.id !== id));
    } catch (err) {
      setError(err.message || "Could not delete document.");
      throw err;
    }
  };

  const readyDocuments = documents.filter((doc) => doc.status === "ready");
  const selectedDocuments = readyDocuments.filter((doc) => doc.selected);

  return {
    documents,
    readyDocuments,
    selectedDocuments,
    loading,
    error,
    setError,
    uploadProgress,
    fetchDocuments,
    uploadFiles,
    toggleDocument,
    deleteDocument,
  };
}
