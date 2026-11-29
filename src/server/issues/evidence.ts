import "server-only";
import { randomUUID } from "node:crypto";
import { checkUpload, EXTENSION, LIMITS, type EvidenceType } from "@/domain/issues/issues";
import { systemWriter } from "@/server/system/admin-client";

/**
 * Evidence photos for issues. Stored in the private "issue-evidence" bucket
 * (no client storage policies), under a server-generated name. The real file
 * type is read from the bytes; the browser's declared type and file name are
 * ignored. Callers must have authorised the uploader for this issue first.
 */

export const BUCKET = "issue-evidence";

export type Uploader = { userId: string; role: "customer" | "provider" | "staff" };

/** Validate every file before storing any of them (all or nothing per submission). */
export type EvidenceItem = { bytes: Uint8Array; type: EvidenceType };

export async function readFiles(files: File[]): Promise<{ ok: true; items: EvidenceItem[] } | { ok: false; message: string }> {
  const real = files.filter((f) => f && typeof f === "object" && f.size > 0);
  if (real.length > LIMITS.filesPerSubmission) return { ok: false, message: `Attach up to ${LIMITS.filesPerSubmission} photos at a time.` };
  const items: EvidenceItem[] = [];
  for (const f of real) {
    if (f.size > LIMITS.maxFileBytes) return { ok: false, message: "Each photo must be 3 MB or smaller." };
    const bytes = new Uint8Array(await f.arrayBuffer());
    const checked = checkUpload(bytes);
    if (!checked.ok) return { ok: false, message: checked.message };
    items.push({ bytes, type: checked.type });
  }
  return { ok: true, items };
}

export async function storeEvidence(
  issueId: string,
  uploader: Uploader,
  items: EvidenceItem[],
  visibility: "parties" | "staff",
): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  if (items.length === 0) return { ok: true, count: 0 };
  const admin = systemWriter();
  const { count } = await admin
    .from("issue_evidence")
    .select("id", { count: "exact", head: true })
    .eq("issue_id", issueId)
    .eq("uploaded_by", uploader.userId);
  if ((count ?? 0) + items.length > LIMITS.filesPerIssuePerUser) {
    return { ok: false, message: `You can attach up to ${LIMITS.filesPerIssuePerUser} photos to one report.` };
  }
  let stored = 0;
  for (const it of items) {
    const path = `issues/${issueId}/${randomUUID()}.${EXTENSION[it.type]}`;
    const { error: upErr } = await admin.storage.from(BUCKET).upload(path, it.bytes, { contentType: it.type, upsert: false });
    if (upErr) {
      console.error("[issues] evidence upload failed", upErr.message);
      return stored ? { ok: true, count: stored } : { ok: false, message: "Couldn't upload the photo. Please try again." };
    }
    const { error } = await admin.from("issue_evidence").insert({
      issue_id: issueId,
      uploaded_by: uploader.userId,
      uploader_role: uploader.role,
      visibility,
      storage_path: path,
      content_type: it.type,
      size_bytes: it.bytes.length,
    });
    if (error) {
      console.error("[issues] evidence row failed", error.code);
      await admin.storage.from(BUCKET).remove([path]); // don't keep an orphan file
      return stored ? { ok: true, count: stored } : { ok: false, message: "Couldn't save the photo. Please try again." };
    }
    stored += 1;
  }
  await admin.from("issue_events").insert({
    issue_id: issueId,
    actor_user_id: uploader.userId,
    actor_role: uploader.role,
    type: "evidence_added",
    public: visibility === "parties",
    data: { count: stored, visibility },
  });
  return { ok: true, count: stored };
}

export interface EvidenceView {
  id: string;
  uploaderRole: "customer" | "provider" | "staff";
  visibility: "parties" | "staff";
  url: string | null;
  createdAt: string;
}

/** Short-lived signed URLs (2 min). `staff` sees everything; parties see shared evidence only. */
export async function evidenceFor(issueId: string, viewer: "party" | "staff"): Promise<EvidenceView[]> {
  const admin = systemWriter();
  let q = admin.from("issue_evidence").select("id, uploader_role, visibility, storage_path, created_at").eq("issue_id", issueId).order("created_at");
  if (viewer === "party") q = q.eq("visibility", "parties");
  const { data } = await q;
  const rows = data ?? [];
  if (rows.length === 0) return [];
  const { data: signed } = await admin.storage.from(BUCKET).createSignedUrls(rows.map((r) => r.storage_path), 120);
  const urlBy = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  return rows.map((r) => ({
    id: r.id,
    uploaderRole: r.uploader_role,
    visibility: r.visibility,
    url: urlBy.get(r.storage_path) ?? null,
    createdAt: r.created_at,
  }));
}
