import { H2, P, Li, Ul } from './prims';

export function GoalsHelp() {
  return (
    <>
      <P>Set goals that children work toward by earning points from chore completions.</P>
      <H2>How Points Work</H2>
      <P>Points are earned from approved chores. Each child&apos;s points fill goals in two steps:</P>
      <Ul>
        <Li><strong>Recurring</strong> goals, in order, take the points earned in their own week, month or year first. A past period the goal was reached spent its cost. A period it was not reached spends nothing, so those points are kept.</Li>
        <Li><strong>One-time</strong> goals, in order, fill from every point not yet spent. The top one fills first, and the rest flows to the next.</Li>
      </Ul>
      <H2>Goals for one child</H2>
      <P>When adding or editing a goal, <strong>For</strong> picks who it is for: <strong>Everyone</strong>, or one or more children. Only their points fill it, and only their progress shows on it. A child&apos;s points skip goals that are not theirs and fill the next one in the order.</P>
      <H2>Recurring vs One-Time</H2>
      <Ul>
        <Li><strong>Recurring</strong> goals reset each period (weekly, monthly, yearly)</Li>
        <Li><strong>One-time</strong> goals accumulate until achieved. When you give the reward, tap <strong>Redeem</strong> next to that child on the goal: its points are spent and it starts again at 0 for them, filling from points they earn after that. Any extra points they had move on to the goals below. Other children keep their progress.</Li>
      </Ul>
      <H2>History</H2>
      <P>A small count such as <strong>×3</strong> next to a child shows how many times they have reached that goal: redemptions for a one-time goal, periods reached for a recurring one.</P>
      <H2>Celebrations</H2>
      <P>When a goal is fully achieved, a seasonal celebration animation plays, themed to the nearest holiday (St. Patrick&apos;s, Easter, July 4th, Halloween, Thanksgiving, Christmas, etc.).</P>
    </>
  );
}
