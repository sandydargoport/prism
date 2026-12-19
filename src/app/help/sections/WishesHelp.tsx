import { H2, P, Li, Ul } from './prims';

export function WishesHelp() {
  return (
    <>
      <H2>Wish Lists</H2>
      <P>Each family member has their own wish list. Others can secretly mark items as purchased. The owner doesn&apos;t see who bought what.</P>
      <Ul>
        <Li><strong>Add</strong> items with name, link, and notes</Li>
        <Li><strong>Claim</strong>: Mark as purchased (secret from the owner)</Li>
        <Li><strong>Cross off</strong>: Owner can cross off items they got themselves</Li>
        <Li><strong>Sync</strong> with Microsoft To Do per member (Settings)</Li>
      </Ul>
      <P>Both tabs open as one combined list. Set <strong>Group</strong> to <strong>Person</strong> for side-by-side columns, one per family member. The header menu has <strong>Hide completed</strong> (Wishes) or <strong>Hide purchased</strong> (Gift Ideas).</P>
      <H2>Gift Ideas</H2>
      <P>Private per-user gift idea tracking. Switch to the &quot;Gift Ideas&quot; tab on the Wishes page.</P>
      <Ul>
        <Li>Set <strong>Group</strong> to <strong>Person</strong> to see a column for each family member (except yourself)</Li>
        <Li>Add ideas with name, link, price, and notes</Li>
        <Li>Mark as purchased when you buy them</Li>
        <Li><strong>Privacy</strong>: Only you can see your ideas. They are never visible to the recipient or other family members</Li>
      </Ul>
    </>
  );
}
