/**
 * Shared Groq LLM settings for every VAPI call path (web + outbound).
 * Change the model here rather than in each call site.
 *
 * VAPI Groq docs: https://docs.vapi.ai/providers/model/groq
 * Official GroqModel has temperature and maxTokens, but no reasoningEffort field.
 */
export const VAPI_LLM_PROVIDER = "groq" as const;

/** Current VAPI-supported Groq model; replaces retired llama-3.3-70b-versatile. */
export const VAPI_LLM_MODEL = "openai/gpt-oss-120b" as const;

/**
 * gpt-oss-120b is a reasoning model. VAPI's GroqModel docs say reasoning uses
 * output tokens and a small maxTokens cap can leave the spoken reply empty
 * (default 250, range 50-10000). Groq's own default max_completion_tokens for
 * reasoning models is 1024. Prompts still keep replies to 1-2 sentences.
 */
export const VAPI_LLM_MAX_TOKENS = 1024;

export function vapiGroqModel(options: {
  temperature: number;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
}) {
  return {
    provider: VAPI_LLM_PROVIDER,
    model: VAPI_LLM_MODEL,
    temperature: options.temperature,
    maxTokens: VAPI_LLM_MAX_TOKENS,
    messages: options.messages,
  };
}
