import { PickedDeviceImage } from '@/utils/device-gallery';
import { RosterAnalysisResult } from '@/utils/roster-analysis';

export type RosterTechniqueCard = {
  accent: 'green' | 'amber';
  description: string;
  title: string;
};

export type RosterTipCard = {
  body: string;
  title: string;
};

export type RosterProfileDetail = {
  bestMatch: string;
  blindSpots: string[];
  focus: string;
  growthPath: string;
  hint: string;
  hotCount: number;
  monthLabel: string;
  needsWorkCount: number;
  overallVibe: string;
  prophecy: string;
  quickTips: RosterTipCard[];
  roast: string;
  roomToGrow: RosterTechniqueCard;
  strongest: RosterTechniqueCard;
  superpowers: string[];
  summaryParagraph: string;
};

export function buildRosterProfileDetail(
  analysis: RosterAnalysisResult,
  screenshots: PickedDeviceImage[]
): RosterProfileDetail {
  const tier = getScoreTier(analysis.score);
  const analyzedCount = Math.max(1, screenshots.length || analysis.people.length || 1);
  const template = PROFILE_TEMPLATES[tier];
  const hotCount = tier === 'high' ? Math.max(1, Math.min(analyzedCount, Math.round(analyzedCount * 0.45))) : tier === 'mid' ? Math.min(analyzedCount, 1) : 0;
  const needsWorkCount =
    tier === 'low'
      ? Math.max(1, Math.min(analyzedCount, Math.round(analyzedCount * 0.5)))
      : tier === 'mid'
        ? Math.max(1, Math.min(analyzedCount, Math.round(analyzedCount * 0.28)))
        : Math.min(analyzedCount - hotCount, 1);
  const detailSource = analysis.people.map((person) => person.insight).filter(Boolean);
  const primaryInsight = detailSource[0] || analysis.summary;

  return {
    bestMatch: template.bestMatch,
    blindSpots: template.blindSpots,
    focus: template.focus,
    growthPath: template.growthPath,
    hint: buildHint(analysis.archetype, tier),
    hotCount,
    monthLabel: getMonthLabel(),
    needsWorkCount,
    overallVibe: template.overallVibe,
    prophecy: template.prophecy,
    quickTips: buildQuickTips(template.quickTips, primaryInsight),
    roast: template.roast,
    roomToGrow: template.roomToGrow,
    strongest: template.strongest,
    superpowers: template.superpowers,
    summaryParagraph: buildSummaryParagraph(analysis.summary, tier),
  };
}

type ScoreTier = 'high' | 'low' | 'mid';

function getScoreTier(score: number): ScoreTier {
  if (score >= 68) {
    return 'high';
  }

  if (score <= 38) {
    return 'low';
  }

  return 'mid';
}

function buildHint(archetype: string, tier: ScoreTier) {
  const fallbacks: Record<ScoreTier, string> = {
    high: 'with flashes of The Closer',
    low: 'with hints of The Chameleon',
    mid: 'with hints of The Closer',
  };

  if (archetype.toLowerCase().includes('chameleon')) {
    return tier === 'low' ? 'with hints of The Giver' : 'with hints of The Closer';
  }

  if (archetype.toLowerCase().includes('closer')) {
    return 'with hints of The Chameleon';
  }

  return fallbacks[tier];
}

function buildSummaryParagraph(summary: string, tier: ScoreTier) {
  const base = summary.trim();

  if (tier === 'high') {
    return `${base} The next jump comes from sharper screening and stronger closing, not from trying harder.`;
  }

  if (tier === 'low') {
    return `${base} Right now you are creating comfort more easily than attraction, which is fixable once your intent becomes visible earlier.`;
  }

  return `${base} You are closer than you think, but the chat still needs more intent and better momentum to feel date-worthy.`;
}

function buildQuickTips(tips: string[], primaryInsight: string): RosterTipCard[] {
  return [
    {
      body: tips[0],
      title: 'Tip 1',
    },
    {
      body: tips[1],
      title: 'Tip 2',
    },
    {
      body: `${tips[2]} ${primaryInsight}`,
      title: 'Tip 3',
    },
  ];
}

function getMonthLabel() {
  return new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date());
}

const PROFILE_TEMPLATES: Record<
  ScoreTier,
  {
    bestMatch: string;
    blindSpots: string[];
    focus: string;
    growthPath: string;
    overallVibe: string;
    prophecy: string;
    quickTips: string[];
    roast: string;
    roomToGrow: RosterTechniqueCard;
    strongest: RosterTechniqueCard;
    superpowers: string[];
  }
