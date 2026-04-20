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
  const a = archetype.toLowerCase();
  const fallbacks: Record<ScoreTier, string> = {
    high: 'עם ניצוצות של הסוגר',
    low: 'עם רמזים לזיקית',
    mid: 'עם רמזים לסוגר',
  };

  const isChameleon =
    a.includes('זיקית') || a.includes('חמלאון') || a.includes('chameleon');
  const isCloser = a.includes('סוגר') || a.includes('closer');

  if (isChameleon) {
    return tier === 'low' ? 'עם רמזים של מתן יתר' : 'עם רמזים לסוגר';
  }

  if (isCloser) {
    return 'עם רמזים לזיקית';
  }

  return fallbacks[tier];
}

function buildSummaryParagraph(summary: string, tier: ScoreTier) {
  const base = summary.trim();

  if (tier === 'high') {
    return `${base} הקפיצה הבאה מגיעה מסינון חד יותר וסגירה חזקה יותר, לא מלנסות יותר קשה.`;
  }

  if (tier === 'low') {
    return `${base} כרגע נוח לך לייצר נוחות יותר ממשיכה, ואפשר לתקן ברגע שהכוונה שלך נראית מוקדם יותר.`;
  }

  return `${base} קרובים יותר ממה שחושבים, אבל לצ'אט צריך עוד כוונה מובנית ומומנטום כדי להרגיש כמו משהו שקורה באמת.`;
}

function buildQuickTips(tips: string[], primaryInsight: string): RosterTipCard[] {
  return [
    {
      body: tips[0],
      title: 'טיפ 1',
    },
    {
      body: tips[1],
      title: 'טיפ 2',
    },
    {
      body: `${tips[2]} ${primaryInsight}`,
      title: 'טיפ 3',
    },
  ];
}

