/**
 * ENDPOINT: /api/chores/categories/[key] (#841)
 * - PATCH:  Rename a custom category, or change any category's emoji (parents)
 * - DELETE: Delete a custom category; its chores move to Other (parents)
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireRole } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { choreCategories, chores } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { updateChoreCategorySchema, validateRequest } from '@/lib/validations';
import {
  BUILT_IN_CHORE_CATEGORIES,
  FALLBACK_CATEGORY,
  isBuiltInChoreCategory,
  mergeChoreCategories,
} from '@/lib/chores/choreCategories';
import { invalidateEntity } from '@/lib/cache/cacheKeys';
import { logError } from '@/lib/utils/logError';

type RouteParams = {
  params: Promise<{ key: string }>;
}

async function parentOnly() {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  return requireRole(auth, 'canAssignChores');
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const denied = await parentOnly();
  if (denied) return denied;

  try {
    const { key } = await params;
    const validation = validateRequest(updateChoreCategorySchema, await request.json());
    if (!validation.success) {
      return NextResponse.json({ error: 'Validation failed', details: validation.error.issues }, { status: 400 });
    }
    const { label, emoji } = validation.data;
    const builtIn = isBuiltInChoreCategory(key);
    if (builtIn && label !== undefined) {
      return NextResponse.json({ error: 'Built-in categories keep their names' }, { status: 400 });
    }

    const rows = await db.select().from(choreCategories);
    const existing = rows.find((r) => r.key === key);
    if (!builtIn && !existing) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }
    if (label !== undefined) {
      const lower = label.toLowerCase();
      const clash = mergeChoreCategories(rows).some((c) => c.key !== key && c.label.toLowerCase() === lower);
      if (clash) {
        return NextResponse.json({ error: 'A category with that name already exists' }, { status: 409 });
      }
    }

    if (existing) {
      await db.update(choreCategories)
        .set({
          ...(label !== undefined ? { label } : {}),
          ...(emoji !== undefined ? { emoji } : {}),
          updatedAt: new Date(),
        })
        .where(eq(choreCategories.key, key));
    } else if (emoji !== undefined) {
      // First emoji change on a built-in: store an override row.
      const def = BUILT_IN_CHORE_CATEGORIES.find((c) => c.key === key)!;
      await db.insert(choreCategories).values({ key, label: def.label, emoji });
    }

    await invalidateEntity('chores');
    const after = await db.select().from(choreCategories);
    return NextResponse.json({ categories: mergeChoreCategories(after) });
  } catch (error) {
    logError('Error updating chore category:', error);
    return NextResponse.json({ error: 'Failed to update chore category' }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  const denied = await parentOnly();
  if (denied) return denied;

  try {
    const { key } = await params;
    if (isBuiltInChoreCategory(key)) {
      return NextResponse.json({ error: 'Built-in categories cannot be deleted' }, { status: 400 });
    }
    const moved = await db.transaction(async (tx) => {
      const gone = await tx.delete(choreCategories).where(eq(choreCategories.key, key)).returning();
      if (gone.length === 0) return null;
      const updated = await tx.update(chores)
        .set({ category: FALLBACK_CATEGORY, updatedAt: new Date() })
        .where(eq(chores.category, key))
        .returning({ id: chores.id });
      return updated.length;
    });
    if (moved === null) {
      return NextResponse.json({ error: 'Category not found' }, { status: 404 });
    }
    await invalidateEntity('chores');
    return NextResponse.json({ success: true, movedToOther: moved });
  } catch (error) {
    logError('Error deleting chore category:', error);
    return NextResponse.json({ error: 'Failed to delete chore category' }, { status: 500 });
  }
}
