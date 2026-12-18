"use server";

import { headers } from "next/headers";

import { hasActivePersonalCertificate } from "@/modules/signatures/signatures.query";
import { verifySignerPin } from "@/modules/signatures/signatures.service";
import { ActionError, authedProcedure } from "@/shared/libs/action.lib";
import { auth } from "@/shared/libs/auth.lib";
import { db } from "@/shared/libs/db.lib";

import { type Actor, loadActor, type Tx } from "./finance.ledger";
import type { SignMethod } from "./finance.constant";
import { confirmAcceptanceFile, createLinkedDraft, markAcceptanceFile, startAcceptanceSigning } from "./finance.links";
import {
  acknowledgeReceipt,
  addInvoice,
  confirmSettlement,
  confirmVoucher,
  grantAuthorization,
  prepareReversal,
  prepareVoucher,
  reduceApprovedItems,
  registerBankAccount,
  removeInvoice,
  revealVoucherAccount,
  revokeAuthorization,
  revokeBankAccount,
  saveExpenseCategory,
  saveFinanceDetails,
  saveFinanceSetting,
  saveSupplier,
  saveTypeSettings,
  setBudgetPlan,
  signVoucher,
  updateVoucherPostings,
  verifyInvoice,
  voidVoucher,
} from "./finance.operations";
import {
  authorizationInput,
  bankAccountInput,
  budgetPlanInput,
  categoryInput,
  confirmVoucherInput,
  financeDetailsInput,
  acceptanceFileInput,
  idInput,
  invoiceInput,
  linkedDraftInput,
  reduceItemsInput,
  removeInvoiceInput,
  reversalInput,
  settingInput,
  settingValueSchemas,
  settlementInput,
  signVoucherInput,
  supplierInput,
  typeSettingsInput,
  verifyInvoiceInput,
  voidVoucherInput,
  voucherIdInput,
  voucherInput,
  voucherPostingsInput,
} from "./finance.validation";

async function withActor<T>(userId: string, fn: (tx: Tx, actor: Actor) => Promise<T>) {
  return db.transaction(async (tx) => fn(tx, await loadActor(tx, userId)));
}

async function requirePassword(password: string) {
  try {
    await auth.api.verifyPassword({ body: { password }, headers: await headers() });
  } catch {
    throw new ActionError("FORBIDDEN", "Mật khẩu không đúng hoặc phiên đăng nhập đã quá lâu, hãy đăng nhập lại để ký");
  }
}

async function confirmSigner(userId: string, input: { pin?: string; password?: string }): Promise<SignMethod> {
  if (await hasActivePersonalCertificate(userId)) {
    if (!input.pin) throw new ActionError("UNPROCESSABLE_CONTENT", "Bạn đã có chứng thư số: nhập mã PIN chứng thư số để ký");
    await verifySignerPin(userId, input.pin);
    return "PIN";
  }
  if (!input.password) throw new ActionError("UNPROCESSABLE_CONTENT", "Bạn chưa có chứng thư số: nhập lại mật khẩu tài khoản để ký");
  await requirePassword(input.password);
  return "PASSWORD";
}

export const saveFinanceDetailsAction = authedProcedure
  .createServerAction()
  .input(financeDetailsInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => saveFinanceDetails(tx, actor, input)));

export const addInvoiceAction = authedProcedure
  .createServerAction()
  .input(invoiceInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => addInvoice(tx, actor, input)));

export const removeInvoiceAction = authedProcedure
  .createServerAction()
  .input(removeInvoiceInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => removeInvoice(tx, actor, input.invoiceId, input.reason)));

export const verifyInvoiceAction = authedProcedure
  .createServerAction()
  .input(verifyInvoiceInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => verifyInvoice(tx, actor, input)));

export const reduceApprovedItemsAction = authedProcedure
  .createServerAction()
  .input(reduceItemsInput)
  .handler(async ({ input, ctx }) => {
    const result = await withActor(ctx.user.id, (tx, actor) => reduceApprovedItems(tx, actor, input.requestId, input.lines));
    return { before: result.before.toString(), after: result.after.toString() };
  });

export const prepareVoucherAction = authedProcedure
  .createServerAction()
  .input(voucherInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => prepareVoucher(tx, actor, input)));

export const signVoucherAction = authedProcedure
  .createServerAction()
  .input(signVoucherInput)
  .handler(async ({ input, ctx }) => {
    const method = await confirmSigner(ctx.user.id, input);
    await withActor(ctx.user.id, (tx, actor) => signVoucher(tx, actor, input.voucherId, input.slot, method));
  });

