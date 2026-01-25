// ABOUTME: Input validation helpers for MCP tool requests.
// ABOUTME: Ensures required fields and coordinate bounds are valid.

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export type Coordinates = { x: number; y: number };

export function requireString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new ValidationError(`${label} must be a non-empty string`);
  }

  return value;
}

export function requireCoordinates(input: unknown): Coordinates {
  if (!input || typeof input !== "object") {
    throw new ValidationError("x and y are required");
  }

  const { x, y } = input as { x?: unknown; y?: unknown };
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    throw new ValidationError("x and y must be integers");
  }

  if (x < 0 || x > 8 || y < 0 || y > 8) {
    throw new ValidationError("x and y must be between 0 and 8");
  }

  return { x: x as number, y: y as number };
}
