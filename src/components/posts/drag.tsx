"use client";

import { DndContext, DragOverlay, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { useState, type ReactNode } from "react";
import type { PostRow } from "@/lib/posts";
import { cn } from "@/lib/utils";

/**
 * Dragging is an extra for mouse and touch. Every move it makes can also be done with
 * the status menu or date button, which work by keyboard.
 */
export function DragArea({ id, posts, onDrop, preview, children }: {
  id: string;
  posts: PostRow[];
  onDrop: (post: PostRow, target: string) => void;
  preview: (post: PostRow) => ReactNode;
  children: ReactNode;
}) {
  const [active, setActive] = useState<string>();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );
  const dragged = posts.find((post) => post.id === active);
  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={(event) => setActive(String(event.active.id))}
      onDragCancel={() => setActive(undefined)}
      onDragEnd={(event) => {
        setActive(undefined);
        const post = posts.find((item) => item.id === event.active.id);
        if (post && event.over) onDrop(post, String(event.over.id));
      }}
    >
      {children}
      <DragOverlay dropAnimation={null}>{dragged && <div className="rotate-2 cursor-grabbing drop-shadow-xl">{preview(dragged)}</div>}</DragOverlay>
    </DndContext>
  );
}

export function Draggable({ id, children }: { id: string; children: ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id });
  return (
    <div ref={setNodeRef} {...listeners} className={cn("cursor-grab touch-manipulation select-none", isDragging && "opacity-35")}>
      {children}
    </div>
  );
}

export function DropZone({ id, className, over, children }: { id: string; className?: string; over: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={cn(className, isOver && over)}>
      {children}
    </div>
  );
}
