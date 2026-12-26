"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { announceChange } from "@/components/app/live";
import { api, messageOf } from "@/lib/api";
import type { PostChange, PostRow } from "@/lib/posts";
import type { PostStatus } from "@/lib/status";
import { text } from "@/lib/text";
import { MoveDialog } from "./move-dialog";
import { SendDialog } from "./send-dialog";

export type PostActions = {
  /** Saves fields straight away and shows the result before the server answers. */
  change: (post: PostRow, change: PostChange, shown?: Partial<PostRow>) => void;
  /** Moves a post to a status. Asks for a comment or link first when the status needs one. */
  move: (post: PostRow, to: PostStatus) => void;
  /** The tick in the sheet. Saves at once, without asking for anything. */
  tick: (post: PostRow, posted: boolean) => void;
};

export function usePosts(server: PostRow[]): { posts: PostRow[]; actions: PostActions; dialog: ReactNode } {
  const [posts, setPosts] = useState(server);
  const [last, setLast] = useState(server);
  if (server !== last) {
    setLast(server);
    setPosts(server);
  }
  const [asking, setAsking] = useState<{ post: PostRow; to: "changes_needed" | "posted" | "sent_to_client" }>();

  // The newest saved copy of each post, so quick edits in a row do not trip over each other.
  const saved = useRef(new Map<string, PostRow>());
  useEffect(() => {
    saved.current = new Map(server.map((post) => [post.id, post]));
  }, [server]);
  const queue = useRef(new Map<string, Promise<unknown>>());

  const show = (id: string, patch: Partial<PostRow>) =>
    setPosts((all) => all.map((post) => (post.id === id ? { ...post, ...patch } : post)));

  function send(post: PostRow, patch: Partial<PostRow>, request: (newest: PostRow) => Promise<{ post: PostRow }>): Promise<boolean> {
    show(post.id, patch);
    const work = async () => {
      const newest = saved.current.get(post.id) ?? post;
      try {
        const answer = await request(newest);
        saved.current.set(post.id, answer.post);
        show(post.id, answer.post);
        return true;
      } catch (error) {
        show(post.id, newest);
        toast.error(messageOf(error));
        return false;
      } finally {
        announceChange();
      }
    };
    const next = (queue.current.get(post.id) ?? Promise.resolve()).then(work);
    queue.current.set(post.id, next);
    return next;
  }

  const setStatus = (post: PostRow, to: PostStatus, extra: { comment?: string; liveUrl?: string } = {}) =>
    send(post, { status: to, since: new Date().toISOString() }, () =>
      api("POST", `/api/posts/${post.id}/status`, { from: post.status, to, ...extra }),
    ).then((done) => {
      if (done) toast.success(`Moved to ${text.status[to]}`);
    });

  return {
    posts,
    actions: {
      change: (post, change, shown = {}) =>
        void send(post, shown, (newest) => api("PATCH", `/api/posts/${post.id}`, { change, seen: newest.seen })),
      tick: (post, posted) => void setStatus(post, posted ? "posted" : post.assetUrl ? "internal_review" : "idea"),
      move: (post, to) => {
        // Any other status moved to "Sent to client" is a correction, so nothing is sent.
        if (to === "sent_to_client" && post.status === "internal_review") setAsking({ post, to });
        else if (to === "changes_needed" || to === "posted") setAsking({ post, to });
        else void setStatus(post, to);
      },
    },
    dialog: asking && (asking.to === "sent_to_client" ? (
      <SendDialog
        ids={[asking.post.id]}
        onClose={() => setAsking(undefined)}
        onByHand={() => void setStatus(asking.post, "sent_to_client")}
      />
    ) : (
      <MoveDialog
        to={asking.to}
        count={1}
        liveUrl={asking.post.liveUrl}
        onClose={() => setAsking(undefined)}
        onConfirm={(extra) => {
          setAsking(undefined);
          void setStatus(asking.post, asking.to, extra);
        }}
      />
    )),
  };
}
