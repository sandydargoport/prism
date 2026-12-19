import { NextRequest, NextResponse } from 'next/server';
import { isBuiltInView } from '@/lib/newLook';
import { requireAuth, requireRole } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { layouts } from '@/lib/db/schema';
import { and, eq, desc, isNull } from 'drizzle-orm';
import { updateLayoutSchema, validateRequest } from '@/lib/validations';
import { logError } from '@/lib/utils/logError';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(
  request: NextRequest,
  { params }: RouteParams
) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  try {
    const { id } = await params;

    if (!id || id.length < 10) {
      return NextResponse.json(
        { error: 'Invalid layout ID' },
        { status: 400 }
      );
    }

    const [layout] = await db
      .select()
      .from(layouts)
      .where(eq(layouts.id, id));

    if (!layout) {
      return NextResponse.json(
        { error: 'Layout not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(layout);
  } catch (error) {
    logError('Error fetching layout:', error);
    return NextResponse.json(
      { error: 'Failed to fetch layout' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: RouteParams
) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  try {
    const { id } = await params;
    const body = await request.json();

    const [existing] = await db
      .select({ id: layouts.id })
      .from(layouts)
      .where(eq(layouts.id, id));

    if (!existing) {
      return NextResponse.json(
        { error: 'Layout not found' },
        { status: 404 }
      );
    }

    // Changing a dashboard is for parents, as choosing what a screen shows is
    // (#1223). That includes the upgrade carry-over below (#1535); a child's
    // browser keeps its copy and hands it over once a parent is signed in.
    const denied = requireRole(auth, 'canModifySettings');
    if (denied) return denied;

    // The upgrade from v1.30.1 (#1154): a browser offers the screensaver it
    // kept to the dashboard it shows. Kept only while the dashboard has none
    // of its own, so it never replaces one somebody saved.
    if (body?.carryOver === true) {
      const carried = validateRequest(updateLayoutSchema.pick({ screensaverWidgets: true }), body);
      if (!carried.success || !carried.data.screensaverWidgets) {
        return NextResponse.json({ error: 'Validation failed' }, { status: 400 });
      }
      await db
        .update(layouts)
        .set({ screensaverWidgets: carried.data.screensaverWidgets, updatedAt: new Date() })
        .where(and(eq(layouts.id, id), isNull(layouts.screensaverWidgets)));
      const [row] = await db.select().from(layouts).where(eq(layouts.id, id));
      return NextResponse.json(row);
    }

    const validation = validateRequest(updateLayoutSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.issues },
        { status: 400 }
      );
    }

    // If setting as default, unset other defaults
    if (validation.data.isDefault) {
      await db
        .update(layouts)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(layouts.isDefault, true));
    }

    const updateData: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    // Map validated fields to update data
    const { name, widgets, isDefault, screensaverWidgets, idleBackground, orientation, fontScale, view } = validation.data;
    if (name !== undefined) updateData.name = name;
    if (widgets !== undefined) updateData.widgets = widgets;
    if (isDefault !== undefined) updateData.isDefault = isDefault;
    if (screensaverWidgets !== undefined) updateData.screensaverWidgets = screensaverWidgets;
    if (idleBackground !== undefined) updateData.idleBackground = idleBackground;
    if (orientation !== undefined) updateData.orientation = orientation;
    if (fontScale !== undefined) updateData.fontScale = fontScale;
    if (view !== undefined) updateData.view = view;

    await db
      .update(layouts)
      .set(updateData)
      .where(eq(layouts.id, id));

    const [updated] = await db
      .select()
      .from(layouts)
      .where(eq(layouts.id, id));

    if (!updated) {
      return NextResponse.json(
        { error: 'Layout not found after update' },
        { status: 404 }
      );
    }

    return NextResponse.json(updated);
  } catch (error) {
    logError('Error updating layout:', error);
    return NextResponse.json(
      { error: 'Failed to update layout' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: RouteParams
) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  const denied = requireRole(auth, 'canModifySettings');
  if (denied) return denied;

  try {
    const { id } = await params;

    const [existing] = await db
      .select({ id: layouts.id, name: layouts.name, isDefault: layouts.isDefault, view: layouts.view })
      .from(layouts)
      .where(eq(layouts.id, id));

    if (!existing) {
      return NextResponse.json(
        { error: 'Layout not found' },
        { status: 404 }
      );
    }

    // Today is the built-in dashboard (#1151): it is edited and reset, never deleted.
    if (isBuiltInView(existing.view)) {
      return NextResponse.json(
        { error: 'Glance is built in and cannot be deleted' },
        { status: 409 }
      );
    }

    // Count remaining layouts
    const allLayouts = await db.select({ id: layouts.id }).from(layouts);
    if (allLayouts.length <= 1) {
      return NextResponse.json(
        { error: 'Cannot delete the last dashboard' },
        { status: 400 }
      );
    }

    await db
      .delete(layouts)
      .where(eq(layouts.id, id));

    // If we deleted the default, make the oldest remaining layout the default
    if (existing.isDefault) {
      const [oldest] = await db
        .select({ id: layouts.id })
        .from(layouts)
        .orderBy(layouts.createdAt)
        .limit(1);
      if (oldest) {
        await db
          .update(layouts)
          .set({ isDefault: true, updatedAt: new Date() })
          .where(eq(layouts.id, oldest.id));
      }
    }

    return NextResponse.json({
      message: 'Layout deleted successfully',
      deletedLayout: {
        id: existing.id,
        name: existing.name,
      },
    });
  } catch (error) {
    logError('Error deleting layout:', error);
    return NextResponse.json(
      { error: 'Failed to delete layout' },
      { status: 500 }
    );
  }
}
