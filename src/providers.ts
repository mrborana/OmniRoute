export type ProviderType = "openai" | "anthropic" | "openrouter" | "custom";

export interface ProviderConfig {
  id: string;
  name: string;
  type: ProviderType;
  apiKey: string;
  baseUrl: string;
  model: string;
  priority: number;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface RouteResult {
  provider: string;
  model: string;
  content: string;
  finishReason?: string;
  latencyMs: number;
  attempts: Array<{ provider: string; error: string }>;
}

function readJsonProviders(): ProviderConfig[] {
  const raw = process.env.OMNIROUTE_PROVIDERS;
  if (!raw) return [];

  const parsed = JSON.parse(raw) as Partial<ProviderConfig>[];
  return parsed.map((provider, index) => ({
    id: provider.id ?? `custom-${index + 1}`,
    name: provider.name ?? provider.id ?? `Custom ${index + 1}`,
    type: provider.type ?? "custom",
    apiKey: provider.apiKey ?? process.env[provider.id?.toUpperCase() + "_API_KEY"] ?? "",
    baseUrl: provider.baseUrl ?? "https://api.openai.com/v1",
    model: provider.model ?? "",
    priority: provider.priority ?? index + 1
  }));
}

export function getProviders(): ProviderConfig[] {
  const configured = readJsonProviders();
  if (configured.length > 0) return configured.filter((provider) => provider.apiKey);

  const providers: ProviderConfig[] = [];
  if (process.env.OPENAI_API_KEY) {
    providers.push({
      id: "openai",
      name: "OpenAI",
      type: "openai",
      apiKey: process.env.OPENAI_API_KEY,
      baseUrl: process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
      model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
      priority: Number(process.env.OPENAI_PRIORITY ?? 1)
    });
  }
  if (process.env.ANTHROPIC_API_KEY) {
    providers.push({
      id: "anthropic",
      name: "Anthropic",
      type: "anthropic",
      apiKey: process.env.ANTHROPIC_API_KEY,
      baseUrl: process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com",
      model: process.env.ANTHROPIC_MODEL ?? "claude-3-5-sonnet-latest",
      priority: Number(process.env.ANTHROPIC_PRIORITY ?? 2)
    });
  }
  if (process.env.OPENROUTER_API_KEY) {
    providers.push({
      id: "openrouter",
      name: "OpenRouter",
      type: "openrouter",
      apiKey: process.env.OPENROUTER_API_KEY,
      baseUrl: process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
      model: process.env.OPENROUTER_MODEL ?? "openai/gpt-4o-mini",
      priority: Number(process.env.OPENROUTER_PRIORITY ?? 3)
    });
  }
  return providers;
}

let roundRobinIndex = 0;

export function selectProviders(
  providers: ProviderConfig[],
  providerId?: string,
  strategy: "priority" | "round_robin" | "fallback" = "priority"
): ProviderConfig[] {
  if (providerId) {
    const selected = providers.find((provider) => provider.id === providerId);
    return selected ? [selected] : [];
  }

  const ordered = [...providers].sort((a, b) => a.priority - b.priority);
  if (strategy === "round_robin" && ordered.length > 0) {
    const selected = ordered[roundRobinIndex % ordered.length];
    roundRobinIndex = (roundRobinIndex + 1) % ordered.length;
    return [selected];
  }
  return ordered;
}

async function postJson(url: string, headers: Record<string, string>, body: unknown): Promise<{ ok: boolean; status: number; json: unknown }> {
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body)
  });
  const json = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, json };
}

export async function callProvider(provider: ProviderConfig, messages: ChatMessage[], temperature?: number, maxTokens?: number): Promise<RouteResult> {
  const start = Date.now();

  if (provider.type === "anthropic") {
    const system = messages.filter((message) => message.role === "system").map((message) => message.content).join("\n\n");
    const body = {
      model: provider.model,
      messages: messages.filter((message) => message.role !== "system"),
      max_tokens: maxTokens ?? 1024,
      ...(temperature !== undefined ? { temperature } : {}),
      ...(system ? { system } : {})
    };
    const response = await postJson(`${provider.baseUrl.replace(/\/$/, "")}/v1/messages`, {
      "content-type": "application/json",
      "x-api-key": provider.apiKey,
      "anthropic-version": "2023-06-01"
    }, body);

    if (!response.ok) {
      throw new Error(`Anthropic ${response.status}: ${JSON.stringify(response.json)}`);
    }
    const payload = response.json as {
      content?: Array<{ type: string; text?: string }>;
      stop_reason?: string;
    };
    return {
      provider: provider.id,
      model: provider.model,
      content: payload.content?.filter((block) => block.type === "text").map((block) => block.text ?? "").join("") ?? "",
      finishReason: payload.stop_reason,
      latencyMs: Date.now() - start,
      attempts: []
    };
  }

  const response = await postJson(`${provider.baseUrl.replace(/\/$/, "")}/chat/completions`, {
    "content-type": "application/json",
    authorization: `Bearer ${provider.apiKey}`
  }, {
    model: provider.model,
    messages,
    ...(temperature !== undefined ? { temperature } : {}),
    ...(maxTokens !== undefined ? { max_tokens: maxTokens } : {})
  });

  if (!response.ok) {
    throw new Error(`${provider.name} ${response.status}: ${JSON.stringify(response.json)}`);
  }
  const payload = response.json as {
    choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
  };
  return {
    provider: provider.id,
    model: provider.model,
    content: payload.choices?.[0]?.message?.content ?? "",
    finishReason: payload.choices?.[0]?.finish_reason,
    latencyMs: Date.now() - start,
    attempts: []
  };
}
