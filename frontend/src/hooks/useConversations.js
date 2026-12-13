import { useCallback, useEffect, useState } from "react";
import { conversationsApi } from "../services/api";

export function useConversations() {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchConversations = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const data = await conversationsApi.list();
      setConversations(data.conversations || []);
      setError("");
    } catch (err) {
      setError(err.message || "Failed to load conversations.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  const renameConversation = async (id, title) => {
    const data = await conversationsApi.rename(id, title);
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? data.conversation : c))
    );
    return data.conversation;
  };

  const deleteConversation = async (id) => {
    await conversationsApi.remove(id);
    setConversations((prev) => prev.filter((c) => c.id !== id));
  };

  return {
    conversations,
    loading,
    error,
    fetchConversations,
    renameConversation,
    deleteConversation,
  };
}
