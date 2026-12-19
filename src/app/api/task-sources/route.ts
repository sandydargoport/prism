import { NextRequest, NextResponse } from 'next/server';
import { INVALID, badFilter, idFilter } from '@/lib/cache/listFilters';
import { db } from '@/lib/db/client';
import { taskSources, taskLists, users } from '@/lib/db/schema';
import { eq, and } from 'drizzle-orm';
import { requireAuth, requireRole } from '@/lib/auth';
import { getCached } from '@/lib/cache/redis';
import { invalidateEntity } from '@/lib/cache/cacheKeys';
import { logActivity } from '@/lib/services/auditLog';
import { logError } from '@/lib/utils/logError';
import { encryptTokenInput } from '@/lib/utils/crypto';

export async function GET(request: NextRequest) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(request.url);
    // Checked before it reaches the cache key (#1535).
    const userId = idFilter(searchParams.get('userId'));
    if (userId === INVALID) return badFilter('userId');

    const cacheKey = userId ? `task-sources:user:${userId}` : 'task-sources:all';

    const sources = await getCached(
      cacheKey,
      async () => {
        let query = db
          .select({
            id: taskSources.id,
            userId: taskSources.userId,
            userName: users.name,
            provider: taskSources.provider,
            externalListId: taskSources.externalListId,
            externalListName: taskSources.externalListName,
            taskListId: taskSources.taskListId,
            taskListName: taskLists.name,
            syncEnabled: taskSources.syncEnabled,
            lastSyncAt: taskSources.lastSyncAt,
            lastSyncError: taskSources.lastSyncError,
            createdAt: taskSources.createdAt,
          })
          .from(taskSources)
          .leftJoin(users, eq(taskSources.userId, users.id))
          .leftJoin(taskLists, eq(taskSources.taskListId, taskLists.id));

        if (userId) {
          query = query.where(eq(taskSources.userId, userId)) as typeof query;
        }

        return query;
      },
      120
    );

    return NextResponse.json(sources);
  } catch (error) {
    logError('Error fetching task sources:', error);
    return NextResponse.json(
      { error: 'Failed to fetch task sources' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  const forbidden = requireRole(auth, 'canManageIntegrations');
  if (forbidden) return forbidden;

  try {
    const body = await request.json();

    if (!body.provider || !body.externalListId || !body.taskListId) {
      return NextResponse.json(
        { error: 'provider, externalListId, and taskListId are required' },
        { status: 400 }
      );
    }

    // Verify the task list exists
    const [list] = await db
      .select()
      .from(taskLists)
      .where(eq(taskLists.id, body.taskListId));

    if (!list) {
      return NextResponse.json(
        { error: 'Task list not found' },
        { status: 404 }
      );
    }

    // Check for duplicate source
    const [existing] = await db
      .select()
      .from(taskSources)
      .where(
        and(
          eq(taskSources.userId, body.userId || auth.userId),
          eq(taskSources.provider, body.provider),
          eq(taskSources.externalListId, body.externalListId)
        )
      );

    if (existing) {
      return NextResponse.json(
        { error: 'This external list is already connected' },
        { status: 409 }
      );
    }

    const [newSource] = await db
      .insert(taskSources)
      .values({
        userId: body.userId || auth.userId,
        provider: body.provider,
        externalListId: body.externalListId,
        externalListName: body.externalListName || null,
        taskListId: body.taskListId,
        syncEnabled: body.syncEnabled !== false,
        accessToken: encryptTokenInput(body.accessToken),
        refreshToken: encryptTokenInput(body.refreshToken),
        tokenExpiresAt: body.tokenExpiresAt ? new Date(body.tokenExpiresAt) : null,
      })
      .returning();

    if (!newSource) {
      return NextResponse.json(
        { error: 'Failed to create task source' },
        { status: 500 }
      );
    }

    await invalidateEntity('task-sources');

    logActivity({
      userId: auth.userId,
      action: 'create',
      entityType: 'integration',
      entityId: newSource.id,
      summary: `Connected task sync: ${newSource.provider} (${newSource.externalListName || newSource.externalListId})`,
    });

    // Don't return tokens in response
    return NextResponse.json({
      id: newSource.id,
      userId: newSource.userId,
      provider: newSource.provider,
      externalListId: newSource.externalListId,
      externalListName: newSource.externalListName,
      taskListId: newSource.taskListId,
      syncEnabled: newSource.syncEnabled,
      lastSyncAt: newSource.lastSyncAt,
      createdAt: newSource.createdAt,
    }, { status: 201 });
  } catch (error) {
    logError('Error creating task source:', error);
    return NextResponse.json(
      { error: 'Failed to create task source' },
      { status: 500 }
    );
  }
}
