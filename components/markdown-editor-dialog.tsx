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
} from "lucide-react";

type EditorViewMode = "split" | "write" | "preview";

interface MarkdownEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentPrefix: string;
  mode: "create" | "edit";
  initialKey?: string;
  initialContent?: string;
  onSave: (key: string, content: string) => Promise<void>;
  isSaving?: boolean;
}

const DEFAULT_TEMPLATE = `# Document Title

Write your markdown content here...

## Features
- [x] Supports **bold**, *italic*, and \`inline code\`
- [ ] Tables, checklists, and code blocks
`;

/**
 * MarkdownEditorDialog Component
 * Modal Markdown creator/editor with formatting toolbar and live GFM preview.
 */
export function MarkdownEditorDialog({
  open,
  onOpenChange,
  currentPrefix,
  mode,
  initialKey = "",
  initialContent = "",
  onSave,
  isSaving = false,
}: MarkdownEditorDialogProps) {
  const [fileName, setFileName] = useState("");
  const [content, setContent] = useState("");
  const [viewMode, setViewMode] = useState<EditorViewMode>("split");
  const [error, setError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    if (mode === "edit") {
      setFileName(initialKey);
      setContent(initialContent);
    } else {
      setFileName("");
      setContent(DEFAULT_TEMPLATE);
    }
    setError("");
    setViewMode("split");
  }, [open, mode, initialKey, initialContent]);

  /**
   * Inserts or wraps markdown syntax around the current textarea selection.
   */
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

    const cursorStart = start + needsLeadingNewline.length + prefix.length;
    const cursorEnd = cursorStart + replacementText.length;

    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const handleSave = async () => {
    let targetKey = "";

    if (mode === "edit") {
      targetKey = initialKey;
    } else {
      const trimmed = fileName.trim().replace(/^\/+/, "");
      if (!trimmed) {
        setError("Please enter a file name");
        return;
      }
      const withExtension = trimmed.toLowerCase().endsWith(".md")
        ? trimmed
        : `${trimmed}.md`;
      targetKey = `${currentPrefix}${withExtension}`;
    }

    try {
      setError("");
      await onSave(targetKey, content);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save markdown");
    }
  };

  const trimmedText = content.trim();
  const wordCount = trimmedText ? trimmedText.split(/\s+/).length : 0;
  const charCount = content.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[88vh] max-h-[88vh] flex-col gap-3 sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>
            {mode === "edit" ? "Edit Markdown File" : "Create Markdown File"}
          </DialogTitle>
          <DialogDescription>
            {mode === "edit"
              ? "Edit your Markdown content and preview changes live before saving to S3."
              : "Author a new .md file with live preview and save it directly to the current folder."}
          </DialogDescription>
        </DialogHeader>

        {/* File name + View switcher row */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex min-w-[240px] flex-1 flex-col gap-1.5">
            <Label htmlFor="md-file-name" className="text-xs">
              File Name
            </Label>
            {mode === "edit" ? (
              <Input
                id="md-file-name"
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
                  id="md-file-name"
                  value={fileName}
                  onChange={(e) => {
                    setFileName(e.target.value);
                    setError("");
                  }}
                  placeholder="readme.md"
                  disabled={isSaving}
                  className={`h-9 font-mono text-xs ${
                    currentPrefix ? "rounded-l-none" : ""
                  }`}
                />
              </div>
            )}
          </div>

          <div className="flex items-center rounded-md border">
            <Button
              type="button"
              variant={viewMode === "split" ? "default" : "ghost"}
              size="sm"
              className="h-9 rounded-r-none px-3 text-xs"
              onClick={() => setViewMode("split")}
            >
              <Columns2 className="mr-1.5 h-3.5 w-3.5" />
              Split
            </Button>
            <Button
              type="button"
              variant={viewMode === "write" ? "default" : "ghost"}
              size="sm"
              className="h-9 rounded-none border-x px-3 text-xs"
              onClick={() => setViewMode("write")}
            >
              <PencilLine className="mr-1.5 h-3.5 w-3.5" />
              Write
            </Button>
            <Button
              type="button"
              variant={viewMode === "preview" ? "default" : "ghost"}
              size="sm"
              className="h-9 rounded-l-none px-3 text-xs"
              onClick={() => setViewMode("preview")}
            >
              <Eye className="mr-1.5 h-3.5 w-3.5" />
              Preview
            </Button>
          </div>
        </div>

        {/* Formatting toolbar */}
        {viewMode !== "preview" && (
          <div className="flex flex-wrap items-center gap-1 rounded-md border bg-muted/40 p-1">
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
              onClick={() => applyFormat("```\n", "\n```", "code block", true)}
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
              onClick={() => applyFormat("[", "](https://example.com)", "link text")}
            >
              <LinkIcon className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              title="Image"
              onClick={() => applyFormat("![", "](https://example.com/image.png)", "alt text")}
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
          </div>
        )}

        {/* Editor & Preview Panes */}
        <div
          className={`grid min-h-0 flex-1 gap-3 ${
            viewMode === "split" ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"
          }`}
        >
          {viewMode !== "preview" && (
            <Textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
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

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter className="flex flex-wrap items-center justify-between gap-2 sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {wordCount} {wordCount === 1 ? "word" : "words"} · {charCount}{" "}
            {charCount === 1 ? "character" : "characters"}
          </span>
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
