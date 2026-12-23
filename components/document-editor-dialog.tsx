"use client";

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MarkdownPreview } from "@/components/markdown-preview";
import {
  DOCUMENT_TYPES,
  formatJson,
  getDocumentMimeType,
  normalizeDocumentFileName,
  parseCsv,
  validateJson,
  type DocumentExtension,
} from "@/lib/document-files";
import {
  Bold,
  Italic,
  Heading1,
  Heading2,
  Code,
  FileCode2,
  List,
  ListOrdered,
  ListTodo,
  Quote,
  Link as LinkIcon,
  Image as ImageIcon,
  Table as TableIcon,
  Minus,
  Columns2,
  PencilLine,
  Eye,
  Loader2,
  Save,
  ClipboardPaste,
  Copy,
  Braces,
} from "lucide-react";

type EditorViewMode = "split" | "write" | "preview";

interface DocumentEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentPrefix: string;
  mode: "create" | "edit";
  initialKey?: string;
  initialContent?: string;
  onSave: (key: string, content: string, mimeType: string) => Promise<void>;
  isSaving?: boolean;
}

const DEFAULT_MARKDOWN_TEMPLATE = `# Document Title

Write your markdown content here...

## Features
- [x] Supports **bold**, *italic*, and \`inline code\`
- [ ] Tables, checklists, and code blocks
`;

const DEFAULT_CONTENTS: Record<DocumentExtension, string> = {
  md: DEFAULT_MARKDOWN_TEMPLATE,
  json: `{\n  "key": "value"\n}\n`,
  csv: `name,value\nitem,1\n`,
  txt: "",
};

