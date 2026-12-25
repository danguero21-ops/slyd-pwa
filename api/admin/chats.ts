import { requireAdmin } from "../_lib/auth.js";
import { HttpError } from "../_lib/errors.js";
import { getAdminDb } from "../_lib/firebaseAdmin.js";
import { createApiHandler } from "../_lib/http.js";
import { logger } from "../_lib/logger.js";
import { enforceRateLimit } from "../_lib/rateLimit.js";
import { adminChatInspectSchema, parseWithZod } from "../_lib/schemas.js";

export interface AdminChatModerationAdapter {
  getReport(reportId: string): Promise<{ reportedUserId: string; reporterId: string; chatId?: string; status: string } | null>;
  getChatParticipants(chatId: string): Promise<string[] | null>;
  writeAuditLog(entry: {
    action: "admin_chat_inspected";
    adminUid: string;
    chatId: string;
    reportId: string;
    reason: string;
    createdAt: number;
  }): Promise<void>;
  getChatMessages(chatId: string): Promise<Array<Record<string, unknown>>>;
}

let testAdapter: AdminChatModerationAdapter | null = null;
export function setAdminChatAdapterForTests(adapter: AdminChatModerationAdapter | null): void {
  testAdapter = adapter;
}

const defaultAdapter: AdminChatModerationAdapter = {
  async getReport(reportId) {
    const snap = await getAdminDb().collection("reports").doc(reportId).get();
    if (!snap.exists) return null;
    const data = snap.data() as any;
    return {
      reportedUserId: data.reportedUserId,
      reporterId: data.reporterId,
      chatId: data.chatId,
      status: data.status
    };
  },
  async getChatParticipants(chatId) {
    const snap = await getAdminDb().collection("chats").doc(chatId).get();
    if (!snap.exists) return null;
    const participants = snap.data()?.participants;
    return Array.isArray(participants) ? participants : null;
  },
  async writeAuditLog(entry) {
    await getAdminDb().collection("audit_logs").add(entry);
  },
  async getChatMessages(chatId) {
    const snap = await getAdminDb()
      .collection(`chats/${chatId}/messages`)
      .orderBy("timestamp", "asc")
      .limit(100)
      .get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
};

/**
 * DEC-012: Admin access to private chats is strictly limited to REPORTED threads,
 * requires a documented moderation reason, and writes an immutable audit log BEFORE returning data.
 */
export default createApiHandler(["POST"], async (req, res, { requestId }) => {
  const admin = await requireAdmin(req);
  await enforceRateLimit(req, res, {
    namespace: "admin_chat_inspect",
    identifier: admin.uid,
    limit: 20,
    windowMs: 60_000
  });

  const payload = parseWithZod(adminChatInspectSchema, req.body || {});
  const adapter = testAdapter || defaultAdapter;

  const report = await adapter.getReport(payload.reportId);
  if (!report) {
    throw new HttpError(404, "REPORT_NOT_FOUND", "Referenced moderation report does not exist");
  }

  const participants = await adapter.getChatParticipants(payload.chatId);
  if (!participants) {
    throw new HttpError(404, "CHAT_NOT_FOUND", "Chat thread not found");
  }

  // Ensure the report actually relates to this conversation
  const reportMatchesChat =
    report.chatId === payload.chatId ||
    (participants.includes(report.reporterId) && participants.includes(report.reportedUserId));

  if (!reportMatchesChat) {
    throw new HttpError(403, "REPORT_CHAT_MISMATCH", "Report does not correspond to the requested conversation");
  }

  // Immutable audit entry MUST succeed before messages are returned
  await adapter.writeAuditLog({
    action: "admin_chat_inspected",
    adminUid: admin.uid,
    chatId: payload.chatId,
    reportId: payload.reportId,
    reason: payload.reason,
    createdAt: Date.now()
  });

  const messages = await adapter.getChatMessages(payload.chatId);
  logger.info("admin.chat_inspected", {
    requestId,
    adminUid: admin.uid,
    reportId: payload.reportId,
    chatId: payload.chatId,
    messageCount: messages.length
  });

  res.status(200).json({
    chatId: payload.chatId,
    reportId: payload.reportId,
    messages
  });
});
