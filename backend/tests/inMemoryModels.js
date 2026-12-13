import crypto from "crypto";
import { vi } from "vitest";
import { Conversation } from "../src/models/Conversation.js";
import { Document } from "../src/models/Document.js";
import { Message } from "../src/models/Message.js";
import { User } from "../src/models/User.js";

function objectId() {
  return crypto.randomBytes(12).toString("hex");
}

function matchesQuery(item, query = {}) {
  return Object.entries(query).every(([key, expected]) => {
    const actual = item[key];
    if (expected && typeof expected === "object" && !Array.isArray(expected)) {
      if ("$in" in expected) {
        const list = expected.$in.map(String);
        return list.includes(String(actual));
      }
      if ("$ne" in expected) {
        return actual !== expected.$ne;
      }
    }
    return String(actual) === String(expected);
  });
}

function makeQueryChain(rows) {
  let result = [...rows];
  const chain = {
    sort(spec = {}) {
      const [[field, dir]] = Object.entries(spec);
      result.sort((a, b) => {
        const av = a[field] instanceof Date ? a[field].getTime() : a[field];
        const bv = b[field] instanceof Date ? b[field].getTime() : b[field];
        if (av === bv) return 0;
        return dir === -1 ? (av < bv ? 1 : -1) : av < bv ? -1 : 1;
      });
      return chain;
    },
    limit(n) {
      result = result.slice(0, n);
      return chain;
    },
    select() {
      return chain;
    },
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return chain;
}

function createCollectionStore(transformFn) {
  const rows = [];

  const wrap = (record) => ({
    ...record,
    toJSON() {
      return transformFn({ ...record });
    },
    async save() {
      record.updatedAt = new Date();
      Object.assign(record, {
        title: this.title,
        documentIds: this.documentIds,
        updatedAt: record.updatedAt,
      });
      return this;
    },
  });

  return {
    rows,
    clear() {
      rows.length = 0;
    },
    attach(Model) {
      vi.spyOn(Model, "create").mockImplementation(async (data) => {
        const now = new Date();
        const record = {
          _id: objectId(),
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        rows.push(record);
        return wrap(record);
      });

      vi.spyOn(Model, "findOne").mockImplementation(async (query) => {
        const found = rows.find((r) => matchesQuery(r, query));
        return found ? wrap(found) : null;
      });

      vi.spyOn(Model, "findById").mockImplementation(async (id) => {
        const found = rows.find((r) => String(r._id) === String(id));
        return found ? wrap(found) : null;
      });

      vi.spyOn(Model, "find").mockImplementation((query = {}) => {
        const matched = rows.filter((r) => matchesQuery(r, query)).map(wrap);
        return makeQueryChain(matched);
      });

      vi.spyOn(Model, "findByIdAndUpdate").mockImplementation(async (id, update) => {
        const found = rows.find((r) => String(r._id) === String(id));
        if (!found) return null;
        Object.assign(found, update, { updatedAt: new Date() });
        return wrap(found);
      });

      vi.spyOn(Model, "findOneAndUpdate").mockImplementation(async (query, update) => {
        const found = rows.find((r) => matchesQuery(r, query));
        if (!found) return null;
        Object.assign(found, update, { updatedAt: new Date() });
        return wrap(found);
      });

      vi.spyOn(Model, "deleteOne").mockImplementation(async (query) => {
        const idx = rows.findIndex((r) => matchesQuery(r, query));
        if (idx === -1) return { deletedCount: 0 };
        rows.splice(idx, 1);
        return { deletedCount: 1 };
      });

      vi.spyOn(Model, "deleteMany").mockImplementation(async (query) => {
        let deleted = 0;
        for (let i = rows.length - 1; i >= 0; i--) {
          if (matchesQuery(rows[i], query)) {
            rows.splice(i, 1);
            deleted += 1;
          }
        }
        return { deletedCount: deleted };
      });

      vi.spyOn(Model, "updateMany").mockImplementation(async (query, update) => {
        let modified = 0;
        for (const row of rows) {
          if (!matchesQuery(row, query)) continue;
          if (update?.$pull) {
            for (const [field, val] of Object.entries(update.$pull)) {
              if (Array.isArray(row[field])) {
                row[field] = row[field].filter((item) => String(item) !== String(val));
              }
            }
          }
          modified += 1;
        }
        return { modifiedCount: modified };
      });
    },
  };
}

export function setupInMemoryModels() {
  const userStore = createCollectionStore((r) => {
    const out = { ...r, id: String(r._id) };
    delete out._id;
    delete out.passwordHash;
    return out;
  });

  const docStore = createCollectionStore((r) => {
    const out = {
      status: "processing",
      pageCount: 0,
      chunkCount: 0,
      selected: true,
      errorMessage: null,
      ...r,
      id: String(r._id),
      userId: String(r.userId),
    };
    delete out._id;
    delete out.storedFilename;
    return out;
  });

  const convStore = createCollectionStore((r) => {
    const out = {
      title: "New Conversation",
      ...r,
      id: String(r._id),
      userId: String(r.userId),
      documentIds: (r.documentIds || []).map(String),
    };
    delete out._id;
    return out;
  });

  const msgStore = createCollectionStore((r) => {
    const out = {
      citations: [],
      insufficientEvidence: false,
      ...r,
      id: String(r._id),
      conversationId: String(r.conversationId),
      userId: String(r.userId),
    };
    delete out._id;
    return out;
  });

  userStore.attach(User);
  docStore.attach(Document);
  convStore.attach(Conversation);
  msgStore.attach(Message);

  return {
    userStore,
    docStore,
    convStore,
    msgStore,
    resetAll() {
      userStore.clear();
      docStore.clear();
      convStore.clear();
      msgStore.clear();
    },
  };
}

export function extractCookieValue(setCookieHeaders = [], name) {
  for (const header of setCookieHeaders) {
    const [pair] = header.split(";");
    const [k, v] = pair.split("=");
    if (k === name) return v;
  }
  return "";
}
