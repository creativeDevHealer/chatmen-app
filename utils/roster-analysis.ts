import { PickedDeviceImage } from '@/utils/device-gallery';

export type RosterAnalysisPerson = {
  imageIndex: number;
  id: string;
  insight: string;
  name: string;
};

export type RosterAnalysisResult = {
  archetype: string;
  people: RosterAnalysisPerson[];
  score: number;
  summary: string;
  trend: string;
};

type RequestRosterAnalysisOptions = {
  screenshots: PickedDeviceImage[];
  userName: string;
};

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
  };
};

const DEFAULT_GEMINI_MODEL = 'gemini-3.1-pro-preview';
const MAX_ROSTER_SCREENSHOTS = 10;

export async function requestRosterAnalysis({
  screenshots,
  userName,
}: RequestRosterAnalysisOptions): Promise<RosterAnalysisResult> {
  const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim();
  const model = process.env.EXPO_PUBLIC_GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

  if (!apiKey) {
    return buildFallbackRosterAnalysis(screenshots);
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [
              {
                text: 'You output structured JSON for the Chatmen app. The app UI is Hebrew (Israel). Every user-visible string in the JSON must be natural Modern Hebrew only. Do not use English, Latin characters, or transliteration in archetype, summary, trend, names, or insights.',
              },
            ],
          },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: buildRosterPrompt(userName, screenshots.length),
                },
                ...screenshots.slice(0, MAX_ROSTER_SCREENSHOTS).flatMap((screenshot, index) =>
                  screenshot.base64
                    ? [
                        {
                          text: `צילום מסך ${index + 1}`,
                        },
                        {
                          inline_data: {
                            mime_type: screenshot.mimeType,
                            data: screenshot.base64,
                          },
                        },
                      ]
                    : []
                ),
              ],
            },
          ],
          generationConfig: {
            temperature: 0.45,
          },
        }),
      }
    );

    const data = (await response.json()) as GeminiResponse;

    if (!response.ok) {
      throw new Error(data.error?.message || 'Gemini roster analysis failed.');
    }

    const rawText = data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join('')
      .trim();

    if (!rawText) {
      throw new Error('Gemini returned an empty roster analysis.');
    }

    return normalizeRosterAnalysis(parseAnalysisJson(rawText), screenshots);
  } catch {
    return buildFallbackRosterAnalysis(screenshots);
  }
}

function buildRosterPrompt(userName: string, screenshotCount: number) {
  const maxPeople = Math.max(1, Math.min(MAX_ROSTER_SCREENSHOTS, screenshotCount || 1));

  return [
    `אתה מנתח הרוסטר של צ'אטמן עבור המשתמש "${userName}".`,
    `נתח ${screenshotCount} צילומי מסך של שיחה כרוסטר דייטינג/חברתי אחד.`,
    'החזר JSON גולמי בלבד. בלי markdown ובלי גדרות קוד.',
    'השתמש בדיוק במבנה:',
    '{"score": number, "trend": string, "archetype": string, "summary": string, "people": [{"imageIndex": number, "name": string, "insight": string}]}',
    'חוקים:',
    'score: מספר שלם בין 0 ל-100.',
    'trend: חייב להיות בדיוק אחד מהמחרוזות הבאות בעברית: עולה, יציב, דורש שיפור, לוהט.',
    'archetype: כינוי קצר וברור בעברית בלבד (למשל: "הזיקית החמקנית", "הסוגר השקט", "העקשנות המשחקת").',
    'summary: משפט אחד תמציתי בעברית בלבד, עד 110 תווים.',
    `people: בדיוק ${maxPeople} רשומות כשיש ${maxPeople} צילומים.`,
    'כל רשומה מתארת צילום מסך אחד בלבד.',
    `imageIndex: שלם בין 1 ל-${maxPeople}.`,
    'כל imageIndex חייב להופיע פעם אחת בלבד.',
    'אל תמזג או תסדר מחדש צילומים. שורה אחת לכל צילום.',
    'השם והתובנה חייבים להתאים לצילום של imageIndex.',
    'עדיף שם אנשי אמיתי אם מופיע בצילום.',
    'אל תשתמש בתוויות גנריות כמו "אדם 1", "צ\'אט 1", "שיחה 1" אם יש הקשר בצילום.',
    'אם אין שם, תן תווית קצרה בעברית מההקשר: למשל "צ\'אט עבודה", "ליד חם", "שירות לקוחות", "דייט אפליקציה".',
    'כל insight: קצר וקונקרטי בעברית בלבד, עד 70 תווים.',
    'תן ציון ותובנות שימושיות אם הטקסט בצילומים קריא, גם אם השיחה מקצועית או לא רומנטית.',
    'אל תאמר שאין תוכן אלא אם הצילומים ריקים או בלתי קריאים לגמרי.',
    'הימנע מציון 0 אלא אם אין תוכן כלל.',
    'אל תשתמש במילוי מקום כמו "אין תובנות עדיין".',
    'כל התוכן שיוצג למשתמש חייב להיות בעברית טבעית (ישראל). בלי אנגלית בשום שדה טקסט.',
  ].join(' ');
}

