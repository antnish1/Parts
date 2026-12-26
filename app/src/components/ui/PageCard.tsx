import type { ReactNode } from 'react';

type PageCardProps = {
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
  headerAction?: ReactNode;
  headerLeadingAction?: ReactNode;
  headerTitleIcon?: ReactNode;
  headerSubtitle?: ReactNode;
  hideHeading?: boolean;
};

export function PageCard({ eyebrow, title, description, children, headerAction, headerLeadingAction, headerTitleIcon, headerSubtitle, hideHeading = false }: PageCardProps) {
  const displayTitle = title === 'New Order' ? 'Create New Order' : title;

  return (
    <section
      data-page-title={title}
      className="pc-page-card rounded-xl border border-[#263244] bg-[#111827] p-3 shadow-panel"
      aria-label={`${displayTitle}. ${description}`}
    >
      {!hideHeading && <header className="pc-page-heading lg:flex lg:items-center lg:justify-between lg:gap-4">
        <div className="pc-page-heading-title-group">{headerTitleIcon ? <span className="pc-page-heading-artwork" aria-hidden="true">{headerTitleIcon}</span> : null}<div className="pc-page-heading-title-stack"><h1 className="pc-page-title text-sm font-black uppercase tracking-[0.14em] text-[#0f4c81]">{displayTitle}</h1>{headerSubtitle ? <div className="pc-page-heading-subtitle">{headerSubtitle}</div> : null}</div></div>
        {headerLeadingAction ? <div className="pc-page-header-leading">{headerLeadingAction}</div> : null}
        {headerAction ? <div className="flex shrink-0 flex-wrap items-center justify-end gap-2"><span className="pc-page-eyebrow hidden shrink-0 lg:inline">{eyebrow}</span>{headerAction}</div> : <span className="pc-page-eyebrow hidden shrink-0 lg:inline">{eyebrow}</span>}
      </header>}
      {children ? <div className="pc-page-body mt-2">{children}</div> : null}
    </section>
  );
}
