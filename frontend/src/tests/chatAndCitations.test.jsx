import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ChatPage } from "../pages/ChatPage";
import * as api from "../services/api";

function MockOutlet({ context }) {
  return <Outlet context={context} />;
}

describe("ChatPage streaming and clickable source citations", () => {
  it("streams an answer and opens the PDF citation modal when a citation is clicked", async () => {
    const fetchConversations = vi.fn();
    vi.spyOn(api, "streamChatResponse").mockImplementation(
      async ({ onMeta, onToken, onDone }) => {
        onMeta?.({ conversationId: "conv-1", conversationTitle: "Revenue summary" });
        onToken?.("Revenue increased by 18% ");
        onToken?.("[1].");
        onDone?.({
          conversationId: "conv-1",
          messageId: "msg-2",
          answer: "Revenue increased by 18% [1].",
          insufficientEvidence: false,
          citations: [
            {
              citationNumber: 1,
              documentId: "doc-1",
              documentName: "q4-results.pdf",
              pageNumber: 4,
              chunkId: "chunk-7",
              excerpt: "Total Q4 revenue increased by 18% compared to the prior year.",
              score: 0.93,
            },
          ],
        });
      }
    );

    const readyDocs = [
      { id: "doc-1", filename: "q4-results.pdf", pageCount: 8, status: "ready", selected: true },
    ];

    const context = {
      documents: readyDocs,
      readyDocuments: readyDocs,
      selectedDocuments: readyDocs,
      toggleDocument: vi.fn(),
      uploadFiles: vi.fn(),
      fetchConversations,
    };

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/app"]}>
        <Routes>
          <Route element={<MockOutlet context={context} />}>
            <Route path="/app" element={<ChatPage />} />
            <Route path="/app/chat/:conversationId" element={<ChatPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const input = screen.getByLabelText(/ask a question about your documents/i);
    await user.type(input, "How much did Q4 revenue grow?");
    await user.click(screen.getByRole("button", { name: /send question/i }));

    expect(await screen.findByText(/^Revenue increased by 18%/i)).toBeInTheDocument();
    expect(screen.getByText("q4-results.pdf")).toBeInTheDocument();
    expect(screen.getByText("Page 4")).toBeInTheDocument();

    // Click citation card to open the PDF viewer modal at page 4
    await user.click(screen.getByText("Page 4"));

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
    const iframe = screen.getByTitle("q4-results.pdf page 4");
    expect(iframe.getAttribute("src")).toContain("/api/documents/doc-1/file#page=4");
  });

  it("renders inline citations inside bold markdown and ignores orphaned citation numbers", async () => {
    vi.spyOn(api, "streamChatResponse").mockImplementation(async ({ onDone }) => {
      onDone?.({
        conversationId: "conv-2",
        messageId: "msg-3",
        answer: "**Key finding [1]** and unsupported [9].",
        insufficientEvidence: false,
        citations: [
          {
            citationNumber: 1,
            documentId: "doc-1",
            documentName: "q4-results.pdf",
            pageNumber: 2,
            chunkId: "chunk-2",
            excerpt: "Strong margin expansion.",
            score: 0.9,
          },
        ],
      });
    });

    const readyDocs = [
      { id: "doc-1", filename: "q4-results.pdf", pageCount: 8, status: "ready", selected: true },
    ];
    const context = {
      documents: readyDocs,
      readyDocuments: readyDocs,
      selectedDocuments: readyDocs,
      toggleDocument: vi.fn(),
      uploadFiles: vi.fn(),
      fetchConversations: vi.fn(),
    };

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/app"]}>
        <Routes>
          <Route element={<MockOutlet context={context} />}>
            <Route path="/app" element={<ChatPage />} />
            <Route path="/app/chat/:conversationId" element={<ChatPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/ask a question about your documents/i), "Summarize");
    await user.click(screen.getByRole("button", { name: /send question/i }));

    expect(await screen.findByText("Key finding")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "[1]" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole("button", { name: "[9]" })).not.toBeInTheDocument();
    expect(screen.queryByText("[9]")).not.toBeInTheDocument();
  });
});
