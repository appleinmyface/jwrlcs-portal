import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: React.ReactNode;
  className?: string;
}

export default function PageHeader({ title, description, eyebrow, actions, className }: PageHeaderProps) {
  return (
    <header className={cn("page-heading", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="page-kicker">{eyebrow}</p>}
        <h1 className="text-page-title">
          {title.split(/(\bSeason \d+)/gi).map((part, index) =>
            index % 2 === 1 ? <span key={index} className="whitespace-nowrap">{part}</span> : part,
          )}
        </h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {actions && <div className="page-heading-actions">{actions}</div>}
    </header>
  );
}
