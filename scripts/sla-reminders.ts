import { escalateOverdueApprovals, sendOverdueReminders } from "@/modules/approvals/approvals.notify";
import { remindIncomingDeadlines, remindOverdueAdvances, remindStalledEnvelopes } from "@/modules/notifications/notifications.reminders";
import { flushMailOutbox, isMailConfigured } from "@/shared/libs/mail.lib";

async function main() {
  const escalated = await escalateOverdueApprovals();
  const reminded = await sendOverdueReminders();
  const incoming = await remindIncomingDeadlines();
  const envelopes = await remindStalledEnvelopes();
  const advances = await remindOverdueAdvances();
  if (isMailConfigured) await flushMailOutbox();
  console.info(`Đã leo thang ${escalated} lượt, nhắc ${reminded} lượt duyệt quá hạn`);
  console.info(`Nhắc ${incoming} văn bản đến sắp/quá hạn, ${envelopes} lượt ký số tồn đọng, ${advances} khoản tạm ứng quá hạn`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
