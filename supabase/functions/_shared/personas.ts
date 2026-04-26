// Single source of truth for persona descriptions. Mirrors the labels in
// constants/mock-data.ts on the client. Descriptions are short imperative
// English sentences the model can read alongside the user-facing Hebrew.

export type PersonaLabel =
  | 'Balanced'
  | 'Pickup'
  | 'Freaky'
  | 'Alpha'
  | 'Friendly'
  | 'Romantic'
  | 'Utility'
  | 'Banter'
  | 'Smart'
  | 'Cool'
  | 'Clutch'
  | 'Keeper'
  | 'Subtle'
  | 'Energy'
  | 'Intense'
  | 'Commander'
  | 'Persuader'
  | 'Collaborator'
  | 'Host'
  | 'Peacekeeper'
  | 'Entertainer'
  | 'Mentor'
  | 'Diplomat'
  | 'Strategist'
  | 'Confidant'
  | 'Socialite'
  | 'Motivator';

export const personaDescriptions: Record<PersonaLabel, string> = {
  Balanced:
    'Stay grounded, calm, and easy to reply to without overdoing the vibe.',
  Pickup: 'Use bold flirt energy, sharper lines, and playful confidence.',
  Freaky:
    'Use riskier, more suggestive chemistry when the screenshot clearly supports it.',
  Alpha: 'Sound decisive, composed, and confidently in control.',
  Friendly: 'Keep the tone warm, open, and approachable.',
  Romantic: 'Lean soft, intimate, and emotionally warm.',
  Utility: 'Be direct, practical, and clarity-first.',
  Banter: 'Use jokes, teasing, and quick playful back-and-forth.',
  Smart: 'Sound clever, polished, and thoughtful without being stiff.',
  Cool: 'Keep it relaxed, smooth, and socially effortless.',
  Clutch: 'Rescue awkward moments with confident recovery lines.',
  Keeper: 'Signal secure, relationship-minded value with thoughtfulness.',
  Subtle: 'Keep attraction understated and low-pressure.',
  Energy: 'Be upbeat, lively, and visibly enthusiastic.',
  Intense: 'Add gravity, tension, and stronger emotional weight.',
  Commander: 'Take control with firm, structured language.',
  Persuader: 'Nudge decisions smoothly with compelling phrasing.',
  Collaborator: 'Sound cooperative, inclusive, and easy to work with.',
  Host: 'Make the other person feel welcomed and excited to join in.',
  Peacekeeper: 'De-escalate with tact, reassurance, and calm.',
  Entertainer: 'Be charismatic, playful, and attention-grabbing.',
  Mentor: 'Sound experienced, patient, and insightful.',
  Diplomat: 'Handle sensitive moments with grace, composure, and tact.',
  Strategist: 'Be calculated, deliberate, and timing-aware.',
  Confidant: 'Sound safe, trusted, and emotionally intelligent.',
  Socialite: 'Be polished, socially fluid, and group-savvy.',
  Motivator: 'Be encouraging, energizing, and momentum-building.',
};

export function describePersona(label: string | null | undefined): string | null {
  if (!label) return null;
  const trimmed = label.trim();
  if (!trimmed) return null;
  return personaDescriptions[trimmed as PersonaLabel] ?? null;
}
