"use client";

import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Bucket } from "@/lib/types";
import {
  Database,
  Search,
  Trash2,
  BarChart3,
  FolderOpen,
  AlertTriangle,
  Loader2,
  X,
} from "lucide-react";

export interface BucketStats {
  objectCount: number;
  totalSize: number;
  truncated: boolean;
}

interface ManageBucketsDialogProps {
  buckets: Bucket[];
  selectedBucket?: string;
  onSelectBucket: (name: string) => void;
  onDeleteBucket: (name: string, force: boolean) => Promise<void>;
  onFetchStats: (name: string) => Promise<BucketStats>;
  isLoading?: boolean;
}

function formatSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatDate(date?: Date | string): string {
  if (!date) return "—";
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * ManageBucketsDialog Component
 * Modal dialog for inspecting, switching, and deleting S3 buckets.
 */
export function ManageBucketsDialog({
  buckets,
  selectedBucket,
  onSelectBucket,
  onDeleteBucket,
  onFetchStats,
  isLoading = false,
}: ManageBucketsDialogProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statsMap, setStatsMap] = useState<
    Record<string, { loading?: boolean; data?: BucketStats; error?: string }>
  >({});

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [confirmName, setConfirmName] = useState("");
  const [forceDelete, setForceDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const filteredBuckets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return buckets;
    return buckets.filter((b) => b.name.toLowerCase().includes(query));
  }, [buckets, searchQuery]);

  const handleOpenChange = (isOpen: boolean) => {
    setOpen(isOpen);
    if (!isOpen) {
      setSearchQuery("");
      setDeleteTarget(null);
      setConfirmName("");
      setForceDelete(false);
      setDeleteError("");
    }
  };

  const handleLoadStats = async (bucketName: string) => {
    setStatsMap((prev) => ({
      ...prev,
      [bucketName]: { loading: true },
    }));
    try {
      const data = await onFetchStats(bucketName);
      setStatsMap((prev) => ({
        ...prev,
        [bucketName]: { loading: false, data },
      }));
    } catch (err) {
      setStatsMap((prev) => ({
        ...prev,
        [bucketName]: {
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load stats",
        },
      }));
    }
  };

  const handleStartDelete = (bucketName: string) => {
    setDeleteTarget(bucketName);
    setConfirmName("");
    setForceDelete(false);
    setDeleteError("");
  };

  const handleCancelDelete = () => {
    setDeleteTarget(null);
    setConfirmName("");
    setForceDelete(false);
    setDeleteError("");
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || confirmName !== deleteTarget) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      await onDeleteBucket(deleteTarget, forceDelete);
      setStatsMap((prev) => {
        const next = { ...prev };
        delete next[deleteTarget];
        return next;
      });
      handleCancelDelete();
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Failed to delete bucket"
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={isLoading}>
          <Database className="mr-2 h-4 w-4" />
          Manage Buckets
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Manage Buckets</DialogTitle>
          <DialogDescription>
            View all buckets, inspect object counts and storage usage, switch the active bucket, or delete buckets.
          </DialogDescription>
        </DialogHeader>

        {/* Delete confirmation panel */}
        {deleteTarget ? (
          <div className="flex flex-col gap-4 rounded-md border border-destructive/40 bg-destructive/5 p-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div className="flex flex-col gap-1">
                <h4 className="text-sm font-semibold text-destructive">
                  Delete bucket &ldquo;{deleteTarget}&rdquo;
                </h4>
                <p className="text-xs text-muted-foreground">
                  This action is permanent and cannot be undone. By default, S3 only deletes empty buckets.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="confirm-bucket-name" className="text-xs">
                Type <span className="font-mono font-semibold text-foreground">{deleteTarget}</span> to confirm:
              </Label>
              <Input
                id="confirm-bucket-name"
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                placeholder={deleteTarget}
                autoComplete="off"
                disabled={isDeleting}
              />
            </div>

            <div className="flex items-start gap-2 rounded-md border border-destructive/20 bg-background p-3">
              <Checkbox
                id="force-delete-bucket"
                checked={forceDelete}
                onCheckedChange={(checked) => setForceDelete(checked === true)}
                disabled={isDeleting}
              />
              <div className="grid gap-1 leading-none">
                <label
                  htmlFor="force-delete-bucket"
                  className="cursor-pointer text-xs font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  Force delete (remove all objects first)
                </label>
                <p className="text-xs text-muted-foreground">
                  Warning: This will permanently delete every file and folder inside &ldquo;{deleteTarget}&rdquo; before removing the bucket.
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {deleteError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCancelDelete}
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="text-white"
                onClick={handleConfirmDelete}
                disabled={confirmName !== deleteTarget || isDeleting}
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                    Deleting...
                  </>
                ) : forceDelete ? (
                  "Force Delete Bucket"
                ) : (
                  "Delete Bucket"
                )}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Search input */}
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search buckets..."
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

            {/* Bucket table */}
            <div className="max-h-[55vh] overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Bucket Name</TableHead>
                    <TableHead className="w-32">Created</TableHead>
                    <TableHead className="w-44">Usage Stats</TableHead>
                    <TableHead className="w-36 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredBuckets.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="h-24 text-center text-sm text-muted-foreground"
                      >
                        {searchQuery.trim()
                          ? `No buckets matching "${searchQuery.trim()}"`
                          : "No buckets found"}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredBuckets.map((bucket) => {
                      const isActive = bucket.name === selectedBucket;
                      const stat = statsMap[bucket.name];

                      return (
                        <TableRow key={bucket.name}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-medium">
                                {bucket.name}
                              </span>
                              {isActive && (
                                <Badge variant="secondary" className="text-[10px]">
                                  Active
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDate(bucket.creationDate)}
                          </TableCell>
                          <TableCell>
                            {stat?.loading ? (
                              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Scanning...
                              </span>
                            ) : stat?.error ? (
                              <span
                                className="text-xs text-destructive"
                                title={stat.error}
                              >
                                Error loading stats
                              </span>
                            ) : stat?.data ? (
                              <div className="text-xs">
                                <span className="font-medium">
                                  {stat.data.objectCount.toLocaleString()}
                                  {stat.data.truncated ? "+" : ""} objects
                                </span>
                                <span className="ml-1.5 text-muted-foreground">
                                  ({formatSize(stat.data.totalSize)})
                                </span>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                onClick={() => void handleLoadStats(bucket.name)}
                                className="h-7 px-2 text-xs"
                              >
                                <BarChart3 className="mr-1.5 h-3.5 w-3.5" />
                                Load Stats
                              </Button>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs"
                                onClick={() => {
                                  onSelectBucket(bucket.name);
                                  setOpen(false);
                                }}
                                disabled={isActive}
                                title={
                                  isActive
                                    ? "Currently selected"
                                    : "Open bucket"
                                }
                              >
                                <FolderOpen className="mr-1 h-3.5 w-3.5" />
                                {isActive ? "Opened" : "Select"}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive hover:text-destructive"
                                onClick={() => handleStartDelete(bucket.name)}
                                title="Delete bucket"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span className="sr-only">
                                  Delete {bucket.name}
                                </span>
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
