import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientLogo } from "@/components/clients/client-logo";
import { titleOf } from "@/components/posts/title";
import { PostPanel } from "@/components/posts/post-panel";
import { today } from "@/lib/dates";
import { managesPosts } from "@/lib/roles";
import { isId } from "@/server/http";
import { getPost, listChoices } from "@/server/posts";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Post" };

export default async function PostPage({ params }: PageProps<"/posts/[id]">) {
  const member = await requireMember();
  const { id } = await params;
  const post = isId(id) ? await getPost(member, id) : null;
  if (!post) notFound();
  const manages = managesPosts(member.roles);
  const people = manages ? (await listChoices(member)).people : [];
  return (
    <article className="mx-auto max-w-3xl rounded-3xl border bg-surface p-4 sm:p-8">
      <header className="mb-3 flex items-center gap-4">
        <ClientLogo name={post.clientName} logo={post.clientLogo} className="size-14 rounded-2xl" />
        <div className="min-w-0">
          {manages ? (
            <Link href={`/clients/${post.clientId}`} className="inline-flex min-h-11 items-center font-medium text-ink-soft underline-offset-4 hover:underline">
              {post.clientName}
            </Link>
          ) : (
            <p className="font-medium text-ink-soft">{post.clientName}</p>
          )}
          <h1 className="text-2xl leading-tight font-bold break-words">{titleOf(post)}</h1>
        </div>
      </header>
      <PostPanel id={id} initial={post} manages={manages} people={people} now={today()} />
    </article>
  );
}
