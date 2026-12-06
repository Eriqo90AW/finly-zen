import { MemoryRouter, Route, createMemoryHistory, useLocation } from "@solidjs/router";
import { render, screen } from "@solidjs/testing-library";
import type { ParentProps } from "solid-js";
import { expect, it, vi } from "vitest";
import App from "../App";
import { ProtectedRoute } from "../features/auth";

const mountMainLayout = vi.hoisted(() => vi.fn());

vi.mock("../components/layout/MainLayout", () => ({
  default: (props: ParentProps) => {
    mountMainLayout();
    return <div>{props.children}</div>;
  },
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
    },
  },
}));

vi.mock("../data/portfolioData", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../data/portfolioData")>()),
  fetchUsdRate: async () => 18_000,
}));

it("redirects a signed-out visitor without mounting the private layout", async () => {
  const history = createMemoryHistory();
  history.set({ value: "/planner?view=monthly", replace: true });

  render(() => (
    <MemoryRouter history={history} root={App}>
      <Route
        path="/planner"
        component={() => (
          <ProtectedRoute>
            <h1>Planner</h1>
          </ProtectedRoute>
        )}
      />
      <Route
        path="/login"
        component={() => {
          const location = useLocation();
          return <h1>Sign in to {new URLSearchParams(location.search).get("redirectTo")}</h1>;
        }}
      />
    </MemoryRouter>
  ));

  expect(
    await screen.findByRole("heading", { name: "Sign in to /planner?view=monthly" }),
  ).toBeVisible();
  expect(mountMainLayout).not.toHaveBeenCalled();
});
