import { H3, P, Go } from './prims';

export function TroubleshootingHelp() {
  return (
    <>
      <H3>Forgot PIN</H3>
      <P>Ask a parent to reset it in <Go>Settings &gt; Security &gt; Member PINs</Go>.</P>
      <H3>PIN accepted, then asked again</H3>
      <P>Prism needs cookies to keep you signed in. If the PIN screen says this browser is blocking cookies, allow cookies for this site.</P>
      <H3>Calendar events not showing</H3>
      <P>Open the Calendar page and choose <strong>Manage calendars</strong> in the View menu. Is the calendar enabled? Tap &quot;Sync Now&quot; to force a refresh. Verify the Google / Microsoft / Apple connection is active in <Go>Settings &gt; Integrations</Go>.</P>
      <H3>Tasks/Shopping not syncing</H3>
      <P>Verify Microsoft (or Google) is connected in <Go>Settings &gt; Integrations</Go>. Check that sync is enabled on the list. Tap &quot;Sync All&quot; to force a refresh.</P>
      <H3>Widget not loading</H3>
      <P>Refresh the page. Turn the widget off and on in <Go>More &gt; Edit layout &gt; Widgets</Go>. Clear browser cache if stuck.</P>
      <H3>&quot;Reconnecting to Prism&quot;</H3>
      <P>The server isn&apos;t answering, usually because it is restarting after an update. The page opens by itself when the server is back. If it stays for more than a few minutes, check that the server is running. A screen that opens Prism at a plain http:// address can still show the browser&apos;s own error page if it is started while the server is down. An https:// address avoids that.</P>
    </>
  );
}
