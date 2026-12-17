import type { LessonDefinition } from '@server-assistant/shared';
import { readFileSync } from 'node:fs';

const lessonFiles = ['intro-web-server', 'tutorial-terminal-basics'] as const;
const lessons = new Map<string, LessonDefinition>();

for (const name of lessonFiles) {
  const path = new URL(`../../../../content/lessons/${name}.json`, import.meta.url);
  const lesson = JSON.parse(readFileSync(path, 'utf8')) as LessonDefinition;
  lessons.set(lesson.id, lesson);
}

export function getLesson(id: string) {
  return lessons.get(id);
}

export function getAllowedStep(lessonId: string, stepId: string, input: string) {
  const step = getLesson(lessonId)?.steps.find((candidate) => candidate.id === stepId);
  return step?.expectedInput === input ? step : undefined;
}
