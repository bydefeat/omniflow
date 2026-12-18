import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";

import { env } from "@/shared/libs/env.lib";

export async function clientIp() {
  let requestHeaders: Headers;
  try {
    requestHeaders = await headers();
  } catch (error) {
    unstable_rethrow(error);
    return null;
  }
  for (const name of env.DEFEAT_CLIENT_IP_HEADERS ?? ["x-real-ip"]) {
    const value = requestHeaders.get(name)?.split(",")[0]?.trim();
    if (value) return value.slice(0, 64);
  }
  return null;
}
