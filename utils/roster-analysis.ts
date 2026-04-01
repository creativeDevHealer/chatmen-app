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

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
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
                          text: `Screenshot ${index + 1}`,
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
    `You are Chatmen's dating roster analyzer for ${userName}.`,
    `Analyze ${screenshotCount} conversation screenshot${screenshotCount === 1 ? '' : 's'} as one dating/social roster overview.`,
    'Return strict JSON only. No markdown. No code fences.',
    'Use this exact shape:',
    '{"score": number, "trend": string, "archetype": string, "summary": string, "people": [{"imageIndex": number, "name": string, "insight": string}]}',
    'Rules:',
    'score must be an integer from 0 to 100.',
    'trend must be one of: Rising, Stable, Needs Work, Hot.',
    'archetype must be a short label like The Chameleon or The Closer.',
    'summary must be one concise sentence, maximum 110 characters.',
    `people must contain exactly ${maxPeople} entries when ${maxPeople} screenshot${maxPeople === 1 ? '' : 's'} are provided.`,
    'Each people entry must describe exactly one screenshot.',
    `imageIndex must be an integer from 1 to ${maxPeople}.`,
    'Every imageIndex must be unique and used once.',
    'Do not reorder or merge screenshots. Keep one output row per screenshot.',
    'The name and insight must match the specific screenshot identified by imageIndex.',
    'Prefer the real contact or profile name if it is visible in the screenshot.',
    'Never use labels like Person 1, Person 2, Chat 1, Thread 1, or Conversation 1 if there is any visible context.',
    'If the exact name is not visible, create a short identifying label from the visible context or vibe, such as Work Chat, Direct Lead, Service Thread, or Warm Match.',
    'Each insight must be short and concrete, maximum 70 characters.',
    'Always provide a useful score and actionable communication insights if the screenshots are readable, even if the conversation is professional, dry, or not obviously romantic.',
    'Do not say there is no content for analysis unless the screenshots are blank, unreadable, or contain no visible messages at all.',
    'Avoid score 0 unless the screenshots are actually unreadable or empty.',
    'Never use placeholders like "No insights yet".',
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

function sanitizeTrend(value: unknown, score: number) {
  const normalized = typeof value === 'string' ? value.trim() : '';

  if (normalized === 'Rising' || normalized === 'Stable' || normalized === 'Needs Work' || normalized === 'Hot') {
    return normalized;
  }

  if (score >= 78) {
    return 'Hot';
  }

  if (score >= 58) {
    return 'Rising';
  }

  if (score >= 40) {
    return 'Stable';
  }

  return 'Needs Work';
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
    return 'The Closer';
  }

  if (score >= 58) {
    return 'The Chameleon';
  }

  if (score >= 42) {
    return 'The Calibrator';
  }

  return 'The Rebuilder';
}

function fallbackSummary(score: number) {
  if (score >= 75) {
    return 'You keep attraction moving with confidence and clean timing.';
  }

  if (score >= 58) {
    return 'You adapt well, but a little more intent would sharpen your edge.';
  }

  if (score >= 42) {
    return 'You are steady, but your replies could use more momentum and tension.';
  }

  return 'The vibe is uneven right now, but clearer framing can improve it fast.';
}

function fallbackPersonInsight(index: number) {
  const insights = [
    'Good vibe, but the replies need stronger direction.',
    'There is interest here, but your momentum dips too often.',
    'You are close, but a sharper closer would help.',
    'Keep the tone warm while adding more confidence.',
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

  if (/(technical|task|manager|issue|client|service|professional|reporting|discussion)/.test(normalizedInsight)) {
    return 'Work Chat';
  }

  if (/(polite|understanding|firm|condition|support)/.test(normalizedInsight)) {
    return 'Service Thread';
  }

  if (/(direct|urgent|persistent|clear)/.test(normalizedInsight)) {
    return 'Direct Lead';
  }

  if (/(warm|confidence|closer|interest|match)/.test(normalizedInsight)) {
    return 'Warm Match';
  }

  if (/(playful|banter|flirt|bold|chemistry)/.test(normalizedInsight)) {
    return 'Playful Match';
  }

  return `Lead ${String.fromCharCode(65 + (index % 26))}`;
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