function CsvPreview({ content }: { content: string }) {
  const rows = parseCsv(content);

  if (rows.length === 0) {
    return (
      <div className="flex h-full min-h-[260px] items-start rounded-md border bg-background p-4 text-sm italic text-muted-foreground">
        Nothing to preview yet. Start typing CSV on the left...
      </div>
    );
  }

  const columnCount = Math.max(...rows.map((row) => row.length));
  const [header, ...body] = rows;

  return (
    <div className="h-full min-h-[260px] overflow-auto rounded-md border bg-background p-2">
      <table className="w-full border-collapse text-left text-xs">
        <thead className="border-b bg-muted/60 font-semibold">
          <tr>
            {Array.from({ length: columnCount }).map((_, columnIndex) => (
              <th
                key={columnIndex}
                className="border-r px-2 py-1.5 last:border-r-0"
              >
                {header[columnIndex] ?? ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {Array.from({ length: columnCount }).map((_, columnIndex) => (
                <td
                  key={columnIndex}
                  className="whitespace-pre-wrap border-r border-t px-2 py-1.5 last:border-r-0"
                >
                  {row[columnIndex] ?? ""}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DocumentEditorDialog({
  open,
  onOpenChange,
  currentPrefix,
  mode,
  initialKey = "",
  initialContent = "",
  onSave,
  isSaving = false,
}: DocumentEditorDialogProps) {
  const [fileName, setFileName] = useState("");
  const [documentType, setDocumentType] = useState<DocumentExtension>("md");
  const [content, setContent] = useState("");
  const [viewMode, setViewMode] = useState<EditorViewMode>("split");
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [jsonStatus, setJsonStatus] = useState<{
    valid: boolean;
    message: string;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;

    if (mode === "edit") {
      setFileName(initialKey);
      setDocumentType("md");
      setContent(initialContent);
    } else {
      setFileName("");
      setDocumentType("md");
      setContent(DEFAULT_CONTENTS.md);
    }

    setError("");
    setStatusMessage("");
    setJsonStatus(null);
    setViewMode("split");
  }, [open, mode, initialKey, initialContent]);

  const applyFormat = (
    prefix: string,
    suffix = "",
    placeholder = "text",
    block = false
  ) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setContent((prev) => `${prev}${block ? "\n" : ""}${prefix}${placeholder}${suffix}`);
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.slice(start, end);
    const replacementText = selected || placeholder;
    const needsLeadingNewline =
      block && start > 0 && content[start - 1] !== "\n" ? "\n" : "";
    const insertion = `${needsLeadingNewline}${prefix}${replacementText}${suffix}`;

    const nextContent =
      content.slice(0, start) + insertion + content.slice(end);
    setContent(nextContent);
    setStatusMessage("");

    const cursorStart = start + needsLeadingNewline.length + prefix.length;
    const cursorEnd = cursorStart + replacementText.length;

    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const handleTypeChange = (nextType: DocumentExtension) => {
    if (mode === "edit" || nextType === documentType) return;

    if (!content || content === DEFAULT_CONTENTS[documentType]) {
      setContent(DEFAULT_CONTENTS[nextType]);
    }

    setDocumentType(nextType);
    setError("");
    setStatusMessage("");
    setJsonStatus(null);
    if (nextType === "md") {
      setViewMode("split");
    }
  };

  const insertText = (text: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setContent((prev) => `${prev}${text}`);
      return;
    }

    const start = textarea.selectionStart ?? content.length;
    const end = textarea.selectionEnd ?? start;
    const nextContent = content.slice(0, start) + text + content.slice(end);
    setContent(nextContent);

    requestAnimationFrame(() => {
      textarea.focus();
      const cursor = start + text.length;
      textarea.setSelectionRange(cursor, cursor);
    });
  };

  const handleCopy = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(content);
      setError("");
      setStatusMessage("Copied content to clipboard");
    } catch {
      setError("Unable to copy. Select the content and copy it manually.");
    }
  };

  const handlePaste = async () => {
    try {
      if (!navigator.clipboard?.readText) {
        throw new Error("Clipboard API unavailable");
      }
      const clipboardText = await navigator.clipboard.readText();
      if (!clipboardText) {
        setStatusMessage("Clipboard is empty");
        return;
      }
      insertText(clipboardText);
      setError("");
      setJsonStatus(null);
      setStatusMessage("Pasted from clipboard");
    } catch {
      setError("Unable to read clipboard. Use Ctrl/Cmd+V to paste manually.");
    }
  };

  const handleValidateJson = () => {
    const result = validateJson(content);
    setJsonStatus(
      result.valid
        ? { valid: true, message: "Valid JSON" }
        : { valid: false, message: result.error }
    );
  };

  const handleFormatJson = () => {
    const result = validateJson(content);
    if (!result.valid) {
      setJsonStatus({ valid: false, message: result.error });
      return;
    }

    setContent(formatJson(content));
    setStatusMessage("");
    setJsonStatus({ valid: true, message: "Formatted JSON" });
  };

  const handleSave = async () => {
    let targetKey = "";

    if (mode === "edit") {
      targetKey = initialKey;
    } else {
      try {
        const normalizedName = normalizeDocumentFileName(
          fileName,
          documentType
        );
        targetKey = `${currentPrefix}${normalizedName}`;
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Please enter a file name"
        );
        return;
      }
    }

    try {
      setError("");
      await onSave(targetKey, content, getDocumentMimeType(documentType));
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save document"
      );
    }
  };

  const trimmedText = content.trim();
  const wordCount = trimmedText ? trimmedText.split(/\s+/).length : 0;
  const charCount = content.length;
  const isMarkdown = documentType === "md";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[88vh] max-h-[88vh] flex-col gap-3 sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>
            {mode === "edit" ? "Edit Markdown File" : "Create Document File"}
          </DialogTitle>
          <DialogDescription>
            {mode === "edit"
              ? "Edit your Markdown content and preview changes live before saving to S3."
              : "Author a new .md, .json, .txt, or .csv file and save it directly to the current folder."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex min-w-[240px] flex-1 flex-col gap-1.5">
            <Label htmlFor="document-file-name" className="text-xs">
              File Name
            </Label>
            {mode === "edit" ? (
              <Input
                id="document-file-name"
                value={initialKey}
                readOnly
                disabled
                className="h-9 font-mono text-xs"
              />
            ) : (
              <div className="flex items-center">
                {currentPrefix && (
                  <span className="inline-flex h-9 items-center rounded-l-md border border-r-0 bg-muted px-2.5 font-mono text-xs text-muted-foreground">
                    {currentPrefix}
                  </span>
                )}
                <Input
                  id="document-file-name"
                  value={fileName}
                  onChange={(e) => {
                    setFileName(e.target.value);
                    setError("");
                  }}
                  placeholder={`document.${documentType}`}
                  disabled={isSaving}
                  className={`h-9 font-mono text-xs ${
                    currentPrefix ? "rounded-l-none" : ""
                  }`}
                />
              </div>
            )}
          </div>

          {mode === "create" && (
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">File Type</Label>
              <div className="flex items-center gap-1 rounded-md border p-1">
                {DOCUMENT_TYPES.map((type) => (
                  <Button
                    key={type.extension}
                    type="button"
                    variant={
                      documentType === type.extension ? "default" : "ghost"
                    }
                    size="sm"
                    className="h-8 rounded-md px-3 text-xs"
                    onClick={() => handleTypeChange(type.extension)}
                    disabled={isSaving}
                  >
                    {type.extension.toUpperCase()}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-md border bg-muted/40 p-1">
            {isMarkdown && viewMode !== "preview" && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Heading 1"
                  onClick={() => applyFormat("# ", "", "Heading 1", true)}
                >
                  <Heading1 className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Heading 2"
                  onClick={() => applyFormat("## ", "", "Heading 2", true)}
                >
                  <Heading2 className="h-3.5 w-3.5" />
                </Button>
                <div className="mx-1 h-4 w-px bg-border" />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Bold"
                  onClick={() => applyFormat("**", "**", "bold text")}
                >
                  <Bold className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Italic"
                  onClick={() => applyFormat("*", "*", "italic text")}
                >
                  <Italic className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Inline Code"
                  onClick={() => applyFormat("`", "`", "code")}
                >
                  <Code className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Code Block"
                  onClick={() =>
                    applyFormat("```\n", "\n```", "code block", true)
                  }
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                </Button>
                <div className="mx-1 h-4 w-px bg-border" />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Bullet List"
                  onClick={() => applyFormat("- ", "", "List item", true)}
                >
                  <List className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Numbered List"
                  onClick={() => applyFormat("1. ", "", "List item", true)}
                >
                  <ListOrdered className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Checklist"
                  onClick={() => applyFormat("- [ ] ", "", "Task item", true)}
                >
                  <ListTodo className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Blockquote"
                  onClick={() => applyFormat("> ", "", "Quote", true)}
                >
                  <Quote className="h-3.5 w-3.5" />
                </Button>
                <div className="mx-1 h-4 w-px bg-border" />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Link"
                  onClick={() =>
                    applyFormat("[", "](https://example.com)", "link text")
                  }
                >
                  <LinkIcon className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Image"
                  onClick={() =>
                    applyFormat(
                      "![",
                      "](https://example.com/image.png)",
                      "alt text"
                    )
                  }
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Table"
                  onClick={() =>
                    applyFormat(
                      "| Column 1 | Column 2 |\n| --- | --- |\n| ",
                      " | Value 2 |",
                      "Value 1",
                      true
                    )
                  }
                >
                  <TableIcon className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Horizontal Divider"
                  onClick={() => applyFormat("---\n", "", "", true)}
                >
                  <Minus className="h-3.5 w-3.5" />
                </Button>
              </>
            )}

            {documentType === "json" && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-xs"
                  onClick={handleFormatJson}
                  disabled={isSaving}
                >
                  <Braces className="mr-1.5 h-3.5 w-3.5" />
                  Format
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2 text-xs"
                  onClick={handleValidateJson}
                  disabled={isSaving}
                >
                  Validate
                </Button>
              </>
            )}

            {documentType === "csv" && (
              <span className="px-2 text-xs text-muted-foreground">
                CSV preview updates live
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isMarkdown && (
              <div className="flex items-center rounded-md border p-1">
                <Button
                  type="button"
                  variant={viewMode === "split" ? "default" : "ghost"}
                  size="sm"
                  className="h-8 rounded-md px-3 text-xs"
                  onClick={() => setViewMode("split")}
                >
                  <Columns2 className="mr-1.5 h-3.5 w-3.5" />
                  Split
                </Button>
                <Button
                  type="button"
                  variant={viewMode === "write" ? "default" : "ghost"}
                  size="sm"
                  className="h-8 rounded-md px-3 text-xs"
                  onClick={() => setViewMode("write")}
                >
                  <PencilLine className="mr-1.5 h-3.5 w-3.5" />
                  Write
                </Button>
                <Button
                  type="button"
                  variant={viewMode === "preview" ? "default" : "ghost"}
                  size="sm"
                  className="h-8 rounded-md px-3 text-xs"
                  onClick={() => setViewMode("preview")}
                >
                  <Eye className="mr-1.5 h-3.5 w-3.5" />
                  Preview
                </Button>
              </div>
            )}

            <div className="flex items-center gap-1 rounded-md border p-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-xs"
                onClick={handlePaste}
                disabled={isSaving}
              >
                <ClipboardPaste className="mr-1.5 h-3.5 w-3.5" />
                Paste
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-xs"
                onClick={handleCopy}
                disabled={isSaving}
              >
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy
              </Button>
            </div>
          </div>
        </div>

        {jsonStatus && (
          <p
            className={`text-xs ${
              jsonStatus.valid ? "text-primary" : "text-destructive"
            }`}
          >
            {jsonStatus.message}
          </p>
        )}

        {isMarkdown ? (
          <div
            className={`grid min-h-0 flex-1 gap-3 ${
              viewMode === "split"
                ? "grid-cols-1 md:grid-cols-2"
                : "grid-cols-1"
            }`}
          >
            {viewMode !== "preview" && (
              <Textarea
                ref={textareaRef}
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  setStatusMessage("");
                }}
                placeholder="Write your Markdown here..."
                disabled={isSaving}
                className="h-full min-h-[260px] resize-none font-mono text-sm leading-relaxed"
              />
            )}

            {viewMode !== "write" && (
              <div className="h-full min-h-[260px] overflow-y-auto rounded-md border bg-background p-4">
                <MarkdownPreview content={content} />
              </div>
            )}
          </div>
        ) : documentType === "csv" ? (
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-2">
            <Textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                setStatusMessage("");
              }}
              placeholder={"name,value\nitem,1"}
              disabled={isSaving}
              className="h-full min-h-[260px] resize-none font-mono text-sm leading-relaxed"
            />
            <CsvPreview content={content} />
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1">
            <Textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                setStatusMessage("");
                setJsonStatus(null);
              }}
              placeholder={
                documentType === "json"
                  ? '{\n  "key": "value"\n}'
                  : "Write your plain text here..."
              }
              disabled={isSaving}
              className="h-full min-h-[260px] resize-none font-mono text-sm leading-relaxed"
            />
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter className="flex flex-wrap items-center justify-between gap-2 sm:justify-between">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-muted-foreground">
              {wordCount} {wordCount === 1 ? "word" : "words"} · {charCount}{" "}
              {charCount === 1 ? "character" : "characters"}
            </span>
            {statusMessage && (
              <span className="text-xs text-muted-foreground">
                {statusMessage}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button type="button" onClick={handleSave} disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" />
                  Save to S3
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