function parseAnalysisJson(text: string) {
  const withoutFences = text.replace(/```json|```/gi, '').trim();
  const firstBrace = withoutFences.indexOf('{');
  const lastBrace = withoutFences.lastIndexOf('}');

  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Roster analysis JSON could not be found.');
  }

  return JSON.parse(withoutFences.slice(firstBrace, lastBrace + 1)) as {
    archetype?: unknown;
    people?: unknown;
    score?: unknown;
    summary?: unknown;
    trend?: unknown;
  };
}

function normalizeRosterAnalysis(
  raw: {
    archetype?: unknown;
    people?: unknown;
    score?: unknown;
    summary?: unknown;
    trend?: unknown;
  },
  screenshots: PickedDeviceImage[]
): RosterAnalysisResult {
  const screenshotCount = screenshots.length;
  const score = clampScore(raw.score, screenshotCount);
  const peopleCount = Math.max(1, Math.min(MAX_ROSTER_SCREENSHOTS, screenshotCount || 1));
  const normalizedPeople = Array.isArray(raw.people) ? raw.people : [];
  const orderedPeople = orderPeopleByScreenshot(normalizedPeople, peopleCount);
  const people = Array.from({ length: peopleCount }, (_, index) => {
    const nextPerson = orderedPeople[index];
    const insight = sanitizeShortText(nextPerson?.insight, fallbackPersonInsight(index));
    const fallbackName = fallbackPersonName({
      fileName: screenshots[index]?.fileName,
      index,
      insight,
    });

    return {
      imageIndex: index + 1,
      id: `person-${index + 1}`,
      insight,
      name: sanitizePersonName(nextPerson?.name, fallbackName),
    };
  });

  return {
    archetype: sanitizeShortText(raw.archetype, fallbackArchetype(score)),
    people,
    score,
    summary: sanitizeLongText(raw.summary, fallbackSummary(score)),
    trend: sanitizeTrend(raw.trend, score),
  };
}

function buildFallbackRosterAnalysis(screenshots: PickedDeviceImage[]): RosterAnalysisResult {
  const peopleCount = Math.max(1, Math.min(MAX_ROSTER_SCREENSHOTS, screenshots.length || 1));
  const score = Math.min(84, 42 + peopleCount * 6);

  return {
    archetype: fallbackArchetype(score),
    people: Array.from({ length: peopleCount }, (_, index) => {
      const insight = fallbackPersonInsight(index);

      return {
        imageIndex: index + 1,
        id: `person-${index + 1}`,
        insight,
        name: fallbackPersonName({
          fileName: screenshots[index]?.fileName,
          index,
          insight,
        }),
      };
    }),
    score,
    summary: fallbackSummary(score),
    trend: sanitizeTrend(undefined, score),
  };
}

function orderPeopleByScreenshot(people: unknown[], peopleCount: number) {
  const slots = Array.from<
    { imageIndex?: unknown; insight?: unknown; name?: unknown } | null
  >({ length: peopleCount }).fill(null);
  const leftovers: Array<{ imageIndex?: unknown; insight?: unknown; name?: unknown }> = [];

  for (const entry of people) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }

    const nextPerson = entry as { imageIndex?: unknown; insight?: unknown; name?: unknown };
    const imageIndex =
      typeof nextPerson.imageIndex === 'number' && Number.isFinite(nextPerson.imageIndex)
        ? Math.round(nextPerson.imageIndex)
        : null;

    if (imageIndex && imageIndex >= 1 && imageIndex <= peopleCount && !slots[imageIndex - 1]) {
      slots[imageIndex - 1] = nextPerson;
      continue;
    }

    leftovers.push(nextPerson);
  }

  for (let index = 0; index < slots.length; index += 1) {
    if (!slots[index] && leftovers.length) {
      slots[index] = leftovers.shift() ?? null;
    }
  }

  return slots;
}

function clampScore(value: unknown, screenshotCount: number) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return 50;
  }

  const rounded = Math.max(0, Math.min(100, Math.round(value)));

  if (screenshotCount > 0 && rounded === 0) {
    return 18;
  }

  return rounded;
}

const TREND_HEBREW = {
  hot: 'לוהט',
  needsWork: 'דורש שיפור',
  rising: 'עולה',
  stable: 'יציב',
} as const;

/** Maps legacy English DB values and Gemini output to Hebrew labels for UI. */
export function normalizeRosterTrend(value: unknown, score: number): string {
  return sanitizeTrend(value, score);
}

