"use client";

import { useState } from "react";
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
  Server,
  ChevronDown,
  Check,
  Plus,
  Settings2,
  Pencil,
  Trash2,
} from "lucide-react";

interface ProfileSwitcherProps {
  profiles: S3Profile[];
  activeProfile: S3Profile | null;
  onSelectProfile: (profileId: string) => void;
  onAddProfile: () => void;
  onEditProfile: (profile: S3Profile) => void;
  onDeleteProfile: (profileId: string) => void;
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
}: ProfileSwitcherProps) {
  const [manageOpen, setManageOpen] = useState(false);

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
            onClick={() => setManageOpen(true)}
            className="cursor-pointer"
          >
            <Settings2 className="mr-2 h-4 w-4" />
            Manage Profiles
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={manageOpen} onOpenChange={setManageOpen}>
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

          <div className="flex justify-end border-t pt-3">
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
        </DialogContent>
      </Dialog>
    </>
  );
}
