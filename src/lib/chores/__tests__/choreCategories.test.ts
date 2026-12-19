/**
 * Chore categories (#841): built-ins merged with the household's own rows.
 */
import {
  mergeChoreCategories,
  choreCategoryEmoji,
  choreCategoryLabel,
  choreCategoryKey,
} from '../choreCategories';

describe('mergeChoreCategories', () => {
  it('lists the built-ins when nothing is stored, Other last', () => {
    const keys = mergeChoreCategories([]).map((c) => c.key);
    expect(keys).toEqual(['cleaning', 'laundry', 'dishes', 'yard', 'pets', 'trash', 'other']);
  });

  it('puts custom categories before Other, and a built-in row changes only its emoji', () => {
    const list = mergeChoreCategories([
      { key: 'car-care', label: 'Car care', emoji: '🚗', sortOrder: 2 },
      { key: 'homework', label: 'Homework', emoji: '📚', sortOrder: 1 },
      { key: 'cleaning', label: 'Anything', emoji: '🧽' },
    ]);
    expect(list.map((c) => c.key)).toEqual(
      ['cleaning', 'laundry', 'dishes', 'yard', 'pets', 'trash', 'homework', 'car-care', 'other'],
    );
    const cleaning = list.find((c) => c.key === 'cleaning')!;
    expect(cleaning).toEqual({ key: 'cleaning', label: 'Cleaning', emoji: '🧽', builtIn: true });
    expect(list.find((c) => c.key === 'car-care')!.builtIn).toBe(false);
  });
});

describe('choreCategoryEmoji and choreCategoryLabel', () => {
  const list = mergeChoreCategories([{ key: 'car-care', label: 'Car care', emoji: '🚗' }]);
  it('reads the custom category', () => {
    expect(choreCategoryEmoji('car-care', list)).toBe('🚗');
    expect(choreCategoryLabel('car-care', list)).toBe('Car care');
  });
  it('falls back to the sparkle for an unknown key', () => {
    expect(choreCategoryEmoji('gone', list)).toBe('✨');
  });
});

describe('choreCategoryKey', () => {
  it('makes a key from a name', () => {
    expect(choreCategoryKey('  Car Care! ')).toBe('car-care');
    expect(choreCategoryKey('!!!')).toBe('');
  });
});
