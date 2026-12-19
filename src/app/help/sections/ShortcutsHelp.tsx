

export function ShortcutsHelp() {
  return (
    <>
      <div className="space-y-2">
        {[
          ['0-9', 'PIN pad', 'Enter digit'],
          ['a-z', 'PIN pad', 'Enter a letter of an alphanumeric PIN'],
          ['Backspace', 'PIN pad', 'Delete last digit'],
          ['Escape', 'Modals', 'Close'],
          ['Ctrl+Enter', 'Message edit', 'Save'],
          ['Ctrl+B', 'Calendar notes', 'Bold'],
          ['Ctrl+I', 'Calendar notes', 'Italic'],
          ['Ctrl+U', 'Calendar notes', 'Underline'],
          ['Ctrl+Shift+S', 'Calendar notes', 'Strikethrough'],
          ['Ctrl+Shift+L', 'Calendar notes', 'Bullet list'],
          ['Ctrl+Shift+M', 'Layout editor', 'Hide the editor and see the layout as it will appear'],
          ['Delete', 'Layout editor', 'Remove the selected widget'],
          ['Backspace', 'Layout editor', 'Remove the selected widget'],
          ['Arrow keys', 'Layout editor', 'Move the selected widget, or resize it in resize mode'],
        ].map(([key, where, action]) => (
          <div key={`${key} ${where}`} className="flex items-center gap-3 text-sm">
            <kbd className="px-2 py-0.5 rounded bg-muted border border-border text-xs font-mono shrink-0 min-w-[100px] text-center">{key}</kbd>
            <span className="text-muted-foreground shrink-0 w-28">{where}</span>
            <span>{action}</span>
          </div>
        ))}
      </div>
    </>
  );
}
