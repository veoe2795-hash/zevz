import type { ZevaState } from '@/lib/zeva-spec';
import type { ZevaActivityId } from '@/lib/zeva-emotion';

export interface ZevaActivitySpec {
  id: ZevaActivityId;
  label: string;
  durationMs: number;
  state: ZevaState;
  replyHi: string;
  /** Compositor-only transform keyframes for motion/react */
  animate: {
    x?: number[];
    y?: number[];
    rotate?: number[];
    scale?: number[];
    opacity?: number[];
  };
  repeat: number;
}

export const ZEVA_ACTIVITIES: Record<ZevaActivityId, ZevaActivitySpec> = {
  dance: {
    id: 'dance',
    label: 'Dance',
    durationMs: 3600,
    state: 'EXCITED',
    replyHi: 'Chalo thoda dance karte hain!',
    animate: {
      x: [0, -14, 14, -10, 10, 0],
      y: [0, -12, 0, -16, 0, 0],
      rotate: [0, -12, 12, -8, 8, 0],
      scale: [1, 1.05, 0.98, 1.06, 0.99, 1],
    },
    repeat: 1,
  },
  happy_jump: {
    id: 'happy_jump',
    label: 'Happy Jump',
    durationMs: 1800,
    state: 'HAPPY',
    replyHi: 'Yay! Dekho mera happy jump!',
    animate: {
      y: [0, -28, 0, -18, 0],
      scale: [1, 1.06, 0.96, 1.04, 1],
    },
    repeat: 0,
  },
  spin: {
    id: 'spin',
    label: 'Spin',
    durationMs: 1600,
    state: 'EXCITED',
    replyHi: 'Ek quick spin!',
    animate: {
      rotate: [0, 360],
      scale: [1, 1.08, 1],
    },
    repeat: 0,
  },
  wave: {
    id: 'wave',
    label: 'Wave',
    durationMs: 2200,
    state: 'WAKE_UP',
    replyHi: 'Hello ji! Kaise ho?',
    animate: {
      rotate: [0, 8, -6, 8, -4, 0],
      y: [0, -6, 0, -4, 0],
    },
    repeat: 0,
  },
  peek: {
    id: 'peek',
    label: 'Peek-a-Boo',
    durationMs: 2500,
    state: 'CURIOUS',
    replyHi: 'Peek-a-boo! Main yahin hoon!',
    animate: {
      x: [0, -24, -24, 18, 0],
      y: [0, 12, 12, -6, 0],
      rotate: [0, -16, -16, 10, 0],
      opacity: [1, 0.55, 1, 1, 1],
    },
    repeat: 0,
  },
  funny_face: {
    id: 'funny_face',
    label: 'Funny Face',
    durationMs: 2600,
    state: 'LAUGHING',
    replyHi: 'Hehe, dekho mera funny face!',
    animate: {
      rotate: [0, -15, 15, -10, 10, 0],
      scale: [1, 1.12, 0.92, 1.1, 1],
    },
    repeat: 0,
  },
  celebrate: {
    id: 'celebrate',
    label: 'Celebrate',
    durationMs: 3200,
    state: 'SUCCESS',
    replyHi: 'Shabash! Chalo celebrate karte hain!',
    animate: {
      y: [0, -24, 0, -20, 0, -14, 0],
      rotate: [0, -10, 10, -8, 8, 0],
      scale: [1, 1.08, 1, 1.06, 1],
    },
    repeat: 0,
  },
  laugh: {
    id: 'laugh',
    label: 'Laugh',
    durationMs: 2200,
    state: 'LAUGHING',
    replyHi: 'Haha, woh mazedar tha!',
    animate: {
      y: [0, -8, 2, -9, 2, -6, 0],
      rotate: [0, 4, -4, 5, -5, 0],
    },
    repeat: 0,
  },
  stretch: {
    id: 'stretch',
    label: 'Stretch',
    durationMs: 2400,
    state: 'WAKE_UP',
    replyHi: 'Thoda stretch kar leti hoon!',
    animate: {
      scale: [1, 1.09, 0.96, 1.05, 1],
      y: [0, -10, 4, -6, 0],
      rotate: [0, -8, 8, 0],
    },
    repeat: 0,
  },
  exercise: {
    id: 'exercise',
    label: 'Mini Exercise',
    durationMs: 3200,
    state: 'WORKING',
    replyHi: 'Ek-do, ek-do! Fitness zaroori hai!',
    animate: {
      y: [0, -16, 4, -16, 4, -16, 0],
      scale: [1, 1.04, 0.97, 1.04, 0.97, 1],
    },
    repeat: 0,
  },
  acrobatic: {
    id: 'acrobatic',
    label: 'Flip Trick',
    durationMs: 2000,
    state: 'EXCITED',
    replyHi: 'Dekho ek playful flip!',
    animate: {
      y: [0, -34, -22, 0],
      rotate: [0, 180, 360],
      scale: [1, 0.9, 1.06, 1],
    },
    repeat: 0,
  },
  hover_around: {
    id: 'hover_around',
    label: 'Hover Around',
    durationMs: 3800,
    state: 'CURIOUS',
    replyHi: 'Thoda hawa mein ghoom aati hoon!',
    animate: {
      x: [0, 26, 0, -26, 0],
      y: [0, -14, -22, -10, 0],
      rotate: [0, 8, 0, -8, 0],
    },
    repeat: 0,
  },
  return_home: {
    id: 'return_home',
    label: 'Return Home',
    durationMs: 1100,
    state: 'IDLE',
    replyHi: 'Wapas apni jagah aa gayi.',
    animate: {
      scale: [0.95, 1.03, 1],
      y: [0, -6, 0],
    },
    repeat: 0,
  },
  sleep: {
    id: 'sleep',
    label: 'Sleep',
    durationMs: 0,
    state: 'SLEEPING',
    replyHi: "Theek hai, main aaram kar rahi hoon. Bulane ke liye 'Hey ZEVA' kahiye.",
    animate: {
      y: [0, 4, 0],
      rotate: [0, -5, 0],
    },
    repeat: 0,
  },
  wake_up: {
    id: 'wake_up',
    label: 'Wake Up',
    durationMs: 1800,
    state: 'WAKE_UP',
    replyHi: 'Good! Main wapas jag gayi!',
    animate: {
      y: [6, -18, 0],
      scale: [0.94, 1.08, 1],
      rotate: [0, 6, -4, 0],
    },
    repeat: 0,
  },
};

export const QUICK_ACTIVITY_BUTTONS: ZevaActivityId[] = [
  'dance',
  'happy_jump',
  'spin',
  'wave',
  'funny_face',
  'celebrate',
  'peek',
  'stretch',
  'exercise',
  'acrobatic',
  'hover_around',
  'return_home',
];
