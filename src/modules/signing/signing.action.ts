"use server";

import { authedProcedure } from "@/shared/libs/action.lib";

import { cancelEnvelope, createEnvelope, refuseEnvelopeStep, resubmitEnvelope, signEnvelopeStep } from "./signing.service";
import {
  createEnvelopeInput,
  envelopeIdInput,
  refuseStepInput,
  resubmitEnvelopeInput,
  signStepInput,
} from "./signing.validation";

const actorOf = (ctx: { user: { id: string; name: string; email: string } }) => ({
  id: ctx.user.id,
  name: ctx.user.name,
  email: ctx.user.email,
});

export const createSigningEnvelope = authedProcedure
  .createServerAction()
  .input(createEnvelopeInput, { type: "formData" })
  .handler(async ({ input, ctx }) => createEnvelope(actorOf(ctx), input));

export const signSigningStep = authedProcedure
  .createServerAction()
  .input(signStepInput)
  .handler(async ({ input, ctx }) => signEnvelopeStep(actorOf(ctx), input));

export const refuseSigningStep = authedProcedure
  .createServerAction()
  .input(refuseStepInput)
  .handler(async ({ input, ctx }) => {
    await refuseEnvelopeStep(actorOf(ctx), input.envelopeId, input.reason);
    return true;
  });

export const resubmitSigningEnvelope = authedProcedure
  .createServerAction()
  .input(resubmitEnvelopeInput, { type: "formData" })
  .handler(async ({ input, ctx }) => {
    await resubmitEnvelope(actorOf(ctx), input.envelopeId, input.file);
    return true;
  });

export const cancelSigningEnvelope = authedProcedure
  .createServerAction()
  .input(envelopeIdInput)
  .handler(async ({ input, ctx }) => {
    await cancelEnvelope(actorOf(ctx), input.envelopeId);
    return true;
  });
