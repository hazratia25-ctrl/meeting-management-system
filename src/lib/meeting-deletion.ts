import { createClient } from "@/lib/supabase/client";

type AttachmentPath = { bucket_id: string; object_path: string };

export async function deleteMeetingWithAttachments(meetingId: string): Promise<{ error: string | null }> {
  const supabase = createClient();

  const { data, error: prepareError } = await supabase.rpc("prepare_meeting_deletion", {
    p_meeting_id: meetingId,
  });
  if (prepareError) {
    return { error: prepareError.message || "آماده‌سازی حذف جلسه انجام نشد." };
  }

  const attachments = Array.isArray(data) ? (data as AttachmentPath[]) : [];
  const buckets = new Map<string, Set<string>>();
  for (const item of attachments) {
    if (!item?.bucket_id || !item?.object_path) continue;
    const paths = buckets.get(item.bucket_id) ?? new Set<string>();
    paths.add(item.object_path);
    buckets.set(item.bucket_id, paths);
  }

  // Supabase Storage remove requires both SELECT and DELETE on each object.
  // A short-lived per-user RLS allow-list is created by prepare_meeting_deletion.
  for (const [bucket, paths] of buckets) {
    const list = [...paths];
    for (let offset = 0; offset < list.length; offset += 1000) {
      const { error: storageError } = await supabase.storage
        .from(bucket)
        .remove(list.slice(offset, offset + 1000));
      if (storageError) {
        return {
          error: "حذف پیوست‌ها کامل نشد و اطلاعات جلسه حفظ شد. " + (storageError.message || ""),
        };
      }
    }
  }

  const { error: finalizeError } = await supabase.rpc("finalize_meeting_deletion", {
    p_meeting_id: meetingId,
  });
  if (finalizeError) {
    return {
      error: "فایل‌های پیوست حذف شدند، اما حذف نهایی اطلاعات جلسه انجام نشد. " + (finalizeError.message || ""),
    };
  }

  return { error: null };
}
