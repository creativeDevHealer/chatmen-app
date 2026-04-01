import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { ComponentProps } from 'react';

export const chatActions = [
  {
    id: 'screenshot',
    title: 'Screenshot',
    subtitle: 'Upload & analyze',
    icon: 'photo-camera',
  },
  {
    id: 'new-chat',
    title: 'New Chat',
    subtitle: 'Start fresh',
    icon: 'add',
  },
] as const;

export const chatFilters = ['All', 'Person', 'Other'] as const;

export type ChatThread = {
  title: string;
  time: string;
  subtitle: string;
};

export const chatThreads: ChatThread[] = [];

export type KeyboardPreviewMessage = {
  id: string;
  role: 'them' | 'you';
  text: string;
  time: string;
};

export type KeyboardReplySet = {
  primary: string;
  alternatives: string[];
};

export const keyboardPreviewConversation: KeyboardPreviewMessage[] = [
  {
    id: 'them-1',
    role: 'them',
    text: "Should we find a fun outdoor spot since it's going to be warm out?",
    time: 'Today 6:53 PM',
  },
  {
    id: 'you-1',
    role: 'you',
    text: 'Sure :)',
    time: 'Today 6:58 PM',
  },
];

export const keyboardAutoReplies: KeyboardReplySet = {
  primary: "Oh so you're an outdoorsy girl?",
  alternatives: [
    "Let's do something low-key with a good view.",
    "Only if you promise not to out-hike me.",
    'Sunset walk or rooftop drinks. Pick your lane.',
  ],
};

export const rosterFeatures = [
  {
    label: 'Rizz Score',
    icon: 'query-stats',
  },
  {
    label: 'Analysis',
    icon: 'psychology',
  },
  {
    label: 'Insights',
    icon: 'lightbulb-outline',
  },
] as const;

export const drawerTopLinks: Array<{
  label: string;
  icon: ComponentProps<typeof MaterialIcons>['name'];
  highlight?: boolean;
}> = [
  {
    label: 'Account',
    icon: 'person-outline',
  },
  {
    label: 'Talk to Founder',
    icon: 'chat-bubble-outline',
    highlight: true,
  },
] as const;

export const drawerBottomLinks: Array<{
  label: string;
  icon: ComponentProps<typeof MaterialIcons>['name'];
  highlight?: boolean;
}> = [
  {
    label: 'Join our Community',
    icon: 'forum',
  },
  {
    label: 'Logout',
    icon: 'logout',
    highlight: true,
  },
] as const;

export const personas = [
  { label: 'Balanced', emoji: '⚖️', ring: '#FF453A' },
  { label: 'Pickup', emoji: '💋', ring: '#FF453A' },
  { label: 'Freaky', emoji: '😈', ring: '#7C5CFF' },
  { label: 'Alpha', emoji: '👑', ring: '#F8C341' },
  { label: 'Friendly', emoji: '✋', ring: '#20E4C7' },
  { label: 'Romantic', emoji: '❤️', ring: '#FF6B5E' },
  { label: 'Utility', emoji: '💬', ring: '#FFFFFF' },
  { label: 'Banter', emoji: '😂', ring: '#FFFFFF' },
  { label: 'Smart', emoji: '🤓', ring: '#FFFFFF' },
  { label: 'Cool', emoji: '😌', ring: '#FFFFFF' },
  { label: 'Clutch', emoji: '🎯', ring: '#FFFFFF' },
  { label: 'Keeper', emoji: '💎', ring: '#FFFFFF' },
  { label: 'Subtle', emoji: '🎭', ring: '#FFFFFF' },
  { label: 'Energy', emoji: '⚡', ring: '#FFFFFF' },
  { label: 'Intense', emoji: '🌑', ring: '#FFFFFF' },
  { label: 'Commander', emoji: '🎖️', ring: '#FFFFFF' },
  { label: 'Persuader', emoji: '🤝', ring: '#FFFFFF' },
  { label: 'Collaborator', emoji: '🧩', ring: '#FFFFFF' },
  { label: 'Host', emoji: '🎉', ring: '#FFFFFF' },
  { label: 'Peacekeeper', emoji: '🕊️', ring: '#FFFFFF' },
  { label: 'Entertainer', emoji: '🎤', ring: '#FFFFFF' },
  { label: 'Mentor', emoji: '🎓', ring: '#FFFFFF' },
  { label: 'Diplomat', emoji: '🏛️', ring: '#FFFFFF' },
  { label: 'Strategist', emoji: '♟️', ring: '#FFFFFF' },
  { label: 'Confidant', emoji: '🤫', ring: '#FFFFFF' },
  { label: 'Socialite', emoji: '✨', ring: '#FFFFFF' },
  { label: 'Motivator', emoji: '💪', ring: '#FFFFFF' },
] as const;

