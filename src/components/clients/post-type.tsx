import { CircleDashed, Clapperboard, Images, Image as Picture, Shapes, type LucideIcon } from "lucide-react";
import { POST_TYPES, type Package, type PostType } from "@/lib/cycles";
import { text } from "@/lib/text";

export const TYPE_ICON: Record<PostType, LucideIcon> = {
  post: Picture,
  reel: Clapperboard,
  carousel: Images,
  story: CircleDashed,
  other: Shapes,
};

export const typeCount = (type: PostType, count: number) =>
  `${count} ${(count === 1 ? text.postTypes[type].one : text.postTypes[type].many).toLowerCase()}`;

/** "8 posts, 4 reels, 1 carousel" with icons. */
export function PackageList({ pack }: { pack: Package }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5">
      {POST_TYPES.filter((type) => pack[type]).map((type) => {
        const Icon = TYPE_ICON[type];
        return (
          <li key={type} className="flex items-center gap-2 font-medium">
            <Icon className="size-4.5 text-ink-faint" aria-hidden />
            {typeCount(type, pack[type]!)}
          </li>
        );
      })}
    </ul>
  );
}
