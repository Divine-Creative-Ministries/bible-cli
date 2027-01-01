/** The rooms of a study and its talks, where {{T3 Code}} lists projects and threads. */
import { Nav } from '~/bible/Nav';
import type { SidebarRouteReveal } from './sidebar/routeReveal';

export * from './Sidebar.upstream';
export default function Sidebar(_: { routeReveal: SidebarRouteReveal }) {
  return <Nav />;
}
