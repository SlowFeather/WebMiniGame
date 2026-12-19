import type { Chapter, StoryPage } from './story';

export const targetMs = 22 * 60 * 60 * 1000;
export const choiceMs = 220 * 1000;

// Deliberate human-facing design estimates, separate from fixed-step simulation time.
const baseSeconds: Record<StoryPage['mode'], number> = {
  current: 45, undertow: 55, shoal: 120, maze: 180, weave: 150, knot: 120, breath: 90,
  table: 120, island: 180, prism: 180, carry: 180, ledger: 150, crossing: 180,
  loom: 150, album: 180, score: 150, mirror: 150, street: 240, calendar: 180
};

export function expectedPageMs(page: Pick<StoryPage, 'mode' | 'challenge'>) {
  return Math.round(baseSeconds[page.mode] * (0.65 + 0.35 * page.challenge) * 1000);
}

export function expectedPacing(chapters: readonly Chapter[], pages: readonly StoryPage[]) {
  const durations = pages.map(page => ({
    id: page.id, title: page.title, chapter: chapters[page.chapter].id,
    expectedMs: expectedPageMs(page)
  }));
  const chapterRows = chapters.map((chapter, index) => {
    const active = durations.filter(page => pages.find(entry => entry.id === page.id)!.chapter === index);
    const choice = chapter.choice ? choiceMs : 0;
    return {
      id: chapter.id, title: chapter.title, age: chapter.age, pages: active.length,
      choiceMs: choice, expectedMs: active.reduce((sum, page) => sum + page.expectedMs, 0) + choice
    };
  });
  const totalMs = chapterRows.reduce((sum, chapter) => sum + chapter.expectedMs, 0);
  return {
    targetMs, targetHours: targetMs / 3600000, totalMs,
    totalHours: Math.round(totalMs / 36000) / 100,
    targetDeltaMs: targetMs - totalMs, chapters: chapterRows, pages: durations
  };
}