export const updateVoucherPostingsAction = authedProcedure
  .createServerAction()
  .input(voucherPostingsInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => updateVoucherPostings(tx, actor, input.voucherId, input.postings)));

export const confirmAcceptanceAction = authedProcedure
  .createServerAction()
  .input(idInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => confirmAcceptanceFile(tx, actor, input.id)));

export const confirmVoucherAction = authedProcedure
  .createServerAction()
  .input(confirmVoucherInput)
  .handler(async ({ input, ctx }) => {
    await requirePassword(input.password);
    const result = await withActor(ctx.user.id, (tx, actor) => confirmVoucher(tx, actor, input.voucherId, input.bankReference));
    return { paidAmount: result.paidAmount.toString(), paymentStatus: result.paymentStatus };
  });

export const voidVoucherAction = authedProcedure
  .createServerAction()
  .input(voidVoucherInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => voidVoucher(tx, actor, input.voucherId, input.reason)));

export const prepareReversalAction = authedProcedure
  .createServerAction()
  .input(reversalInput)
  .handler(async ({ input, ctx }) => {
    await requirePassword(input.password);
    return withActor(ctx.user.id, (tx, actor) => prepareReversal(tx, actor, input.voucherId, input.reason));
  });

export const acknowledgeReceiptAction = authedProcedure
  .createServerAction()
  .input(voucherIdInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => acknowledgeReceipt(tx, actor, input.voucherId)));

export const revealVoucherAccountAction = authedProcedure
  .createServerAction()
  .input(voucherIdInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => revealVoucherAccount(tx, actor, input.voucherId)));

export const confirmSettlementAction = authedProcedure
  .createServerAction()
  .input(settlementInput)
  .handler(async ({ input, ctx }) => {
    await requirePassword(input.password);
    await withActor(ctx.user.id, (tx, actor) => confirmSettlement(tx, actor, input.requestId, input.receivedAmount));
  });

export const setBudgetPlanAction = authedProcedure
  .createServerAction()
  .input(budgetPlanInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => setBudgetPlan(tx, actor, input)));

export const saveExpenseCategoryAction = authedProcedure
  .createServerAction()
  .input(categoryInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => saveExpenseCategory(tx, actor, input)));

export const saveTypeSettingsAction = authedProcedure
  .createServerAction()
  .input(typeSettingsInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => saveTypeSettings(tx, actor, input)));

export const saveFinanceSettingAction = authedProcedure
  .createServerAction()
  .input(settingInput)
  .handler(async ({ input, ctx }) => {
    const parsed = settingValueSchemas[input.key].safeParse(input.value);
    if (!parsed.success) throw new ActionError("UNPROCESSABLE_CONTENT", parsed.error.issues[0]?.message ?? "Giá trị không hợp lệ");
    await withActor(ctx.user.id, (tx, actor) => saveFinanceSetting(tx, actor, input.key, parsed.data));
  });

export const grantAuthorizationAction = authedProcedure
  .createServerAction()
  .input(authorizationInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => grantAuthorization(tx, actor, input)));

export const revokeAuthorizationAction = authedProcedure
  .createServerAction()
  .input(idInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => revokeAuthorization(tx, actor, input.id)));

export const registerBankAccountAction = authedProcedure
  .createServerAction()
  .input(bankAccountInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => registerBankAccount(tx, actor, input)));

export const revokeBankAccountAction = authedProcedure
  .createServerAction()
  .handler(async ({ ctx }) => withActor(ctx.user.id, (tx, actor) => revokeBankAccount(tx, actor)));

export const createLinkedDraftAction = authedProcedure
  .createServerAction()
  .input(linkedDraftInput)
  .handler(async ({ input, ctx }) =>
    withActor(ctx.user.id, (tx, actor) =>
      createLinkedDraft(tx, { ...actor, departmentId: ctx.user.departmentId ?? null }, input.sourceRequestId, input.target),
    ),
  );

export const markAcceptanceFileAction = authedProcedure
  .createServerAction()
  .input(acceptanceFileInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => markAcceptanceFile(tx, actor, input)));

export const startAcceptanceSigningAction = authedProcedure
  .createServerAction()
  .input(idInput)
  .handler(async ({ input, ctx }) => startAcceptanceSigning(await db.transaction((tx) => loadActor(tx, ctx.user.id)), input.id));

export const saveSupplierAction = authedProcedure
  .createServerAction()
  .input(supplierInput)
  .handler(async ({ input, ctx }) => withActor(ctx.user.id, (tx, actor) => saveSupplier(tx, actor, input)));
