"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { S3Object } from "@/lib/types";
import { MarkdownPreview } from "@/components/markdown-preview";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Folder,
  FolderOutput,
  File,
  FileText,
  Music2,
  Video,
  Trash2,
  Pencil,
  Check,
  X,
  Search,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  LayoutGrid,
  LayoutList,
  Globe,
} from "lucide-react";

type SortField = "name" | "size" | "lastModified" | "type";
type SortDir = "asc" | "desc";
type ViewMode = "list" | "grid";
type SortOption = "name-asc" | "name-desc" | "size" | "type" | "last-modified";
type PreviewKind = "image" | "pdf" | "video" | "audio" | "text" | "document";
type FileTypeFilter = "all" | "image" | "video" | "audio" | "docs" | "folder";

/**
 * Props for the AssetTable component
 */
interface AssetTableProps {
  /** Array of S3 objects to display */
  objects: (S3Object & { isFolder?: boolean })[];
  /** Current path prefix for breadcrumb navigation */
  currentPrefix: string;
  /** Callback when user navigates into a folder */
  onNavigate: (prefix: string) => void;
  /** Callback when user requests to delete an object */
  onDelete: (key: string) => void;
  /** Callback when user requests to download an object */
  onDownload: (key: string) => void;
  /** Callback when user requests to preview an object */
  onPreview: (key: string) => Promise<string>;
  /** Callback when user renames an object */
  onRename?: (oldKey: string, newKey: string) => Promise<void>;
  /** Callback when user requests to move an object */
  onMove?: (key: string) => void;
  /** Callback when user requests to edit a Markdown object */
  onEditMarkdown?: (key: string) => void;
  /** Callback when user changes sort field/direction */
  onSortChange?: (sort: { field: SortField; dir: SortDir }) => void;
  /** Whether recursive global search across subfolders is active */
  isGlobalSearch?: boolean;
  /** Callback when global search mode is toggled */
  onGlobalSearchChange?: (enabled: boolean) => void;
  /** Callback to execute recursive global search */
  onGlobalSearch?: (query: string) => void;
  /** Whether global search results hit the scan limit */
  isGlobalSearchTruncated?: boolean;
  /** Whether data is currently loading */
  isLoading?: boolean;
  /** Pagination state */
  pagination: {
    hasMore: boolean;
    continuationToken?: string;
    onLoadMore: () => void;
    onPrevious: () => void;
    onPerPage: (page: number) => void;
    canGoPrevious: boolean;
    currentPage: number;
    perPage: number;
  };
}

/**
 * Formats file size from bytes to human-readable format
 * @param bytes - Size in bytes
 * @returns Formatted string (e.g., "1.5 MB")
 */
