export type DocumentExtension = "md" | "json" | "txt" | "csv";

export interface DocumentTypeInfo {
  extension: DocumentExtension;
  label: string;
  mimeType: string;
}

export const DOCUMENT_TYPES: DocumentTypeInfo[] = [
  { extension: "md", label: "Markdown", mimeType: "text/markdown" },
  { extension: "json", label: "JSON", mimeType: "application/json" },
  { extension: "txt", label: "Text", mimeType: "text/plain" },
  { extension: "csv", label: "CSV", mimeType: "text/csv" },
];

const DOCUMENT_TYPE_MAP = new Map(
  DOCUMENT_TYPES.map((type) => [type.extension, type])
);

const SUPPORTED_EXTENSION_PATTERN = /\.(md|json|txt|csv)$/i;

export function getDocumentMimeType(extension: DocumentExtension): string {
  return DOCUMENT_TYPE_MAP.get(extension)?.mimeType ?? "text/plain";
}

export function normalizeDocumentFileName(
  name: string,
  extension: DocumentExtension
): string {
  const trimmed = name.trim().replace(/^\/+/, "");
  if (!trimmed) {
    throw new Error("Please enter a file name");
  }

  const base = SUPPORTED_EXTENSION_PATTERN.test(trimmed)
    ? trimmed.replace(SUPPORTED_EXTENSION_PATTERN, "")
    : trimmed;

  if (!base) {
    throw new Error("Please enter a file name");
  }

  return `${base}.${extension}`;
}

class JsonSyntaxError extends Error {
  index: number;

  constructor(message: string, index: number) {
    super(message);
    this.index = index;
  }
}

function skipJsonWhitespace(content: string, index: number): number {
  let pointer = index;
  while (pointer < content.length && /[\s]/.test(content[pointer])) {
    pointer += 1;
  }
  return pointer;
}

function isDigit(character: string | undefined): boolean {
  return character !== undefined && character >= "0" && character <= "9";
}

function parseJsonString(content: string, index: number): number {
  let pointer = index + 1;
  while (pointer < content.length) {
    const character = content[pointer];
    if (character === '"') return pointer + 1;
    if (character === "\\") {
      const escape = content[pointer + 1];
      if (escape === undefined) {
        throw new JsonSyntaxError("Unterminated string", pointer);
      }
      if ('"\\/bfnrt'.includes(escape)) {
        pointer += 2;
        continue;
      }
      if (escape === "u") {
        const hex = content.slice(pointer + 2, pointer + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          throw new JsonSyntaxError("Invalid Unicode escape", pointer);
        }
        pointer += 6;
        continue;
      }
      throw new JsonSyntaxError(`Invalid escape sequence '\\${escape}'`, pointer);
    }
    if (character.charCodeAt(0) < 0x20) {
      throw new JsonSyntaxError("Unescaped control character in string", pointer);
    }
    pointer += 1;
  }
  throw new JsonSyntaxError("Unterminated string", pointer);
}

function parseJsonNumber(content: string, index: number): number {
  let pointer = index;
  if (content[pointer] === "-") pointer += 1;

  if (content[pointer] === "0") {
    pointer += 1;
  } else if (isDigit(content[pointer])) {
    while (isDigit(content[pointer])) pointer += 1;
  } else {
    throw new JsonSyntaxError("Invalid number", index);
  }

  if (content[pointer] === ".") {
    pointer += 1;
    if (!isDigit(content[pointer])) {
      throw new JsonSyntaxError("Invalid number", pointer);
    }
    while (isDigit(content[pointer])) pointer += 1;
  }

  if (content[pointer] === "e" || content[pointer] === "E") {
    pointer += 1;
    if (content[pointer] === "+" || content[pointer] === "-") pointer += 1;
    if (!isDigit(content[pointer])) {
      throw new JsonSyntaxError("Invalid number", pointer);
    }
    while (isDigit(content[pointer])) pointer += 1;
  }

  return pointer;
}

function parseJsonLiteral(
  content: string,
  index: number,
  literal: string
): number {
  if (content.slice(index, index + literal.length) !== literal) {
    const character = content[index] ?? "";
    throw new JsonSyntaxError(`Unexpected token '${character}'`, index);
  }
  return index + literal.length;
}

