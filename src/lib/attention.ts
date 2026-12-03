export type AttentionKind =
  | "books"
  | "invoice"
  | "bill"
  | "quarantine"
  | "order"
  | "delivery"
  | "bank"
  | "buy"
  | "quote"
  | "certificate"
  | "nsf"
  | "recipe";

export type Attention = {
  kind: AttentionKind;
  tone: "bad" | "warn" | "info";
  title: string;
  detail: string;
  href: string;
  amountCents?: number;
};

export const ATTENTION_HOME_CAP = 8;

const SECTION: Record<AttentionKind, string> = {
  books: "Books",
  invoice: "Overdue invoices",
  bill: "Overdue bills",
  quarantine: "Lots waiting for quality",
  order: "Orders to ship",
  delivery: "Deliveries not invoiced",
  bank: "Bank",
  buy: "Reorder",
  quote: "Draft quotes",
  certificate: "Tax certificates",
  nsf: "NSF certificates",
  recipe: "Recipe cost",
};

export function buildAttention(input: {
  booksProblems: string[];
  overdueInvoices: { number: string; name: string; balanceCents: number; id: string }[];
  overdueBills: { number: string; name: string; balanceCents: number; id: string }[];
  quarantineLots: { lotNumber: string; productName: string; id: string }[];
  ordersToShip: { number: string; name: string; id: string }[];
  uninvoicedDeliveries: { number: string; id: string }[];
  bankOpenCount: number;
  buys: { sku: string; name: string; words: string; id: string }[];
  draftQuotes: { number: string; name: string; id: string }[];
  expiringCertificates: { name: string; expires: string; id: string }[];
  expiringNsf: { name: string; expires: string; id: string }[];
  incompleteProducts: { name: string; sku: string; id: string }[];
  usd: (cents: number) => string;
}): Attention[] {
  const items: Attention[] = [];
  if (input.booksProblems.length) {
    items.push({
      kind: "books",
      tone: "bad",
      title: "The books do not agree",
      detail: input.booksProblems[0],
      href: "/money",
    });
  }
  for (const invoice of input.overdueInvoices) {
    if (invoice.balanceCents <= 0) continue;
    items.push({
      kind: "invoice",
      tone: "bad",
      title: `Invoice ${invoice.number} is overdue`,
      detail: `${invoice.name} still owes ${input.usd(invoice.balanceCents)}.`,
      href: `/sales/invoices/${invoice.id}`,
      amountCents: invoice.balanceCents,
    });
  }
  for (const bill of input.overdueBills) {
    if (bill.balanceCents <= 0) continue;
    items.push({
      kind: "bill",
      tone: "bad",
      title: `Bill ${bill.number} is overdue`,
      detail: `${bill.name} is owed ${input.usd(bill.balanceCents)}.`,
      href: `/purchasing/bills/${bill.id}`,
      amountCents: bill.balanceCents,
    });
  }
  for (const lot of input.quarantineLots) {
    items.push({
      kind: "quarantine",
      tone: "warn",
      title: `Lot ${lot.lotNumber} is waiting for quality`,
      detail: `${lot.productName} cannot ship or be used until it is released.`,
      href: `/inventory/${lot.id}`,
    });
  }
  for (const order of input.ordersToShip) {
    items.push({
      kind: "order",
      tone: "warn",
      title: `Order ${order.number} still needs to ship`,
      detail: order.name,
      href: `/sales/orders/${order.id}`,
    });
  }
  for (const delivery of input.uninvoicedDeliveries) {
    items.push({
      kind: "delivery",
      tone: "warn",
      title: `Delivery ${delivery.number} has not been invoiced`,
      detail: "The goods have left, and the cost is already in the books. Create the invoice to record the sale.",
      href: `/sales/deliveries/${delivery.id}`,
    });
  }
  if (input.bankOpenCount > 0) {
    items.push({
      kind: "bank",
      tone: "warn",
      title: "The bank statement still has lines to match",
      detail: `${input.bankOpenCount} line${input.bankOpenCount === 1 ? "" : "s"} are not matched yet.`,
      href: "/money/reconcile",
    });
  }
  for (const buy of input.buys) {
    items.push({
      kind: "buy",
      tone: "info",
      title: `${buy.name} should be ordered`,
      detail: buy.words,
      href: `/products/${buy.id}`,
    });
  }
  for (const quote of input.draftQuotes) {
    items.push({
      kind: "quote",
      tone: "info",
      title: `Quote ${quote.number} is still a draft`,
      detail: quote.name,
      href: `/sales/quotes/${quote.id}`,
    });
  }
  for (const cert of input.expiringCertificates) {
    items.push({
      kind: "certificate",
      tone: "warn",
      title: `Tax certificate for ${cert.name} expires ${cert.expires}`,
      detail: "Renew it or the next invoice will charge sales tax.",
      href: `/customers/${cert.id}`,
    });
  }
  for (const cert of input.expiringNsf) {
    items.push({
      kind: "nsf",
      tone: "warn",
      title: `NSF/ANSI 60 certificate for ${cert.name} expires ${cert.expires}`,
      detail: "Lots cannot ship with the claim after the certificate expires.",
      href: `/products/${cert.id}`,
    });
  }
  for (const product of input.incompleteProducts) {
    items.push({
      kind: "recipe",
      tone: "warn",
      title: `${product.name} does not have a usable recipe cost`,
      detail: `${product.sku} cannot be made until every ingredient, including sub-recipes, has a real cost.`,
      href: `/products/${product.id}`,
    });
  }
  return items;
}

