import { resetPreferencesState } from "../../../store/preferencesStore";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Transaction } from "../../../types";
import { formatRupiah } from "../../../utils/format";
import { HeroAccountSlide } from "./HeroAccountSlide";
import {
  calculateDailyBudgetAllowance,
  computeHeroAccountStats,
  deriveHeroAccounts,
  type HeroAccountStats,
} from "./heroCardHelpers";

it("spreads the period budget left after expenses and unpaid bills across the days left", () => {
  expect(calculateDailyBudgetAllowance(10_000_000, 6_000_000, 1_000_000, 10)).toBe(300_000);
  expect(calculateDailyBudgetAllowance(10_000_000, 7_000_000, 0, 10)).toBe(300_000);
  expect(calculateDailyBudgetAllowance(10_000_000, 6_000_000, 1_000_000, 1)).toBe(3_000_000);
  expect(calculateDailyBudgetAllowance(10_000_000, 6_000_000, 1_000_000, 0)).toBe(0);
  expect(calculateDailyBudgetAllowance(10_000_000, 9_500_000, 1_000_000, 10)).toBe(0);
});

const makeTx = (overrides: Partial<Transaction>): Transaction => ({
  id: overrides.id ?? "tx-1",
  amount: overrides.amount ?? 0,
  category: overrides.category ?? "Food",
  name: overrides.name ?? "Item",
  type: overrides.type ?? "expense",
  date: overrides.date ?? new Date(2026, 10, 22, 12, 0, 0).toISOString(),
  note: "",
  accountName: overrides.accountName ?? "Main Bank",
  accountColor: overrides.accountColor ?? "#1a4d2e",
  isRecurring: overrides.isRecurring ?? false,
});

