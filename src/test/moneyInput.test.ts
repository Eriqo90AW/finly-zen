import { describe, expect, it } from "vitest";
import {
  applyMoneyInput,
  formatMoneyValue,
  formatNumericInput,
  formatUSDInput,
  parseMoneyInput,
} from "../utils/format";

describe("money input formatting", () => {
  it("formats Rupiah values with Indonesian dot grouping and optional comma decimals", () => {
    expect(formatMoneyValue(0, "IDR")).toBe("0");
    expect(formatMoneyValue(1500000, "IDR")).toBe("1.500.000");
    expect(formatMoneyValue(16350.5, "IDR")).toBe("16.351");
    expect(formatMoneyValue(16350.5, "IDR", { allowDecimal: true })).toBe("16.350,5");
    expect(formatMoneyValue("", "IDR")).toBe("");
    expect(formatNumericInput("10000000")).toBe("10.000.000");
  });

  it("formats Dollar values with US comma grouping, dot decimals, and optional negatives", () => {
    expect(formatMoneyValue(0, "USD")).toBe("0");
    expect(formatMoneyValue(1234.56, "USD")).toBe("1,234.56");
    expect(formatMoneyValue("10.", "USD")).toBe("10.");
    expect(formatMoneyValue("1000.50", "USD")).toBe("1,000.50");
    expect(formatMoneyValue(-1234.5, "USD", { allowNegative: true })).toBe("-1,234.5");
    expect(formatUSDInput("12500.75")).toBe("12,500.75");
  });

  it("parses Rupiah and Dollar inputs without corrupting thousands separators", () => {
    expect(parseMoneyInput("Rp 1.500.000", "IDR")).toEqual({
      raw: "1500000",
      display: "1.500.000",
      numeric: 1500000,
    });
    expect(parseMoneyInput("1.5000", "IDR")).toEqual({
      raw: "15000",
      display: "15.000",
      numeric: 15000,
    });
    expect(parseMoneyInput("16.350,75", "IDR", { allowDecimal: true })).toEqual({
      raw: "16350.75",
      display: "16.350,75",
      numeric: 16350.75,
    });
    // Typing into an already-formatted USD value >= 1,000 must strip commas instead of turning them into decimals.
    expect(parseMoneyInput("1,0005", "USD")).toEqual({
      raw: "10005",
      display: "10,005",
      numeric: 10005,
    });
    expect(parseMoneyInput("$1,234.567", "USD")).toEqual({
      raw: "1234.56",
      display: "1,234.56",
      numeric: 1234.56,
    });
    expect(parseMoneyInput("-1,250.5", "USD", { allowNegative: true })).toEqual({
      raw: "-1250.5",
      display: "-1,250.5",
      numeric: -1250.5,
    });
  });

  it("syncs input DOM value and preserves caret position in applyMoneyInput", () => {
    const input = document.createElement("input");
    input.type = "text";
    document.body.appendChild(input);
    input.focus();

    input.value = "1.5200.000";
    input.setSelectionRange(4, 4); // right after "1.52"
    const res = applyMoneyInput(input, "IDR");
    expect(res).toEqual({ raw: "15200000", display: "15.200.000", numeric: 15200000 });
    expect(input.value).toBe("15.200.000");
    expect(input.selectionStart).toBe(4); // right after "15.2"

    input.value = "1,0005.50";
    input.setSelectionRange(6, 6); // right after "1,0005"
    const usd = applyMoneyInput(input, "USD");
    expect(usd).toEqual({ raw: "10005.50", display: "10,005.50", numeric: 10005.5 });
    expect(input.value).toBe("10,005.50");
    expect(input.selectionStart).toBe(6); // right after "10,005"

    input.remove();
  });
});
