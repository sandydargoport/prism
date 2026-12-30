import { H3, P, Go } from './prims';

export function PwaHelp() {
  return (
    <>
      <P>Install Prism as an app on your device for quick access without opening a browser.</P>
      <H3>iOS (Safari)</H3>
      <P>Open Prism in <Go outside>Safari &gt; tap</Go> <Go outside><strong>Share</strong> &gt; <strong>Add to Home Screen</strong> &gt; <strong>Add</strong></Go>.</P>
      <H3>Android (Chrome)</H3>
      <P>Open in <Go outside>Chrome &gt; tap</Go> <Go outside><strong>Menu</strong> &gt; <strong>Install app</strong></Go>.</P>
      <H3>Desktop (Chrome/Edge)</H3>
      <P>Click the <strong>install icon</strong> in the address bar.</P>
      <H3>Opening it again</H3>
      <P>On Android and in Chrome or Edge on a computer, opening the app while it is already open brings it back as you left it. The shortcuts on its icon (press and hold, or right-click on a computer) open Shopping List, Tasks or Messages. An app installed before this was added may need to be installed again.</P>
    </>
  );
}
