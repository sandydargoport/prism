import { H2, P, Li, Ul } from './prims';

export function RecipesHelp() {
  return (
    <>
      <P>A recipe library you can scale, shop from, and drop onto the meal planner.</P>
      <H2>Adding Recipes</H2>
      <P>Start from the <strong>Add ▾</strong> menu (on a phone, the <strong>…</strong> menu; the round button adds one by hand).</P>
      <Ul>
        <Li><strong>Import from URL</strong>: Paste a recipe web address and Prism pulls in the details</Li>
        <Li><strong>Import from Paprika</strong>: Upload a Paprika export file</Li>
        <Li><strong>Paste recipe text</strong>: Paste raw recipe text and Prism structures it</Li>
        <Li><strong>Create manually</strong>: Fill in the form, including an optional photo</Li>
        <Li><strong>Sync from Tandoor / Mealie</strong>: Connect a server with an API token; the review screen pre-selects adds and updates while removals are opt-in, and re-syncing is safe to repeat</Li>
        <Li><strong>Sending edits back</strong>: With a token that can write, edits made in Prism to a synced recipe (name, description, servings, times, ingredients and steps) are offered in the review to send back. Each server says <strong>Reads only</strong> or <strong>Reads and writes</strong></Li>
      </Ul>
      <H2>Using a Recipe</H2>
      <Ul>
        <Li><strong>Scale servings</strong>: Use the servings stepper or the quick multiplier buttons (½×, 1×, 2×…); ingredient amounts rescale automatically</Li>
        <Li><strong>Add to shopping list</strong>: Send the (scaled) ingredients straight to a shopping list</Li>
        <Li><strong>Add to Meal Plan</strong>: Pick a day on the two-week mini-calendar and a meal type (defaults to Dinner) to place it on the planner</Li>
        <Li><strong>Favorite</strong> and search across name, description, cuisine, and category; filter by cuisine or category</Li>
      </Ul>
    </>
  );
}
