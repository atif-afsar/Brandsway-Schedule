import type { Metadata } from "next";
import { today } from "@/lib/dates";
import { managesPosts } from "@/lib/roles";
import { text } from "@/lib/text";
import { listChoices, listTasks } from "@/server/posts";
import { requirePage } from "@/server/session";
import { TaskList } from "./task-list";

export const metadata: Metadata = { title: text.pages.tasks };

export default async function TasksPage() {
  const member = await requirePage("tasks");
  const manages = managesPosts(member.roles);
  const [tasks, choices] = await Promise.all([listTasks(member), manages ? listChoices(member) : null]);
  return <TaskList tasks={tasks} manages={manages} people={choices?.people ?? []} now={today()} />;
}
