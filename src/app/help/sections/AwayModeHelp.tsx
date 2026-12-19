import { P, Li, Ul, Go } from './prims';

export function AwayModeHelp() {
  return (
    <>
      <P>Privacy overlay for when the dashboard is unattended. Shows a photo slideshow with clock and weather.</P>
      <Ul>
        <Li><strong>Activate</strong>: <Go>More &gt; This screen &gt; <strong>Away mode</strong></Go> (on a phone, <Go phone>More &gt; Screens &gt; <strong>Away mode</strong></Go>)</Li>
        <Li><strong>Auto-activate</strong>: The <strong>Away mode</strong> card in <Go>Settings &gt; Appearance</Go> sets how long nobody touches a screen before it turns on, for every screen</Li>
        <Li><strong>Exit</strong>: Tap anywhere, then enter a parent PIN</Li>
      </Ul>
    </>
  );
}