function sanitizeTrend(value: unknown, score: number) {
  const raw = typeof value === 'string' ? value.trim() : '';
  const normalized = raw.replace(/\s+/g, ' ');

  if (/^rising$/i.test(normalized)) {
    return TREND_HEBREW.rising;
  }

  if (/^stable$/i.test(normalized)) {
    return TREND_HEBREW.stable;
  }

  if (/^hot$/i.test(normalized)) {
    return TREND_HEBREW.hot;
  }

  if (/needs\s*work/i.test(normalized)) {
    return TREND_HEBREW.needsWork;
  }

  if (normalized === TREND_HEBREW.rising || normalized.includes('עלייה')) {
    return TREND_HEBREW.rising;
  }

  if (normalized === TREND_HEBREW.stable) {
    return TREND_HEBREW.stable;
  }

  if (normalized === TREND_HEBREW.hot || normalized === 'חם') {
    return TREND_HEBREW.hot;
  }

  if (normalized === TREND_HEBREW.needsWork || (normalized.includes('דורש') && normalized.includes('שיפור'))) {
    return TREND_HEBREW.needsWork;
  }

  if (score >= 78) {
    return TREND_HEBREW.hot;
  }

  if (score >= 58) {
    return TREND_HEBREW.rising;
  }

  if (score >= 40) {
    return TREND_HEBREW.stable;
  }

  return TREND_HEBREW.needsWork;
}

function sanitizeShortText(value: unknown, fallback: string) {
  if (typeof value !== 'string') {
    return fallback;
  }

  const cleaned = value.replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

function sanitizeLongText(value: unknown, fallback: string) {
  return sanitizeShortText(value, fallback);
}

function sanitizePersonName(value: unknown, fallback: string) {
  const cleaned = sanitizeShortText(value, fallback)
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return fallback;
  }

  if (GENERIC_PERSON_NAME_RE.test(cleaned)) {
    return fallback;
  }

  return cleaned;
}

function fallbackArchetype(score: number) {
  if (score >= 75) {
    return 'הסוגר';
  }

  if (score >= 58) {
    return 'הזיקית';
  }

  if (score >= 42) {
    return 'המכוון';
  }

  return 'הבונה מחדש';
}

function fallbackSummary(score: number) {
  if (score >= 75) {
    return 'אתה מניע משיכה בביטחון ובטיימינג נקי.';
  }

  if (score >= 58) {
    return 'אתה מתאים את עצמך טוב, קצת יותר כוונה תחדד אותך.';
  }

  if (score >= 42) {
    return 'קצב יציב, אבל לתשובות חסר עוד מומנטום ומתח.';
  }

  return 'הווייב מעורב עכשיו, אבל מסגור ברור ישפר מהר.';
}

function fallbackPersonInsight(index: number) {
  const insights = [
    'ווייב טוב, אבל חסרה כיווניות חזקה יותר בתשובות.',
    'יש עניין, אבל המומנטום יורד יותר מדי.',
    'קרוב, אבל "סוגר" חד יותר יעזור.',
    'שמור על חום ובלייב יותר ביטחון.',
  ];

  return insights[index % insights.length];
}

function fallbackPersonName({
  fileName,
  index,
  insight,
}: {
  fileName?: string | null;
  index: number;
  insight: string;
}) {
  const fileNameLabel = getLabelFromFileName(fileName);

  if (fileNameLabel) {
    return fileNameLabel;
  }

  const normalizedInsight = insight.toLowerCase();

  if (/(technical|task|manager|issue|client|service|professional|reporting|discussion|עבודה|משרד)/.test(normalizedInsight)) {
    return 'צ׳אט עבודה';
  }

  if (/(polite|understanding|firm|condition|support|שירות|לקוח)/.test(normalizedInsight)) {
    return 'שירות לקוחות';
  }

  if (/(direct|urgent|persistent|clear|ליד|דחוף)/.test(normalizedInsight)) {
    return 'ליד ישיר';
  }

  if (/(warm|confidence|closer|interest|match|חם|עניין)/.test(normalizedInsight)) {
    return 'ליד חם';
  }

  if (/(playful|banter|flirt|bold|chemistry|צחוק|פלירט)/.test(normalizedInsight)) {
    return 'משחק חם';
  }

  return `שיחה ${index + 1}`;
}

function getLabelFromFileName(fileName?: string | null) {
  if (!fileName) {
    return null;
  }

  const base = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!base) {
    return null;
  }

  if (/^(screenshot|image|photo|img|whatsapp image|screen shot)\s*\d*$/i.test(base)) {
    return null;
  }

  if (/^[a-z]*\d+$/i.test(base)) {
    return null;
  }

  return toTitleCase(base).slice(0, 28).trim();
}

function toTitleCase(value: string) {
  return value.replace(/\b\w+/g, (chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1));
}

const GENERIC_PERSON_NAME_RE =
  /^(person|chat|thread|conversation|contact)\s*(#|no\.?)?\s*([a-z]+|\d+)$/i;
