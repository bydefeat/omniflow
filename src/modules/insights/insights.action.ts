"use server";

import { authedProcedure } from "@/shared/libs/action.lib";

import { getInboxCounts } from "./insights.inbox";

export const getMyInboxCounts = authedProcedure.createServerAction().handler(async ({ ctx }) => getInboxCounts(ctx.user));
