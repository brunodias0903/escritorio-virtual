import {
  ArrowRight,
  BellRing,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  ChevronUp,
  Eye,
  EyeOff,
  Gamepad2,
  HeadphoneOff,
  Headphones,
  Home,
  LayoutGrid,
  Lightbulb,
  Loader2,
  Lock,
  LogOut,
  Maximize2,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  Minus,
  Monitor,
  Move,
  Palette,
  Pencil,
  Phone,
  PhoneOff,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  Shield,
  Smile,
  Undo2,
  Unlock,
  User,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  type LucideIcon,
} from 'lucide-react';

export type IconName =
  | 'mic'
  | 'micOff'
  | 'volume'
  | 'volumeOff'
  | 'headphones'
  | 'headphonesOff'
  | 'video'
  | 'videoOff'
  | 'screen'
  | 'smile'
  | 'chat'
  | 'people'
  | 'exit'
  | 'plus'
  | 'minus'
  | 'pencil'
  | 'shield'
  | 'chevronUp'
  | 'desk'
  | 'expand'
  | 'shrink'
  | 'eye'
  | 'eyeOff'
  | 'search'
  | 'lock'
  | 'unlock'
  | 'move'
  | 'chevronLeft'
  | 'chevronRight'
  | 'chevronsRight'
  | 'arrowRight'
  | 'user'
  | 'phone'
  | 'phoneOff'
  | 'undo'
  | 'palette'
  | 'settings'
  | 'remote'
  | 'lightbulb'
  | 'loader'
  | 'grid'
  | 'pin'
  | 'pinOff'
  | 'calendar'
  | 'nudge';

const LUCIDE_MAP: Record<IconName, LucideIcon> = {
  mic: Mic,
  micOff: MicOff,
  volume: Volume2,
  volumeOff: VolumeX,
  headphones: Headphones,
  headphonesOff: HeadphoneOff,
  video: Video,
  videoOff: VideoOff,
  screen: Monitor,
  smile: Smile,
  chat: MessageCircle,
  people: Users,
  exit: LogOut,
  plus: Plus,
  minus: Minus,
  pencil: Pencil,
  shield: Shield,
  chevronUp: ChevronUp,
  desk: Home,
  expand: Maximize2,
  shrink: Minimize2,
  eye: Eye,
  eyeOff: EyeOff,
  search: Search,
  lock: Lock,
  unlock: Unlock,
  move: Move,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  chevronsRight: ChevronsRight,
  arrowRight: ArrowRight,
  user: User,
  phone: Phone,
  phoneOff: PhoneOff,
  undo: Undo2,
  palette: Palette,
  settings: Settings,
  remote: Gamepad2,
  lightbulb: Lightbulb,
  loader: Loader2,
  grid: LayoutGrid,
  pin: Pin,
  pinOff: PinOff,
  calendar: CalendarDays,
  nudge: BellRing,
};

type Props = { name: IconName; size?: number; color?: string };

/** Ícones vetoriais padronizados com Lucide em toda a interface. */
export function Icon({ name, size = 20, color = 'currentColor' }: Props) {
  const Component = LUCIDE_MAP[name];
  return (
    <Component
      size={size}
      color={color}
      strokeWidth={1.5}
      aria-hidden={true}
      focusable={false}
      style={{
        display: 'block',
        flexShrink: 0,
        animation:
          name === 'loader' ? 'dsIconSpin 0.8s linear infinite' : undefined,
      }}
    />
  );
}
