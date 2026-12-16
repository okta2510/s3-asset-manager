"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { buildPublicUrl } from "@/lib/s3-storage";
import type { S3Credentials, S3Profile } from "@/lib/types";

interface CredentialsFormProps {
  /** Initial profile to populate the form (for editing) */
  initialProfile?: S3Profile | null;
  /** Backwards-compatible fallback if credentials are passed directly */
  initialCredentials?: S3Credentials | null;
  /** Create a new profile or edit an existing one */
  mode?: "create" | "edit";
  /** Callback function called when profile is successfully saved */
  onSave: (profile: S3Profile) => void;
  /** Callback function called when connection test is requested */
  onTest: (credentials: S3Credentials) => Promise<boolean>;
  /** Whether the form is currently in a loading state */
  isLoading?: boolean;
}

function generateProfileId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `profile-${Date.now()}`;
}

/**
 * CredentialsForm Component
 * Renders a form for creating or editing a saved S3/CDN profile.
 */
export function CredentialsForm({
  initialProfile,
  initialCredentials,
  mode = "create",
  onSave,
  onTest,
  isLoading = false,
}: CredentialsFormProps) {
  const seed = initialProfile ?? initialCredentials;

  const [name, setName] = useState(initialProfile?.name || "");
  const [endpoint, setEndpoint] = useState(seed?.endpoint || "");
  const [region, setRegion] = useState(seed?.region || "");
  const [accessKeyId, setAccessKeyId] = useState(seed?.accessKeyId || "");
  const [secretAccessKey, setSecretAccessKey] = useState(
    seed?.secretAccessKey || ""
  );
  const [publicUrlBase, setPublicUrlBase] = useState(
    initialProfile?.publicUrlBase || ""
  );
  const [publicUrlIncludeBucket, setPublicUrlIncludeBucket] = useState(
    initialProfile?.publicUrlIncludeBucket !== false
  );

  const [testStatus, setTestStatus] = useState<
    "idle" | "testing" | "success" | "error"
  >("idle");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const nextSeed = initialProfile ?? initialCredentials;
    setName(initialProfile?.name || "");
    setEndpoint(nextSeed?.endpoint || "");
    setRegion(nextSeed?.region || "");
    setAccessKeyId(nextSeed?.accessKeyId || "");
    setSecretAccessKey(nextSeed?.secretAccessKey || "");
    setPublicUrlBase(initialProfile?.publicUrlBase || "");
    setPublicUrlIncludeBucket(initialProfile?.publicUrlIncludeBucket !== false);
    setTestStatus("idle");
    setErrorMessage("");
  }, [initialProfile, initialCredentials, mode]);

  const credentialsChangedFromInitial =
    mode === "edit" && initialProfile
      ? endpoint !== initialProfile.endpoint ||
        region !== initialProfile.region ||
        accessKeyId !== initialProfile.accessKeyId ||
        secretAccessKey !== initialProfile.secretAccessKey
      : true;

  const resetTestState = () => {
    setTestStatus("idle");
    setErrorMessage("");
  };

  const handleTestConnection = async () => {
    setTestStatus("testing");
    setErrorMessage("");

    try {
      const success = await onTest({
        endpoint: endpoint.trim(),
        region: region.trim(),
        accessKeyId: accessKeyId.trim(),
        secretAccessKey: secretAccessKey.trim(),
        bucket: initialProfile?.bucket || initialCredentials?.bucket,
      });
      setTestStatus(success ? "success" : "error");
      if (!success) {
        setErrorMessage("Failed to connect. Please check your credentials.");
      }
    } catch (error) {
      setTestStatus("error");
      setErrorMessage(
        error instanceof Error ? error.message : "Connection failed"
      );
    }
  };

  const canSave =
    name.trim() !== "" &&
    endpoint.trim() !== "" &&
    region.trim() !== "" &&
    accessKeyId.trim() !== "" &&
    secretAccessKey.trim() !== "" &&
    (testStatus === "success" ||
      (mode === "edit" && !credentialsChangedFromInitial));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;

    const trimmedEndpoint = endpoint.trim();
    const profile: S3Profile = {
      id:
        mode === "edit" && initialProfile?.id
          ? initialProfile.id
          : generateProfileId(),
      name: name.trim(),
      endpoint: trimmedEndpoint,
      region: region.trim(),
      accessKeyId: accessKeyId.trim(),
      secretAccessKey: secretAccessKey.trim(),
      bucket:
        mode === "edit"
          ? initialProfile?.bucket
          : initialCredentials?.bucket,
      publicUrlBase: publicUrlBase.trim() || trimmedEndpoint,
      publicUrlIncludeBucket,
    };

    onSave(profile);
  };

  const isCredentialsValid = () => {
    return (
      endpoint.trim() !== "" &&
      region.trim() !== "" &&
      accessKeyId.trim() !== "" &&
      secretAccessKey.trim() !== ""
    );
  };

  const previewUrl = buildPublicUrl(
    {
      endpoint: endpoint.trim() || "https://nos.jkt-1.neo.id",
      publicUrlBase: publicUrlBase.trim(),
      publicUrlIncludeBucket,
    },
    "my-bucket",
    "images/photo.webp"
  );

  return (
    <Card className="classic-window w-full max-w-lg">
      <CardHeader className="classic-title-bar">
        <CardTitle>
          <h2>
            {mode === "edit" ? "Edit CDN Profile" : "Add S3 / CDN Profile"}
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="classic-credentials-content">
        <CardDescription className="mb-5">
          {mode === "edit"
            ? "Update profile details, credentials, or custom CDN public URL."
            : "Save an S3-compatible CDN profile to switch between multiple providers anytime."}
        </CardDescription>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Profile Name field */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="profileName">Profile Name</Label>
            <Input
              id="profileName"
              type="text"
              placeholder="e.g. NEO Production, Cloudflare R2"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setErrorMessage("");
              }}
              required
            />
          </div>

          {/* Endpoint URL field */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="endpoint">S3 Endpoint URL</Label>
            <Input
              id="endpoint"
              type="url"
              placeholder="https://s3.amazonaws.com"
              value={endpoint}
              onChange={(e) => {
                setEndpoint(e.target.value);
                resetTestState();
              }}
              required
            />
            <p className="text-xs text-muted-foreground">
              The S3-compatible API endpoint (e.g., NEO, Cloudflare R2, MinIO, AWS S3)
            </p>
          </div>

          {/* Region field */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="region">Region</Label>
            <Input
              id="region"
              type="text"
              placeholder="us-east-1 or auto"
              value={region}
              onChange={(e) => {
                setRegion(e.target.value);
                resetTestState();
              }}
              required
            />
          </div>

          {/* Access Key ID field */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="accessKeyId">Access Key ID</Label>
            <Input
              id="accessKeyId"
              type="text"
              placeholder="AKIAIOSFODNN7EXAMPLE"
              value={accessKeyId}
              onChange={(e) => {
                setAccessKeyId(e.target.value);
                resetTestState();
              }}
              required
            />
          </div>

          {/* Secret Access Key field */}
          <div className="flex flex-col gap-2">
            <Label htmlFor="secretAccessKey">Secret Access Key</Label>
            <Input
              id="secretAccessKey"
              type="password"
              placeholder="Enter your secret key"
              value={secretAccessKey}
              onChange={(e) => {
                setSecretAccessKey(e.target.value);
                resetTestState();
              }}
              required
            />
          </div>

          {/* Public / CDN Base URL field */}
          <div className="flex flex-col gap-2 rounded-md border bg-muted/30 p-3">
            <Label htmlFor="publicUrlBase">Public / CDN Base URL (Optional)</Label>
            <Input
              id="publicUrlBase"
              type="url"
              placeholder={endpoint || "https://cdn.example.com"}
              value={publicUrlBase}
              onChange={(e) => setPublicUrlBase(e.target.value)}
            />
            <div className="flex items-start gap-2 pt-1">
              <Checkbox
                id="publicUrlIncludeBucket"
                checked={publicUrlIncludeBucket}
                onCheckedChange={(checked) =>
                  setPublicUrlIncludeBucket(checked === true)
                }
              />
              <label
                htmlFor="publicUrlIncludeBucket"
                className="cursor-pointer text-xs text-muted-foreground"
              >
                Include bucket name in public URL (uncheck for bucket-bound custom CDN domains)
              </label>
            </div>
            <p className="truncate font-mono text-[11px] text-muted-foreground">
              Preview: {previewUrl}
            </p>
          </div>

          {/* Error message display */}
          {errorMessage && (
            <p className="text-sm text-destructive">{errorMessage}</p>
          )}

          {/* Success message display */}
          {testStatus === "success" && (
            <p className="text-sm text-green-600">
              Connection successful! You can now save this profile.
            </p>
          )}

          {/* Action buttons */}
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={handleTestConnection}
              disabled={
                !isCredentialsValid() || isLoading || testStatus === "testing"
              }
              className="flex-1 bg-transparent"
            >
              {testStatus === "testing" ? "Testing..." : "Test Connection"}
            </Button>
            <Button
              type="submit"
              disabled={!canSave || isLoading}
              className="flex-1"
            >
              {isLoading
                ? "Saving..."
                : mode === "edit"
                  ? "Save Changes"
                  : "Save & Connect"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
