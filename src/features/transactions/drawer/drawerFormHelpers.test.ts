import { describe, expect, it } from "vitest";
import {
  filterCategoriesByType,
  pickDefaultCategoryId,
} from "./drawerFormHelpers";
import type { Category } from "../../../types";

const categories: Category[] = [
  { id: "cat-income", name: "Income", icon: "payments", color: "#10b981" },
  { id: "cat-transfer", name: "Transfer", icon: "swap_horiz", color: "#06b6d4" },
  { id: "cat-internal", name: " Internal ", icon: "swap_horiz", color: "#2c5364" },
  { id: "cat-debt", name: "Debt", icon: "swap_horiz", color: "#80631d" },
  { id: "cat-salary", name: "Salary", icon: "payments", color: "#10b981" },
  { id: "cat-food", name: "Food", icon: "restaurant", color: "#d47b5a" },
];

describe("filterCategoriesByType", () => {
  it("offers Internal alongside Income and Transfer for income", () => {
    expect(filterCategoriesByType(categories, "income").map((c) => c.id)).toEqual([
      "cat-income",
      "cat-transfer",
      "cat-internal",
    ]);
  });

  it("offers Internal for expense while keeping Income out", () => {
    expect(filterCategoriesByType(categories, "expense").map((c) => c.id)).toEqual([
      "cat-transfer",
      "cat-internal",
      "cat-debt",
      "cat-salary",
      "cat-food",
    ]);
  });
});

describe("pickDefaultCategoryId", () => {
  it("defaults income to Income but preserves a selected Internal category", () => {
    expect(pickDefaultCategoryId(categories, "income", "")).toBe("cat-income");
    expect(pickDefaultCategoryId(categories, "income", "cat-food")).toBe("cat-income");
    expect(pickDefaultCategoryId(categories, "income", "cat-internal")).toBeNull();
  });

  it("preserves selected Internal and Debt categories for expense and resets income", () => {
    expect(pickDefaultCategoryId(categories, "expense", "cat-internal")).toBeNull();
    expect(pickDefaultCategoryId(categories, "expense", "cat-debt")).toBeNull();
    expect(pickDefaultCategoryId(categories, "expense", "cat-income")).toBe("cat-food");
  });
});
