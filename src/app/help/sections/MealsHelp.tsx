import { P, Li, Ul, Go } from './prims';

export function MealsHelp() {
  return (
    <>
      <P>Weekly meal planner with optional recipe integration.</P>
      <Ul>
        <Li><strong>Plan meals</strong> per day: a name is all you need; optionally link a recipe from your library</Li>
        <Li><strong>One meal on several days</strong>: when adding a meal, tap more than one day under <strong>Days</strong> (leftovers on Tuesday, Wednesday and Thursday), and it goes on each</Li>
        <Li><strong>Repeating meals</strong>: when adding a meal, choose <strong>Repeat</strong> (Daily, Weekly, Every weekday, Monthly, Yearly or Custom), such as pizza every Friday. Each meal it makes can be cooked, edited or moved on its own. Deleting one asks whether to delete <strong>This meal</strong> or <strong>This and later ones</strong>, which stops the repeat</Li>
        <Li><strong>Multiple meal types</strong>: Breakfast, Lunch, Dinner, Snack, with an optional time of day</Li>
        <Li><strong>Drag meals between days</strong> to reschedule (touch supported)</Li>
        <Li><strong>Each day&apos;s forecast</strong>: with weather set up, each day from today on shows its weather icon and high/low beside the date, the same forecast the Calendar&apos;s week view shows. Past days and days beyond the forecast show none</Li>
        <Li><strong>Mark as cooked</strong> to track what&apos;s been prepared</Li>
        <Li>Days follow your <strong>Week Starts On</strong> setting (<Go>Settings &gt; General</Go>)</Li>
        <Li>On a dashboard, a Meals widget too small for the whole week opens at the next meal: the next one today not yet eaten, or the first meal of the next day that has one. Meals that are over are greyed and sit above it; scroll up to see them. A meal is over an hour after its time (the time set on it, or else breakfast 7am, lunch 12pm, snack 3pm, dinner 6pm). As the day goes on the list follows; after you scroll it, it goes back about 30 seconds after you stop. The Meals page still shows the whole week.</Li>
        <Li><strong>Sync a meal plan</strong> with Tandoor or Mealie from the <strong>Add ▾</strong> menu (on a phone, the <strong>…</strong> menu). The review lists what changed there and, with a token that can write, the changes made in Prism to send back</Li>
      </Ul>
    </>
  );
}
