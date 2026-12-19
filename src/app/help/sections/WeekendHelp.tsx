import { P, Li, Ul } from './prims';

export function WeekendHelp() {
  return (
    <>
      <P>A shared board of places and activities to try together on weekends.</P>
      <Ul>
        <Li><strong>Want to Try / Been There</strong>: Switch between the two status tabs; add places with the Add Place button</Li>
        <Li><strong>Favorites</strong>: Star places and filter to just your favorites</Li>
        <Li><strong>Tags</strong>: Pick from a fixed preset list (Outdoor, Nature, Hike, Food, Museum, Park, Playground…); the board groups places by tag, and you can filter by one or more tags</Li>
        <Li><strong>Mark as Visited</strong>: One tap bumps the visit count (shown as pips) and records the last-visited date, moving the place to Been There</Li>
      </Ul>
    </>
  );
}
