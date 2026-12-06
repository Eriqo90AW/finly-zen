import { A, createMemoryHistory, MemoryRouter, Route } from "@solidjs/router";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { createSignal, Show } from "solid-js";
import { it, vi } from "vitest";
import MainLayout from "./MainLayout";

vi.mock("./Sidebar", () => ({ default: () => null }));
vi.mock("./TopBar", () => ({ default: () => null }));
vi.mock("../../features/intelligence", () => ({ InsightsSidebar: () => null }));
vi.mock("../../features/transactions", () => ({ AddExpenseSlideOver: () => null }));
vi.mock("../common/TransactionToastRegion", () => ({ default: () => null }));

it("scrolls to a linked section when it mounts after route navigation", async () => {
  const [ready, setReady] = createSignal(false);
  const history = createMemoryHistory();
  history.set({ value: "/planner" });
  const scroll = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {});

  try {
    render(() => (
      <MemoryRouter history={history} root={MainLayout}>
        <Route
          path="/planner"
          component={() => <A href="/#recent-transactions">See Transactions</A>}
        />
        <Route
          path="/"
          component={() => (
            <Show when={ready()} fallback={<p>Loading dashboard</p>}>
              <h2 id="recent-transactions">Recent Transactions</h2>
            </Show>
          )}
        />
      </MemoryRouter>
    ));

    fireEvent.click(screen.getByRole("link", { name: "See Transactions" }));
    await screen.findByText("Loading dashboard");
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(scroll).not.toHaveBeenCalled();

    setReady(true);
    const target = await screen.findByRole("heading", { name: "Recent Transactions" });
    await waitFor(() => expect(scroll.mock.instances).toContain(target));
  } finally {
    scroll.mockRestore();
  }
});
