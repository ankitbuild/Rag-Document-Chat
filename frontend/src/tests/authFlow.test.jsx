import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../context/AuthContext";
import { LoginPage } from "../pages/LoginPage";
import { RegisterPage } from "../pages/RegisterPage";
import { authApi } from "../services/api";

describe("Authentication pages", () => {
  it("displays API error on invalid login and navigates on valid login", async () => {
    vi.spyOn(authApi, "me").mockRejectedValueOnce(new Error("Unauthorized"));
    vi.spyOn(authApi, "login")
      .mockRejectedValueOnce(new Error("Invalid email or password."))
      .mockResolvedValueOnce({
        user: { id: "u1", name: "Alex", email: "alex@example.com" },
      });

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/login"]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/app" element={<div>Workspace Dashboard</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    await screen.findByText("Welcome back");

    await user.type(screen.getByLabelText(/email address/i), "alex@example.com");
    await user.type(screen.getByLabelText(/password/i, { selector: "input" }), "wrongpass");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password.");

    await user.clear(screen.getByLabelText(/password/i, { selector: "input" }));
    await user.type(screen.getByLabelText(/password/i, { selector: "input" }), "Password123!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText("Workspace Dashboard")).toBeInTheDocument();
    });
  });

  it("validates short password during registration", async () => {
    vi.spyOn(authApi, "me").mockRejectedValueOnce(new Error("Unauthorized"));
    const registerSpy = vi.spyOn(authApi, "register");

    const user = userEvent.setup();
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/register"]}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    await screen.findByText("Create your account");
    await user.type(screen.getByLabelText(/full name/i), "Alex Rivera");
    await user.type(screen.getByLabelText(/email address/i), "alex@example.com");
    await user.type(screen.getByLabelText(/password/i, { selector: "input" }), "short");
    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("at least 8 characters");
    expect(registerSpy).not.toHaveBeenCalled();
  });
});
