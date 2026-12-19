import { P, Li, Ul, Go } from './prims';

export function VoiceApiHelp() {
  return (
    <>
      <P>Control and read Prism by voice through Home Assistant, Alexa skills, or Node-RED via the built-in Voice API.</P>
      <Ul>
        <Li><strong>Generate a token</strong> in <Go>Settings &gt; Security</Go></Li>
        <Li><strong>Pick a scope</strong>: Choose <strong>Voice API only (recommended)</strong> for Alexa / Home Assistant; it reaches the Voice API plus read-only REST sensors, not writes. Full access (legacy) is broader</Li>
        <Li>Point your automation platform at the Voice API with the token; see the Home Assistant and Voice API docs for endpoints</Li>
      </Ul>
    </>
  );
}