function formatFileSize(bytes: number): string {
  if (bytes === 0) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

/**
 * Formats date to a readable string
 * @param date - Date object or string
 * @returns Formatted date string
 */
function formatDate(date: Date | string | null): string {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Extracts the file name from a full S3 key
 * @param key - Full S3 object key
 * @param prefix - Current prefix to remove
 * @returns Just the file/folder name
 */
function getDisplayName(key: string, prefix: string): string {
  const name = key.replace(prefix, "");
  // Remove trailing slash for folders
  return name.endsWith("/") ? name.slice(0, -1) : name;
}

function isImageExtension(key: string): boolean {
  const ext = key.split(".").pop()?.toLowerCase();
  return ["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp"].includes(ext || "");
}

function isVideoExtension(key: string): boolean {
  const ext = key.split(".").pop()?.toLowerCase();
  return ["mp4", "webm", "ogg", "m4v", "mov"].includes(ext || "");
}

function isAudioExtension(key: string): boolean {
  const ext = key.split(".").pop()?.toLowerCase();
  return ["mp3", "wav", "ogg", "aac", "flac", "m4a"].includes(ext || "");
}

function isPdfExtension(key: string): boolean {
  const ext = key.split(".").pop()?.toLowerCase();
  return ext === "pdf";
}

function isTextExtension(key: string): boolean {
  const ext = key.split(".").pop()?.toLowerCase();
  return ["txt", "md"].includes(ext || "");
}

function isMarkdownExtension(key: string): boolean {
  const ext = key.split(".").pop()?.toLowerCase();
  return ext === "md";
}

function isDocumentExtension(key: string): boolean {
  const ext = key.split(".").pop()?.toLowerCase();
  return ["doc", "docx", "xls", "xlsx", "ppt", "pptx"].includes(ext || "");
}

function isPreviewableExtension(key: string): boolean {
  return (
    isImageExtension(key) ||
    isVideoExtension(key) ||
    isAudioExtension(key) ||
    isPdfExtension(key) ||
    isTextExtension(key) ||
    isDocumentExtension(key)
  );
}

function getPreviewKind(key: string): PreviewKind | null {
  if (isImageExtension(key)) return "image";
  if (isVideoExtension(key)) return "video";
  if (isAudioExtension(key)) return "audio";
  if (isPdfExtension(key)) return "pdf";
  if (isTextExtension(key)) return "text";
  if (isDocumentExtension(key)) return "document";
  return null;
}

/**
 * AssetTable Component
 * Displays S3 objects in a table format with actions
 * Supports folder navigation, pagination, download, and delete operations
 */
export function AssetTable({
  objects,
  currentPrefix,
  onNavigate,
  onDelete,
  onDownload,
  onPreview,
  onRename,
  onMove,
  onEditMarkdown,
  onSortChange,
  isGlobalSearch = false,
  onGlobalSearchChange,
  onGlobalSearch,
  isGlobalSearchTruncated = false,
  isLoading = false,
  pagination,
}: AssetTableProps) {
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [isSubmittingRename, setIsSubmittingRename] = useState(false);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<FileTypeFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [mediaPreview, setMediaPreview] = useState<{
    key: string;
    url: string;
    name: string;
    kind: PreviewKind;
    isMarkdown?: boolean;
    markdownContent?: string | null;
    markdownLoading?: boolean;
  } | null>(null);
  const sortOption: SortOption = (() => {
    if (sortField === "name") return sortDir === "asc" ? "name-asc" : "name-desc";
    if (sortField === "size") return "size";
    if (sortField === "type") return "type";
    if (sortField === "lastModified") return "last-modified";
    return "name-asc";
  })();

  useEffect(() => {
    if (!isGlobalSearch || !onGlobalSearch) return;
    const timer = setTimeout(() => {
      onGlobalSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery, isGlobalSearch, onGlobalSearch]);

  const matchesTypeFilter = (obj: (typeof objects)[number]): boolean => {
    if (typeFilter === "all") return true;
    if (typeFilter === "folder") return Boolean(obj.isFolder);
    if (obj.isFolder) return false;
    if (typeFilter === "image") return isImageExtension(obj.key);
    if (typeFilter === "video") return isVideoExtension(obj.key);
    if (typeFilter === "audio") return isAudioExtension(obj.key);
    if (typeFilter === "docs") {
      return (
        isPdfExtension(obj.key) ||
        isTextExtension(obj.key) ||
        isDocumentExtension(obj.key)
      );
    }
    return true;
  };

  const filteredObjects = objects.filter((obj) => {
    if (!matchesTypeFilter(obj)) return false;
    if (!isGlobalSearch && searchQuery.trim()) {
      return getDisplayName(obj.key, currentPrefix)
        .toLowerCase()
        .includes(searchQuery.trim().toLowerCase());
    }
    return true;
  });

  /**
   * Applies the active sort to the filtered list.
   * Folders are always grouped before files.
   */
  const sortedObjects = [...filteredObjects].sort((a, b) => {
    // Folders always first, regardless of sort direction
    if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;

    let cmp = 0;
    if (sortField === "name") {
      cmp = getDisplayName(a.key, currentPrefix).localeCompare(
        getDisplayName(b.key, currentPrefix)
      );
    } else if (sortField === "size") {
      cmp = a.size - b.size;
    } else if (sortField === "lastModified") {
      const aTime = a.lastModified ? new Date(a.lastModified).getTime() : 0;
      const bTime = b.lastModified ? new Date(b.lastModified).getTime() : 0;
      cmp = aTime - bTime;
    } else if (sortField === "type") {
      const aExt = a.key.split(".").pop()?.toLowerCase() ?? "";
      const bExt = b.key.split(".").pop()?.toLowerCase() ?? "";
      cmp = aExt.localeCompare(bExt);
    }
    return sortDir === "asc" ? cmp : -cmp;
  });

  const hasAnyDisplayMetadata = (obj: (typeof objects)[number]) => {
    const lastModifiedTime = obj.lastModified
      ? new Date(obj.lastModified).getTime()
      : Number.NaN;
    const hasLastModified = Number.isFinite(lastModifiedTime) && lastModifiedTime > 0;
    const hasPreviewUrl =
      typeof obj.previewUrl === "string"
        ? obj.previewUrl.trim().length > 0
        : Boolean(obj.previewUrl);
    const hasSize = typeof obj.size === "number" ? obj.size > 0 : Boolean(obj.size);

    return hasLastModified || hasPreviewUrl || hasSize;
  };

  const visibleObjects = sortedObjects.filter(
    (obj) => (obj.isFolder || hasAnyDisplayMetadata(obj)) && !(obj.isFolder === false && obj.size === 0)
  );
  // const visibleItemsCount = visibleObjects.length;
  const visibleItemsCount = visibleObjects.length;
  const matchingItemsCount = filteredObjects.length;
  const paginationSummary = searchQuery.trim()
    ? `Page ${pagination.currentPage} • ${visibleItemsCount} of ${matchingItemsCount} items`
    : `Page ${pagination.currentPage} • ${visibleItemsCount} items`;

  const applySort = (field: SortField, dir: SortDir) => {
    setSortField(field);
    setSortDir(dir);
    onSortChange?.({ field, dir });
  };

  /** Toggles sort: if already on this field, flip direction; otherwise set field + asc */
  const handleSort = (field: SortField) => {
    const nextDir = sortField === field ? (sortDir === "asc" ? "desc" : "asc") : "asc";
    applySort(field, nextDir);
  };

  /** Returns the icon to display next to a column header */
  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown className="ml-1 h-3 w-3 inline opacity-40" />;
    return sortDir === "asc"
      ? <ArrowUp className="ml-1 h-3 w-3 inline" />
      : <ArrowDown className="ml-1 h-3 w-3 inline" />;
  };

  const handleSortOptionChange = (option: SortOption) => {
    if (option === "name-asc") {
      applySort("name", "asc");
      return;
    }
    if (option === "name-desc") {
      applySort("name", "desc");
      return;
    }
    if (option === "size") {
      applySort("size", "asc");
      return;
    }
    if (option === "type") {
      applySort("type", "asc");
      return;
    }
    applySort("lastModified", "asc");
  };

  const isNestedInteractiveElement = (target: EventTarget | null) =>
    target instanceof Element &&
    !!target.closest("button, a, input, select, textarea, label");

  const showToast = (message: string, isError = false) => {
    const toast = document.createElement("div");
    const baseClass =
      "fixed bottom-4 right-4 z-50 rounded-md border shadow-lg px-4 py-3 text-sm font-medium animate-in fade-in slide-in-from-bottom-2";
    const variantClass = isError
      ? "bg-destructive text-destructive-foreground"
      : "bg-background";
    toast.className = `${baseClass} ${variantClass}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.classList.add("animate-out", "fade-out", "slide-out-to-bottom-2");
      toast.addEventListener("animationend", () => toast.remove());
    }, 2000);
  };

  const openPreview = async (obj: (typeof objects)[number]) => {
    const kind = getPreviewKind(obj.key);
    if (!kind || kind === "document") {
      onDownload(obj.key);
      return;
    }

    try {
      const url = await onPreview(obj.key);
      const isMd = isMarkdownExtension(obj.key);
      setMediaPreview({
        key: obj.key,
        url,
        name: getDisplayName(obj.key, currentPrefix),
        kind,
        isMarkdown: isMd,
        markdownLoading: isMd,
      });

      if (isMd) {
        try {
          const res = await fetch(`${url}?t=${Date.now()}`);
          if (!res.ok) throw new Error("Failed to fetch markdown");
          const text = await res.text();
          setMediaPreview((prev) =>
            prev && prev.key === obj.key
              ? { ...prev, markdownContent: text, markdownLoading: false }
              : prev
          );
        } catch {
          setMediaPreview((prev) =>
            prev && prev.key === obj.key
              ? { ...prev, markdownContent: null, markdownLoading: false }
              : prev
          );
        }
      }
    } catch {
      showToast("Failed to open preview.", true);
    }
  };

  const handleGridCardOpen = (obj: (typeof objects)[number]) => {
    if (renamingKey !== null) return;
    if (obj.isFolder) {
      onNavigate(obj.key);
      return;
    }
    void openPreview(obj);
  };

  const handleRenameStart = (obj: (typeof objects)[number]) => {
    setRenamingKey(obj.key);
    setRenameValue(getDisplayName(obj.key, currentPrefix));
    setTimeout(() => renameInputRef.current?.focus(), 0);
  };

  const handleRenameConfirm = async (obj: (typeof objects)[number]) => {
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed === getDisplayName(obj.key, currentPrefix)) {
      setRenamingKey(null);
      return;
    }
    const newKey = obj.isFolder
      ? currentPrefix + trimmed.replace(/\/$/, "") + "/"
      : currentPrefix + trimmed;
    setIsSubmittingRename(true);
    try {
      await onRename?.(obj.key, newKey);
      setRenamingKey(null);
    } catch {
      // keep input open so user can retry or cancel
    } finally {
      setIsSubmittingRename(false);
    }
  };

  const handleRenameCancel = () => {
    setRenamingKey(null);
    setRenameValue("");
  };

  /**
   * Handles clicking on a folder to navigate into it
   * @param key - The folder's S3 key
   */
  const handleFolderClick = (key: string) => {
    onNavigate(key);
  };

  /**
   * Generates breadcrumb segments from current prefix
   * @returns Array of breadcrumb items with label and path
   */
  const getBreadcrumbs = () => {
    const parts = currentPrefix.split("/").filter(Boolean);
    const breadcrumbs = [{ label: "Root", path: "" }];

    let currentPath = "";
    for (const part of parts) {
      currentPath += `${part}/`;
      breadcrumbs.push({ label: part, path: currentPath });
    }

    return breadcrumbs;
  };

  const breadcrumbs = getBreadcrumbs();
  return (
    <div className="flex flex-col gap-4">
      {/* Search + view toggle bar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && isGlobalSearch && onGlobalSearch) {
                onGlobalSearch(searchQuery);
              }
            }}
            placeholder={
              isGlobalSearch
                ? "Search across all subfolders…"
                : "Search by file name…"
            }
            className="h-9 pl-8"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {onGlobalSearchChange && (
          <Button
            type="button"
            variant={isGlobalSearch ? "default" : "outline"}
            size="sm"
            className="h-9 shrink-0"
            onClick={() => onGlobalSearchChange(!isGlobalSearch)}
            title="Toggle recursive search across all subfolders"
          >
            <Globe className="mr-1.5 h-4 w-4" />
            All subfolders
          </Button>
        )}

        <select
          value={sortOption}
          onChange={(e) => handleSortOptionChange(e.target.value as SortOption)}
          className="h-9 rounded-md border bg-background px-2 text-sm"
          aria-label="Sort assets"
        >
          <option value="name-asc">Name (A-Z)</option>
          <option value="name-desc">Name (Z-A)</option>
          <option value="size">Size</option>
          <option value="type">File type</option>
          <option value="last-modified">Last modified</option>
        </select>

        {/* View mode toggle */}
        <div className="flex items-center rounded-md border shrink-0">
          <Button
            type="button"
            variant={viewMode === "list" ? "default" : "ghost"}
            size="icon"
            className="h-9 w-9 rounded-r-none"
            onClick={() => setViewMode("list")}
            title="List view"
          >
            <LayoutList className="h-4 w-4" />
            <span className="sr-only">List view</span>
          </Button>
          <Button
            type="button"
            variant={viewMode === "grid" ? "default" : "ghost"}
            size="icon"
            className="h-9 w-9 rounded-l-none border-l"
            onClick={() => setViewMode("grid")}
            title="Grid view"
          >
            <LayoutGrid className="h-4 w-4" />
            <span className="sr-only">Grid view</span>
          </Button>
        </div>
      </div>

      {/* File type filter chips */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by file type">
          {(
            [
              { id: "all", label: "All" },
              { id: "image", label: "Images" },
              { id: "video", label: "Videos" },
              { id: "audio", label: "Audio" },
              { id: "docs", label: "Docs" },
              { id: "folder", label: "Folders" },
            ] as { id: FileTypeFilter; label: string }[]
          ).map((chip) => (
            <Button
              key={chip.id}
              type="button"
              variant={typeFilter === chip.id ? "default" : "outline"}
              size="xs"
              className="h-7 rounded-full px-3 text-xs"
              onClick={() => setTypeFilter(chip.id)}
            >
              {chip.label}
            </Button>
          ))}
        </div>
        {isGlobalSearch && (
          <span className="text-xs text-muted-foreground">
            {isGlobalSearchTruncated
              ? "Showing matches from the first 5,000 objects"
              : "Searching all subfolders"}
          </span>
        )}
      </div>

      {/* Breadcrumb navigation */}
      <nav className="flex items-center gap-1 text-sm" aria-label="Breadcrumb">
        {breadcrumbs.map((crumb, index) => (
          <span key={crumb.path} className="flex items-center gap-1">
            {index > 0 && <span className="text-muted-foreground">/</span>}
            <button
              type="button"
              onClick={() => onNavigate(crumb.path)}
              className={`hover:text-primary ${
                index === breadcrumbs.length - 1
                  ? "font-medium text-foreground"
                  : "text-muted-foreground"
              }`}
            >
              {crumb.label}
            </button>
          </span>
        ))}
      </nav>

      {/* Main content — list or grid */}
      {viewMode === "list" ? (
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">
                <button
                  type="button"
                  className="flex items-center hover:text-foreground"
                  onClick={() => handleSort("type")}
                >
                  Type
                  <SortIcon field="type" />
                </button>
              </TableHead>
              <TableHead>
                <button
                  type="button"
                  className="flex items-center hover:text-foreground"
                  onClick={() => handleSort("name")}
                >
                  Name
                  <SortIcon field="name" />
                </button>
              </TableHead>
              <TableHead className="w-32">
                <button
                  type="button"
                  className="flex items-center hover:text-foreground"
                  onClick={() => handleSort("size")}
                >
                  Size
                  <SortIcon field="size" />
                </button>
              </TableHead>
              <TableHead className="w-48">
                <button
                  type="button"
                  className="flex items-center hover:text-foreground"
                  onClick={() => handleSort("lastModified")}
                >
                  Last Modified
                  <SortIcon field="lastModified" />
                </button>
              </TableHead>
              <TableHead className="w-36 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              // Loading state
              <TableRow>
                <TableCell colSpan={5} className="h-32 text-center">
                  <div className="flex items-center justify-center">
                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    <span className="ml-2">Loading assets...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : visibleObjects.length === 0 ? (
              // Empty state
              <TableRow>
                <TableCell colSpan={5} className="h-32 text-center">
                  <p className="text-muted-foreground">
                    {searchQuery.trim()
                      ? `No files matching "${searchQuery.trim()}"`
                      : "No objects found in this location"}
                  </p>
                </TableCell>
              </TableRow>
            ) : (
              // Object rows
              visibleObjects.map((obj) => (
                <TableRow key={obj.key}>
                  {/* Type icon */}
                  <TableCell>
                    {obj.isFolder ? (
                      <Folder className="h-5 w-5 text-amber-500" />
                    ) : (
                      <File className="h-5 w-5 text-muted-foreground" />
                    )}
                  </TableCell>

                  {/* Name — inline-editable when renaming */}
                  <TableCell>
                    {renamingKey === obj.key ? (
                      <div className="flex items-center gap-1">
                        <Input
                          ref={renameInputRef}
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleRenameConfirm(obj);
                            if (e.key === "Escape") handleRenameCancel();
                          }}
                          className="h-7 text-sm"
                          disabled={isSubmittingRename}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0 text-green-600 hover:text-green-700"
                          onClick={() => handleRenameConfirm(obj)}
                          disabled={isSubmittingRename}
                          title="Confirm rename"
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0"
                          onClick={handleRenameCancel}
                          disabled={isSubmittingRename}
                          title="Cancel"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : obj.isFolder ? (
                      <button
                        type="button"
                        onClick={() => handleFolderClick(obj.key)}
                        className="text-left font-medium hover:text-primary hover:underline"
                      >
                        {getDisplayName(obj.key, currentPrefix)}
                      </button>
                    ) : (
                      <div>
                        {(() => {
                          const previewKind = getPreviewKind(obj.key);
                          const isPreviewable = previewKind != null;
                          return (
                            <>
                              {previewKind === "image" && (obj.imgUrl || obj.previewUrl) && (
                                <button
                                  type="button"
                                  className="cursor-pointer"
                                  onClick={() => void openPreview(obj)}
                                  title="Preview"
                                >
                                  <img
                                    src={obj.imgUrl || obj.previewUrl!}
                                    alt={obj.key}
                                    style={{ width: 100, height: 100, objectFit: "cover" }}
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).style.display = "none";
                                    }}
                                  />
                                </button>
                              )}
                              {isPreviewable && (
                                <div className="flex items-center gap-2">
                                  <a
                                    className="block max-w-[240px] truncate text-sm text-primary underline"
                                    target="_blank"
                                    rel="noreferrer"
                                    href={obj.imgUrl || obj.previewUrl!}
                                  >
                                    {obj.imgUrl || obj.previewUrl}
                                  </a>
                                </div>
                              )}
                              <span className="font-medium text-[12px] text-gray-500">
                                {getDisplayName(obj.key, currentPrefix)}
                              </span>
                               {(obj.imgUrl || obj.previewUrl) && (
                                <div className="mt-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    className="h-7 px-2 cursor-pointer text-[12px]"
                                onClick={() => {
                                       navigator.clipboard
                                         .writeText(obj.imgUrl || obj.previewUrl!)
                                         .then(() => showToast("URL copied to clipboard!"))
                                         .catch(() => showToast("Failed to copy URL.", true));
                                     }}
                                   >
                                     Copy URL
                                   </Button>
                                 </div>
                               )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </TableCell>

                  {/* Size */}
                  <TableCell className="text-muted-foreground">
                    {formatFileSize(obj.size)}
                  </TableCell>

                  {/* Last Modified */}
                  <TableCell className="text-muted-foreground">
                    {formatDate(obj.lastModified)}
                  </TableCell>

                  {/* Actions */}
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {/* Preview and download buttons (only for files) */}
                      {!obj.isFolder && getPreviewKind(obj.key) && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="cursor-pointer"
                          onClick={() => void openPreview(obj)}
                          title="Preview"
                          disabled={renamingKey !== null}
                        >
                          <Eye className="h-4 w-4" />
                          <span className="sr-only">Preview</span>
                        </Button>
                      )}
                      {!obj.isFolder && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="cursor-pointer"
                          onClick={() => onDownload(obj.key)}
                          title="Download"
                          disabled={renamingKey !== null}
                        >
                          <Download className="h-4 w-4" />
                          <span className="sr-only">Download</span>
                        </Button>
                      )}

                      {/* Rename button */}
                      {onRename && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="cursor-pointer"
                          onClick={() => handleRenameStart(obj)}
                          title="Rename"
                          disabled={renamingKey !== null}
                        >
                          <Pencil className="h-4 w-4" />
                          <span className="sr-only">Rename</span>
                        </Button>
                      )}

                      {/* Move button */}
                      {onMove && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="cursor-pointer"
                          onClick={() => onMove(obj.key)}
                          title="Move"
                          disabled={renamingKey !== null}
                        >
                          <FolderOutput className="h-4 w-4" />
                          <span className="sr-only">Move</span>
                        </Button>
                      )}

                      {/* Delete button */}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => onDelete(obj.key)}
                        title="Delete"
                        className="text-destructive hover:text-destructive cursor-pointer"
                        disabled={renamingKey !== null}
                      >
                        <Trash2 className="h-4 w-4" />
                        <span className="sr-only">Delete</span>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      ) : (
        /* Grid view */
        <div>
          {isLoading ? (
            <div className="flex h-32 items-center justify-center">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              <span className="ml-2">Loading assets...</span>
            </div>
          ) : visibleObjects.length === 0 ? (
            <div className="flex h-32 items-center justify-center">
              <p className="text-muted-foreground">
                {searchQuery.trim()
                  ? `No files matching "${searchQuery.trim()}"`
                  : "No objects found in this location"}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {visibleObjects.map((obj) => {
                const displayName = getDisplayName(obj.key, currentPrefix);
                const isRenaming = renamingKey === obj.key;
                return (
                  <div
                    key={obj.key}
                    className="group relative flex cursor-pointer flex-col gap-2 rounded-lg border bg-card p-3 shadow-sm transition-shadow hover:shadow-md"
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      if (isNestedInteractiveElement(e.target)) return;
                      handleGridCardOpen(obj);
                    }}
                     onKeyDown={(e) => {
                       if (e.key === "Enter" || e.key === " ") {
                         e.preventDefault();
                         handleGridCardOpen(obj);
                       }
                     }}
                  >
                    {/* Preview / icon */}
                    <div className="flex h-[160px] items-center justify-center overflow-hidden rounded-md bg-muted">
                      {obj.isFolder ? (
                        <Folder className="h-12 w-12 text-amber-500" />
                      ) : (obj.imgUrl || obj.previewUrl) && isImageExtension(obj.key) ? (
                        <img
                          src={obj.imgUrl || obj.previewUrl}
                          alt={displayName}
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = "none";
                          }}
                        />
                      ) : getPreviewKind(obj.key) === "video" ? (
                        <Video className="h-12 w-12 text-muted-foreground" />
                      ) : getPreviewKind(obj.key) === "audio" ? (
                        <Music2 className="h-12 w-12 text-muted-foreground" />
                      ) : getPreviewKind(obj.key) === "pdf" ? (
                        <FileText className="h-12 w-12 text-muted-foreground" />
                      ) : (
                        <File className="h-10 w-10 text-muted-foreground" />
                      )}
                    </div>

                    {/* Name */}
                    {isRenaming ? (
                      <div className="flex flex-col gap-1">
                        <Input
                          ref={renameInputRef}
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleRenameConfirm(obj);
                            if (e.key === "Escape") handleRenameCancel();
                          }}
                          className="h-7 text-xs"
                          disabled={isSubmittingRename}
                        />
                        <div className="flex gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-green-600"
                            onClick={() => handleRenameConfirm(obj)}
                            disabled={isSubmittingRename}
                            title="Confirm"
                          >
                            <Check className="h-3 w-3" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={handleRenameCancel}
                            disabled={isSubmittingRename}
                            title="Cancel"
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <p className="truncate text-sm font-medium" title={displayName}>
                          {displayName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatFileSize(obj.size)}
                          {obj.lastModified && (
                            <> · {formatDate(obj.lastModified)}</>
                          )}
                        </p>
                      </div>
                    )}

                    {/* Copy URL */}
                     {!obj.isFolder && (obj.imgUrl || obj.previewUrl) && !isRenaming && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        className="h-6 w-full text-[11px]"
                       onClick={() => {
                           navigator.clipboard
                             .writeText(obj.imgUrl || obj.previewUrl!)
                             .then(() => showToast("URL copied to clipboard!"))
                             .catch(() => showToast("Failed to copy URL.", true));
                         }}
                      >
                        Copy URL
                      </Button>
                    )}

                    {/* Action buttons — visible on hover */}
                    {!isRenaming && (
                      <div className="flex items-center justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                        {!obj.isFolder && getPreviewKind(obj.key) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => void openPreview(obj)}
                            title="Preview"
                            disabled={renamingKey !== null}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span className="sr-only">Preview</span>
                          </Button>
                        )}
                        {!obj.isFolder && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => onDownload(obj.key)}
                            title="Download"
                            disabled={renamingKey !== null}
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span className="sr-only">Download</span>
                          </Button>
                        )}
                        {onRename && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => handleRenameStart(obj)}
                            title="Rename"
                            disabled={renamingKey !== null}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span className="sr-only">Rename</span>
                          </Button>
                        )}
                        {onMove && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => onMove(obj.key)}
                            title="Move"
                            disabled={renamingKey !== null}
                          >
                            <FolderOutput className="h-3.5 w-3.5" />
                            <span className="sr-only">Move</span>
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={() => onDelete(obj.key)}
                          title="Delete"
                          disabled={renamingKey !== null}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span className="sr-only">Delete</span>
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <Dialog
        open={mediaPreview !== null}
        onOpenChange={(open) => {
          if (!open) setMediaPreview(null);
        }}
      >
        <DialogContent className="max-w-4xl p-4">
          <DialogTitle className="text-sm sm:text-base">
            {mediaPreview?.name || "File preview"}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Preview for selected asset
          </DialogDescription>

          {mediaPreview && (
            <div className="max-h-[70vh] overflow-auto rounded-md border bg-muted">
              {mediaPreview.kind === "image" && (
                <img
                  src={mediaPreview.url}
                  alt={mediaPreview.name}
                  className="h-auto w-full object-contain"
                />
              )}
              {(mediaPreview.kind === "pdf" || mediaPreview.kind === "text") && (
                mediaPreview.isMarkdown ? (
                  mediaPreview.markdownLoading ? (
                    <div className="flex h-[50vh] items-center justify-center bg-background">
                      <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                      <span className="ml-2 text-sm text-muted-foreground">
                        Loading Markdown preview...
                      </span>
                    </div>
                  ) : typeof mediaPreview.markdownContent === "string" ? (
                    <div className="min-h-[40vh] bg-background p-6">
                      <MarkdownPreview content={mediaPreview.markdownContent} />
                    </div>
                  ) : (
                    <iframe
                      src={mediaPreview.url}
                      title={mediaPreview.name}
                      className="h-[60vh] w-full bg-white text-black p-2"
                      sandbox="allow-scripts allow-same-origin"
                    />
                  )
                ) : (
                  <iframe
                    src={mediaPreview.url}
                    title={mediaPreview.name}
                    className="h-[60vh] w-full bg-white text-black p-2"
                    sandbox="allow-scripts allow-same-origin"
                  />
                )
              )}
              {mediaPreview.kind === "video" && (
                <video
                  src={mediaPreview.url}
                  controls
                  className="max-h-[60vh] w-full bg-black"
                />
              )}
              {mediaPreview.kind === "audio" && (
                <div className="flex min-h-32 items-center px-4">
                  <audio src={mediaPreview.url} controls className="w-full" />
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex items-center justify-between sm:justify-between">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard
                    .writeText(mediaPreview?.url || "")
                    .then(() => showToast("URL copied to clipboard!"))
                    .catch(() => showToast("Failed to copy URL.", true));
                }}
              >
                Copy URL
              </Button>
              {mediaPreview?.isMarkdown && onEditMarkdown && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const targetKey = mediaPreview.key;
                    setMediaPreview(null);
                    onEditMarkdown(targetKey);
                  }}
                >
                  <Pencil className="mr-1.5 h-3.5 w-3.5" />
                  Edit Markdown
                </Button>
              )}
            </div>
            <DialogClose asChild>
              <Button type="button" variant="default">
                Close
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pagination controls */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {paginationSummary}
          <select
            value={pagination.perPage}
            onChange={(e) => {
              const newPerPage = Number(e.target.value);
              pagination.onPerPage(newPerPage);
            }}
            className="border rounded px-2 py-1 text-sm"
          >
            <option value="10">10</option>
            <option value="25">25</option>
            <option value="50">50</option>
            <option value="100">100</option>
          </select>
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={pagination.onPrevious}
            disabled={!pagination.canGoPrevious || isLoading}
          >
            <ChevronLeft className="mr-1 h-4 w-4" />
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={pagination.onLoadMore}
            disabled={!pagination.hasMore || isLoading}
          >
            Next
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
