import { decode } from 'base64-arraybuffer';

import type { Database, Json } from '@/types/supabase';
import { PickedDeviceImage } from '@/utils/device-gallery';
import { RosterAnalysisResult } from '@/utils/roster-analysis';
import { RosterProfileDetail } from '@/utils/roster-profile';
import { supabase } from '@/utils/supabase';

const ROSTER_SCREENSHOT_BUCKET = 'roster-screenshots';

type RosterRunRow = Database['public']['Tables']['roster_runs']['Row'];
type RosterPersonRow = Database['public']['Tables']['roster_people']['Row'];

export type PersistedRosterPerson = {
  id: string;
  insight: string;
  name: string;
  orderIndex: number;
  screenshot: PickedDeviceImage & {
    storagePath: string;
  };
};

export type PersistedRosterRun = {
  analysis: RosterAnalysisResult;
  createdAt: string;
  detail: RosterProfileDetail;
  id: string;
  people: PersistedRosterPerson[];
  updatedAt: string;
};

export type PersistedRosterPersonDetail = {
  person: PersistedRosterPerson;
  run: PersistedRosterRun;
};

export async function saveRosterRun({
  analysis,
  detail,
  screenshots,
  userId,
}: {
  analysis: RosterAnalysisResult;
  detail: RosterProfileDetail;
  screenshots: PickedDeviceImage[];
  userId: string;
}) {
  const { data: run, error } = await supabase
    .from('roster_runs')
    .insert({
      archetype: analysis.archetype,
      detail: detail as Json,
      score: analysis.score,
      summary: analysis.summary,
      trend: analysis.trend,
      user_id: userId,
    })
    .select('id, user_id, score, trend, archetype, summary, detail, created_at, updated_at')
    .single();

  if (error) {
    throw error;
  }

  const uploadedPaths: string[] = [];

  try {
    const persistedPeople: Database['public']['Tables']['roster_people']['Insert'][] = [];

    for (const [index, screenshot] of screenshots.entries()) {
      if (!screenshot.base64) {
        throw new Error('A roster screenshot was missing image data.');
      }

      const storedScreenshot = await uploadRosterScreenshot({
        index,
        runId: run.id,
        screenshot,
        userId,
      });

      uploadedPaths.push(storedScreenshot.path);

      const person = analysis.people[index];

      persistedPeople.push({
        insight: person?.insight ?? '',
        name: person?.name ?? `Person ${index + 1}`,
        order_index: index,
        run_id: run.id,
        screenshot_file_name: storedScreenshot.fileName,
        screenshot_height: storedScreenshot.height,
        screenshot_mime_type: storedScreenshot.mimeType,
        screenshot_path: storedScreenshot.path,
        screenshot_width: storedScreenshot.width,
        user_id: userId,
      });
    }

    if (persistedPeople.length) {
      const { error: peopleError } = await supabase.from('roster_people').insert(persistedPeople);

      if (peopleError) {
        throw peopleError;
      }
    }

    return await getRosterRun(run.id, userId);
  } catch (error) {
    if (uploadedPaths.length) {
      await supabase.storage.from(ROSTER_SCREENSHOT_BUCKET).remove(uploadedPaths);
    }

    await supabase.from('roster_runs').delete().eq('id', run.id).eq('user_id', userId);
    throw error;
  }
}

export async function getLatestRosterRun(userId: string) {
  const { data: run, error } = await supabase
    .from('roster_runs')
    .select('id, user_id, score, trend, archetype, summary, detail, created_at, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!run) {
    return null;
  }

  return await getRosterRun(run.id, userId);
}

export async function getRosterPersonDetail(personId: string, userId: string) {
  const { data: person, error } = await supabase
    .from('roster_people')
    .select('id, run_id, user_id')
    .eq('id', personId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!person) {
    return null;
  }

  const run = await getRosterRun(person.run_id, userId);
  const matchedPerson = run.people.find((item) => item.id === personId);

  if (!matchedPerson) {
    return null;
  }

  return {
    person: matchedPerson,
    run,
  } as PersistedRosterPersonDetail;
}

export async function deleteRosterPerson(personId: string, userId: string) {
  const { data: person, error } = await supabase
    .from('roster_people')
    .select(
      'id, run_id, user_id, screenshot_path, screenshot_file_name, screenshot_mime_type, screenshot_width, screenshot_height, order_index, name, insight, created_at'
    )
    .eq('id', personId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!person) {
    return { deletedRun: false, runId: null };
  }

  const { error: storageError } = await supabase.storage
    .from(ROSTER_SCREENSHOT_BUCKET)
    .remove([person.screenshot_path]);

  if (storageError) {
    throw storageError;
  }

  const { error: deleteError } = await supabase
    .from('roster_people')
    .delete()
    .eq('id', personId)
    .eq('user_id', userId);

  if (deleteError) {
    throw deleteError;
  }

  const { count, error: countError } = await supabase
    .from('roster_people')
    .select('id', { count: 'exact', head: true })
    .eq('run_id', person.run_id)
    .eq('user_id', userId);

  if (countError) {
    throw countError;
  }

  if (!count) {
    const { error: deleteRunError } = await supabase
      .from('roster_runs')
      .delete()
      .eq('id', person.run_id)
      .eq('user_id', userId);

    if (deleteRunError) {
      throw deleteRunError;
    }

    return {
      deletedRun: true,
      runId: person.run_id,
    };
  }

  const { error: touchError } = await supabase
    .from('roster_runs')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', person.run_id)
    .eq('user_id', userId);

  if (touchError) {
    throw touchError;
  }

  return {
    deletedRun: false,
    runId: person.run_id,
  };
}

