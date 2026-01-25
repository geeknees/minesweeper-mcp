// ABOUTME: Entry point for the Minesweeper MCP stdio server.
// ABOUTME: Reads JSON-RPC over stdio and dispatches to tool handlers.

import { loadConfig } from "./config.js";
import { createRpcHandler } from "./server.js";

type JsonRpcMessage = {
  jsonrpc: "2.0";
  id?: number | string;
  method: string;
  params?: unknown;
};

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const handler = createRpcHandler(config);

  let buffer = Buffer.alloc(0);

  process.stdin.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    void processBuffer();
  });
  process.stdin.resume();

  async function processBuffer(): Promise<void> {
    while (true) {
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) {
        return;
      }

      const headerText = buffer.slice(0, headerEnd).toString("utf8");
      const match = /Content-Length:\s*(\d+)/i.exec(headerText);
      if (!match) {
        console.error(JSON.stringify({ level: "error", message: "Missing Content-Length header" }));
        buffer = buffer.slice(headerEnd + 4);
        continue;
      }

      const contentLength = Number(match[1]);
      const messageStart = headerEnd + 4;
      const messageEnd = messageStart + contentLength;
      if (buffer.length < messageEnd) {
        return;
      }

      const messageText = buffer.slice(messageStart, messageEnd).toString("utf8");
      buffer = buffer.slice(messageEnd);

      let message: JsonRpcMessage;
      try {
        message = JSON.parse(messageText) as JsonRpcMessage;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : "Invalid JSON";
        console.error(JSON.stringify({ level: "error", message: errorMessage }));
        continue;
      }

      const response = await handler(message);
      if (response) {
        sendResponse(response);
      }
    }
  }

  function sendResponse(response: unknown): void {
    const payload = JSON.stringify(response);
    const header = `Content-Length: ${Buffer.byteLength(payload, "utf8")}\r\n\r\n`;
    process.stdout.write(header + payload);
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : "Startup failed";
  console.error(JSON.stringify({ level: "error", message }));
  process.exit(1);
});
