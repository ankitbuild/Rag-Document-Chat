import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export function ProtectedRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#111214]">
        <div className="w-full max-w-md space-y-4 p-6">
          <div className="h-6 w-48 animate-pulse rounded-lg bg-[#242529]" />
          <div className="h-24 w-full animate-pulse rounded-2xl bg-[#242529]" />
          <div className="h-24 w-full animate-pulse rounded-2xl bg-[#242529]" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
