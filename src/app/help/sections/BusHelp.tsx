import { H2, P, Li, Ul, Go } from './prims';

export function BusHelp() {
  return (
    <>
      <P>See the school bus move on a map, with the time it will reach your stop.</P>
      <P>The bus shows to a signed-in member and on a screen named under <Go>Settings &gt; Screens</Go>. Any other browser shows no bus until someone signs in.</P>
      <Ul>
        <Li><strong>Bus Tracker widget</strong>: Add the Bus Tracker widget to a dashboard to see predicted arrival times</Li>
        <Li><strong>When to leave</strong>: Give a route its <strong>Minutes to walk to the stop</strong> in <Go>Settings &gt; Bus Tracking</Go>, and the Now &amp; Next widget adds a <strong>Leave</strong> line with how long until you should go (&quot;in 5 min&quot;, or &quot;now&quot;)</Li>
      </Ul>
      <H2>Live Map</H2>
      <P>With a live position provider set up (a small program you run that posts the bus&apos;s position to Prism), the widget turns into a map while a trip runs: the route driven so far as a solid line, the road still to come as a dashed one, each stop with its actual or projected time, and the bus as a dot pointing the way it is heading. A card over the map shows the arrival time at your stop, how today compares with when the bus usually comes (never with the timetable, once it has a few recent trips), and how many stops are done. Before the first stop, it counts down to the earliest the bus has reached your stop lately and says &quot;Earliest it has come lately&quot;, so the bus does not come before the time shown. A small widget shows the card alone.</P>
      <Ul>
        <Li><strong>On a phone</strong>: While the bus is moving, the Bus Tracker card on a dashboard of cards shows a small map with the bus under its arrival line. Tap the card, or the Bus tile, to open the full map. Before the trip starts and once it is done, the card shows the arrival line alone</Li>
        <Li><strong>Camera and map style</strong>: In <Go>Settings &gt; Bus Tracking &gt; Live Tracking</Go>, choose whether the map follows the bus or shows the whole route</Li>
        <Li><strong>Trip history</strong>: Each finished trip is kept as a one-line summary; set how long history is kept under <strong>Keep history</strong></Li>
        <Li><strong>Arrival time accuracy</strong>: Shows how far off the predicted arrival time typically was at 20, 15, 10, 5 and 2 minutes out</Li>
      </Ul>
      <H2>FirstView Emails</H2>
      <P>If your district uses FirstView, Prism can read its arrival emails in Gmail instead, with no program to run. The widget then shows the arrival time and no map.</P>
      <Ul>
        <Li><strong>Connect Gmail</strong>: In <Go>Settings &gt; Bus Tracking</Go>, connect the Gmail account that receives FirstView emails (optionally set a Gmail label to narrow the search)</Li>
        <Li><strong>Discover routes</strong>: Prism scans for FirstView emails and creates the routes it finds, each with its stop</Li>
      </Ul>
    </>
  );
}
