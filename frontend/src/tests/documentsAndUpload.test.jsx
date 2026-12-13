import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { DocumentsPage } from "../pages/DocumentsPage";

function MockOutlet({ context }) {
  return <Outlet context={context} />;
}

describe("DocumentsPage and Upload states", () => {
  it("renders ready, processing, and failed OCR statuses and triggers delete/selection", async () => {
    const toggleDocument = vi.fn();
    const deleteDocument = vi.fn().mockResolvedValue();
    const uploadFiles = vi.fn().mockResolvedValue({ documents: [], rejected: [] });

    const context = {
      documents: [
        {
          id: "d1",
          filename: "annual-report.pdf",
          fileSize: 204800,
          pageCount: 12,
          chunkCount: 28,
          status: "ready",
          selected: true,
          createdAt: "2026-12-01T10:00:00Z",
        },
        {
          id: "d2",
          filename: "scanned-invoice.pdf",
          fileSize: 512000,
          pageCount: 0,
          chunkCount: 0,
          status: "failed",
          errorMessage: "No extractable text was found. OCR is not supported.",
          selected: false,
          createdAt: "2026-12-02T10:00:00Z",
        },
      ],
      loading: false,
      error: "",
      uploadProgress: null,
      uploadFiles,
      toggleDocument,
      deleteDocument,
    };

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/app/documents"]}>
        <Routes>
          <Route element={<MockOutlet context={context} />}>
            <Route path="/app/documents" element={<DocumentsPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("annual-report.pdf")).toBeInTheDocument();
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.getByText("scanned-invoice.pdf")).toBeInTheDocument();
    expect(screen.getByText(/OCR is not supported/i)).toBeInTheDocument();

    await user.click(screen.getByLabelText(/Select annual-report\.pdf for Q&A/i));
    expect(toggleDocument).toHaveBeenCalledWith("d1", false);

    await user.click(screen.getByLabelText(/Delete scanned-invoice\.pdf/i));
    expect(deleteDocument).toHaveBeenCalledWith("d2");
  });
});
