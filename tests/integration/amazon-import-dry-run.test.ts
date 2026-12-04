import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST } from "@/app/api/amazon/import/route";
import { prisma } from "@/lib/db";
import { seedDemo } from "@/lib/seed-demo";
import { generateApiKey } from "@/lib/spike-auth";

const orders = readFileSync("tests/fixtures/amazon-all-orders.tsv", "utf8");
const payments = readFileSync("tests/fixtures/amazon-payments.csv", "utf8");
const fba = readFileSync("tests/fixtures/amazon-fba-inventory.tsv", "utf8");

describe("Amazon import dry run", () => {
  let raw = "";

  beforeAll(async () => {
    await seedDemo();
    const key = generateApiKey();
    raw = key.raw;
    await prisma.apiKey.create({ data: { name: "Amazon dry run", prefix: key.prefix, hash: key.hash, scopes: "read,sales" } });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("previews All Orders, payments, and FBA inventory from a JSON body and writes nothing", async () => {
    const invoices = await prisma.invoice.count();
    const lines = await prisma.amazonSettlementLine.count();
    const response = await POST(new Request("http://localhost/api/amazon/import", {
      method: "POST",
      headers: { authorization: `Bearer ${raw}`, "content-type": "application/json" },
      body: JSON.stringify({ dryRun: true, orders, payments, fba }),
    }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.dryRun).toBe(true);
    expect(body.amazonCustomer?.code).toBe("AMAZON");
    expect(body.fba.length).toBeGreaterThan(0);
    expect(body.fba.some((row: { sku: string; fulfillable: number }) => row.sku === "SC-RP1-1.0-1" && row.fulfillable === 6)).toBe(true);
    expect(body.fees.transferCents).toBe(123456);
    expect(body.fees.refunds).toBeGreaterThan(0);
    expect(body.neededMappings.some((row: { sku: string }) => row.sku.includes("missing"))).toBe(true);
    expect(await prisma.invoice.count()).toBe(invoices);
    expect(await prisma.amazonSettlementLine.count()).toBe(lines);
    expect(await prisma.amazonOrderItem.count()).toBe(0);
  });

  it("previews the same files from the multipart form", async () => {
    const form = new FormData();
    form.set("dryRun", "true");
    form.set("orders", orders);
    form.set("payments", payments);
    form.set("fba", fba);
    const response = await POST(new Request("http://localhost/api/amazon/import", {
      method: "POST",
      headers: { authorization: `Bearer ${raw}` },
      body: form,
    }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.dryRun).toBe(true);
    expect(body.fees.transferCents).toBe(123456);
    expect(await prisma.amazonOrderItem.count()).toBe(0);
  });

  it("answers {dryRun:true} with no files as JSON, not an empty 500", async () => {
    const response = await POST(new Request("http://localhost/api/amazon/import", {
      method: "POST",
      headers: { authorization: `Bearer ${raw}`, "content-type": "application/json" },
      body: JSON.stringify({ dryRun: true }),
    }));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toMatch(/Attach an All Orders report/);
  });

  it("returns a JSON error when the body is neither a form nor JSON", async () => {
    const response = await POST(new Request("http://localhost/api/amazon/import", {
      method: "POST",
      headers: { authorization: `Bearer ${raw}`, "content-type": "text/plain" },
      body: "dryRun=true",
    }));
    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body.error).toBe("Send the Amazon reports as form fields or as JSON.");
  });
});
