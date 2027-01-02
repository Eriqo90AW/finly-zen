import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultUserData } from "./expenseAccountsData";

const fromMock = vi.hoisted(() => vi.fn());

vi.mock("../lib/supabase", () => ({
  supabase: { from: fromMock },
}));

vi.mock("../lib/userSession", () => ({
  resolveUserId: vi.fn().mockResolvedValue("user-1"),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createDefaultUserData", () => {
  it("always provisions the Internal starter category alongside Debt and Salary", async () => {
    const categoriesInsert = vi.fn().mockResolvedValue({ error: null });
    fromMock.mockImplementation((table: string) => {
      if (table === "accounts") {
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: "acc-main" }, error: null }),
            }),
          }),
        };
      }
      if (table === "categories") {
        return { insert: categoriesInsert };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    await createDefaultUserData("user-1", 0, ["Food & Dining"]);

    expect(categoriesInsert).toHaveBeenCalledTimes(1);
    const inserted = categoriesInsert.mock.calls[0][0] as Array<{
      user_id: string;
      name: string;
      icon: string;
      color: string;
    }>;
    expect(inserted.map((c) => c.name)).toEqual([
      "Food & Dining",
      "Salary",
      "Debt",
      "Internal",
    ]);
    expect(inserted.find((c) => c.name === "Internal")).toMatchObject({
      user_id: "user-1",
      icon: "swap_horiz",
    });
  });
});