function getMonthLabel() {
  return new Intl.DateTimeFormat('he-IL', { month: 'long' }).format(new Date());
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
      'אתה מושך אנשים שאוהבים יוזמה ובהירות, אבל כדאי לכוון גם לשותפים עם כוונה דומה שיודעים לעמוד בקצב.',
    blindSpots: [
      'ביטחון יתר לפעמים מדלג על הקריאה הרגשית של הצד השני',
      'מומנטום חזק עלול להרגיש מהיר מדי אם מולך איטי יותר',
      'לפעמים אתה מלטש יותר מדי במקום לתת לרגע לנשום',
    ],
    focus: 'תשמור על סטנדרטים גבוהים ותהפוך את הצעד הבא לפשוט, לא לכפוי.',
    growthPath: 'השלב הבא שלך הוא להחליף פתיחים טובים בסינון נקי ובסגירה חזקה יותר.',
    overallVibe: 'כבר נשמע משכנע ובטוח. השדרוג עכשיו הוא סינון טוב יותר, לא יותר מאמץ.',
    prophecy: 'אם תמשיך לוביל בכוונה נקייה, יותר שיחות יעברו מכימיה לדייט אמיתי.',
    quickTips: [
      'תשמור על הצינור, אבל אחריו תן צעד קדימה קונקרטי.',
      'פחות שאלות מילוי, יותר בדיקת אנרגיה מהר.',
      'תשתמש בביטחון כדי לפשט את הדרך, לא כדי לכבוש את הווייב.',
    ],
    roast:
      'אתה קרוב לאליטה, אבל בכל פעם שאתה מלטש יותר מדי את השורה אתה עלול להישמע מותאם יותר מאנושי.',
    roomToGrow: {
      accent: 'amber',
      description:
        'סינון חזק יותר. אפשר לצמצם את הזמן שמזהים בו עניין אמיתי ולעבור הלאה מאנרגיה פושרת.',
      title: 'סינון',
    },
    strongest: {
      accent: 'green',
      description: 'מומנטום קדימה חזק. ההודעות שלך יוצרות כיוון במקום להיסחף.',
      title: 'שליטה במומנטום',
    },
    superpowers: ['כוונה ברורה בלי להישמע נצרך', 'קצב בטוח שמזיז את השיחה', 'חוש טוב מתי לחמם את הטון'],
  },
  low: {
    bestMatch:
      'אתה מושך טקסטרים פסיביים שאוהבים נוחות, אבל דוחה אנשים שרוצים כוונה חזקה ותנועה נועזת יותר.',
    blindSpots: [
      'לתת למשנה לקבוע את הקצב',
      'להשקיע יותר מדי בקישוטים שלא מובילים לשום מקום',
      'להסס להיות זה שעושה את הצעד הראשון',
    ],
    focus: "תתחיל כל שיחה עם כוונה ברורה לקדם לפגישה, לא רק לשמור על הצ'אט חי.",
    growthPath: 'אתה מתחיל להבין ש"נחמד" פחות יעיל מכוונה אמיתית.',
    overallVibe: 'טקסטר נעים ואמין שעכשיו צריך לזרוק בפנים עוד כוונה נועזת כדי לסגור.',
    prophecy: 'תישאר בשלב הדיבורים עד שתתייחס להודעות כגשר לדייט, לא כשירות דואר.',
    quickTips: [
      'תפסיק לענות רק בשאלות על שאלות; תן עמדה כדי לבנות משיכה.',
      'פחות הסברים ארוכים. תשאיר קצת מתח בחדר.',
      'תזיז לתכנון מוקדם יותר במקום לחכות למומנטום מושלם.',
    ],
    roast: 'אתה מלך ה"שיחה הנחמדה" שלא מובילה לשום מקום; כמו סרט מעולה בלי סוף.',
    roomToGrow: {
      accent: 'amber',
      description: 'שיחת תוצאה. יש חיבור נחמד אבל המומנטום נתקע לפני סגירה.',
      title: 'שדה לצמיחה',
    },
    strongest: {
      accent: 'green',
      description: 'טווח רגשי. טון עקבי ונגיש ששומר על נוחות.',
      title: 'נקודת החוזקה',
    },
    superpowers: ['זמינות עקבית', 'נימוס גבוה', 'קשב אמיתי לצד השני'],
  },
  mid: {
    bestMatch:
      'הכי מתחבר לאנשים שאוהבים חום ובדיחות, אבל הכימיה קופצת כשגם הצד השני אוהב החלטיות.',
    blindSpots: [
      'יותר מדי רפרוף לפני שהשיחה הופכת כיוונית',
      'לשחק בטוח אחרי רגעים טובים במקום לנצל אותם',
      'לתת לאנרגיה משחקית להיעלם בלי צעד הבא',
    ],
    focus: 'בפתיחה הטובה הראשונה תכניס כיוון, לא רק עוד נוחות.',
    growthPath: "אתה במרחק התאמה אחת מלהפוך צ'אטים סבירים לדייטים עקביים: כוונה חזקה יותר.",
    overallVibe: 'אתה מתאים וסימפטי. עכשיו היעד הוא לחבר את החום לצעד הבא ברור.',
    prophecy: 'ברגע שתפסיק לחכות לוודאות ותוביל את האינטראקציה, שיעור ההמרה יקפוץ.',
    quickTips: [
      'כשהווייב טוב, תגמול בצעד הבא ברור.',
      'תשתמש בשורות משחק כדי לבנות מתח, ואז תעגן בכוונה.',
      'תיזהר מחזרה על דפוסים בטוחים כשכבר יש עניין.',
    ],
    roast: 'אתה מגיש שיחות מבטיחות עם צד של היסוס, כאילו אתה לא סומך על עצמך לסגור מה שכבר פתחת.',
    roomToGrow: {
      accent: 'amber',
      description: 'אינסטינקט לסגירה. ההזדמנות הכי חזקה היא להפוך אנרגיה חיובית לתוכנית מהר יותר.',
      title: 'שדה לצמיחה',
    },
    strongest: {
      accent: 'green',
      description: 'כיול חברתי. אתה קורא טון ומתאים בלי להישמע רובוטי.',
      title: 'נקודת החוזקה',
    },
    superpowers: ['טון חם שקל לענות לו', 'חוש טוב להתאים לאנשים שונים', 'איזון בין נוחות לפוטנציאל פלירט'],
  },
};
