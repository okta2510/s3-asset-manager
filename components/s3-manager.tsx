"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CredentialsForm } from "@/components/credentials-form";
import { BucketSelector } from "@/components/bucket-selector";
import { AssetTable } from "@/components/asset-table";
import { UploadDialog } from "@/components/upload-dialog";
import { DeleteDialog } from "@/components/delete-dialog";
import { MoveDialog } from "@/components/move-dialog";
import { CreateBucketDialog } from "@/components/create-bucket-dialog";
import { ManageBucketsDialog } from "@/components/manage-buckets-dialog";
import { DocumentEditorDialog } from "@/components/document-editor-dialog";
import { ProfileSwitcher } from "@/components/profile-switcher";
import {
  buildPublicUrl,
  deleteProfile,
  getActiveProfile,
  getProfiles,
  importProfiles,
  saveProfile,
  setActiveProfileId,
} from "@/lib/s3-storage";
import type { S3Credentials, S3Profile, Bucket, S3Object } from "@/lib/types";
import {
  LogOut,
  RefreshCw,
  Settings,
  FolderPlus,
  FilePlus2,
  Server,
  Plus,
  Trash2,
} from "lucide-react";

/**
 * S3Manager Component
 * Main component that orchestrates the entire S3 asset management interface
 * Handles authentication, multi-CDN profiles, bucket selection, and CRUD operations on objects
 */
