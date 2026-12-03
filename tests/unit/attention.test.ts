import { describe, expect, it } from "vitest";
import { buildAttention, presentAttention } from "@/lib/attention";

const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

const empty = {
  booksProblems: [] as string[],
  overdueInvoices: [] as { number: string; name: string; balanceCents: number; id: string }[],
  overdueBills: [] as { number: string; name: string; balanceCents: number; id: string }[],
  quarantineLots: [] as { lotNumber: string; productName: string; id: string }[],
  ordersToShip: [] as { number: string; name: string; id: string }[],
  uninvoicedDeliveries: [] as { number: string; id: string }[],
  bankOpenCount: 0,
  buys: [] as { sku: string; name: string; words: string; id: string }[],
  draftQuotes: [] as { number: string; name: string; id: string }[],
  expiringCertificates: [] as { name: string; expires: string; id: string }[],
  expiringNsf: [] as { name: string; expires: string; id: string }[],
  incompleteProducts: [] as { name: string; sku: string; id: string }[],
  usd,
};

describe("needs attention", () => {
  it("collapses a long list of the same kind and keeps one item specific", () => {
    const invoices = Array.from({ length: 12 }, (_, index) => ({
      number: `PT-${index + 1}`,
      name: "City",
      balanceCents: 1000,
      id: `inv-${index}`,
    }));
    const many = presentAttention(buildAttention({ ...empty, overdueInvoices: invoices }), usd);
    expect(many.all).toHaveLength(12);
    expect(many.home).toHaveLength(1);
    expect(many.home[0]).toMatchObject({
      kind: "invoice",
      title: "12 invoices are overdue",
      detail: "Customers still owe $120.00.",
      href: "/sales?tab=invoices",
    });
    expect(many.showAll).toBe(true);

    const one = presentAttention(
      buildAttention({ ...empty, overdueInvoices: [invoices[0]] }),
      usd,
    );
    expect(one.home[0].title).toBe("Invoice PT-1 is overdue");
    expect(one.showAll).toBe(false);
  });

  it("ignores a zero balance and does not repeat the same card", () => {
    const invoice = { number: "PT-1", name: "City", balanceCents: 500, id: "inv-1" };
    const items = buildAttention({
      ...empty,
      overdueInvoices: [invoice, { ...invoice, balanceCents: 0, id: "zero" }],
      overdueBills: [{ number: "B-1", name: "Mill", balanceCents: 0, id: "bill-0" }],
    });
    expect(items.map((item) => item.title)).toEqual(["Invoice PT-1 is overdue"]);
    const doubled = presentAttention([...items, ...items], usd);
    expect(doubled.all).toHaveLength(1);
    expect(doubled.home).toHaveLength(1);
    expect(doubled.showAll).toBe(false);
  });

  it("keeps the home list to eight cards and puts money ahead of drafts", () => {
    const invoices = Array.from({ length: 3 }, (_, index) => ({
      number: `PT-${index}`,
      name: "City",
      balanceCents: 100,
      id: `i-${index}`,
    }));
    const bills = Array.from({ length: 2 }, (_, index) => ({
      number: `B-${index}`,
      name: "Mill",
      balanceCents: 200,
      id: `b-${index}`,
    }));
    const lots = Array.from({ length: 2 }, (_, index) => ({
      lotNumber: `L-${index}`,
      productName: "Beads",
      id: `l-${index}`,
    }));
    const orders = [{ number: "S-1", name: "City", id: "o-1" }];
    const deliveries = [{ number: "D-1", id: "d-1" }];
    const buys = Array.from({ length: 2 }, (_, index) => ({
      sku: `SKU-${index}`,
      name: `Item ${index}`,
      words: "Buy 1 lb.",
      id: `p-${index}`,
    }));
    const quotes = [{ number: "Q-1", name: "City", id: "q-1" }];
    const certs = [{ name: "City", expires: "Jan 1, 2027", id: "c-1" }];
    const nsf = [{ name: "Beads", expires: "Jan 1, 2027", id: "n-1" }];
    const recipes = [{ name: "Blend", sku: "BLEND", id: "r-1" }];
    const view = presentAttention(
      buildAttention({
        ...empty,
        booksProblems: ["The trial balance is off."],
        overdueInvoices: invoices,
        overdueBills: bills,
        quarantineLots: lots,
        ordersToShip: orders,
        uninvoicedDeliveries: deliveries,
        bankOpenCount: 4,
        buys,
        draftQuotes: quotes,
        expiringCertificates: certs,
        expiringNsf: nsf,
        incompleteProducts: recipes,
      }),
      usd,
      8,
    );
    expect(view.home).toHaveLength(8);
    expect(view.home[0].title).toMatch(/books|trial|agree/i);
    expect(view.home[1].title).toBe("3 invoices are overdue");
    expect(view.home.map((item) => item.kind)).not.toContain("quote");
    expect(view.all.length).toBeGreaterThan(8);
    expect(view.showAll).toBe(true);
    expect(view.all.at(-1)?.kind).toBe("recipe");
  });
});
