"use client";

import { useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import type { S3Profile } from "@/lib/types";
import {
  MAX_PROFILE_IMPORT_BYTES,
  parseProfileExport,
  serializeProfileExport,
} from "@/lib/profile-transfer";
import {
  Server,
  ChevronDown,
  Check,
  Plus,
  Settings2,
  Pencil,
  Trash2,
  Download,
  Upload,
  Loader2,
} from "lucide-react";

interface ProfileSwitcherProps {
  profiles: S3Profile[];
  activeProfile: S3Profile | null;
  onSelectProfile: (profileId: string) => void;
  onAddProfile: () => void;
  onEditProfile: (profile: S3Profile) => void;
  onDeleteProfile: (profileId: string) => void;
  onImportProfiles: (profiles: S3Profile[]) => void;
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/**
 * ProfileSwitcher Component
 * Header dropdown to switch between saved S3/CDN profiles and manage them.
 */
export function ProfileSwitcher({
  profiles,
  activeProfile,
  onSelectProfile,
  onAddProfile,
  onEditProfile,
  onDeleteProfile,
  onImportProfiles,
}: ProfileSwitcherProps) {
  const [manageOpen, setManageOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [transferMessage, setTransferMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExportProfiles = () => {
    if (profiles.length === 0) return;

    setTransferMessage(null);
    const blob = new Blob([serializeProfileExport(profiles)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cdn-profiles-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setTransferMessage({
      type: "success",
      text: `Exported ${profiles.length} profile${profiles.length === 1 ? "" : "s"}.`,
    });
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setTransferMessage(null);
    if (file.size > MAX_PROFILE_IMPORT_BYTES) {
      setTransferMessage({
        type: "error",
        text: "Import file is too large (maximum 1 MB).",
      });
      return;
    }

    setIsImporting(true);
    try {
      const imported = parseProfileExport(await file.text());
      onImportProfiles(imported);
      setTransferMessage({
        type: "success",
        text: `Imported ${imported.length} profile${imported.length === 1 ? "" : "s"}.`,
      });
    } catch (error) {
      setTransferMessage({
        type: "error",
        text:
          error instanceof Error ? error.message : "Could not import profiles.",
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="gap-2">
            <Server className="h-4 w-4 text-primary" />
            <span className="max-w-[140px] truncate font-medium">
              {activeProfile?.name || "Select CDN"}
            </span>
            <ChevronDown className="h-3.5 w-3.5 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="text-xs text-muted-foreground">
            Saved CDN Profiles ({profiles.length})
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          {profiles.map((profile) => {
            const isActive = profile.id === activeProfile?.id;
            return (
              <DropdownMenuItem
                key={profile.id}
                onClick={() => {
                  if (!isActive) onSelectProfile(profile.id);
                }}
                className="flex cursor-pointer items-center justify-between gap-2"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">
                    {profile.name}
                  </span>
                  <span className="truncate font-mono text-[11px] text-muted-foreground">
                    {getHostname(profile.publicUrlBase || profile.endpoint)}
                  </span>
                </div>
                {isActive && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </DropdownMenuItem>
            );
          })}

          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={onAddProfile}
            className="cursor-pointer font-medium text-primary"
          >
            <Plus className="mr-2 h-4 w-4" />
            Add New CDN Profile
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              setTransferMessage(null);
              setManageOpen(true);
            }}
            className="cursor-pointer"
          >
            <Settings2 className="mr-2 h-4 w-4" />
            Manage Profiles
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog
        open={manageOpen}
        onOpenChange={(open) => {
          setManageOpen(open);
          if (!open) setTransferMessage(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Manage CDN Profiles</DialogTitle>
            <DialogDescription>
              Switch, edit, or remove your saved S3/CDN connection profiles.
            </DialogDescription>
          </DialogHeader>

          <div className="flex max-h-[55vh] flex-col gap-2 overflow-y-auto py-2">
            {profiles.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No saved CDN profiles yet.
              </p>
            ) : (
              profiles.map((profile) => {
                const isActive = profile.id === activeProfile?.id;
                return (
                  <div
                    key={profile.id}
                    className="flex items-center justify-between gap-3 rounded-md border p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold">
                          {profile.name}
                        </span>
                        {isActive && (
                          <Badge variant="secondary" className="text-[10px]">
                            Active
                          </Badge>
                        )}
                      </div>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        API: {getHostname(profile.endpoint)} · Region: {profile.region}
                      </p>
                      {profile.publicUrlBase && (
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          CDN: {profile.publicUrlBase}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {!isActive && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 px-2 text-xs"
                          onClick={() => {
                            onSelectProfile(profile.id);
                            setManageOpen(false);
                          }}
                        >
                          Connect
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        title="Edit profile"
                        onClick={() => {
                          setManageOpen(false);
                          onEditProfile(profile);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:text-destructive"
                        title="Delete profile"
                        onClick={() => onDeleteProfile(profile.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex flex-col gap-3 border-t pt-3">
            <p className="text-xs text-muted-foreground">
              Exported JSON includes secret access keys in plain text. Store it
              securely and delete it after import.
            </p>
            {transferMessage && (
              <p
                role={transferMessage.type === "error" ? "alert" : "status"}
                className={
                  transferMessage.type === "error"
                    ? "text-xs text-destructive"
                    : "text-xs text-green-600 dark:text-green-400"
                }
              >
                {transferMessage.text}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportProfiles}
                  disabled={profiles.length === 0}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Export JSON
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isImporting}
                >
                  {isImporting ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="mr-2 h-4 w-4" />
                  )}
                  Import JSON
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  aria-label="Import CDN profiles JSON file"
                  onChange={handleImportFile}
                />
              </div>
              <Button
                type="button"
                onClick={() => {
                  setManageOpen(false);
                  onAddProfile();
                }}
              >
                <Plus className="mr-2 h-4 w-4" />
                Add New CDN Profile
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
