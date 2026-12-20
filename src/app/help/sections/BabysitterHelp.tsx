import { P, Li, Ul, Go } from './prims';

export function BabysitterHelp() {
  return (
    <>
      <P>Caregiver information overlay showing emergency contacts, house info, child details, and house rules.</P>
      <Ul>
        <Li><strong>Activate</strong>: <Go>More &gt; This screen &gt; <strong>Babysitter mode</strong></Go> (on a phone, <Go phone>More &gt; Screens &gt; <strong>Babysitter mode</strong></Go>)</Li>
        <Li><strong>Exit</strong>: Tap anywhere, then enter a parent PIN</Li>
        <Li><strong>Configure</strong>: <Go>Settings &gt; Babysitter Info</Go></Li>
        <Li>Also available at <strong>/babysitter</strong> without login</Li>
      </Ul>
    </>
  );
}