export type PersonaLabel = (typeof personas)[number]['label'];

export const personaDetails: Record<
  PersonaLabel,
  {
    description: string;
    background: string;
  }
> = {
  Balanced: {
    description:
      'Grounded messaging that keeps things calm, clear, and easy to respond to without overcommitting the vibe.',
    background: '#241B12',
  },
  Pickup: {
    description:
      'Bold flirt energy with sharper lines, stronger tension, and playful confidence built to create attraction fast.',
    background: '#2A1016',
  },
  Freaky: {
    description:
      'Riskier, more suggestive delivery for high-voltage chemistry when the conversation is already clearly there.',
    background: '#19102F',
  },
  Alpha: {
    description:
      'High-conviction leadership and decisiveness that frames you as composed, intentional, and hard to ignore.',
    background: '#241C07',
  },
  Friendly: {
    description:
      'Warm, easygoing responses that feel open, kind, and approachable without killing momentum or sounding flat.',
    background: '#04241F',
  },
  Romantic: {
    description:
      'Soft, intimate communication with warmth and emotional pull for moments that need more heart than swagger.',
    background: '#2B1116',
  },
  Utility: {
    description:
      'Direct, practical replies focused on clarity, logistics, and useful communication when emotion is not the point.',
    background: '#1E1E22',
  },
  Banter: {
    description:
      'Quick jokes, teasing, and lightweight back-and-forth designed to keep the energy high and the replies flowing.',
    background: '#1F1D12',
  },
  Smart: {
    description:
      'Sharper language, more thoughtful references, and polished phrasing for a clever but still natural tone.',
    background: '#18202A',
  },
  Cool: {
    description:
      'Relaxed and unbothered messaging that keeps the vibe smooth, minimal, and socially effortless.',
    background: '#1C1F22',
  },
  Clutch: {
    description:
      'High-pressure rescue mode for awkward moments, stalled chats, and replies that need a strong recovery.',
    background: '#221517',
  },
  Keeper: {
    description:
      'Thoughtful, secure, relationship-coded communication that signals long-term value without becoming heavy.',
    background: '#11202A',
  },
  Subtle: {
    description:
      'Low-key delivery with soft intent for situations where less is more and attraction should stay understated.',
    background: '#1F1B22',
  },
  Energy: {
    description:
      'Fast, upbeat, highly animated messaging for conversations that benefit from momentum and visible enthusiasm.',
    background: '#231C0C',
  },
  Intense: {
    description:
      'A heavier, more serious presence that adds gravity, tension, and emotional weight to the exchange.',
    background: '#161616',
  },
  Commander: {
    description:
      'Firm, authoritative phrasing that takes control of the situation and moves the conversation with structure.',
    background: '#221714',
  },
  Persuader: {
    description:
      'Influential language that nudges decisions smoothly and makes your ask feel obvious, easy, and compelling.',
    background: '#1F1A0E',
  },
  Collaborator: {
    description:
      'Team-oriented communication that sounds cooperative, inclusive, and easy to work with in shared situations.',
    background: '#122126',
  },
  Host: {
    description:
      'Inviting social energy designed to make people feel welcomed, seen, and excited to join your plan.',
    background: '#25140F',
  },
  Peacekeeper: {
    description:
      'Calm, de-escalating language for sensitive exchanges that need reassurance, tact, and emotional steadiness.',
    background: '#11231D',
  },
  Entertainer: {
    description:
      'Charismatic, playful responses that keep attention high and make the conversation feel lively and memorable.',
    background: '#231715',
  },
  Mentor: {
    description:
      'Patient, insightful phrasing that sounds experienced and thoughtful without turning preachy or distant.',
    background: '#1B1B12',
  },
  Diplomat: {
    description:
      "Poised professional communication that handles sensitive situations with grace and composure. Navigates difficult conversations, delivers hard news with care, and repairs relationships while maintaining everyone's dignity.",
    background: '#01261E',
  },
  Strategist: {
    description:
      'Calculated, deliberate messaging that optimizes timing, framing, and leverage before making the next move.',
    background: '#18181D',
  },
  Confidant: {
    description:
      'Safe, trusted, emotionally intelligent communication that encourages openness and deeper conversation.',
    background: '#1F1517',
  },
  Socialite: {
    description:
      'Polished, socially fluid language made for group settings, events, and conversations with high social energy.',
    background: '#241C16',
  },
  Motivator: {
    description:
      'Encouraging, energizing communication that pushes momentum forward and makes the other person feel capable.',
    background: '#23150D',
  },
};
