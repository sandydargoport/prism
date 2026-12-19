/**
 * ENDPOINT: /api/chores/categories (#841)
 * - GET:  Every chore category, built-in and custom, with its emoji
 * - POST: Add a custom category (parents)
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireRole, getDisplayAuth } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { choreCategories } from '@/lib/db/schema';
import { createChoreCategorySchema, validateRequest } from '@/lib/validations';
import {
  BUILT_IN_CHORE_CATEGORIES,
  choreCategoryKey,
  isBuiltInChoreCategory,
  mergeChoreCategories,
} from '@/lib/chores/choreCategories';
import { invalidateEntity } from '@/lib/cache/cacheKeys';
import { logError } from '@/lib/utils/logError';

export async function GET() {
  const auth = await getDisplayAuth();
  if (!auth) return NextResponse.json({ categories: BUILT_IN_CHORE_CATEGORIES });
  try {
    const rows = await db.select().from(choreCategories);
    return NextResponse.json({ categories: mergeChoreCategories(rows) });
  } catch (error) {
    logError('Error fetching chore categories:', error);
    return NextResponse.json({ error: 'Failed to fetch chore categories' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  const roleCheck = requireRole(auth, 'canAssignChores');
  if (roleCheck) return roleCheck;

  try {
    const validation = validateRequest(createChoreCategorySchema, await request.json());
    if (!validation.success) {
      return NextResponse.json({ error: 'Validation failed', details: validation.error.issues }, { status: 400 });
    }
    const { label, emoji } = validation.data;
    const key = choreCategoryKey(label);
    if (!key) {
      return NextResponse.json({ error: 'The name needs a letter or number' }, { status: 400 });
    }
    const rows = await db.select().from(choreCategories);
    const all = mergeChoreCategories(rows);
    const lower = label.toLowerCase();
    if (isBuiltInChoreCategory(key) || rows.some((r) => r.key === key)
      || all.some((c) => c.label.toLowerCase() === lower)) {
      return NextResponse.json({ error: 'A category with that name already exists' }, { status: 409 });
    }
    const sortOrder = rows.reduce((m, r) => Math.max(m, r.sortOrder ?? 0), 0) + 1;
    const [created] = await db.insert(choreCategories)
      .values({ key, label, emoji, sortOrder })
      .returning();
    await invalidateEntity('chores');
    return NextResponse.json(
      { category: { key: created!.key, label: created!.label, emoji: created!.emoji, builtIn: false } },
      { status: 201 },
    );
  } catch (error) {
    logError('Error creating chore category:', error);
    return NextResponse.json({ error: 'Failed to create chore category' }, { status: 500 });
  }
}
