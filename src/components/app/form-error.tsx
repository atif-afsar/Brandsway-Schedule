import { CircleAlert } from "lucide-react";

export function FormError({ children }: { children?: string }) {
  return (
    <div role="alert">
      {children && (
        <p className="flex gap-2.5 rounded-xl bg-brand-wash px-3.5 py-3 text-[15px] font-medium text-brand-deep">
          <CircleAlert className="mt-0.5 size-4.5 shrink-0" aria-hidden />
          {children}
        </p>
      )}
    </div>
  );
}
