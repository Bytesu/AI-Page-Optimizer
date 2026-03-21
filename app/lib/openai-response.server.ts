import { logError, logWarn } from "./app-log.server";

export type OpenAIChatResponse = {
  choices?: Array<{ message?: { content?: string | null } }>;
  error?: { message?: string };
};

export type OpenAiResponseContext = {
  operation?: string;
  shop?: string;
  model?: string;
};

export async function readOpenAiChatResponse(
  res: Response,
  ctx?: OpenAiResponseContext,
): Promise<OpenAIChatResponse> {
  let body: OpenAIChatResponse;
  try {
    body = (await res.json()) as OpenAIChatResponse;
  } catch {
    const msg = res.ok
      ? "OpenAI returned a response that is not valid JSON."
      : `OpenAI error (HTTP ${res.status}) with a non-JSON body.`;
    logError("openai.http", msg, {
      httpStatus: res.status,
      ...ctx,
    });
    throw new Error(msg);
  }
  if (!res.ok) {
    const apiMsg = body.error?.message || `OpenAI request failed (HTTP ${res.status}).`;
    logWarn("openai.api", apiMsg, {
      httpStatus: res.status,
      ...ctx,
    });
    throw new Error(apiMsg);
  }
  return body;
}
