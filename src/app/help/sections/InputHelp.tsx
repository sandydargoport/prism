import { P, Li, Ul, Go } from './prims';

export function InputHelp() {
  return (
    <>
      <P>Kiosk-friendly input options for touchscreens and shared displays. Configure these in <Go>Settings &gt; Input</Go>. Each screen can turn the on-screen keyboard on or off for itself in <Go>More &gt; Edit layout &gt; Screen &gt; Advanced</Go> (<strong>On-screen keyboard</strong>: Use household setting, Always or Never).</P>
      <Ul>
        <Li><strong>On-screen keyboard</strong>: A touch keyboard appears automatically when you tap a text field</Li>
        <Li><strong>Voice-to-text</strong>: Tap the mic key on the keyboard to dictate instead of typing. It needs an https:// address and a browser with a speech service, such as Google Chrome; speech is sent to the browser maker to be turned into text. A wall display on an http:// address can be set up as described in the https guide, under <strong>Voice typing on a wall display</strong></Li>
        <Li><strong>Barcode scanning</strong>: Add shopping items with a USB barcode scanner, or use the camera scanner on the Shopping page</Li>
      </Ul>
    </>
  );
}
