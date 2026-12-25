'use client';

/**
 * Sign-in page for the authentication wall (#339).
 *
 * Prism has never had one: signing in happens through QuickPinModal, opened
 * over whatever you were already looking at. That works because the page
 * underneath is served to anyone. With the wall on there is no page underneath,
 * so the proxy needs somewhere to send a browser, and this is it.
 *
 * The modal is reused rather than reimplemented — same member list, same pad,
 * same lockout handling — just always open and not dismissible, since there is
 * nothing behind it to dismiss to.
 */
import { Suspense, useCallback, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { QuickPinModal, type QuickPinMember } from '@/components/auth';
import { useAuth } from '@/components/providers';
import { PairAtSignIn } from '@/components/displays/PairAtSignIn';
import { CookiesBlockedNotice } from '@/components/auth/CookiesBlockedNotice';
import { safeNextPath } from '@/lib/auth/safeNextPath';

function LoginPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { setActiveUser } = useAuth();
  const [open, setOpen] = useState(true);

  const onAuthenticated = useCallback((user: QuickPinMember) => {
    // The provider looked for a session before this one existed, and moving on
    // does not reload the page: without this the next page is signed out.
    setActiveUser(user);
    // Only ever return to a path on this instance, so a crafted link cannot
    // bounce someone off to another origin straight after they sign in.
    router.replace(safeNextPath(params.get('next'), window.location.origin));
    router.refresh();
  }, [params, router, setActiveUser]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="text-center">
        <h1 className="text-2xl font-semibold">Prism</h1>
        <p className="mt-2 text-muted-foreground">Sign in to continue</p>
        <CookiesBlockedNotice className="mt-4 max-w-sm rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs leading-snug text-destructive" />
      </div>

      <QuickPinModal
        open={open}
        onOpenChange={(next) => setOpen(next || true)}
        title="Sign in"
        description="This display requires a sign-in."
        onAuthenticated={onAuthenticated}
      />
      <PairAtSignIn />
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}