function parseJsonObject(content: string, index: number): number {
  let pointer = skipJsonWhitespace(content, index + 1);
  if (content[pointer] === "}") return pointer + 1;

  while (true) {
    pointer = skipJsonWhitespace(content, pointer);
    if (pointer >= content.length) {
      throw new JsonSyntaxError("Unexpected end of JSON input", pointer);
    }
    if (content[pointer] !== '"') {
      throw new JsonSyntaxError("Expected property name or '}'", pointer);
    }
    pointer = parseJsonString(content, pointer);
    pointer = skipJsonWhitespace(content, pointer);
    if (pointer >= content.length) {
      throw new JsonSyntaxError("Unexpected end of JSON input", pointer);
    }
    if (content[pointer] !== ":") {
      throw new JsonSyntaxError("Expected ':' after property name", pointer);
    }
    pointer = parseJsonValue(content, pointer + 1);
    pointer = skipJsonWhitespace(content, pointer);
    if (pointer >= content.length) {
      throw new JsonSyntaxError("Unexpected end of JSON input", pointer);
    }
    if (content[pointer] === "}") return pointer + 1;
    if (content[pointer] !== ",") {
      throw new JsonSyntaxError(
        "Expected ',' or '}' after property value",
        pointer
      );
    }
    pointer += 1;
  }
}

function parseJsonArray(content: string, index: number): number {
  let pointer = skipJsonWhitespace(content, index + 1);
  if (content[pointer] === "]") return pointer + 1;

  while (true) {
    pointer = parseJsonValue(content, pointer);
    pointer = skipJsonWhitespace(content, pointer);
    if (pointer >= content.length) {
      throw new JsonSyntaxError("Unexpected end of JSON input", pointer);
    }
    if (content[pointer] === "]") return pointer + 1;
    if (content[pointer] !== ",") {
      throw new JsonSyntaxError(
        "Expected ',' or ']' after array element",
        pointer
      );
    }
    pointer = skipJsonWhitespace(content, pointer + 1);
  }
}

function parseJsonValue(content: string, index: number): number {
  const pointer = skipJsonWhitespace(content, index);
  if (pointer >= content.length) {
    throw new JsonSyntaxError("Unexpected end of JSON input", pointer);
  }

  const character = content[pointer];
  if (character === '"') return parseJsonString(content, pointer);
  if (character === "{") return parseJsonObject(content, pointer);
  if (character === "[") return parseJsonArray(content, pointer);
  if (character === "t") return parseJsonLiteral(content, pointer, "true");
  if (character === "f") return parseJsonLiteral(content, pointer, "false");
  if (character === "n") return parseJsonLiteral(content, pointer, "null");
  if (character === "-" || isDigit(character)) {
    return parseJsonNumber(content, pointer);
  }

  throw new JsonSyntaxError(`Unexpected token '${character}'`, pointer);
}

function locateJsonError(
  content: string
): { message: string; line: number; column: number } | null {
  try {
    let pointer = parseJsonValue(content, 0);
    pointer = skipJsonWhitespace(content, pointer);
    if (pointer < content.length) {
      throw new JsonSyntaxError(
        `Unexpected token '${content[pointer]}'`,
        pointer
      );
    }
    return null;
  } catch (error) {
    if (!(error instanceof JsonSyntaxError)) return null;
    const before = content.slice(0, error.index);
    const lines = before.split("\n");
    return {
      message: error.message,
      line: lines.length,
      column: lines[lines.length - 1].length + 1,
    };
  }
}

export type JsonValidationResult =
  | { valid: true }
  | { valid: false; error: string };

export function validateJson(content: string): JsonValidationResult {
  if (!content.trim()) {
    return { valid: false, error: "JSON content is empty" };
  }

  try {
    JSON.parse(content);
    return { valid: true };
  } catch (error) {
    const located = locateJsonError(content);
    if (located) {
      return {
        valid: false,
        error: `Invalid JSON: ${located.message} (line ${located.line}, column ${located.column})`,
      };
    }

    const message =
      error instanceof Error ? error.message : "Invalid JSON syntax";
    return { valid: false, error: `Invalid JSON: ${message}` };
  }
}

export function formatJson(content: string): string {
  const result = validateJson(content);
  if (!result.valid) {
    throw new Error(result.error);
  }

  return `${JSON.stringify(JSON.parse(content), null, 2)}\n`;
}

export function parseCsv(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];

    if (inQuotes) {
      if (character === '"') {
        if (content[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      inQuotes = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\r" || character === "\n") {
      if (character === "\r" && content[index + 1] === "\n") {
        index += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}
