import { H3, P, Li, Ul, Go } from './prims';

export function Roles() {
  return (
    <>
      <P>Prism has two roles: <strong>Parent</strong> and <strong>Child</strong>.</P>
      <H3>Parents can:</H3>
      <Ul>
        <Li>Manage settings, family members, and integrations</Li>
        <Li>Approve chore completions and reset achieved goals</Li>
        <Li>Edit dashboard layouts</Li>
        <Li>Exit Away Mode and Babysitter Mode</Li>
        <Li>Delete any message</Li>
        <Li>Delete photos</Li>
        <Li>Change or delete anyone&apos;s tasks</Li>
      </Ul>
      <H3>Children can:</H3>
      <Ul>
        <Li>View the dashboard and all pages</Li>
        <Li>Mark chores complete (pending parent approval)</Li>
        <Li>Add tasks, messages, and wish list items</Li>
        <Li>Post and edit their own messages</Li>
        <Li>Change tasks they added or were given, and delete the ones they added</Li>
        <Li>Upload photos and choose where they show</Li>
      </Ul>
      <H3>Guests</H3>
      <P>A member with the Guest role can look at the dashboard and pages and cannot change anything. A guest without a PIN can sign in only where the screens are open to everyone. With <Go>Settings &gt; Security &gt; <strong>Authentication wall</strong></Go> on that means a trusted screen.</P>
      <H3>Ticking without a PIN</H3>
      <P><Go>Settings &gt; Security &gt; <strong>Require the PIN for every change</strong></Go>. When it is off, a named screen (or a trusted device) can tick chores, tasks and shopping items, and add to the shopping list by hand or by scan, in one tap, with an Undo. Approving, points, editing, deleting and settings still need a parent. When it is on, each of these asks for a PIN. A new install starts with it off.</P>
      <P><Go>Settings &gt; Security &gt; <strong>Trusted screens</strong></Go> lists every screen marked trusted. <strong>Remove</strong> takes one off the list, and that screen asks for a sign-in again at once; the others keep working. Changes in Settings that decide who can do what need a parent PIN entered in the last ten minutes, whatever device sends them.</P>
    </>
  );
}
