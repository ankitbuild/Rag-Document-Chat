import fs from "fs";
import { config } from "../config/env.js";
import { Conversation } from "../models/Conversation.js";
import { Document } from "../models/Document.js";
import {
  inspectUploadedPdf,
  removeFileSafe,
  resolveStoredFilePath,
  sanitizeFilename,
} from "../services/storage.js";

export function createDocumentController({ aiClient, storageDir = config.uploadStorageDir }) {
  async function processDocumentAsync({ docId, filePath, userId, filename }) {
    try {
      const result = await aiClient.processDocument({
        filePath,
        userId,
        documentId: docId,
        filename,
      });

      await Document.findByIdAndUpdate(docId, {
        status: "ready",
        pageCount: result.page_count || 0,
        chunkCount: result.chunk_count || 0,
        errorMessage: null,
      });
    } catch (err) {
      await Document.findByIdAndUpdate(docId, {
        status: "failed",
        errorMessage: err.message || "PDF processing failed.",
      });
      // Remove invalid/unusable files such as corrupt, encrypted, or scanned PDFs.
      if (err.statusCode === 400 || err.statusCode === 422) {
        await removeFileSafe(filePath);
      }
    }
  }

  async function uploadDocuments(req, res, next) {
    try {
      const files = req.files || [];
      if (!files.length) {
        return res.status(400).json({ error: "Please select at least one PDF file to upload." });
      }

      const uploadedDocs = [];
      const rejected = [];
      const processingPromises = [];

      for (const file of files) {
        const cleanName = sanitizeFilename(file.originalname);
        const inspection = await inspectUploadedPdf(file.path);

        if (!inspection.valid) {
          await removeFileSafe(file.path);
          rejected.push({ filename: cleanName, reason: inspection.reason });
          continue;
        }

        const duplicate = await Document.findOne({
          userId: req.user.id,
          fileHash: inspection.fileHash,
          status: { $ne: "failed" },
        });

        if (duplicate) {
          await removeFileSafe(file.path);
          rejected.push({
            filename: cleanName,
            reason: `Duplicate upload. "${duplicate.filename}" has already been uploaded.`,
            code: "DUPLICATE",
          });
          continue;
        }

        const doc = await Document.create({
          userId: req.user.id,
          filename: cleanName,
          storedFilename: file.filename,
          fileHash: inspection.fileHash,
          fileSize: inspection.fileSize,
          mimeType: "application/pdf",
          status: "processing",
          selected: true,
        });

        uploadedDocs.push(doc);

        const job = processDocumentAsync({
          docId: String(doc._id),
          filePath: file.path,
          userId: req.user.id,
          filename: cleanName,
        });
        processingPromises.push(job);
      }

      if (!uploadedDocs.length) {
        const hasDuplicate = rejected.some((item) => item.code === "DUPLICATE");
        return res.status(hasDuplicate && rejected.length === 1 ? 409 : 400).json({
          error: rejected[0]?.reason || "No valid PDF files were uploaded.",
          rejected,
        });
      }

      if (req.query.sync === "true") {
        await Promise.all(processingPromises);
        const refreshed = await Document.find({
          _id: { $in: uploadedDocs.map((d) => d._id) },
          userId: req.user.id,
        }).sort({ createdAt: -1 });

        return res.status(201).json({
          documents: refreshed.map((d) => d.toJSON()),
          rejected,
        });
      }

      return res.status(202).json({
        documents: uploadedDocs.map((d) => d.toJSON()),
        rejected,
      });
    } catch (err) {
      const persistedNames = new Set(
        (await Document.find({ userId: req.user.id }).select("storedFilename"))
          .map((d) => d.storedFilename)
      );
      for (const file of req.files || []) {
        if (!persistedNames.has(file.filename)) {
          await removeFileSafe(file.path);
        }
      }
      return next(err);
    }
  }

  async function listDocuments(req, res, next) {
    try {
      const documents = await Document.find({ userId: req.user.id }).sort({ createdAt: -1 });
      return res.status(200).json({
        documents: documents.map((d) => d.toJSON()),
      });
    } catch (err) {
      return next(err);
    }
  }

  async function getDocument(req, res, next) {
    try {
      const doc = await Document.findOne({ _id: req.params.id, userId: req.user.id });
      if (!doc) {
        return res.status(404).json({ error: "Document not found." });
      }
      return res.status(200).json({ document: doc.toJSON() });
    } catch (err) {
      return next(err);
    }
  }

  async function updateDocumentSelection(req, res, next) {
    try {
      const doc = await Document.findOneAndUpdate(
        { _id: req.params.id, userId: req.user.id },
        { selected: req.body.selected },
        { new: true }
      );
      if (!doc) {
        return res.status(404).json({ error: "Document not found." });
      }
      return res.status(200).json({ document: doc.toJSON() });
    } catch (err) {
      return next(err);
    }
  }

  async function streamDocumentFile(req, res, next) {
    try {
      const doc = await Document.findOne({ _id: req.params.id, userId: req.user.id });
      if (!doc) {
        return res.status(404).json({ error: "Document not found." });
      }

      const filePath = resolveStoredFilePath(req.user.id, doc.storedFilename, storageDir);
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: "PDF file is no longer available on disk." });
      }

      const asciiName = doc.filename.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(doc.filename)}`
      );
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");

      const stream = fs.createReadStream(filePath);
      stream.on("error", (err) => next(err));
      return stream.pipe(res);
    } catch (err) {
      return next(err);
    }
  }

  async function deleteDocument(req, res, next) {
    try {
      const doc = await Document.findOne({ _id: req.params.id, userId: req.user.id });
      if (!doc) {
        return res.status(404).json({ error: "Document not found." });
      }

      if (doc.status !== "failed") {
        try {
          await aiClient.deleteDocumentVectors({
            userId: req.user.id,
            documentId: String(doc._id),
          });
        } catch (err) {
          const error = new Error(
            `Could not clean up document vector chunks: ${err.message}`
          );
          error.statusCode = 502;
          return next(error);
        }
      }

      const filePath = resolveStoredFilePath(req.user.id, doc.storedFilename, storageDir);
      await removeFileSafe(filePath);
      await Document.deleteOne({ _id: doc._id, userId: req.user.id });
      if (typeof Conversation.updateMany === "function") {
        await Conversation.updateMany(
          { userId: req.user.id },
          { $pull: { documentIds: doc._id } }
        );
      }

      return res.status(200).json({ message: "Document deleted successfully.", id: String(doc._id) });
    } catch (err) {
      return next(err);
    }
  }

  return {
    uploadDocuments,
    listDocuments,
    getDocument,
    updateDocumentSelection,
    streamDocumentFile,
    deleteDocument,
  };
}
