"use server";

import { ROLES } from "@/shared/constants/role.constant";
import { authedProcedure, roleProcedure } from "@/shared/libs/action.lib";

import {
  changeCertificatePin,
  issueOrganizationCertificate,
  issuePersonCertificate,
  removeSignatureImage,
  revokeCertificate,
  setSignatureImage,
} from "./signatures.service";
import {
  activateCertificateInput,
  changePinInput,
  revokeCertificateInput,
  signatureImageInput,
} from "./signatures.validation";

const adminProcedure = roleProcedure(ROLES.ADMIN);

const actorOf = (ctx: { user: { id: string; name: string; email: string } }) => ({
  id: ctx.user.id,
  name: ctx.user.name,
  email: ctx.user.email,
});

async function fileBytes(file: File) {
  return new Uint8Array(await file.arrayBuffer());
}

export const activateCertificate = authedProcedure
  .createServerAction()
  .input(activateCertificateInput)
  .handler(async ({ input, ctx }) => {
    return issuePersonCertificate(ctx.user.id, input.pin);
  });

export const changePin = authedProcedure
  .createServerAction()
  .input(changePinInput)
  .handler(async ({ input, ctx }) => {
    await changeCertificatePin(ctx.user.id, input.currentPin, input.newPin);
    return true;
  });

export const uploadOwnSignatureImage = authedProcedure
  .createServerAction()
  .input(signatureImageInput, { type: "formData" })
  .handler(async ({ input, ctx }) => {
    await setSignatureImage(actorOf(ctx), ctx.user.id, await fileBytes(input.file));
    return true;
  });

export const deleteOwnSignatureImage = authedProcedure.createServerAction().handler(async ({ ctx }) => {
  await removeSignatureImage(actorOf(ctx), ctx.user.id);
  return true;
});

export const revokeSigningCertificate = adminProcedure
  .createServerAction()
  .input(revokeCertificateInput)
  .handler(async ({ input, ctx }) => {
    await revokeCertificate(actorOf(ctx), input.certificateId, input.reason);
    return true;
  });

export const reissueOrganizationCertificate = adminProcedure.createServerAction().handler(async ({ ctx }) => {
  return issueOrganizationCertificate(actorOf(ctx));
});

export const uploadOrganizationSeal = adminProcedure
  .createServerAction()
  .input(signatureImageInput, { type: "formData" })
  .handler(async ({ input, ctx }) => {
    await setSignatureImage(actorOf(ctx), null, await fileBytes(input.file));
    return true;
  });

export const deleteOrganizationSeal = adminProcedure.createServerAction().handler(async ({ ctx }) => {
  await removeSignatureImage(actorOf(ctx), null);
  return true;
});
