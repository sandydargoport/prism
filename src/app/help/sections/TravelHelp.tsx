import { P, Li, Ul } from './prims';

export function TravelHelp() {
  return (
    <>
      <P>A 3D globe and list of places your family has been or wants to go.</P>
      <Ul>
        <Li><strong>Globe &amp; Places tabs</strong>: Spin the globe to see your pins, or switch to the Places list. A dark-mode toggle restyles the globe</Li>
        <Li><strong>Pins</strong>: Add locations, trip stops, or national parks; each pin is either <strong>Want to Go</strong> or <strong>Been There</strong> and can hold photos</Li>
        <Li><strong>Search</strong>: Type a place name to look it up and drop a pin at the right spot</Li>
        <Li><strong>Trips</strong>: Group multiple stops into a trip</Li>
      </Ul>
      <P>The globe needs a browser that can show 3D graphics (WebGL). In one that can&apos;t, Travel opens on the Places list and everything except the map works.</P>
      <P>For satellite-quality globe imagery you can add a Mapbox token in Settings; the globe still works without one.</P>
    </>
  );
}
