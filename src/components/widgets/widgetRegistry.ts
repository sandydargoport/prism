import { ComponentType, lazy } from 'react';
import { ClockWidget } from './ClockWidget';
import { WeatherWidget } from './WeatherWidget';

// Lazy-load non-default widgets to reduce initial bundle size
const CalendarWidget = lazy(() => import('./CalendarWidget').then(m => ({ default: m.CalendarWidget })));
const TasksWidget = lazy(() => import('./TasksWidget').then(m => ({ default: m.TasksWidget })));
const MessagesWidget = lazy(() => import('./MessagesWidget').then(m => ({ default: m.MessagesWidget })));
const ChoresWidget = lazy(() => import('./ChoresWidget').then(m => ({ default: m.ChoresWidget })));
const ShoppingWidget = lazy(() => import('./ShoppingWidget').then(m => ({ default: m.ShoppingWidget })));
const MealsWidget = lazy(() => import('./MealsWidget').then(m => ({ default: m.MealsWidget })));
const BirthdaysWidget = lazy(() => import('./BirthdaysWidget').then(m => ({ default: m.BirthdaysWidget })));
const PhotoWidget = lazy(() => import('./PhotoWidget').then(m => ({ default: m.PhotoWidget })));
const PointsWidget = lazy(() => import('./PointsWidget').then(m => ({ default: m.PointsWidget })));
const WishesWidget = lazy(() => import('./WishesWidget').then(m => ({ default: m.WishesWidget })));
const BusTrackingWidget = lazy(() => import('./BusTrackingWidget').then(m => ({ default: m.BusTrackingWidget })));
const NowNextWidget = lazy(() => import('./NowNextWidget').then(m => ({ default: m.NowNextWidget })));
const CountdownWidget = lazy(() => import('./CountdownWidget').then(m => ({ default: m.CountdownWidget })));
const SunArcWidget = lazy(() => import('./SunArcWidget').then(m => ({ default: m.SunArcWidget })));
const TravelWidget = lazy(() => import('./TravelWidget').then(m => ({ default: m.TravelWidget })));
const WifiWidget = lazy(() => import('./WifiWidget').then(m => ({ default: m.WifiWidget })));
const MaintenanceWidget = lazy(() => import('./MaintenanceWidget').then(m => ({ default: m.MaintenanceWidget })));

export interface WidgetProps {
  className?: string;
  gridW?: number;
  gridH?: number;
  backgroundColor?: string;
  [key: string]: unknown;
}

export interface WidgetRegistryEntry {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  component: ComponentType<any>;
  label: string;
  icon: string;
  minW: number;
  minH: number;
  defaultW: number;
  defaultH: number;
  maxW?: number;
  maxH?: number;
  hasGrid?: boolean;
  /** Has an empty state (it draws WidgetEmpty), so it can hide when empty
   *  (#738). Clock, weather, calendar, photos and travel always have
   *  something to show. */
  canBeEmpty?: boolean;
}