async function getRosterRun(runId: string, userId: string): Promise<PersistedRosterRun> {
  const { data: run, error: runError } = await supabase
    .from('roster_runs')
    .select('id, user_id, score, trend, archetype, summary, detail, created_at, updated_at')
    .eq('id', runId)
    .eq('user_id', userId)
    .single();

  if (runError) {
    throw runError;
  }

  const { data: people, error: peopleError } = await supabase
    .from('roster_people')
    .select(
      'id, run_id, user_id, order_index, name, insight, screenshot_path, screenshot_file_name, screenshot_mime_type, screenshot_width, screenshot_height, created_at'
    )
    .eq('run_id', runId)
    .eq('user_id', userId)
    .order('order_index', { ascending: true });

  if (peopleError) {
    throw peopleError;
  }

  const signedUrlMap = await createRosterSignedUrlMap(people);
  const persistedPeople = people.map((person) =>
    mapPersistedRosterPerson(person, signedUrlMap.get(person.screenshot_path) ?? null)
  );
  const analysis = buildAnalysisFromRun(run, persistedPeople);
  const detail = parseRosterDetail(run.detail, analysis, persistedPeople);

  return {
    analysis,
    createdAt: run.created_at,
    detail,
    id: run.id,
    people: persistedPeople,
    updatedAt: run.updated_at,
  };
}

function buildAnalysisFromRun(run: RosterRunRow, people: PersistedRosterPerson[]): RosterAnalysisResult {
  return {
    archetype: run.archetype,
    people: people.map((person) => ({
      imageIndex: person.orderIndex + 1,
      id: person.id,
      insight: person.insight,
      name: person.name,
    })),
    score: run.score,
    summary: run.summary,
    trend: run.trend,
  };
}

function parseRosterDetail(
  value: Json,
  analysis: RosterAnalysisResult,
  people: PersistedRosterPerson[]
): RosterProfileDetail {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as unknown as RosterProfileDetail;
  }

  return {
    bestMatch: '',
    blindSpots: [],
    focus: '',
    growthPath: '',
    hint: '',
    hotCount: Math.min(people.length, Math.max(0, Math.round(analysis.score / 30))),
    monthLabel: '',
    needsWorkCount: Math.max(0, people.length - Math.max(0, Math.round(analysis.score / 30))),
    overallVibe: analysis.summary,
    prophecy: '',
    quickTips: [],
    roast: '',
    roomToGrow: {
      accent: 'amber',
      description: '',
      title: '',
    },
    strongest: {
      accent: 'green',
      description: '',
      title: '',
    },
    superpowers: [],
    summaryParagraph: analysis.summary,
  };
}

async function uploadRosterScreenshot({
  index,
  runId,
  screenshot,
  userId,
}: {
  index: number;
  runId: string;
  screenshot: PickedDeviceImage;
  userId: string;
}) {
  const extension = getFileExtension(screenshot.fileName, screenshot.mimeType);
  const safeBaseName = sanitizeFileName(screenshot.fileName.replace(/\.[^.]+$/, ''));
  const path = `${userId}/${runId}/${Date.now()}-${index + 1}-${safeBaseName}.${extension}`;

  const { error } = await supabase.storage
    .from(ROSTER_SCREENSHOT_BUCKET)
    .upload(path, decode(screenshot.base64 as string), {
      contentType: screenshot.mimeType,
      upsert: false,
    });

  if (error) {
    throw error;
  }

  return {
    fileName: screenshot.fileName,
    height: screenshot.height,
    mimeType: screenshot.mimeType,
    path,
    width: screenshot.width,
  };
}

async function createRosterSignedUrlMap(people: RosterPersonRow[]) {
  const urlEntries = await Promise.all(
    people.map(async (person) => {
      const { data, error } = await supabase.storage
        .from(ROSTER_SCREENSHOT_BUCKET)
        .createSignedUrl(person.screenshot_path, 60 * 60 * 24 * 7);

      return [person.screenshot_path, error ? null : data.signedUrl] as const;
    })
  );

  return new Map(urlEntries);
}

function mapPersistedRosterPerson(person: RosterPersonRow, signedUrl: string | null): PersistedRosterPerson {
  return {
    id: person.id,
    insight: person.insight,
    name: person.name,
    orderIndex: person.order_index,
    screenshot: {
      base64: null,
      fileName: person.screenshot_file_name,
      height: person.screenshot_height,
      id: person.id,
      mimeType: person.screenshot_mime_type,
      storagePath: person.screenshot_path,
      uri: signedUrl ?? '',
      width: person.screenshot_width,
    },
  };
}

function getFileExtension(fileName: string, mimeType: string) {
  const cleanedFileName = fileName.trim();
  const extensionMatch = cleanedFileName.match(/\.([a-z0-9]+)$/i);

  if (extensionMatch?.[1]) {
    return extensionMatch[1].toLowerCase();
  }

  if (mimeType === 'image/png') {
    return 'png';
  }

  if (mimeType === 'image/webp') {
    return 'webp';
  }

  return 'jpg';
}

function sanitizeFileName(fileName: string) {
  return fileName
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'roster';
}
