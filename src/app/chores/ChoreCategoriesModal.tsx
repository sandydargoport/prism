'use client';

/**
 * Manage chore categories (#841): add, rename and delete custom categories,
 * and pick the emoji for every category, built-in ones too. Deleting a
 * category moves its chores to Other.
 */

import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useChoreCategories } from '@/lib/hooks/useChoreCategories';
import type { ChoreCategory } from '@/lib/chores/choreCategories';

const SUGGESTED_EMOJI = ['🧹', '🧺', '🍽️', '🌿', '🐾', '🗑️', '✨', '🚗', '🛏️', '📚', '🪴', '🧽', '🛒', '🍳', '🚿', '🎒'];

function CategoryRow({ cat, onError }: { cat: ChoreCategory; onError: (m: string | null) => void }) {
  const { updateCategory, deleteCategory } = useChoreCategories();
  const [label, setLabel] = useState(cat.label);
  const [emoji, setEmoji] = useState(cat.emoji);

  const save = async (changes: { label?: string; emoji?: string }) => {
    onError(null);
    try { await updateCategory(cat.key, changes); } catch (e) { onError((e as Error).message); }
  };

  return (
    <div className="flex items-center gap-2" data-chore-category-row={cat.key}>
      <Input
        aria-label={`Emoji for ${cat.label}`}
        value={emoji}
        onChange={(e) => setEmoji(e.target.value)}
        onBlur={() => { const v = emoji.trim(); if (v && v !== cat.emoji) void save({ emoji: v }); else setEmoji(cat.emoji); }}
        className="w-14 text-center text-lg"
      />
      {cat.builtIn ? (
        <span className="flex-1 text-sm">{cat.label}</span>
      ) : (
        <Input
          aria-label={`Name of ${cat.label}`}
          value={label}
          maxLength={50}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={() => { const v = label.trim(); if (v && v !== cat.label) void save({ label: v }); else setLabel(cat.label); }}
          className="flex-1"
        />
      )}
      {!cat.builtIn && (
        <Button
          type="button" variant="ghost" size="icon" aria-label={`Delete ${cat.label}`}
          onClick={async () => {
            onError(null);
            try { await deleteCategory(cat.key); } catch (e) { onError((e as Error).message); }
          }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

export function ChoreCategoriesModal({ onClose, onChanged }: { onClose: () => void; onChanged?: () => void }) {
  const { categories, addCategory } = useChoreCategories();
  const [newLabel, setNewLabel] = useState('');
  const [newEmoji, setNewEmoji] = useState('🚗');
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    const label = newLabel.trim();
    if (!label) return;
    setError(null);
    try {
      await addCategory(label, newEmoji.trim() || '✨');
      setNewLabel('');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Dialog open onOpenChange={() => { onChanged?.(); onClose(); }}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Chore categories</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Tap an emoji to change it. Deleting a category moves its chores to Other.
        </p>
        <div className="space-y-2">
          {categories.map((cat) => (
            <CategoryRow key={`${cat.key}:${cat.label}:${cat.emoji}`} cat={cat} onError={setError} />
          ))}
        </div>
        <form className="space-y-2 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <label className="text-sm font-medium">Add a category</label>
          <div className="flex items-center gap-2">
            <Input aria-label="New category emoji" value={newEmoji} onChange={(e) => setNewEmoji(e.target.value)}
              className="w-14 text-center text-lg" />
            <Input aria-label="New category name" placeholder="Car care..." value={newLabel} maxLength={50}
              onChange={(e) => setNewLabel(e.target.value)} className="flex-1" />
            <Button type="submit" disabled={!newLabel.trim()}>Add</Button>
          </div>
          <div className="flex flex-wrap gap-1">
            {SUGGESTED_EMOJI.map((e) => (
              <button key={e} type="button" className="text-lg px-1 rounded hover:bg-muted" onClick={() => setNewEmoji(e)}
                aria-label={`Use ${e}`}>{e}</button>
            ))}
          </div>
        </form>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
