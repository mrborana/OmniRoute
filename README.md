# OmniRoute

OmniRoute is an MCP server that routes chat requests across OpenAI-compatible, OpenRouter, Anthropic, and custom AI provider APIs.

## Features

- Routes a chat request to one provider or tries providers in fallback order
- Supports priority and round-robin selection strategies
- Supports OpenAI-compatible chat completions and Anthropic Messages APIs
- Runs over stdio, making it usable with Claude Desktop and other MCP clients

## Quick start

```bash
npm install
npm run build
npm start
```

Configure provider credentials using environment variables:

```bash
export OPENAI_API_KEY=...
export OPENAI_MODEL=gpt-4o-mini

export ANTHROPIC_API_KEY=...
export ANTHROPIC_MODEL=claude-3-5-sonnet-latest

export OPENROUTER_API_KEY=...
export OPENROUTER_MODEL=openai/gpt-4o-mini
```

## Claude MCP configuration

Add this server to your Claude Desktop MCP configuration:

```json
{
  "mcpServers": {
    "omniroute": {
      "command": "node",
      "args": ["/absolute/path/to/OmniRoute/dist/index.js"],
      "env": {
        "OPENAI_API_KEY": "..."
      }
    }
  }
}
```

## Tools

- `route_chat`: Send a chat request using a selected provider or fallback strategy
- `list_providers`: List configured providers without exposing credentials
- `list_models`: List known or configured models for all available providers