export const WIDGET_REGISTRY: Record<string, WidgetRegistryEntry> = {
  clock: {
    component: ClockWidget,
    label: 'Clock',
    icon: 'Clock',
    minW: 8,
    minH: 4,
    defaultW: 14,
    defaultH: 8,
  },
  weather: {
    component: WeatherWidget,
    label: 'Weather',
    icon: 'Cloud',
    minW: 8,
    minH: 4,
    defaultW: 16,
    defaultH: 10,
  },
  calendar: {
    component: CalendarWidget,
    label: 'Calendar',
    icon: 'Calendar',
    minW: 12,
    minH: 8,
    defaultW: 24,
    defaultH: 16,
    hasGrid: true,
  },
  tasks: {
    component: TasksWidget,
    label: 'Tasks',
    icon: 'CheckSquare',
    minW: 8,
    minH: 5,
    defaultW: 16,
    defaultH: 12,
    canBeEmpty: true,
  },
  messages: {
    component: MessagesWidget,
    label: 'Messages',
    icon: 'MessageSquare',
    minW: 8,
    minH: 5,
    defaultW: 16,
    defaultH: 12,
    canBeEmpty: true,
  },
  chores: {
    component: ChoresWidget,
    label: 'Chores',
    icon: 'ListChecks',
    minW: 8,
    minH: 5,
    defaultW: 16,
    defaultH: 12,
    canBeEmpty: true,
  },
  shopping: {
    component: ShoppingWidget,
    label: 'Shopping',
    icon: 'ShoppingCart',
    minW: 8,
    minH: 5,
    defaultW: 16,
    defaultH: 12,
    canBeEmpty: true,
  },
  meals: {
    component: MealsWidget,
    label: 'Meals',
    icon: 'UtensilsCrossed',
    minW: 12,
    minH: 6,
    defaultW: 24,
    defaultH: 14,
    canBeEmpty: true,
  },
  birthdays: {
    component: BirthdaysWidget,
    label: 'Birthdays',
    icon: 'Cake',
    minW: 8,
    minH: 5,
    defaultW: 16,
    defaultH: 10,
    canBeEmpty: true,
  },
  nowNext: {
    component: NowNextWidget,
    label: 'Now & Next',
    icon: 'Timer',
    minW: 12,
    minH: 4,
    defaultW: 24,
    defaultH: 6,
  },
  photos: {
    component: PhotoWidget,
    label: 'Photos',
    icon: 'Image',
    minW: 8,
    minH: 8,
    defaultW: 16,
    defaultH: 12,
  },
  points: {
    component: PointsWidget,
    label: 'Points',
    icon: 'Trophy',
    minW: 8,
    minH: 8,
    defaultW: 12,
    defaultH: 12,
    canBeEmpty: true,
  },
  wishes: {
    component: WishesWidget,
    label: 'Wishes',
    icon: 'Gift',
    minW: 8,
    minH: 6,
    defaultW: 12,
    defaultH: 10,
    canBeEmpty: true,
  },
  busTracking: {
    component: BusTrackingWidget,
    label: 'Bus Tracker',
    icon: 'Bus',
    minW: 8,
    minH: 6,
    defaultW: 12,
    defaultH: 8,
    canBeEmpty: true,
  },
  countdown: {
    component: CountdownWidget,
    label: 'Countdown',
    icon: 'Hourglass',
    minW: 6,
    minH: 4,
    defaultW: 10,
    defaultH: 8,
    canBeEmpty: true,
  },
  sunArc: {
    component: SunArcWidget,
    label: 'Sun arc',
    icon: 'Sunrise',
    minW: 12,
    minH: 6,
    defaultW: 24,
    defaultH: 10,
  },
  travel: {
    component: TravelWidget,
    label: 'Travel',
    icon: 'Globe',
    minW: 8,
    minH: 8,
    defaultW: 12,
    defaultH: 12,
  },
  maintenance: {
    component: MaintenanceWidget,
    label: 'Maintenance',
    icon: 'Wrench',
    minW: 8,
    minH: 5,
    defaultW: 12,
    defaultH: 10,
    canBeEmpty: true,
  },
  wifi: {
    component: WifiWidget,
    label: 'WiFi',
    icon: 'Wifi',
    minW: 6,
    minH: 8,
    defaultW: 10,
    defaultH: 14,
    canBeEmpty: true,
  },
};

export const ALL_WIDGET_TYPES = Object.keys(WIDGET_REGISTRY);

export const SCREENSAVER_WIDGETS = [
  { id: 'clock', label: 'Clock' },
  { id: 'weather', label: 'Weather' },
  { id: 'messages', label: 'Messages' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'birthdays', label: 'Birthdays' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'chores', label: 'Chores' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'meals', label: 'Meals' },
  { id: 'photos', label: 'Photos' },
  { id: 'wishes', label: 'Wishes' },
  { id: 'busTracking', label: 'Bus Tracker' },
  { id: 'nowNext', label: 'Now & Next' },
  { id: 'countdown', label: 'Countdown' },
];
