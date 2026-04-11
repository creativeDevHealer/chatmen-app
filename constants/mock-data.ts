import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { ComponentProps } from 'react';

export const chatActions = [
  {
    id: 'screenshot',
    title: 'צילום מסך',
    subtitle: 'העלאה וניתוח',
    icon: 'photo-camera',
  },
  {
    id: 'new-chat',
    title: "צ'אט חדש",
    subtitle: 'התחלה חדשה',
    icon: 'add',
  },
] as const;

export const chatFilters = ['הכל', 'אדם', 'אחר'] as const;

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
    text: 'בא לך שנמצא מקום כיפי בחוץ? הולך להיות חם היום.',
    time: 'היום 18:53',
  },
  {
    id: 'you-1',
    role: 'you',
    text: 'בטח :)',
    time: 'היום 18:58',
  },
];

export const keyboardAutoReplies: KeyboardReplySet = {
  primary: 'אז את בקטע של טבע אה?',
  alternatives: [
    'בואי נעשה משהו רגוע עם נוף טוב.',
    'רק אם את מבטיחה לא להשאיר אותי מאחור בטיול.',
    'הליכת שקיעה או דרינק על גג. תבחרי את הווייב.',
  ],
};

export const rosterFeatures = [
  {
    label: 'ציון ריז',
    icon: 'query-stats',
  },
  {
    label: 'ניתוח',
    icon: 'psychology',
  },
  {
    label: 'תובנות',
    icon: 'lightbulb-outline',
  },
] as const;

export const drawerTopLinks: Array<{
  label: string;
  icon: ComponentProps<typeof MaterialIcons>['name'];
  highlight?: boolean;
}> = [
  {
    label: 'חשבון',
    icon: 'person-outline',
  },
] as const;

export const drawerBottomLinks: Array<{
  label: string;
  icon: ComponentProps<typeof MaterialIcons>['name'];
  highlight?: boolean;
}> = [
  {
    label: 'התנתקות',
    icon: 'logout',
    highlight: true,
  },
] as const;

export const personas = [
  { label: 'Balanced', name: 'מאוזן', emoji: '⚖️', ring: '#FF453A' },
  { label: 'Pickup', name: 'פיקאפ', emoji: '💋', ring: '#FF453A' },
  { label: 'Freaky', name: 'פריקי', emoji: '😈', ring: '#7C5CFF' },
  { label: 'Alpha', name: 'אלפא', emoji: '👑', ring: '#F8C341' },
  { label: 'Friendly', name: 'ידידותי', emoji: '✋', ring: '#20E4C7' },
  { label: 'Romantic', name: 'רומנטי', emoji: '❤️', ring: '#FF6B5E' },
  { label: 'Utility', name: 'שימושי', emoji: '💬', ring: '#FFFFFF' },
  { label: 'Banter', name: 'קנטרן', emoji: '😂', ring: '#FFFFFF' },
  { label: 'Smart', name: 'חכם', emoji: '🤓', ring: '#FFFFFF' },
  { label: 'Cool', name: 'קריר', emoji: '😌', ring: '#FFFFFF' },
  { label: 'Clutch', name: 'קלאץ׳', emoji: '🎯', ring: '#FFFFFF' },
  { label: 'Keeper', name: 'קיפר', emoji: '💎', ring: '#FFFFFF' },
  { label: 'Subtle', name: 'עדין', emoji: '🎭', ring: '#FFFFFF' },
  { label: 'Energy', name: 'אנרגטי', emoji: '⚡', ring: '#FFFFFF' },
  { label: 'Intense', name: 'עצים', emoji: '🌑', ring: '#FFFFFF' },
  { label: 'Commander', name: 'מפקד', emoji: '🎖️', ring: '#FFFFFF' },
  { label: 'Persuader', name: 'משכנע', emoji: '🤝', ring: '#FFFFFF' },
  { label: 'Collaborator', name: 'שיתופי', emoji: '🧩', ring: '#FFFFFF' },
  { label: 'Host', name: 'מארח', emoji: '🎉', ring: '#FFFFFF' },
  { label: 'Peacekeeper', name: 'שומר שלום', emoji: '🕊️', ring: '#FFFFFF' },
  { label: 'Entertainer', name: 'בדרן', emoji: '🎤', ring: '#FFFFFF' },
  { label: 'Mentor', name: 'מנטור', emoji: '🎓', ring: '#FFFFFF' },
  { label: 'Diplomat', name: 'דיפלומט', emoji: '🏛️', ring: '#FFFFFF' },
  { label: 'Strategist', name: 'אסטרטג', emoji: '♟️', ring: '#FFFFFF' },
  { label: 'Confidant', name: 'סוד', emoji: '🤫', ring: '#FFFFFF' },
  { label: 'Socialite', name: 'חברתי', emoji: '✨', ring: '#FFFFFF' },
  { label: 'Motivator', name: 'ממריץ', emoji: '💪', ring: '#FFFFFF' },
] as const;