export function S3Manager() {
  // Multi-CDN profile & authentication state
  const [profiles, setProfiles] = useState<S3Profile[]>([]);
  const [activeProfile, setActiveProfile] = useState<S3Profile | null>(null);
  const credentials: S3Credentials | null = activeProfile;
  const [isConnected, setIsConnected] = useState(false);
  const [formMode, setFormMode] = useState<"add" | "edit" | null>(null);
  const [editingProfile, setEditingProfile] = useState<S3Profile | null>(null);

  // Bucket state
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [selectedBucket, setSelectedBucket] = useState<string | undefined>();
  const [isBucketsLoading, setBucketsLoading] = useState(false);

  // Objects state with pagination
  const [objects, setObjects] = useState<(S3Object & { isFolder?: boolean })[]>(
    []
  );
  const [isObjectsLoading, setObjectsLoading] = useState(false);
  const [currentPrefix, setCurrentPrefix] = useState("");
  const [continuationToken, setContinuationToken] = useState<string | undefined>();
  const [hasMore, setHasMore] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageHistory, setPageHistory] = useState<string[]>([]);

  // Global recursive search state
  const [isGlobalSearch, setIsGlobalSearch] = useState(false);
  const [globalSearchResults, setGlobalSearchResults] = useState<
    (S3Object & { isFolder?: boolean })[]
  >([]);
  const [isGlobalSearchTruncated, setIsGlobalSearchTruncated] = useState(false);
  const [isGlobalSearching, setIsGlobalSearching] = useState(false);

  // CRUD operation states
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const completedRef = useRef(0);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [moveTarget, setMoveTarget] = useState<string | null>(null);
  const [isMoving, setIsMoving] = useState(false);
  const [documentEditor, setDocumentEditor] = useState<{
    open: boolean;
    mode: "create" | "edit";
    key?: string;
    content?: string;
  }>({ open: false, mode: "create" });
  const [isCreatingBucket, setIsCreatingBucket] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [perPage, setPerPage] = useState(10);

  /**
   * Loads saved CDN profiles from localStorage on component mount
   * Automatically connects to the active profile (or migrates legacy credentials)
   */
  useEffect(() => {
    const loadedProfiles = getProfiles();
    setProfiles(loadedProfiles);
    const active = getActiveProfile();
    if (active) {
      setActiveProfile(active);
      setSelectedBucket(active.bucket);
      setIsConnected(true);
    }
    setMounted(true);
  }, []);

  /**
   * Builds HTTP headers with S3 credentials so secrets are not exposed in URL query strings
   */
  const buildCredentialHeaders = useCallback((): Record<string, string> => {
    if (!credentials) return {};
    return {
      "x-s3-endpoint": credentials.endpoint,
      "x-s3-region": credentials.region,
      "x-s3-access-key-id": credentials.accessKeyId,
      "x-s3-secret-access-key": credentials.secretAccessKey,
    };
  }, [credentials]);

  /**
   * Tests the S3 connection with provided credentials
   * @param creds - Credentials to test
   * @returns true if connection successful, false otherwise
   */
  const testConnection = async (creds: S3Credentials): Promise<boolean> => {
    try {
      const response = await fetch("/api/s3/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(creds),
      });
      const data = await response.json();
      return data.success;
    } catch {
      return false;
    }
  };

  /**
   * Fetches list of buckets from S3
   * Called after successful connection
   */
  const fetchBuckets = useCallback(async () => {
    if (!credentials) return;
    setBucketsLoading(true);
    try {
      const response = await fetch("/api/s3/buckets", {
        headers: buildCredentialHeaders(),
      });
      const data = await response.json();
      if (data.buckets) {
        setBuckets(data.buckets);
      }
    } catch (error) {
      console.error("Failed to fetch buckets:", error);
    } finally {
      setBucketsLoading(false);
    }
  }, [credentials, buildCredentialHeaders]);


  const getPublicUrl = useCallback(
    (bucket: string, key: string): string => {
      return buildPublicUrl(activeProfile, bucket, key);
    },
    [activeProfile]
  );

  /**
   * Fetches objects from the selected bucket
   * Supports pagination and folder navigation via prefix
   * @param prefix - Folder prefix to filter objects
   * @param token - Continuation token for pagination
   * @param isNextPage - Whether this is a next page request
   */
  const fetchObjects = useCallback(
    async (
      prefix = "",
      token?: string,
      isNextPage = false
    ) => {
      if (!credentials || !selectedBucket) return;
      setObjectsLoading(true);
      try {
        const params = new URLSearchParams({
          bucket: selectedBucket,
          prefix,
          maxKeys: perPage.toString(),
        });
        if (token) {
          params.set("continuationToken", token);
        }

        const response = await fetch(`/api/s3/objects?${params.toString()}`, {
          headers: buildCredentialHeaders(),
        });
        const data = await response.json();
        
        if (data.objects) {
          const enrichedObjects = data.objects.map((obj: any) => {
            if (!obj.isFolder) {
              const previewUrl = getPublicUrl(selectedBucket, obj.key);
              return { ...obj, previewUrl, imgUrl: previewUrl };
            }
            return { ...obj, previewUrl: null, imgUrl: null };
          });
          setObjects(enrichedObjects);
          // setObjects(data.objects);
          setContinuationToken(data.nextContinuationToken);
          setHasMore(data.isTruncated);
          setCurrentPrefix(prefix);
          
          if (isNextPage) {
            setCurrentPage((p) => p + 1);
          }
        }
      } catch (error) {
        console.error("Failed to fetch objects:", error);
      } finally {
        setObjectsLoading(false);
      }
    },
    [credentials, selectedBucket, buildCredentialHeaders, getPublicUrl, perPage]
  );

  const handlePerPageChange = useCallback(
    (newPerPage: number) => {
      if (newPerPage === perPage) return;

      setPerPage(newPerPage);
      setCurrentPage(1);
      setPageHistory([]);
      setContinuationToken(undefined);
      void fetchObjects(currentPrefix, undefined, false);
    },
    [currentPrefix, fetchObjects, perPage]
  );

  /**
   * Effect to fetch buckets when connected
   */
  useEffect(() => {
    if (isConnected && credentials) {
      fetchBuckets();
    }
  }, [isConnected, credentials, fetchBuckets]);

  /**
   * Effect to fetch objects when bucket is selected
   */
  useEffect(() => {
    if (selectedBucket && isConnected) {
      setCurrentPrefix("");
      setCurrentPage(1);
      setPageHistory([]);
      fetchObjects("", undefined, false);
    }
  }, [selectedBucket, isConnected, fetchObjects]);

  const resetBrowserState = useCallback(() => {
    setBuckets([]);
    setObjects([]);
    setCurrentPrefix("");
    setCurrentPage(1);
    setPageHistory([]);
    setContinuationToken(undefined);
    setHasMore(false);
    setIsGlobalSearch(false);
    setGlobalSearchResults([]);
    setIsGlobalSearchTruncated(false);
  }, []);

  /**
   * Handles saving a new or edited CDN profile and connecting to it
   */
  const handleSaveProfile = (profile: S3Profile) => {
    const updatedProfiles = saveProfile(profile);
    setProfiles(updatedProfiles);
    setActiveProfileId(profile.id);
    setActiveProfile(profile);
    resetBrowserState();
    setSelectedBucket(profile.bucket);
    setIsConnected(true);
    setFormMode(null);
    setEditingProfile(null);
  };

  /**
   * Switches to another saved CDN profile in 1 click
   */
  const handleSwitchProfile = (profileId: string) => {
    const target = profiles.find((p) => p.id === profileId);
    if (!target) return;
    setActiveProfileId(target.id);
    setActiveProfile(target);
    resetBrowserState();
    setSelectedBucket(target.bucket);
    setIsConnected(true);
    setFormMode(null);
    setEditingProfile(null);
  };

  /**
   * Deletes a saved CDN profile
   */
  const handleDeleteProfile = (profileId: string) => {
    const remaining = deleteProfile(profileId);
    setProfiles(remaining);
    if (activeProfile?.id === profileId) {
      resetBrowserState();
      if (remaining.length > 0) {
        const next = remaining[0];
        setActiveProfileId(next.id);
        setActiveProfile(next);
        setSelectedBucket(next.bucket);
        setIsConnected(true);
      } else {
        setActiveProfile(null);
        setSelectedBucket(undefined);
        setIsConnected(false);
      }
    }
  };

  /**
   * Imports saved CDN profiles and keeps the active connection in sync
   */
  const handleImportProfiles = (importedProfiles: S3Profile[]) => {
    const previousActive = activeProfile;
    const updatedProfiles = importProfiles(importedProfiles);
    setProfiles(updatedProfiles);

    const nextActive = getActiveProfile();
    setActiveProfile(nextActive);

    if (!nextActive) {
      if (previousActive) {
        resetBrowserState();
        setSelectedBucket(undefined);
        setIsConnected(false);
      }
      return;
    }

    const activeWasImported = importedProfiles.some(
      (profile) => profile.id === nextActive.id
    );
    const activeIdChanged =
      !previousActive || previousActive.id !== nextActive.id;

    if (activeIdChanged || activeWasImported) {
      resetBrowserState();
      setSelectedBucket(nextActive.bucket);
      setIsConnected(true);
    }
  };

  /**
   * Handles bucket selection change
   * Updates active profile with selected bucket
   */
  const handleBucketSelect = (bucketName: string) => {
    setIsGlobalSearch(false);
    setGlobalSearchResults([]);
    setIsGlobalSearchTruncated(false);
    setSelectedBucket(bucketName);
    if (activeProfile) {
      const updated: S3Profile = { ...activeProfile, bucket: bucketName };
      setActiveProfile(updated);
      setProfiles(saveProfile(updated));
    }
  };

  /**
   * Handles folder navigation
   * Updates prefix and fetches objects for new location
   * @param prefix - New folder prefix
   */
  const handleNavigate = (prefix: string) => {
    setIsGlobalSearch(false);
    setGlobalSearchResults([]);
    setIsGlobalSearchTruncated(false);
    setCurrentPage(1);
    setPageHistory([]);
    fetchObjects(prefix, undefined, false);
  };

  /**
   * Executes recursive global search across subfolders in the active bucket
   */
  const handleGlobalSearch = useCallback(
    async (query: string) => {
      if (!credentials || !selectedBucket) return;
      setIsGlobalSearching(true);
      try {
        const params = new URLSearchParams({
          bucket: selectedBucket,
          prefix: currentPrefix,
          recursive: "true",
          search: query.trim(),
        });

        const response = await fetch(`/api/s3/objects?${params.toString()}`, {
          headers: buildCredentialHeaders(),
        });
        const data = await response.json();

        if (data.objects) {
          const enrichedObjects = data.objects.map((obj: S3Object & { isFolder?: boolean }) => {
            if (!obj.isFolder) {
              const previewUrl = getPublicUrl(selectedBucket, obj.key);
              return { ...obj, previewUrl, imgUrl: previewUrl };
            }
            return { ...obj, previewUrl: null, imgUrl: null };
          });
          setGlobalSearchResults(enrichedObjects);
          setIsGlobalSearchTruncated(Boolean(data.isTruncated));
        }
      } catch (error) {
        console.error("Failed to execute global search:", error);
      } finally {
        setIsGlobalSearching(false);
      }
    },
    [credentials, selectedBucket, currentPrefix, buildCredentialHeaders, getPublicUrl]
  );

  const handleGlobalSearchChange = useCallback(
    (enabled: boolean) => {
      setIsGlobalSearch(enabled);
      if (!enabled) {
        setGlobalSearchResults([]);
        setIsGlobalSearchTruncated(false);
      }
    },
    []
  );

  const handleSortChange = useCallback(() => {
    setCurrentPage(1);
    setPageHistory([]);
    fetchObjects(currentPrefix, undefined, false);
  }, [currentPrefix, fetchObjects]);

  /**
   * Refreshes current folder from first page to keep pagination state in sync.
   */
  const refreshCurrentPrefix = async () => {
    setCurrentPage(1);
    setPageHistory([]);
    await fetchObjects(currentPrefix, undefined, false);
  };

  /**
   * Loads next page of objects
   */
  const handleLoadMore = () => {
    if (continuationToken) {
      // Save current token to page history for going back
      setPageHistory((prev) => [...prev, continuationToken]);
      fetchObjects(currentPrefix, continuationToken, true);
    }
  };

  /**
   * Goes to previous page of objects
   */
  const handlePreviousPage = () => {
    if (pageHistory.length > 0) {
      const newHistory = [...pageHistory];
      newHistory.pop();
      setPageHistory(newHistory);
      setCurrentPage((p) => p - 1);
      
      const prevToken = newHistory[newHistory.length - 1];
      fetchObjects(currentPrefix, prevToken, false);
    } else if (currentPage > 1) {
      setCurrentPage(1);
      fetchObjects(currentPrefix, undefined, false);
    }
  };
  /**
   * Handles file upload to S3
   * @param file - File to upload
   * @param key - S3 object key
   */
  const handleUpload = async (uploads: { file: File; key: string }[]) => {
    if (!credentials || !selectedBucket) return;
    setIsUploading(true);
    setUploadProgress(0);
    completedRef.current = 0;
    const total = uploads.length;
    try {
      const uploadPromises = uploads.map(async ({ file, key }) => {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("key", key);
        formData.append("bucket", selectedBucket);
        formData.append("endpoint", credentials.endpoint);
        formData.append("region", credentials.region);
        formData.append("accessKeyId", credentials.accessKeyId);
        formData.append("secretAccessKey", credentials.secretAccessKey);

        const response = await fetch("/api/s3/objects", {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || `Upload failed for ${key}`);
        }

        completedRef.current += 1;
        setUploadProgress(Math.min(Math.round((completedRef.current / total) * 100), 100));
      });

      const results = await Promise.allSettled(uploadPromises);

      const failedUploads = results
        .filter((result): result is PromiseRejectedResult => result.status === "rejected")
        .map((result) => result.reason);

      if (failedUploads.length > 0) {
        const firstError = failedUploads[0];
        const message = firstError instanceof Error ? firstError.message : "Upload failed";
        throw new Error(
          failedUploads.length === 1
            ? message
            : `${message} (${failedUploads.length} files failed)`
        );
      }

      // Refresh objects list after upload
      await fetchObjects(currentPrefix);
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  };


  /**
   * handle create folder
  */
  const createFolder = async (folderName: string) => {
    if (!credentials || !selectedBucket) {
      console.warn("Missing credentials or bucket");
      return;
    }

    // Ensure folder key ends with '/'
    const folderKey = folderName.endsWith('/') ? folderName : `${folderName}/`;

    setIsUploading(true);
    try {
      // Create a zero-byte "file" to represent the folder
      const emptyFile = new File([''], folderKey, { type: 'application/x-directory' });

      const formData = new FormData();
      formData.append('file', emptyFile);
      formData.append('key', folderKey);
      formData.append('bucket', selectedBucket);
      formData.append('endpoint', credentials.endpoint);
      formData.append('region', credentials.region);
      formData.append('accessKeyId', credentials.accessKeyId);
      formData.append('secretAccessKey', credentials.secretAccessKey);

      const response = await fetch('/api/s3/objects', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Failed to create folder "${folderName}"`);
      }

      // Refresh list after creating folder
      await refreshCurrentPrefix();

      // Optional: show success feedback
      console.log(`Folder created: ${folderKey}`);
    } catch (error) {
      console.error('Error creating folder:', error);
      alert(error instanceof Error ? error.message : "Failed to create folder");
    } finally {
      setIsUploading(false);
    }
  };

  /**
   * Handles object deletion from S3
   * @param key - Key of object to delete
   */
  const handleDelete = async () => {
    if (!credentials || !selectedBucket || !deleteTarget) return;
    setIsDeleting(true);
    try {
      const response = await fetch("/api/s3/objects", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...credentials,
          bucket: selectedBucket,
          key: deleteTarget,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Delete failed");
      }
      // Refresh list after deletion
      await refreshCurrentPrefix();
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  /**
   * Handles renaming an S3 object (copy to new key + delete old key)
   * @param oldKey - Current object key
   * @param newKey - Target object key
   */
  const handleRename = async (oldKey: string, newKey: string) => {
    if (!credentials || !selectedBucket) return;
    const response = await fetch("/api/s3/objects", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...credentials,
        bucket: selectedBucket,
        oldKey,
        newKey,
      }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "Rename failed");
    }
    await fetchObjects(currentPrefix);
  };

  /**
   * Handles file download by opening the public URL
   * @param key - Key of object to download
   */
  const handleDownload = async (key: string) => {
    if (!credentials || !selectedBucket) return;
    const url = getPublicUrl(selectedBucket, key);
    window.open(url, "_blank");
  };

  const handlePreview = async (key: string) => {
    if (!credentials || !selectedBucket) {
      throw new Error("Missing credentials or bucket");
    }

    return getPublicUrl(selectedBucket, key);
  };

  /**
   * Saves a created or edited document file to S3
   */
  const handleSaveDocument = async (
    key: string,
    content: string,
    mimeType: string
  ) => {
    const fileName = key.split("/").pop() || "document";
    const file = new File([content], fileName, { type: mimeType });
    await handleUpload([{ file, key }]);
  };

  /**
   * Loads an existing Markdown file's contents and opens the document editor
   */
  const handleEditMarkdown = async (key: string) => {
    if (!selectedBucket) return;
    try {
      const url = getPublicUrl(selectedBucket, key);
      const response = await fetch(`${url}?t=${Date.now()}`);
      if (!response.ok) {
        throw new Error(`Failed to fetch file (${response.status})`);
      }
      const text = await response.text();
      setDocumentEditor({
        open: true,
        mode: "edit",
        key,
        content: text,
      });
    } catch (error) {
      console.error("Failed to load markdown for editing:", error);
      alert(
        error instanceof Error
          ? error.message
          : "Failed to load markdown file for editing"
      );
    }
  };

  /**
   * Handles new bucket creation
   * @param bucketName - Name for new bucket
   */
  const handleCreateBucket = async (bucketName: string) => {
    if (!credentials) return;
    setIsCreatingBucket(true);
    try {
      const response = await fetch("/api/s3/buckets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...credentials,
          bucketName,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to create bucket");
      }

      // Refresh buckets list
      fetchBuckets();
    } finally {
      setIsCreatingBucket(false);
    }
  };

  /**
   * Handles bucket deletion (empty or force delete)
   * Clears selected bucket and objects if the active bucket was deleted
   */
  const handleDeleteBucket = async (bucketName: string, force = false) => {
    if (!credentials) return;
    const response = await fetch("/api/s3/buckets", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...credentials,
        bucketName,
        force,
      }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "Failed to delete bucket");
    }

    if (selectedBucket === bucketName && activeProfile) {
      setSelectedBucket(undefined);
      setObjects([]);
      setCurrentPrefix("");
      setCurrentPage(1);
      setPageHistory([]);
      setContinuationToken(undefined);
      const updated: S3Profile = { ...activeProfile, bucket: undefined };
      setActiveProfile(updated);
      setProfiles(saveProfile(updated));
    }

    await fetchBuckets();
  };

  /**
   * Fetches object count and total size stats for a bucket
   */
  const handleFetchBucketStats = async (bucketName: string) => {
    if (!credentials) {
      throw new Error("Missing credentials");
    }
    const response = await fetch(
      `/api/s3/buckets/stats?bucket=${encodeURIComponent(bucketName)}`,
      { headers: buildCredentialHeaders() }
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || "Failed to fetch bucket stats");
    }
    return data as { objectCount: number; totalSize: number; truncated: boolean };
  };

  /**
   * Handles disconnect/logout
   * Disconnects active session while preserving saved CDN profiles for 1-click reconnect
   */
  const handleDisconnect = () => {
    setActiveProfileId(null);
    setActiveProfile(null);
    setIsConnected(false);
    setSelectedBucket(undefined);
    resetBrowserState();
  };

  if (!mounted) {
    return (
      <main className="classic-setup">
        <p className="classic-window p-4" role="status">Loading connection…</p>
      </main>
    );
  }

  // Show profile form or saved profiles chooser if disconnected or adding/editing a profile
  if (!isConnected || formMode !== null) {
    const showSavedChooser = !isConnected && formMode === null && profiles.length > 0;

    return (
      <main className="classic-setup">
        <div className="w-full max-w-lg space-y-3">
          {showSavedChooser ? (
            <Card className="classic-window w-full">
              <CardHeader className="classic-title-bar">
                <CardTitle><h2>Select CDN Profile</h2></CardTitle>
              </CardHeader>
              <CardContent className="classic-credentials-content space-y-3 pt-4">
                <p className="text-sm text-muted-foreground">
                  Choose a saved CDN profile to connect, or add a new CDN connection.
                </p>
                <div className="flex flex-col gap-2">
                  {profiles.map((profile) => (
                    <div
                      key={profile.id}
                      className="flex items-center justify-between gap-2 rounded-md border bg-background p-3"
                    >
                      <button
                        type="button"
                        onClick={() => handleSwitchProfile(profile.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left hover:opacity-80"
                      >
                        <Server className="h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">
                            {profile.name}
                          </div>
                          <div className="truncate font-mono text-xs text-muted-foreground">
                            {profile.publicUrlBase || profile.endpoint}
                          </div>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleSwitchProfile(profile.id)}
                        >
                          Connect
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          title="Delete profile"
                          onClick={() => handleDeleteProfile(profile.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                <Button
                  type="button"
                  className="w-full"
                  onClick={() => {
                    setEditingProfile(null);
                    setFormMode("add");
                  }}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Add New CDN Profile
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              <CredentialsForm
                mode={formMode === "edit" ? "edit" : "create"}
                initialProfile={formMode === "edit" ? editingProfile : null}
                onSave={handleSaveProfile}
                onTest={testConnection}
              />
              {(isConnected || profiles.length > 0) && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFormMode(null);
                    setEditingProfile(null);
                  }}
                >
                  Cancel
                </Button>
              )}
            </>
          )}
        </div>
      </main>
    );
  }

  // Main application view
  return (
    <div>
      <main className="classic-workspace classic-window">
        <header className="classic-title-bar">
          <h2>Object Storage</h2>
        </header>
        <div className="classic-command-bar">
          <ProfileSwitcher
            profiles={profiles}
            activeProfile={activeProfile}
            onSelectProfile={handleSwitchProfile}
            onAddProfile={() => {
              setEditingProfile(null);
              setFormMode("add");
            }}
            onEditProfile={(profile) => {
              setEditingProfile(profile);
              setFormMode("edit");
            }}
            onDeleteProfile={handleDeleteProfile}
            onImportProfiles={handleImportProfiles}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setEditingProfile(activeProfile);
              setFormMode("edit");
            }}
          >
            <Settings aria-hidden="true" />
            Settings
          </Button>
          <Button variant="ghost" size="sm" onClick={handleDisconnect}>
            <LogOut aria-hidden="true" />
            Disconnect
          </Button>
        </div>
        <div className="classic-workspace-body">
          <Card className="classic-bucket-panel">
            <CardContent className="p-3">
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <BucketSelector
                  buckets={buckets}
                  selectedBucket={selectedBucket}
                  onSelect={handleBucketSelect}
                  isLoading={isBucketsLoading}
                />

                <CreateBucketDialog
                  onCreate={handleCreateBucket}
                  isCreating={isCreatingBucket}
                />
                <ManageBucketsDialog
                  buckets={buckets}
                  selectedBucket={selectedBucket}
                  onSelectBucket={handleBucketSelect}
                  onDeleteBucket={handleDeleteBucket}
                  onFetchStats={handleFetchBucketStats}
                  isLoading={isBucketsLoading}
                />
                <Button variant="outline" onClick={fetchBuckets} disabled={isBucketsLoading}>
                  <RefreshCw className={isBucketsLoading ? "animate-spin" : undefined} />
                  Refresh
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Asset browser */}
          {selectedBucket && (
            <Card className="classic-file-panel">
              <CardHeader className="classic-file-toolbar">
                <CardTitle className="min-w-0 break-all">
                  <h3>{selectedBucket}</h3>
                </CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => fetchObjects(currentPrefix)}
                    disabled={isObjectsLoading}
                  >
                    <RefreshCw
                      className={`mr-2 h-4 w-4 ${isObjectsLoading ? "animate-spin" : ""}`}
                    />
                    Refresh
                  </Button>
                  {/* Create Folder Button */}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={async () => {
                      const folderName = prompt("Enter folder name:");
                      if (folderName?.trim()) {
                        await createFolder(`${currentPrefix}${folderName.trim()}`);
                      }
                    }}
                    disabled={isUploading || isObjectsLoading}
                  >
                    <FolderPlus className="mr-2 h-4 w-4" />
                    New Folder
                  </Button>
                  {/* Create Document Button */}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDocumentEditor({
                        open: true,
                        mode: "create",
                      })
                    }
                    disabled={isUploading || isObjectsLoading}
                  >
                    <FilePlus2 className="mr-2 h-4 w-4" />
                    New Document
                  </Button>
                  <UploadDialog
                    currentPrefix={currentPrefix}
                    onUpload={handleUpload}
                    isUploading={isUploading}
                    uploadProgress={uploadProgress}
                  />
                </div>
              </CardHeader>
              <CardContent className="p-3 sm:p-4">
                <AssetTable
                  objects={isGlobalSearch ? globalSearchResults : objects}
                  currentPrefix={currentPrefix}
                  onNavigate={handleNavigate}
                  onDelete={(key) => setDeleteTarget(key)}
                  onDownload={handleDownload}
                  onPreview={handlePreview}
                  onRename={handleRename}
                  onMove={(key) => setMoveTarget(key)}
                  onEditMarkdown={handleEditMarkdown}
                  onSortChange={handleSortChange}
                  isGlobalSearch={isGlobalSearch}
                  onGlobalSearchChange={handleGlobalSearchChange}
                  onGlobalSearch={handleGlobalSearch}
                  isGlobalSearchTruncated={isGlobalSearchTruncated}
                  isLoading={isGlobalSearch ? isGlobalSearching : isObjectsLoading}
                  pagination={{
                    hasMore: isGlobalSearch ? false : hasMore,
                    continuationToken,
                    onLoadMore: handleLoadMore,
                    onPrevious: handlePreviousPage,
                    canGoPrevious: isGlobalSearch ? false : currentPage > 1,
                    currentPage: isGlobalSearch ? 1 : currentPage,
                    perPage,
                    onPerPage: handlePerPageChange
                  }}
                />
              </CardContent>
            </Card>
          )}
        </div>
        <footer className="classic-status">
          <span className="classic-status-light" aria-hidden="true" />
          <span className="break-all">Connected to {credentials?.endpoint}</span>
          <span>Region {credentials?.region}</span>
        </footer>
      </main>

      {/* Delete confirmation dialog */}
      <DeleteDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        objectKey={deleteTarget || ""}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
      />

      {/* Move dialog */}
      <MoveDialog
        open={moveTarget !== null}
        onOpenChange={(open) => !open && setMoveTarget(null)}
        objectKey={moveTarget || ""}
        onConfirm={async (oldKey, newKey) => {
          setIsMoving(true);
          try {
            await handleRename(oldKey, newKey);
            setMoveTarget(null);
          } finally {
            setIsMoving(false);
          }
        }}
        isMoving={isMoving}
      />

      {/* Document creator / editor dialog */}
      <DocumentEditorDialog
        open={documentEditor.open}
        onOpenChange={(open) =>
          setDocumentEditor((prev) => ({ ...prev, open }))
        }
        currentPrefix={currentPrefix}
        mode={documentEditor.mode}
        initialKey={documentEditor.key}
        initialContent={documentEditor.content}
        onSave={handleSaveDocument}
        isSaving={isUploading}
      />
    </div>
  );
}