> = {
  high: {
    bestMatch:
      'You attract people who like initiative and clarity, but you should aim for equally intentional partners who can match your pace.',
    blindSpots: [
      'Occasional overconfidence can skip the emotional read',
      'Strong momentum can feel fast if the other side is slower',
      'You sometimes optimize too hard instead of letting moments breathe',
    ],
    focus:
      'Keep your standards high and make the next step feel simple, not forceful.',
    growthPath:
      'Your next level is replacing good openers with cleaner qualification and stronger closes.',
    overallVibe:
      'You already sound attractive and decisive. The upgrade now is better filtering, not more effort.',
    prophecy:
      "If you keep leading with clean intent, you'll move more chats from chemistry into actual dates.",
    quickTips: [
      'Keep the tease, but follow it with a concrete move forward.',
      'Ask fewer filler questions and screen for energy faster.',
      'Use confidence to simplify the path, not dominate the vibe.',
    ],
    roast:
      'You are close to elite, but every time you over-polish a line you risk sounding more optimized than human.',
    roomToGrow: {
      accent: 'amber',
      description:
        'Stronger screening. You can tighten how quickly you identify real interest and move on from lukewarm energy.',
      title: 'Screening',
    },
    strongest: {
      accent: 'green',
      description:
        'Strong forward momentum. Your messages naturally create direction instead of drifting.',
      title: 'Momentum Control',
    },
    superpowers: [
      'Clear intent without sounding needy',
      'Confident pacing that keeps chats moving',
      'Good instinct for when to escalate the vibe',
    ],
  },
  low: {
    bestMatch:
      'You attract passive texters who enjoy comfort, but you repel people who want stronger intent and bolder movement.',
    blindSpots: [
      'Letting the other person dictate the pace',
      'Over-investing in small talk that goes nowhere',
      'Hesitation to be the one who makes the first move',
    ],
    focus:
      'Start every conversation with a clear intent to move toward an in-person meeting instead of just keeping the chat alive.',
    growthPath:
      "You are beginning to realize that being 'nice' is not as effective as being intentional.",
    overallVibe:
      'You are a friendly, reliable texter who now needs to inject bold intent to start closing.',
    prophecy:
      "You will remain in the talking-stage purgatory until you start treating your messages like a bridge to a date, not a pen-pal service.",
    quickTips: [
      'Stop answering questions with just more questions; state your opinion to build attraction.',
      'Limit over-explaining. Leave a little tension in the room.',
      'Move toward plans earlier instead of waiting for perfect momentum.',
    ],
    roast:
      "You are the king of the 'nice chat' that leads to absolutely nowhere; your conversations are like a great movie with no ending.",
    roomToGrow: {
      accent: 'amber',
      description:
        'Outcome conversation. You are currently building nice rapport but letting the momentum stall before closing the deal.',
      title: 'Room To Grow',
    },
    strongest: {
      accent: 'green',
      description:
        'Emotional range. You maintain a consistent, approachable tone that keeps people comfortable.',
      title: 'Strongest',
    },
    superpowers: [
      'Consistent availability',
      'High level of politeness',
      'Great at listening and acknowledging others',
    ],
  },
  mid: {
    bestMatch:
      'You connect best with people who enjoy warmth and banter, but the chemistry grows fastest when the other person also values decisiveness.',
    blindSpots: [
      'Too much rapport before the conversation turns directional',
      'Playing it safe after good moments instead of capitalizing',
      'Letting playful energy fade without a clear next move',
    ],
    focus:
      'Use the first good opening to introduce direction, not just more comfort.',
    growthPath:
      'You are one adjustment away from turning decent chats into more consistent dates: stronger intent.',
    overallVibe:
      'You adapt well and stay likeable. Now the goal is pairing that warmth with a firmer next step.',
    prophecy:
      'The moment you stop waiting for certainty and start leading the interaction, your conversion rate will jump.',
    quickTips: [
      'When the vibe is good, reward it with a clear next move.',
      'Use playful lines to build tension, then anchor them with intent.',
      'Avoid repeating safe patterns once interest is already there.',
    ],
    roast:
      'You keep serving promising conversations with a side of hesitation, like you do not trust yourself to close the opening you already earned.',
    roomToGrow: {
      accent: 'amber',
      description:
        'Closing instinct. The strongest opportunity is turning positive energy into an actual plan faster.',
      title: 'Room To Grow',
    },
    strongest: {
      accent: 'green',
      description:
        'Social calibration. You can read tone well and adapt without sounding robotic.',
      title: 'Strongest',
    },
    superpowers: [
      'Warm tone that feels easy to reply to',
      'Good instinct for matching different personalities',
      'Balanced mix of comfort and flirt potential',
    ],
  },
};
