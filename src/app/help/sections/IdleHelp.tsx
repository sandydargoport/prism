import { P, Li, Ul, Go } from './prims';

export function IdleHelp() {
  return (
    <>
      <P>When nobody touches a screen for a while, it goes idle. What it shows idle and at night is the screen&apos;s own, whichever dashboard is up, set in <Go>More &gt; Edit layout &gt; Screen &gt; When idle</Go>. <Go>More &gt; This screen &gt; <strong>Idle now</strong></Go> makes it go idle at once. A touch, a key or the mouse brings it back to in use, with no PIN.</P>
      <Ul>
        <Li><strong>Idle after</strong>: how long the screen waits: 30 sec, 1 min, 2 min (the default), 10 min, 1 hour, or Never</Li>
        <Li><strong>By day</strong>: The dashboard, quieter, A photo frame, or <strong>The night sky</strong> (the stars, Milky Way and moon as they are outside now, naming one constellation at a time), <strong>The weather sky</strong> (a sky for the weather now and the time of day, with clouds, rain or snow), <strong>Slow colours</strong> (soft colours drifting, warm at dawn and dusk, deep blue at night) or <strong>The season</strong> (snow, blossom, fireflies or falling leaves, by the time of year)</Li>
        <Li><strong>Shuffle</strong>: picks one of several backgrounds each time the screen goes idle, never the same twice running. Pick which ones under <strong>Shuffle</strong> beside it; at least one stays on. A screen whose Performance is Reduced draws fewer particles, and none at Minimal</Li>
        <Li><strong>At night</strong>: Same as by day, one of the others or Screen off, and <strong>Darker</strong> by 25%, 50% or 75%. Night runs from dusk to dawn or at set times, chosen in <Go>More &gt; Edit layout &gt; Screen &gt; When idle &gt; Advanced</Go></Li>
        <Li><strong>Motion and photo rotation</strong>: <Go>More &gt; Edit layout &gt; Screen &gt; When idle &gt; Advanced</Go> has the transition effect and how often the photo changes</Li>
        <Li><strong>Arranging the photo frame</strong>: <Go>More &gt; Edit layout &gt; Screen &gt; When idle &gt; <strong>Arrange the photo frame</strong></Go>, or <strong>Idle</strong> over the editor&apos;s canvas (and <strong>Night</strong> for the night), then Widgets. The arrangement is saved with the dashboard, so a change made on another device reaches the screen within a minute, without a reload</Li>
        <Li><strong>Aurora</strong>: <Go>Settings &gt; Appearance &gt; <strong>Night sky</strong></Go> can say when aurora may be visible, on every screen</Li>
      </Ul>
      <P>A phone never idles. An app installed on a wall screen (added to its home screen) goes idle only once it has a name: <Go>More &gt; Edit layout &gt; Screen &gt; Shows &gt; <strong>Normally</strong> &gt; <strong>Edit</strong></Go> asks for one.</P>
    </>
  );
}
