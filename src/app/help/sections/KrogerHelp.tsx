import { P, Li, Ul, Go } from './prims';

export function KrogerHelp() {
  return (
    <>
      <P>Push your shopping list to your online Kroger or Mariano&apos;s cart.</P>
      <Ul>
        <Li><strong>Connect</strong>: In <Go>Settings &gt; Integrations</Go>, open the <strong>Kroger</strong> card, add your API credentials, connect your account (per-user OAuth), and pick your store</Li>
        <Li><strong>Send to Kroger</strong>: From the Shopping page, tap Send to Kroger to push unchecked items; match each item to a product (SKU) and set a quantity</Li>
        <Li>This is a one-way push to your cart on demand. It is not a two-way list sync</Li>
      </Ul>
    </>
  );
}
