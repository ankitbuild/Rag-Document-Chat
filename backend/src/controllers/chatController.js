import { Conversation } from "../models/Conversation.js";
import { Document } from "../models/Document.js";
import { Message } from "../models/Message.js";

function writeSse(res, event, payload) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function deriveConversationTitle(question) {
  const singleLine = question.replace(/\s+/g, " ").trim();
  if (singleLine.length <= 58) return singleLine;
  return `${singleLine.slice(0, 55).trimEnd()}...`;
}

export function createChatController({ aiClient }) {
  async function streamChat(req, res, next) {
    const { conversationId, question, documentIds } = req.body;
    const trimmedQuestion = question.trim();

    try {
      let conversation;
      if (conversationId) {
        conversation = await Conversation.findOne({
          _id: conversationId,
          userId: req.user.id,
        });
        if (!conversation) {
          return res.status(404).json({ error: "Conversation not found." });
        }
      } else {
        conversation = await Conversation.create({
          userId: req.user.id,
          title: deriveConversationTitle(trimmedQuestion),
          documentIds: [],
        });
      }

      // Resolve ready documents strictly owned by the authenticated user.
      const docQuery = {
        userId: req.user.id,
        status: "ready",
      };
      if (Array.isArray(documentIds) && documentIds.length > 0) {
        docQuery._id = { $in: documentIds };
      } else {
        docQuery.selected = true;
      }

      const readyDocs = await Document.find(docQuery).select("_id");
      const activeDocIds = readyDocs.map((d) => String(d._id));

      // Load recent turns before inserting the new user prompt.
      const priorMessages = await Message.find({
        conversationId: conversation._id,
        userId: req.user.id,
      })
        .sort({ createdAt: -1 })
        .limit(6);

      const history = priorMessages
        .reverse()
        .map((msg) => ({ role: msg.role, content: msg.content }));

      const userMessage = await Message.create({
        conversationId: conversation._id,
        userId: req.user.id,
        role: "user",
        content: trimmedQuestion,
      });

      if (conversation.title === "New Conversation") {
        conversation.title = deriveConversationTitle(trimmedQuestion);
      }
      conversation.documentIds = readyDocs.map((d) => d._id);
      await conversation.save();

      // Prepare SSE response headers.
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      if (typeof res.flushHeaders === "function") {
        res.flushHeaders();
      }

      writeSse(res, "meta", {
        conversationId: String(conversation._id),
        conversationTitle: conversation.title,
        userMessageId: String(userMessage._id),
      });

      const abortController = new AbortController();
      let clientDisconnected = false;

      req.on("close", () => {
        if (!res.writableEnded) {
          clientDisconnected = true;
          abortController.abort();
        }
      });

      let upstreamResponse;
      try {
        upstreamResponse = await aiClient.openChatStream({
          userId: req.user.id,
          documentIds: activeDocIds,
          question: trimmedQuestion,
          history,
          signal: abortController.signal,
        });
      } catch (err) {
        if (!clientDisconnected) {
          writeSse(res, "error", { message: err.message || "AI service unavailable." });
          res.end();
        }
        return;
      }

      if (!upstreamResponse.body) {
        writeSse(res, "error", { message: "Empty stream returned by AI service." });
        res.end();
        return;
      }

      const reader = upstreamResponse.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let currentEvent = "message";
      let completedPayload = null;
      let streamError = null;

      const processLine = (rawLine) => {
        const line = rawLine.replace(/\r$/, "");
        if (line === "") {
          currentEvent = "message";
          return;
        }
        if (line.startsWith("event:")) {
          currentEvent = line.slice(6).trim();
          return;
        }
        if (line.startsWith("data:")) {
          const jsonText = line.slice(5).trim();
          if (!jsonText) return;
          let parsed;
          try {
            parsed = JSON.parse(jsonText);
          } catch {
            return;
          }

          if (currentEvent === "token") {
            writeSse(res, "token", parsed);
          } else if (currentEvent === "done") {
            completedPayload = parsed;
          } else if (currentEvent === "error") {
            streamError = parsed?.message || "AI generation failed.";
          }
        }
      };

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let newlineIdx = buffer.indexOf("\n");
          while (newlineIdx !== -1) {
            const line = buffer.slice(0, newlineIdx);
            buffer = buffer.slice(newlineIdx + 1);
            processLine(line);
            newlineIdx = buffer.indexOf("\n");
          }
        }

        if (buffer.trim()) {
          for (const trailingLine of buffer.split("\n")) {
            processLine(trailingLine);
          }
        }
      } catch (err) {
        if (!clientDisconnected && err.name !== "AbortError") {
          streamError = err.message || "Stream interrupted.";
        }
      }

      if (clientDisconnected) {
        return;
      }

      if (streamError) {
        writeSse(res, "error", { message: streamError });
        res.end();
        return;
      }

      if (!completedPayload) {
        writeSse(res, "error", { message: "Stream ended unexpectedly before completion." });
        res.end();
        return;
      }

      const assistantMessage = await Message.create({
        conversationId: conversation._id,
        userId: req.user.id,
        role: "assistant",
        content: completedPayload.answer || "",
        citations: Array.isArray(completedPayload.citations) ? completedPayload.citations : [],
        insufficientEvidence: Boolean(completedPayload.insufficientEvidence),
      });

      conversation.updatedAt = new Date();
      await conversation.save();

      writeSse(res, "done", {
        conversationId: String(conversation._id),
        messageId: String(assistantMessage._id),
        answer: assistantMessage.content,
        citations: assistantMessage.citations,
        insufficientEvidence: assistantMessage.insufficientEvidence,
      });
      res.end();
    } catch (err) {
      if (!res.headersSent) {
        return next(err);
      }
      writeSse(res, "error", { message: "An error occurred while streaming the response." });
      res.end();
    }
  }

  return { streamChat };
}
