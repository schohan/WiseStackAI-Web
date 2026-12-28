import type { Db, ObjectId } from "mongodb";
import { auth, authPublicBaseURL } from "../../../../config";
import { AUTH_COLLECTIONS } from "../../../../modules/auth/auth.schema";
import { superadminIds } from "../../../../modules/notification/notification-recipients";
import { ORGANIZATIONS_COLLECTION } from "../../../../modules/organization/organization.schema";
import { renderEmail } from "../../../../shared/email/layout";
import { sendEmail } from "../../../../shared/email/send-email";
import { logger } from "../../../../shared/logger";

/** Emails superadmins that a customer disputed a payment: Stripe needs an answer by a deadline. Never throws. */
export async function alertDispute(db: Db, orgId: ObjectId, amountCents: number, credits: number): Promise<void> {
  try {
    const org = await db.collection<{ name?: string }>(ORGANIZATIONS_COLLECTION).findOne({ _id: orgId });
    const name = org?.name ?? orgId.toString();
    logger.warn({ orgId: orgId.toString(), amountCents }, "Customer disputed a payment; answer it in the Stripe Dashboard");
    const users = await db
      .collection<{ email?: string }>(AUTH_COLLECTIONS.users)
      .find({ _id: { $in: await superadminIds(db) } }, { projection: { email: 1 } })
      .toArray();
    const amount = `$${(amountCents / 100).toFixed(2)}`;
    const url = `${(authPublicBaseURL ?? auth.baseURL).replace(/\/$/, "")}/app/admin/tenants/${orgId.toString()}`;
    const title = `${name} disputed a ${amount} payment`;
    for (const { email } of users) {
      if (!email) continue;
      await sendEmail({
        to: email,
        subject: title,
        ...renderEmail({
          preheader: "Answer it in Stripe before the deadline.",
          heading: title,
          paragraphs: [
            `Their bank is holding the money. ${credits.toLocaleString("en-US")} credits were taken back and auto top-off is paused.`,
            "Answer the dispute in the Stripe Dashboard before its deadline, or it is lost. If you win, the credits return.",
          ],
          action: { label: "Open the organization", url },
          footer: `This was sent to ${email} because you are a WiseStack AI superadmin.`,
        }),
        label: "payment dispute",
        consoleDetails: { url },
      });
    }
  } catch (err) {
    logger.error({ err, orgId: orgId.toString() }, "dispute alert not sent");
  }
}
