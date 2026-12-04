import { scopeAllows } from "@/lib/spike-auth";
import { auditSpike, authenticateApiKey, SPIKE_BOT } from "@/lib/spike-api";
import { importAmazonReports, previewAmazonReports } from "@/lib/services/amazon-report-import";

export const dynamic = "force-dynamic";

type Files = { orders: string; payments: string; settlement: string; fba: string };

const EMPTY: Files = { orders: "", payments: "", settlement: "", fba: "" };

async function textOf(value: FormDataEntryValue | null): Promise<string> {
  if (!value) return "";
  if (typeof value === "string") return value;
  return value.text();
}

function field(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === "string" ? value : "";
}

function filesFrom(record: Record<string, unknown>): Files {
  const kind = field(record, "kind").toLowerCase();
  const file = field(record, "file");
  return {
    orders: field(record, "orders") || (kind === "orders" ? file : ""),
    payments: field(record, "payments") || (kind === "payments" ? file : ""),
    settlement: field(record, "settlement") || (kind === "settlement" ? file : ""),
    fba: field(record, "fba") || (kind === "fba" ? file : ""),
  };
}

/** Form upload, or the same field names in a JSON body. The bot posts JSON. */
async function readImport(request: Request): Promise<{ dry: boolean; files: Files }> {
  const url = new URL(request.url);
  const type = (request.headers.get("content-type") ?? "").toLowerCase();
  const formType = type.includes("multipart/form-data") || type.includes("application/x-www-form-urlencoded");
  if (!formType) {
    const raw = (await request.text()).trim();
    if (!raw) return { dry: url.searchParams.get("dryRun") === "true", files: EMPTY };
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("Send the Amazon reports as form fields or as JSON.");
    }
    const record = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    const dry = record.dryRun === true || record.dryRun === "true" || url.searchParams.get("dryRun") === "true";
    return { dry, files: filesFrom(record) };
  }
  const form = await request.formData();
  const dry = form.get("dryRun") === "true" || url.searchParams.get("dryRun") === "true";
  return {
    dry,
    files: filesFrom({
      kind: String(form.get("kind") ?? ""),
      file: await textOf(form.get("file")),
      orders: await textOf(form.get("orders")),
      payments: await textOf(form.get("payments")),
      settlement: await textOf(form.get("settlement")),
      fba: await textOf(form.get("fba")),
    }),
  };
}

export async function POST(request: Request) {
  try {
    const auth = await authenticateApiKey(request.headers.get("authorization"));
    if (!auth.ok) {
      await auditSpike("amazon/import", 401, "Rejected Amazon import");
      return Response.json({ error: auth.error }, { status: 401 });
    }
    if (!scopeAllows(auth.scopes, "sales")) {
      await auditSpike("amazon/import", 403, "Amazon import refused. The key needs the sales scope.");
      return Response.json({ error: "This key needs the sales scope to post Amazon reports." }, { status: 403 });
    }
    const { dry, files } = await readImport(request);
    if (dry) {
      const preview = await previewAmazonReports(files);
      await auditSpike("amazon/import", preview.ok ? 200 : 400, preview.ok ? "Dry run of Amazon reports." : preview.error);
      if (!preview.ok) return Response.json({ error: preview.error }, { status: 400 });
      return Response.json(preview.value);
    }
    const result = await importAmazonReports(SPIKE_BOT, files);
    await auditSpike("amazon/import", result.ok ? 200 : 400, result.ok ? result.value.sentence : result.error);
    if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
    return Response.json(result.value);
  } catch (error) {
    console.error(error);
    const message = error instanceof Error && error.message ? error.message : "The Amazon import failed.";
    try {
      await auditSpike("amazon/import", 500, message);
    } catch (auditError) {
      console.error(auditError);
    }
    return Response.json({ error: message }, { status: 500 });
  }
}
