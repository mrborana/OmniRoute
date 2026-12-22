#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { callProvider, getProviders, selectProviders, type ChatMessage } from "./providers.js";

const server = new McpServer({
  name: "omniroute",
  version: "0.1.0"
});

server.registerTool(
  "route_chat",
  {
    title: "Route chat",
    description: "Route a chat request to a configured AI provider.",
    inputSchema: {
      prompt: z.string().min(1).describe("The user prompt to send"),
      system: z.string().optional().describe("Optional system instruction"),
      provider: z.string().optional().describe("Optional provider ID"),
      model: z.string().optional().describe("Optional model override"),
      strategy: z.enum(["priority", "round_robin", "fallback"]).optional().describe("Provider selection strategy"),
      temperature: z.number().min(0).max(2).optional(),
      max_tokens: z.number().int().positive().optional()
    }
  },
  async ({ prompt, system, provider, model, strategy = "priority", temperature, max_tokens }) => {
    const providers = getProviders();
    if (providers.length === 0) {
      return {
        content: [{ type: "text", text: "No providers configured. Set OPENAI_API_KEY, ANTHROPIC_API_KEY, OPENROUTER_API_KEY, or OMNIROUTE_PROVIDERS." }],
        isError: true
      };
    }

    const selected = selectProviders(providers, provider, strategy);
    if (selected.length === 0) {
      return {
        content: [{ type: "text", text: `Unknown provider: ${provider}` }],
        isError: true
      };
    }

    const messages: ChatMessage[] = [
      ...(system ? [{ role: "system" as const, content: system }] : []),
      { role: "user", content: prompt }
    ];

    const attempts: Array<{ provider: string; error: string }> = [];
    const candidates = strategy === "fallback" ? selected : (strategy === "round_robin" ? selected : selected);
    for (const candidate of candidates) {
      const effective = model ? { ...candidate, model } : candidate;
      try {
        const result = await callProvider(effective, messages, temperature, max_tokens);
        result.attempts = attempts;
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2)}]
        };
      } catch (error) {
        attempts.push({
          provider: candidate.id,
          error: error instanceof Error ? error.message : String(error)
        });
        if (strategy !== "fallback" && !provider) break;
      }
    }

    return {
      content: [{ type: "text", text: JSON.stringify({ error: "All routing attempts failed", attempts }, null, 2) }],
      isError: true
    };
  }
);

server.registerTool(
  "list_providers",
  {
    title: "List providers",
    description: "List configured provider IDs, names, types, models, and priorities.",
    inputSchema: {}
  },
  async () => ({
    content: [{
      type: "text",
      text: JSON.stringify(getProviders().map(({ id, name, type, baseUrl, model, priority }) => ({
        id,
        name,
        type,
        baseUrl,
        model,
        priority
      })), null, 2)
    }]
  })
);

server.registerTool(
  "list_models",
  {
    title: "List models",
    description: "List the currently configured default model for each provider.",
    inputSchema: {}
  },
  async () => ({
    content: [{
      type: "text",
      text: JSON.stringify(getProviders().map(({ id, name, model }) => ({ provider: id, name, model })), null, 2)
    }]
  })
);

const transport = new StdioServerTransport();
await server.connect(transport);
