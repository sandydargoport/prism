import { P, Li, Ul, Go } from './prims';

export function PhotosHelp() {
  return (
    <>
      <P>Photo gallery with local uploads plus OneDrive and Immich sync.</P>
      <Ul>
        <Li><strong>Gallery</strong>: Browse all photos with lightbox view; filter to <strong>Favorites</strong></Li>
        <Li><strong>Slideshow</strong>: the photos behind the dashboard, in the photo frame and in Away mode. Each photo fades into the next with a slow Ken Burns zoom</Li>
        <Li><strong>Sources</strong>: Local uploads, OneDrive, or Immich. Synced sources refresh automatically about every 30 minutes</Li>
        <Li><strong>Tag for:</strong> In the lightbox, toggle where each photo may appear: <strong>Wallpaper</strong>, <strong>Gallery</strong> and <strong>Photo frame</strong></Li>
        <Li><strong>Pages</strong>: Photos come 50 to a page, with numbered pages underneath. Filters cover the whole library</Li>
        <Li><strong>Bulk select</strong> (desktop): tap <strong>Select</strong>, then tap photos, <strong>Shift-click</strong> to select a range, or drag across photos. <strong>Select page</strong> picks this page, <strong>Select all</strong> every photo matching the filters, then show in or remove from Prism at once</Li>
        <Li><strong>Below-HD indicator</strong>: A resolution dot flags low-resolution photos so you can filter them out of wallpapers</Li>
      </Ul>
      <P>Manage sources in <Go>Settings &gt; Photos</Go>. <Go>Settings &gt; Photos &gt; <strong>Pinned Photos</strong></Go> shows one photo in place of the slideshow, behind the dashboard (<strong>Dashboard Wallpaper</strong>) or in the photo frame (<strong>Photo frame</strong>), on the screen where you pin it.</P>
      <P><Go>Settings &gt; Photos &gt; Captions and On this day</Go> has <strong>Show when photos were taken</strong> (a short line in a free corner), <strong>Show where photos were taken</strong>, and <strong>On this day</strong>, which shows photos from earlier years on this date more often. They apply on every screen, behind the dashboard and in the photo frame.</P>
    </>
  );
}