describe("computeHeroAccountStats dailySpendToZero", () => {
  it("calculates spending from today on All Accounts only", () => {
    const transactions = [
      makeTx({
        id: "inc-1",
        type: "income",
        amount: 10_000_000,
        category: "Salary",
        accountName: "BCA",
        date: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
      }),
      makeTx({
        id: "exp-1",
        type: "expense",
        amount: 1_000_000,
        accountName: "BCA",
        date: new Date(2026, 10, 5, 12, 0, 0).toISOString(),
      }),
    ];
    const accounts = deriveHeroAccounts(transactions);
    const currentMonth = new Date(2026, 10, 1, 12, 0, 0).toISOString();
    // Nov 11 through Nov 30 inclusive = 20 remaining days
    const now = new Date(2026, 10, 11, 8, 30, 0);

    const stats = computeHeroAccountStats(transactions, accounts, false, currentMonth, "1-30", now);

    const allAccounts = stats[0];
    const bca = stats[1];

    expect(allAccounts.name).toBe("All Accounts");
    expect(allAccounts.net).toBe(9_000_000);
    expect(allAccounts.remainingDays).toBe(20);
    expect(allAccounts.dailySpendToZero).toBe(9_000_000 / 20);

    expect(bca.name).toBe("BCA");
    expect(bca.remainingDays).toBe(0);
    expect(bca.dailySpendToZero).toBeNull();
  });

  it("counts today through the closing date of a 21-20 period", () => {
    const transactions = [
      makeTx({
        id: "inc-1",
        type: "income",
        amount: 2_200_000,
        category: "Salary",
        date: new Date(2026, 10, 22, 10, 0, 0).toISOString(),
      }),
    ];
    const accounts = deriveHeroAccounts(transactions);
    // Period: Nov 21 2026 - Dec 20 2026
    const currentMonth = new Date(2026, 11, 1, 12, 0, 0).toISOString();

    const midPeriod = computeHeroAccountStats(
      transactions,
      accounts,
      false,
      currentMonth,
      "21-20",
      new Date(2026, 11, 3, 20, 48, 0),
    );
    expect(midPeriod[0].remainingDays).toBe(18);
    expect(midPeriod[0].dailySpendToZero).toBe(2_200_000 / 18);

    const dayBeforeClosing = computeHeroAccountStats(
      transactions,
      accounts,
      false,
      currentMonth,
      "21-20",
      new Date(2026, 11, 19, 22),
    );
    expect(dayBeforeClosing[0].remainingDays).toBe(2);
    expect(dayBeforeClosing[0].dailySpendToZero).toBe(1_100_000);

    const lastDay = computeHeroAccountStats(
      transactions,
      accounts,
      false,
      currentMonth,
      "21-20",
      new Date(2026, 11, 20, 22, 0, 0),
    );
    expect(lastDay[0].remainingDays).toBe(1);
    expect(lastDay[0].dailySpendToZero).toBe(2_200_000);
  });

  it("includes today across local midnight and daylight-saving changes", () => {
    const accounts = deriveHeroAccounts([]);
    const month = new Date(2026, 2, 1, 12).toISOString();
    const count = (day: number, hour: number) =>
      computeHeroAccountStats([], accounts, false, month, "1-30", new Date(2026, 2, day, hour))[0]
        .remainingDays;
    expect(count(7, 23)).toBe(25);
    expect(count(8, 0)).toBe(24);
    expect(count(8, 23)).toBe(24);
    expect(count(9, 0)).toBe(23);
  });

  it("shows a negative daily amount when All Accounts has a deficit", () => {
    const transactions = [
      makeTx({
        id: "exp-1",
        type: "expense",
        amount: 500_000,
        date: new Date(2026, 10, 2, 10, 0, 0).toISOString(),
      }),
    ];
    const accounts = deriveHeroAccounts(transactions);
    const currentMonth = new Date(2026, 10, 1, 12, 0, 0).toISOString();

    const stats = computeHeroAccountStats(
      transactions,
      accounts,
      false,
      currentMonth,
      "1-30",
      new Date(2026, 10, 21, 9, 0, 0),
    );

    expect(stats[0].remainingDays).toBe(10);
    expect(stats[0].dailySpendToZero).toBe(-50_000);
  });

  it("hides dailySpendToZero in All Time mode and for past periods, and uses full length for future periods", () => {
    const transactions = [
      makeTx({
        id: "inc-1",
        type: "income",
        amount: 3_000_000,
        category: "Salary",
        date: new Date(2026, 10, 5, 10, 0, 0).toISOString(),
      }),
    ];
    const accounts = deriveHeroAccounts(transactions);
    const novMonth = new Date(2026, 10, 1, 12, 0, 0).toISOString();

    const allTime = computeHeroAccountStats(
      transactions,
      accounts,
      true,
      novMonth,
      "1-30",
      new Date(2026, 10, 15, 12, 0, 0),
    );
    expect(allTime[0].remainingDays).toBe(0);
    expect(allTime[0].dailySpendToZero).toBeNull();

    const pastPeriod = computeHeroAccountStats(
      transactions,
      accounts,
      false,
      novMonth,
      "1-30",
      new Date(2026, 11, 2, 12, 0, 0),
    );
    expect(pastPeriod[0].remainingDays).toBe(0);
    expect(pastPeriod[0].dailySpendToZero).toBeNull();

    const futurePeriod = computeHeroAccountStats(
      transactions,
      accounts,
      false,
      novMonth,
      "1-30",
      new Date(2026, 9, 20, 12, 0, 0),
    );
    expect(futurePeriod[0].remainingDays).toBe(30);
    expect(futurePeriod[0].dailySpendToZero).toBe(100_000);
  });
});

