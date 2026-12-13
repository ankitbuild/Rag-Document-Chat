import { Conversation } from "../models/Conversation.js";
import { Document } from "../models/Document.js";
import { Message } from "../models/Message.js";

export async function createConversation(req, res, next) {
  try {
    const { title, documentIds = [] } = req.body || {};

    let ownedDocIds = [];
    if (documentIds.length > 0) {
      const docs = await Document.find({
        _id: { $in: documentIds },
        userId: req.user.id,
      }).select("_id");
      ownedDocIds = docs.map((d) => d._id);
    }

    const conversation = await Conversation.create({
      userId: req.user.id,
      title: title?.trim() || "New Conversation",
      documentIds: ownedDocIds,
    });

    return res.status(201).json({ conversation: conversation.toJSON() });
  } catch (err) {
    return next(err);
  }
}

export async function listConversations(req, res, next) {
  try {
    const conversations = await Conversation.find({ userId: req.user.id }).sort({
      updatedAt: -1,
    });
    return res.status(200).json({
      conversations: conversations.map((c) => c.toJSON()),
    });
  } catch (err) {
    return next(err);
  }
}

export async function getConversation(req, res, next) {
  try {
    const conversation = await Conversation.findOne({
      _id: req.params.id,
      userId: req.user.id,
    });
    if (!conversation) {
      return res.status(404).json({ error: "Conversation not found." });
    }

    const messages = await Message.find({
      conversationId: conversation._id,
      userId: req.user.id,
    }).sort({ createdAt: 1 });

    return res.status(200).json({
      conversation: conversation.toJSON(),
      messages: messages.map((m) => m.toJSON()),
    });
  } catch (err) {
    return next(err);
  }
}

export async function renameConversation(req, res, next) {
  try {
    const conversation = await Conversation.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { title: req.body.title.trim() },
      { new: true }
    );
    if (!conversation) {
      return res.status(404).json({ error: "Conversation not found." });
    }
    return res.status(200).json({ conversation: conversation.toJSON() });
  } catch (err) {
    return next(err);
  }
}

export async function deleteConversation(req, res, next) {
  try {
    const conversation = await Conversation.findOne({
      _id: req.params.id,
      userId: req.user.id,
    });
    if (!conversation) {
      return res.status(404).json({ error: "Conversation not found." });
    }

    await Message.deleteMany({ conversationId: conversation._id, userId: req.user.id });
    await Conversation.deleteOne({ _id: conversation._id, userId: req.user.id });

    return res.status(200).json({
      message: "Conversation deleted successfully.",
      id: String(conversation._id),
    });
  } catch (err) {
    return next(err);
  }
}
