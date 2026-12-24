import { H2, P, Li, Ul, Go } from './prims';

export function GettingAroundHelp() {
  return (
    <>
      <P>The bar along the bottom of the screen holds your main pages. <strong>Home</strong> is the dashboard.</P>
      <Ul>
        <Li><strong>More</strong>, on the bar, opens everything else in three groups: <strong>This screen</strong> (Edit layout, Reload, Away mode, Babysitter mode and Idle now), <strong>Pages</strong> (the pages not on the bar), and <strong>Prism</strong> (Settings, Help, and Sign in). On a phone the groups are <strong>Pages</strong>, <strong>This phone</strong> (Cards, Reorder and Reload), <strong>Screens</strong> (Edit a screen, Away mode and Babysitter mode) and <strong>Prism</strong></Li>
        <Li><strong>A screen still shows the old version after an update</strong>: <Go>More &gt; Reload</Go> brings the current one. Settings and sign-in are kept</Li>
        <Li><strong>Sign in</strong> is also at the end of the bar. Once someone is signed in, it shows their name; tap it to sign out</Li>
        <Li><strong>Choose the bar&apos;s pages</strong> in <Go>Settings &gt; Features</Go>: tick <strong>On the dock</strong> for up to five pages beside Home, and set their order under <strong>Dock order</strong> with the up and down arrows. The rest are in More</Li>
      </Ul>
      <H2>On a wall screen</H2>
      <P>On a dashboard, the screen&apos;s <strong>Auto-hide navigation</strong> decides how the bar behaves. It is in <Go>More &gt; Edit layout &gt; Screen</Go>, under <strong>Advanced</strong>. On, the bar is out of sight. A tap anywhere brings up a small <strong>Menu</strong> tab on the bottom edge, and that tap presses nothing else; a tap on the tab, or pulling it up, brings the bar up. The tab goes again after a few quiet seconds, the bar after ten. Off, it stays on screen and the dashboard ends above it. Every other page keeps the bar on screen.</P>
      <H2>On a phone</H2>
      <P>The bar holds five pages and More, and Sign in is in More. Swipe in from the left or right edge of the screen to go to the page before or after on the bar.</P>
      <P>A phone is not a screen, so from a phone you edit a screen, never the phone. <Go phone>More &gt; Edit a screen</Go>, under <strong>Screens</strong>, asks for a parent&apos;s PIN and opens a screen&apos;s editor: with one named screen, that screen; with two or more, <Go>Settings &gt; Screens</Go> to pick one; with none, the default dashboard. The editor shows the screen at its own size and says, under its title, which screen you are editing. A signed-in child has no Edit a screen.</P>
    </>
  );
}
