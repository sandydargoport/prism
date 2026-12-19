import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { analyseRoute, collect, render, routePath, unguarded } from '../../../scripts/api-auth-levels';

/**
 * API auth levels (#1532): docs/api-auth-levels.md is built from the guard
 * each route handler calls. Repo hygiene runs the script with --check; this
 * pins how it reads a route, and that the committed file is current.
 */

const PUBLIC = `
import { NextResponse } from 'next/server';
export async function GET() {
  return NextResponse.json({ ok: true });
}
`;

const DISPLAY = `
import { getDisplayAuth, requireAuth } from '@/lib/auth';
export async function GET() {
  const auth = await getDisplayAuth();
  return NextResponse.json({ auth });
}
export async function POST() {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({});
}
`;

const PARENT = `
import { requireAuth, requireRole } from '@/lib/auth';
import { withAuth } from '@/lib/api/withAuth';
async function guarded(request: NextRequest) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  const denied = requireRole(auth, 'canManageUsers');
  if (denied) return denied;
  return NextResponse.json({});
}
export const POST = (request: NextRequest) => guarded(request);
export async function DELETE() {
  return withAuth(async () => NextResponse.json({}), { permission: 'canModifySettings' });
}
`;

describe('api-auth-levels', () => {
  it('reads an unguarded handler as Public', () => {
    expect(analyseRoute(PUBLIC)).toEqual([{ method: 'GET', levels: ['Public'] }]);
  });

  it('reads getDisplayAuth as Display and requireAuth as Auth, per handler', () => {
    expect(analyseRoute(DISPLAY)).toEqual([
      { method: 'GET', levels: ['Display'] },
      { method: 'POST', levels: ['Auth'] },
    ]);
  });

  it('reads the permission from requireRole in a same-file helper, and from withAuth', () => {
    expect(analyseRoute(PARENT)).toEqual([
      { method: 'POST', levels: ['Parent (canManageUsers)'] },
      { method: 'DELETE', levels: ['Parent (canModifySettings)'] },
    ]);
  });

  it('turns a route file path into its URL', () => {
    expect(routePath('chores/[id]/complete/route.ts')).toBe('/api/chores/[id]/complete');
  });

  it('flags a public handler unless the allowlist names it', () => {
    const routes = [{ path: '/api/health', handlers: analyseRoute(PUBLIC) }];
    expect(unguarded(routes, [])).toEqual(['GET /api/health']);
    expect(unguarded(routes, ['GET /api/health'])).toEqual([]);
  });

  it('the committed docs/api-auth-levels.md matches the code, and no handler is unguarded', () => {
    const root = join(__dirname, '../../..');
    const routes = collect(join(root, 'src/app/api'));
    expect(unguarded(routes)).toEqual([]);
    expect(readFileSync(join(root, 'docs/api-auth-levels.md'), 'utf8')).toBe(render(routes));
  });
});