function keyOf(item: Attention): string {
  return `${item.kind}|${item.href}|${item.title}`;
}

export function dedupeAttention(items: Attention[]): Attention[] {
  const seen = new Set<string>();
  const out: Attention[] = [];
  for (const item of items) {
    const key = keyOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function summary(kind: AttentionKind, rows: Attention[], usd: (cents: number) => string): Attention {
  const count = rows.length;
  const amount = rows.reduce((sum, row) => sum + (row.amountCents ?? 0), 0);
  const tone = rows[0]?.tone ?? "warn";
  if (kind === "invoice") {
    return {
      kind,
      tone,
      title: `${count} invoices are overdue`,
      detail: `Customers still owe ${usd(amount)}.`,
      href: "/sales?tab=invoices",
      amountCents: amount,
    };
  }
  if (kind === "bill") {
    return {
      kind,
      tone,
      title: `${count} bills are overdue`,
      detail: `Suppliers are owed ${usd(amount)}.`,
      href: "/purchasing?tab=bills",
      amountCents: amount,
    };
  }
  if (kind === "quarantine") {
    return {
      kind,
      tone,
      title: `${count} lots are waiting for quality`,
      detail: "They cannot ship or be used until they are released.",
      href: "/inventory",
    };
  }
  if (kind === "order") {
    return {
      kind,
      tone,
      title: `${count} orders still need to ship`,
      detail: "Open the orders list and ship them.",
      href: "/sales?tab=orders",
    };
  }
  if (kind === "delivery") {
    return {
      kind,
      tone,
      title: `${count} deliveries have not been invoiced`,
      detail: "The goods have left. Create the invoices to record the sales.",
      href: "/sales?tab=shipments",
    };
  }
  if (kind === "buy") {
    return {
      kind,
      tone,
      title: `${count} items should be ordered`,
      detail: "Each one is below its reorder point.",
      href: "/inventory?tab=low",
    };
  }
  if (kind === "quote") {
    return {
      kind,
      tone,
      title: `${count} quotes are still drafts`,
      detail: "Send them or leave them until you are ready.",
      href: "/sales?tab=quotes",
    };
  }
  if (kind === "certificate") {
    return {
      kind,
      tone,
      title: `${count} tax certificates expire within 45 days`,
      detail: "Renew them or the next invoices will charge sales tax.",
      href: "/sales?tab=customers",
    };
  }
  if (kind === "nsf") {
    return {
      kind,
      tone,
      title: `${count} NSF certificates expire within 45 days`,
      detail: "Lots cannot ship with the claim after the certificate expires.",
      href: "/settings?tab=nsf",
    };
  }
  if (kind === "recipe") {
    return {
      kind,
      tone,
      title: `${count} products do not have a usable recipe cost`,
      detail: "They cannot be made until every ingredient has a real cost.",
      href: "/products",
    };
  }
  return rows[0];
}

/** One card per kind when several items are the same kind. A single item stays specific. */
export function groupAttention(items: Attention[], usd: (cents: number) => string): Attention[] {
  const order: AttentionKind[] = [];
  const groups = new Map<AttentionKind, Attention[]>();
  for (const item of items) {
    const list = groups.get(item.kind);
    if (!list) {
      groups.set(item.kind, [item]);
      order.push(item.kind);
    } else {
      list.push(item);
    }
  }
  return order.map((kind) => {
    const rows = groups.get(kind) ?? [];
    return rows.length === 1 ? rows[0] : summary(kind, rows, usd);
  });
}

export type AttentionSection = { kind: AttentionKind; title: string; items: Attention[] };

export function attentionSections(items: Attention[]): AttentionSection[] {
  const order: AttentionKind[] = [];
  const groups = new Map<AttentionKind, Attention[]>();
  for (const item of items) {
    const list = groups.get(item.kind);
    if (!list) {
      groups.set(item.kind, [item]);
      order.push(item.kind);
    } else {
      list.push(item);
    }
  }
  return order.map((kind) => ({ kind, title: SECTION[kind], items: groups.get(kind) ?? [] }));
}

export type AttentionView = {
  home: Attention[];
  all: Attention[];
  showAll: boolean;
};

/** Home shows a short grouped list. The full list stays available behind See all. */
export function presentAttention(items: Attention[], usd: (cents: number) => string, cap = ATTENTION_HOME_CAP): AttentionView {
  const all = dedupeAttention(items);
  const home = groupAttention(all, usd).slice(0, cap);
  return { home, all, showAll: all.length > home.length };
}