export type PersonaLabel = (typeof personas)[number]['label'];

export const personaDetails: Record<
  PersonaLabel,
  {
    description: string;
    displayDescription: string;
    background: string;
  }
> = {
  Balanced: {
    description:
      'Grounded messaging that keeps things calm, clear, and easy to respond to without overcommitting the vibe.',
    displayDescription: 'מסרים מאוזנים שמרגישים רגועים, ברורים וקלים לתגובה — בלי לחשוף יותר מדי.',
    background: '#241B12',
  },
  Pickup: {
    description:
      'Bold flirt energy with sharper lines, stronger tension, and playful confidence built to create attraction fast.',
    displayDescription: 'אנרגיית פלירט נועזת עם מתח חזק וביטחון שנבנה ליצור משיכה מהר.',
    background: '#2A1016',
  },
  Freaky: {
    description:
      'Riskier, more suggestive delivery for high-voltage chemistry when the conversation is already clearly there.',
    displayDescription: 'סגנון מרמז ומסוכן קצת יותר לכימיה עצימה — כשהשיחה כבר שם.',
    background: '#19102F',
  },
  Alpha: {
    description:
      'High-conviction leadership and decisiveness that frames you as composed, intentional, and hard to ignore.',
    displayDescription: 'מנהיגות ותקיפות שמציגות אותך כשקול, מכוון וקשה להתעלם ממנו.',
    background: '#241C07',
  },
  Friendly: {
    description:
      'Warm, easygoing responses that feel open, kind, and approachable without killing momentum or sounding flat.',
    displayDescription: 'תגובות חמות ונוחות שמרגישות פתוחות, נחמדות ופרגמטיות בלי לאבד מומנטום.',
    background: '#04241F',
  },
  Romantic: {
    description:
      'Soft, intimate communication with warmth and emotional pull for moments that need more heart than swagger.',
    displayDescription: 'תקשורת עדינה ואינטימית עם חום ומשיכה רגשית לרגעים שצריכים יותר לב.',
    background: '#2B1116',
  },
  Utility: {
    description:
      'Direct, practical replies focused on clarity, logistics, and useful communication when emotion is not the point.',
    displayDescription: 'תשובות ישירות ופרקטיות המתמקדות בבהירות ולוגיסטיקה כשהרגש לא בקדמת הבמה.',
    background: '#1E1E22',
  },
  Banter: {
    description:
      'Quick jokes, teasing, and lightweight back-and-forth designed to keep the energy high and the replies flowing.',
    displayDescription: 'בדיחות מהירות, קנטורים ודינמיקה קלילה שמשאירים את האנרגיה גבוהה.',
    background: '#1F1D12',
  },
  Smart: {
    description:
      'Sharper language, more thoughtful references, and polished phrasing for a clever but still natural tone.',
    displayDescription: 'שפה חדה יותר, התייחסויות מחושבות וניסוחים מלוטשים לטון חכם ואותנטי.',
    background: '#18202A',
  },
  Cool: {
    description:
      'Relaxed and unbothered messaging that keeps the vibe smooth, minimal, and socially effortless.',
    displayDescription: 'מסרים רגועים ובלתי-מוטרדים שמשאירים את הוויב חלק, מינימלי ונינוח.',
    background: '#1C1F22',
  },
  Clutch: {
    description:
      'High-pressure rescue mode for awkward moments, stalled chats, and replies that need a strong recovery.',
    displayDescription: 'מצב הצלה ללחץ גבוה — לרגעים מביכים, שיחות תקועות וקאמבקים חזקים.',
    background: '#221517',
  },
  Keeper: {
    description:
      'Thoughtful, secure, relationship-coded communication that signals long-term value without becoming heavy.',
    displayDescription: 'תקשורת מחשבתית ובטוחה שמסמנת ערך לטווח ארוך בלי להיות כבדה.',
    background: '#11202A',
  },
  Subtle: {
    description:
      'Low-key delivery with soft intent for situations where less is more and attraction should stay understated.',
    displayDescription: 'סגנון נמוך-קי עם כוונה עדינה למצבים שפחות זה יותר.',
    background: '#1F1B22',
  },
  Energy: {
    description:
      'Fast, upbeat, highly animated messaging for conversations that benefit from momentum and visible enthusiasm.',
    displayDescription: 'מסרים מהירים ונלהבים לשיחות שנהנות ממומנטום ועוצמה גלויה.',
    background: '#231C0C',
  },
  Intense: {
    description:
      'A heavier, more serious presence that adds gravity, tension, and emotional weight to the exchange.',
    displayDescription: 'נוכחות כבדה ורצינית שמוסיפה משקל, מתח ועומק רגשי לשיחה.',
    background: '#161616',
  },
  Commander: {
    description:
      'Firm, authoritative phrasing that takes control of the situation and moves the conversation with structure.',
    displayDescription: 'ניסוחים נחרצים שתופסים שליטה ומניעים את השיחה עם מבנה ויוזמה.',
    background: '#221714',
  },
  Persuader: {
    description:
      'Influential language that nudges decisions smoothly and makes your ask feel obvious, easy, and compelling.',
    displayDescription: 'שפה משפיעה שמובילה החלטות בצורה חלקה ומאפשרת לבקשה להרגיש ברורה וטבעית.',
    background: '#1F1A0E',
  },
  Collaborator: {
    description:
      'Team-oriented communication that sounds cooperative, inclusive, and easy to work with in shared situations.',
    displayDescription: 'תקשורת שיתופית ופתוחה שמרגישה נוחה לעבוד איתה בסיטואציות משותפות.',
    background: '#122126',
  },
  Host: {
    description:
      'Inviting social energy designed to make people feel welcomed, seen, and excited to join your plan.',
    displayDescription: 'אנרגיה חברתית מזמינה שגורמת לאנשים להרגיש רצויים ונרגשים להצטרף.',
    background: '#25140F',
  },
  Peacekeeper: {
    description:
      'Calm, de-escalating language for sensitive exchanges that need reassurance, tact, and emotional steadiness.',
    displayDescription: 'שפה מרגיעה ומפרקת מתחים לסיטואציות רגישות הדורשות עדינות ויציבות רגשית.',
    background: '#11231D',
  },
  Entertainer: {
    description:
      'Charismatic, playful responses that keep attention high and make the conversation feel lively and memorable.',
    displayDescription: 'תגובות כריזמטיות ושובבות שמשאירות את תשומת הלב גבוהה והשיחה חיה.',
    background: '#231715',
  },
  Mentor: {
    description:
      'Patient, insightful phrasing that sounds experienced and thoughtful without turning preachy or distant.',
    displayDescription: 'ניסוחים סבלניים ומעמיקים שנשמעים מנוסים ומחשבתיים בלי להפוך לדידקטיים.',
    background: '#1B1B12',
  },
  Diplomat: {
    description:
      "Poised professional communication that handles sensitive situations with grace and composure. Navigates difficult conversations, delivers hard news with care, and repairs relationships while maintaining everyone's dignity.",
    displayDescription: 'תקשורת מקצועית ורגישה לסיטואציות עדינות — מנווטת שיחות קשות ושומרת על כבוד כולם.',
    background: '#01261E',
  },
  Strategist: {
    description:
      'Calculated, deliberate messaging that optimizes timing, framing, and leverage before making the next move.',
    displayDescription: 'מסרים מחושבים ומכוונים שממקסמים תזמון, מסגור ומינוף לפני הצעד הבא.',
    background: '#18181D',
  },
  Confidant: {
    description:
      'Safe, trusted, emotionally intelligent communication that encourages openness and deeper conversation.',
    displayDescription: 'תקשורת בטוחה ואמינה עם אינטליגנציה רגשית גבוהה שמעודדת פתיחות ושיחה עמוקה.',
    background: '#1F1517',
  },
  Socialite: {
    description:
      'Polished, socially fluid language made for group settings, events, and conversations with high social energy.',
    displayDescription: 'שפה חלקה ונוחה חברתית לסביבות קבוצתיות, אירועים ושיחות עם אנרגיה חברתית גבוהה.',
    background: '#241C16',
  },
  Motivator: {
    description:
      'Encouraging, energizing communication that pushes momentum forward and makes the other person feel capable.',
    displayDescription: 'תקשורת מעודדת ומעצימה שדוחפת קדימה ומגרמת לצד השני להרגיש מסוגל.',
    background: '#23150D',
  },
};
