import type { PostRow } from "@/lib/posts";
import { text } from "@/lib/text";

export const titleOf = (post: Pick<PostRow, "topic" | "type">) => post.topic ?? `${text.postTypes[post.type].one}, no topic yet`;
