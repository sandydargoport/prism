import { P, Li, Ul } from './prims';

export function MessagesHelp() {
  return (
    <>
      <P>Family message board for shared updates.</P>
      <Ul>
        <Li><strong>Post</strong> messages attributed to whoever is logged in</Li>
        <Li><strong>Pin</strong> important messages to the top</Li>
        <Li><strong>Set expiration</strong> for temporary notices (12h to 7 days)</Li>
        <Li><strong>Edit</strong>: Click the pencil icon, Ctrl+Enter to save</Li>
        <Li><strong>Delete</strong>: Authors can delete their own; parents can delete any</Li>
      </Ul>
    </>
  );
}