describe("HeroAccountSlide daily spend-to-zero readout", () => {
  afterEach(resetPreferencesState);

  const targetProps = { fixedDailyRate: 10_000_000 / 30, onEditBudget: () => {} };
  const baseStats: HeroAccountStats = {
    name: "All Accounts",
    color: undefined,
    income: 11_509_207,
    expenses: 2_219_730,
    nonRecurringExpenses: 1_887_993,
    firstDateTime: 0,
    net: 9_289_477,
    dailyAvg: 246_637,
    dailyAvgNonRecurring: 209_777,
    remainingDays: 22,
    dailySpendToZero: 422_249,
  };

  it("renders Daily Spend Target on All Accounts during an active period", () => {
    render(() => (
      <HeroAccountSlide {...targetProps} stats={baseStats} displayValue={baseStats.net} showAllTime={false} />
    ));

    expect(screen.getByText("Daily Spend Target")).toBeTruthy();
    expect(screen.getByText(formatRupiah(422_249))).toBeTruthy();
    expect(screen.queryByText(formatRupiah(333_333))).toBeNull();
    const card = screen.getByRole("region", { name: "Daily Spend Target" });
    expect(card.querySelector(".material-icons")).toBeNull();
    expect(screen.getByText("Remaining Balance")).toBeVisible();
    expect(screen.getByRole("button", { name: "Remaining Balance", pressed: true })).toBeVisible();
    expect(screen.getByRole("button", { name: "Fixed Budget", pressed: false })).toBeVisible();
    const modeGroup = screen.getByRole("group", { name: "Daily spend target mode" });
    expect(modeGroup.querySelectorAll("button")).toHaveLength(2);
    fireEvent.keyDown(screen.getByRole("button", { name: "Edit daily spend target" }), { key: "ArrowRight" });
    expect(screen.getByText("Fixed Budget")).toBeVisible();
    expect(screen.getByRole("button", { name: "Fixed Budget", pressed: true })).toBeVisible();
    expect(screen.getByRole("button", { name: "Remaining Balance", pressed: false })).toBeVisible();
    expect(screen.getByText(formatRupiah(333_333))).toBeVisible();
    expect(screen.queryByText(formatRupiah(422_249))).toBeNull();
    expect(screen.getByText("22 days left")).toBeTruthy();
  });

  it("switches both ways on horizontal swipes without opening the editor", () => {
    const edit = vi.fn();
    render(() => (
      <HeroAccountSlide
        {...targetProps}
        onEditBudget={edit}
        stats={baseStats}
        displayValue={baseStats.net}
        showAllTime={false}
      />
    ));
    const surface = screen.getByRole("region", { name: "Daily Spend Target" });
    const trigger = screen.getByRole("button", { name: "Edit daily spend target" });
    const pointer = { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0 };
    fireEvent.pointerDown(trigger, { ...pointer, clientX: 100, clientY: 20 });
    fireEvent.pointerMove(trigger, { ...pointer, clientX: 95, clientY: 70 });
    fireEvent.pointerUp(trigger, { ...pointer, clientX: 95, clientY: 70 });
    expect(screen.getByRole("button", { name: "Remaining Balance", pressed: true })).toBeVisible();

    for (const [start, end, mode] of [
      [100, 30, "Fixed Budget"], [30, 100, "Remaining Balance"],
    ] as const) {
      fireEvent.pointerDown(trigger, { ...pointer, clientX: start, clientY: 20 });
      fireEvent.pointerMove(surface, { ...pointer, clientX: end, clientY: 20 });
      fireEvent.pointerUp(surface, { ...pointer, clientX: end, clientY: 20 });
      fireEvent.click(trigger, { detail: 1 });
      expect(screen.getByRole("button", { name: mode, pressed: true })).toBeVisible();
    }
    expect(edit).not.toHaveBeenCalled();
    fireEvent.pointerDown(trigger, { ...pointer, clientX: 50, clientY: 20 });
    fireEvent.pointerUp(trigger, { ...pointer, clientX: 50, clientY: 20 });
    fireEvent.click(trigger, { detail: 1 });
    expect(edit).toHaveBeenCalledOnce();
  });

  it("accepts shorter horizontal gestures from both the days badge and the card padding", () => {
    const edit = vi.fn();
    render(() => (
      <HeroAccountSlide
        {...targetProps}
        onEditBudget={edit}
        stats={baseStats}
        displayValue={baseStats.net}
        showAllTime={false}
      />
    ));
    const badge = screen.getByText("22 days left");
    const surface = screen.getByRole("region", { name: "Daily Spend Target" });
    const pointer = { pointerId: 1, isPrimary: true, button: 0, clientY: 25 };

    fireEvent.pointerDown(badge, { ...pointer, pointerType: "touch", clientX: 100 });
    fireEvent.pointerUp(badge, { ...pointer, pointerType: "touch", clientX: 72 });
    expect(screen.getByRole("button", { name: "Fixed Budget", pressed: true })).toBeVisible();

    fireEvent.pointerDown(surface, { ...pointer, pointerType: "mouse", clientX: 10 });
    fireEvent.pointerMove(surface, { ...pointer, pointerType: "mouse", clientX: 18 });
    fireEvent.pointerUp(surface, { ...pointer, pointerType: "mouse", clientX: 39 });
    expect(screen.getByRole("button", { name: "Remaining Balance", pressed: true })).toBeVisible();
    expect(edit).not.toHaveBeenCalled();
  });

  it("switches modes from the dot controls and preserves the plain edit trigger", () => {
    const edit = vi.fn();
    render(() => (
      <HeroAccountSlide
        {...targetProps}
        onEditBudget={edit}
        stats={baseStats}
        displayValue={baseStats.net}
        showAllTime={false}
      />
    ));

    const trigger = screen.getByRole("button", { name: "Edit daily spend target" });
    expect(trigger).not.toHaveTextContent("edit");
    fireEvent.click(screen.getByRole("button", { name: "Fixed Budget" }), { detail: 1 });
    expect(screen.getByText("Fixed Budget")).toBeVisible();
    expect(screen.getByRole("button", { name: "Fixed Budget", pressed: true })).toBeVisible();
    fireEvent.keyDown(trigger, { key: "ArrowLeft" });
    expect(screen.getByText("Remaining Balance")).toBeVisible();
    expect(screen.getByRole("button", { name: "Remaining Balance", pressed: true })).toBeVisible();
    expect(edit).not.toHaveBeenCalled();
    fireEvent.click(trigger, { detail: 1 });
    expect(edit).toHaveBeenCalledOnce();
  });

  it("shows the minus sign and singular day label when 1 day remains with a deficit", () => {
    render(() => (
      <HeroAccountSlide {...targetProps}
        stats={{ ...baseStats, remainingDays: 1, dailySpendToZero: -500_000 }}
        displayValue={-500_000}
        showAllTime={false}
      />
    ));

    expect(screen.getByText("1 day left")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit daily spend target" })).toHaveTextContent("-Rp500.000");
  });

  it("omits Daily Spend Target on individual accounts, All Time mode, or ended periods", () => {
    const { unmount } = render(() => (
      <HeroAccountSlide {...targetProps}
        stats={{ ...baseStats, name: "BCA", remainingDays: 0, dailySpendToZero: null }}
        displayValue={baseStats.net}
        showAllTime={false}
      />
    ));
    expect(screen.queryByText("Daily Spend Target")).toBeNull();
    unmount();

    const { unmount: unmountAllTime } = render(() => (
      <HeroAccountSlide {...targetProps} stats={baseStats} displayValue={baseStats.net} showAllTime={true} />
    ));
    expect(screen.queryByText("Daily Spend Target")).toBeNull();
    unmountAllTime();

    render(() => (
      <HeroAccountSlide {...targetProps}
        stats={{ ...baseStats, remainingDays: 0, dailySpendToZero: null }}
        displayValue={baseStats.net}
        showAllTime={false}
      />
    ));
    expect(screen.queryByText("Daily Spend Target")).toBeNull();
  });
});
