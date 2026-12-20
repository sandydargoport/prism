// The building blocks every Help section is written with.

export const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="text-lg font-bold mt-6 mb-2">{children}</h2>
);
export const H3 = ({ children }: { children: React.ReactNode }) => (
  <h3 className="text-base font-semibold mt-4 mb-1">{children}</h3>
);
export const P = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm text-muted-foreground mb-2 leading-relaxed">{children}</p>
);
export const Li = ({ children }: { children: React.ReactNode }) => (
  <li className="text-sm text-muted-foreground leading-relaxed">{children}</li>
);
export const Ul = ({ children }: { children: React.ReactNode }) => (
  <ul className="list-disc pl-5 space-y-1 mb-3">{children}</ul>
);

/**
 * A direction to a control, written as the steps a person takes:
 * More &gt; Edit layout &gt; Screen. e2e/help-directions.spec.ts follows each
 * one and fails when a step is missing (#1423). `from` holds the steps a
 * sentence leaves out because it says them just before; `phone` marks a path
 * only a phone has; `outside` marks one in another app's menus.
 */
export const Go = ({ children, from, phone, outside }: {
  children: React.ReactNode;
  from?: string;
  phone?: boolean;
  outside?: boolean;
}) => (
  <span data-help-go={outside ? 'outside' : phone ? 'phone' : 'wall'} data-help-go-from={from}>
    {children}
  </span>
);
