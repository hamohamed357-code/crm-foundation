import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "PeakPoint Operations Platform — Internal Access" },
      {
        name: "description",
        content:
          "Internal operations platform for PeakPoint Outsourcing: employees, clients, campaigns, recruitment and performance in one secure workspace.",
      },
      { property: "og:title", content: "PeakPoint Operations Platform" },
      {
        property: "og:description",
        content: "Secure internal workspace for PeakPoint Outsourcing staff and management.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Index,
});

function Index() {
  const navigate = useNavigate();

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      navigate({ to: data.session ? "/dashboard" : "/auth", replace: true });
    });
  }, [navigate]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
          PP
        </div>
        <p className="text-sm text-muted-foreground">Loading your workspace…</p>
      </div>
    </div>
  );
}
