import { H2, P, Li, Ul } from './prims';

export function GoalsHelp() {
  return (
    <>
      <P>Set goals that children work toward by earning points from chore completions.</P>
      <H2>How Points Work</H2>
      <P>Points are earned from approved chores. The waterfall system allocates points in priority order: highest priority goals fill first, overflow goes to the next goal.</P>
      <H2>Goals for one child</H2>
      <P>When adding or editing a goal, <strong>For</strong> picks who it is for: <strong>Everyone</strong>, or one or more children. Only their points fill it, and only their progress shows on it. A child&apos;s points skip goals that are not theirs and fill the next one in the order.</P>
      <H2>Recurring vs One-Time</H2>
      <Ul>
        <Li><strong>Recurring</strong> goals reset each period (weekly, monthly, yearly)</Li>
        <Li><strong>One-time</strong> goals accumulate until achieved, then a parent taps <strong>Reset</strong> on the goal to start it over</Li>
      </Ul>
      <H2>Celebrations</H2>
      <P>When a goal is fully achieved, a seasonal celebration animation plays, themed to the nearest holiday (St. Patrick&apos;s, Easter, July 4th, Halloween, Thanksgiving, Christmas, etc.).</P>
    </>
  );
}
