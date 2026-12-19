import { P, Li, Ul, Go } from './prims';

export function ShoppingHelp() {
  return (
    <>
      <P>Manage multiple shopping lists, sorted by category.</P>
      <Ul>
        <Li><strong>Multiple lists</strong>: Groceries, Hardware, General, etc.</Li>
        <Li><strong>Categories</strong>: Produce, Dairy, Bakery, Meat, etc. Adding an item asks which category it goes in</Li>
        <Li><strong>Cross off</strong>: Tap anywhere on an item. Crossed-off items fold into <strong>Checked off</strong>; tap one there to put it back</Li>
        <Li><strong>Edit / Delete</strong>: The pencil at the end of a row edits the item, and <strong>Delete</strong> is inside</Li>
        <Li><strong>Manage</strong>: The categories, one row each in your order. Drag a row to match your store layout (press and hold on a touchscreen), change its emoji or name, choose whether this list shows it, or remove it. <strong>Add category</strong> is at the foot</Li>
        <Li><strong>Scan barcodes</strong>: Add items with a USB scanner or the camera scanner on the Shopping page</Li>
        <Li><strong>Send to Kroger</strong>: Push unchecked items to your Kroger / Mariano&apos;s online cart (see the Kroger help section)</Li>
        <Li><strong>Shopping mode</strong>: Tap the expand icon for a full-screen, in-store view with your progress through the list</Li>
        <Li><strong>On a phone</strong>, Scan Barcode, Send to Kroger and Shopping mode are in the page&apos;s menu (…)</Li>
        <Li><strong>Sync</strong> with Microsoft To Do (configure per-list in <Go>Settings &gt; Integrations</Go>)</Li>
      </Ul>
    </>
  );
}
