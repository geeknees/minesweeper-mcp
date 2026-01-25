// ABOUTME: JSON-RPC handler for MCP tool requests over stdio.
// ABOUTME: Implements initialize, tools/list, and tools/call methods.

import { Config, ConfigError } from "./config.js";
import { RailsClient, RailsHttpError } from "./rails/client.js";
import { createTools } from "./tools/handlers.js";
import { ValidationError } from "./tools/validation.js";

export type JsonRpcRequest = {
  jsonrpc: "2.0";
  id?: number | string;
  method: string;
  params?: unknown;
};

export type JsonRpcResponse = {
  jsonrpc: "2.0";
  id: number | string | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
  };
};

export type JsonRpcNotification = {
  jsonrpc: "2.0";
  method: string;
  params?: unknown;
};

type JsonRpcMessage = JsonRpcRequest | JsonRpcNotification;

export type RpcHandler = (message: JsonRpcMessage) => Promise<JsonRpcResponse | null>;

const PROTOCOL_VERSION = "2024-11-05";

export function createRpcHandler(config: Config): RpcHandler {
  const rails = new RailsClient(config);
  const { definitions, handlers } = createTools(rails);

  return async (message) => {
    if (!message || typeof message !== "object") {
      return null;
    }

    if (message.method === "initialize") {
      if (!hasId(message)) {
        return null;
      }

      return {
        jsonrpc: "2.0",
        id: message.id,
        result: {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: "minesweeper-mcp", version: "1.0.0" },
        },
      };
    }

    if (message.method === "initialized") {
      return null;
    }

    if (message.method === "tools/list") {
      if (!hasId(message)) {
        return null;
      }

      return {
        jsonrpc: "2.0",
        id: message.id,
        result: { tools: definitions },
      };
    }

    if (message.method === "tools/call") {
      if (!hasId(message)) {
        return null;
      }

      const params = message.params as { name?: string; arguments?: unknown } | undefined;
      const toolName = params?.name;
      if (!toolName) {
        return {
          jsonrpc: "2.0",
          id: message.id,
          error: { code: -32602, message: "Missing tool name" },
        };
      }

      const handler = handlers.get(toolName);
      if (!handler) {
        return {
          jsonrpc: "2.0",
          id: message.id,
          result: {
            isError: true,
            content: [{ type: "text", text: `Unknown tool: ${toolName}` }],
          },
        };
      }

      try {
        const result = await handler(params?.arguments);
        return {
          jsonrpc: "2.0",
          id: message.id,
          result: {
            content: [{ type: "text", text: JSON.stringify(result) }],
          },
        };
      } catch (error) {
        const messageText = formatToolError(error);
        logError(error);
        return {
          jsonrpc: "2.0",
          id: message.id,
          result: {
            isError: true,
            content: [{ type: "text", text: messageText }],
          },
        };
      }
    }

    if (hasId(message)) {
      return {
        jsonrpc: "2.0",
        id: message.id,
        error: { code: -32601, message: "Method not found" },
      };
    }

    return null;
  };
}

function hasId(message: JsonRpcMessage): message is JsonRpcRequest & { id: number | string } {
  return "id" in message && message.id !== undefined && message.id !== null;
}

function formatToolError(error: unknown): string {
  if (error instanceof ValidationError) {
    return error.message;
  }

  if (error instanceof ConfigError) {
    return error.message;
  }

  if (error instanceof RailsHttpError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message || "Unexpected error";
  }

  return "Unexpected error";
}

function logError(error: unknown): void {
  if (error instanceof RailsHttpError) {
    console.error(JSON.stringify({ level: "error", status: error.status, message: error.message }));
    return;
  }

  if (error instanceof Error) {
    console.error(JSON.stringify({ level: "error", message: error.message }));
    return;
  }

  console.error(JSON.stringify({ level: "error", message: "Unknown error" }));
}
