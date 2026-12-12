"use client";

import React, { useEffect, useState } from "react";
import {
  Users,
  UserPlus,
  CheckCircle2,
  XCircle,
  Trash2,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PlatformIcon } from "@/components/platforms/PlatformBadge";
import { useToast } from "@/components/ui/toast";
import type { PostWithRelations, WorkspaceMemberWithUser, WorkspaceRole } from "@/lib/db/types";
import { formatDateTime } from "@/lib/utils";

export default function TeamAndApprovalsPage() {
  const { toast } = useToast();
  const [members, setMembers] = useState<WorkspaceMemberWithUser[]>([]);
  const [pending, setPending] = useState<PostWithRelations[]>([]);
  const [loading, setLoading] = useState(true);

  const [showInvite, setShowInvite] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "editor" | "viewer">("editor");
  const [inviting, setInviting] = useState(false);

  const loadTeam = async () => {
    try {
      const res = await fetch("/api/settings/team");
      const data = await res.json();
      setMembers(data.members || []);
      setPending(data.pendingApprovals || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTeam();
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviting(true);
    try {
      const res = await fetch("/api/settings/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: inviteName,
          email: inviteEmail,
          role: inviteRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Invite failed", description: data.error, variant: "error" });
        return;
      }
      toast({ title: `${inviteName} added as ${inviteRole}`, variant: "success" });
      setInviteName("");
      setInviteEmail("");
      setShowInvite(false);
      await loadTeam();
    } finally {
      setInviting(false);
    }
  };

  const handleRoleChange = async (memberId: string, role: WorkspaceRole) => {
    const res = await fetch(`/api/settings/team/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      toast({ title: "Member role updated", variant: "success" });
      await loadTeam();
    }
  };

  const handleRemoveMember = async (memberId: string, name: string) => {
    if (!confirm(`Remove ${name} from workspace?`)) return;
    const res = await fetch(`/api/settings/team/${memberId}`, { method: "DELETE" });
    if (res.ok) {
      toast({ title: "Member removed", variant: "info" });
      await loadTeam();
    }
  };

  const handleApproval = async (postId: string, action: "approve" | "reject") => {
    const note =
      action === "reject"
        ? window.prompt("Optional feedback for the editor:") || "Needs edits"
        : undefined;
    const res = await fetch(`/api/posts/${postId}/approval`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, note }),
    });
    if (res.ok) {
      toast({
        title: action === "approve" ? "Approved & queued for publishing" : "Returned to editor",
        variant: action === "approve" ? "success" : "info",
      });
      await loadTeam();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Team &amp; Approval Workflow</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review editor drafts before publishing and manage workspace roles.
          </p>
        </div>
        <Button onClick={() => setShowInvite(true)}>
          <UserPlus className="h-4 w-4" />
          Invite Member
        </Button>
      </div>

      {/* Pending Approvals Queue */}
      <div className="rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Pending Approvals</h2>
          </div>
          <Badge variant={pending.length > 0 ? "warning" : "secondary"}>
            {pending.length} awaiting review
          </Badge>
        </div>

        {loading ? (
          <div className="p-6 text-xs text-muted-foreground">Loading review queue...</div>
        ) : pending.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No posts waiting for approval. Editors can submit posts for review from Create Post.
          </div>
        ) : (
          <div className="divide-y">
            {pending.map((post) => (
              <div
                key={post.id}
                className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="warning">Pending Approval</Badge>
                    <span className="text-xs text-muted-foreground">
                      Target: {formatDateTime(post.scheduledAt)}
                    </span>
                    <div className="flex items-center gap-1">
                      {post.postChannels.map((pc) =>
                        pc.channel ? (
                          <PlatformIcon
                            key={pc.id}
                            platform={pc.channel.platform}
                            className="h-5 w-5"
                          />
                        ) : null
                      )}
                    </div>
                  </div>
                  <p className="line-clamp-2 text-sm text-foreground">{post.caption}</p>
                  {post.approvalNote && (
                    <p className="text-xs text-muted-foreground">{post.approvalNote}</p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleApproval(post.id, "reject")}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Request Changes
                  </Button>
                  <Button size="sm" onClick={() => void handleApproval(post.id, "approve")}>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve to Queue
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Team Members */}
      <div className="rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">Workspace Members ({members.length})</h2>
          </div>
        </div>
        <div className="divide-y">
          {members.map((m) => (
            <div
              key={m.id}
              className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-sm font-semibold">{m.userName}</p>
                <p className="text-xs text-muted-foreground">{m.userEmail}</p>
              </div>
              <div className="flex items-center gap-2">
                {m.role === "owner" ? (
                  <Badge>Owner</Badge>
                ) : (
                  <>
                    <Select
                      value={m.role}
                      onChange={(e) =>
                        void handleRoleChange(m.id, e.target.value as WorkspaceRole)
                      }
                      className="h-8 w-28 text-xs capitalize"
                    >
                      <option value="admin">Admin</option>
                      <option value="editor">Editor</option>
                      <option value="viewer">Viewer</option>
                    </Select>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive"
                      onClick={() => void handleRemoveMember(m.id, m.userName)}
                      title="Remove member"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Invite Modal */}
      <Modal
        open={showInvite}
        onClose={() => setShowInvite(false)}
        title="Invite Team Member"
        description="Assign Editor to draft posts for review, or Admin to approve and publish."
      >
        <form onSubmit={handleInvite} className="space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium">Name</label>
            <Input
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Sam Taylor"
              required
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Email</label>
            <Input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="sam@studio.com"
              required
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Role</label>
            <Select
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(e.target.value as "admin" | "editor" | "viewer")
              }
            >
              <option value="editor">Editor (Create drafts &amp; submit for approval)</option>
              <option value="admin">Admin (Approve posts, connect channels, manage keys)</option>
              <option value="viewer">Viewer (Read-only analytics &amp; calendar)</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setShowInvite(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={inviting}>
              {inviting ? "Adding..." : "Add to Workspace"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
