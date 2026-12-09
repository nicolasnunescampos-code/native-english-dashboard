import { NextChapterInfo } from '@/lib/courseUtils';
import { hasOpenAiKey, playOpenAiSpeech, stopCurrentSpeech } from '@/services/openAiTtsService';

export type BookLevelKey =
  | 'beginner'
  | 'intermediate'
  | 'advanced_vol_3'
  | 'advanced_alumni_vol_2';

export type SectionType = 'reading' | 'grammar' | 'activities' | 'vocabulary';

export type ExerciseType =
  | 'fill_blank'
  | 'pick_one'
  | 'short_answer'
  | 'rewrite'
  | 'free_writing';

export interface DialogueLine {
  speaker: string;
  text: string;
}

export interface FillBlankSlot {
  acceptedAnswers: string[];
  hint?: string;
}

export interface FillBlankItem {
  id: string;
  /** Sentence with {{blank}} placeholders */
  template: string;
  blanks: FillBlankSlot[];
}

export interface PickOneItem {
  id: string;
  question: string;
  options: string[];
  acceptedAnswers: string[];
  hint?: string;
}

export interface TextAnswerItem {
  id: string;
  question: string;
  /** When omitted/empty, exercise is reviewed by the teacher instead of auto-checked */
  acceptedAnswers?: string[];
  hint?: string;
}

export interface VocabularyItem {
  id: string;
  term: string;
  translation?: string;
  example?: string;
  ipa?: string;
  icon?: string;
  letter?: string;
}

export interface ConjugationRow {
  left: string;
  right: string;
  tone?: 'navy' | 'blue' | 'teal';
}

export interface ComparisonColumn {
  title: string;
  icon: 'check' | 'x' | 'question';
  tone: 'navy' | 'blue' | 'sky';
  items: string[];
}

export type BookBlock =
  | {
      id: string;
      kind: 'dialogue';
      title?: string;
      lines: DialogueLine[];
    }
  | {
      id: string;
      kind: 'reading_passage';
      title?: string;
      paragraphs: string[];
    }
  | {
      id: string;
      kind: 'explanation';
      title?: string;
      body: string;
      tip?: string;
    }
  | {
      id: string;
      kind: 'vocabulary';
      title?: string;
      items: VocabularyItem[];
    }
  | {
      id: string;
      kind: 'exercise';
      exerciseType: 'fill_blank';
      prompt: string;
      items: FillBlankItem[];
    }
  | {
      id: string;
      kind: 'exercise';
      exerciseType: 'pick_one';
      prompt: string;
      items: PickOneItem[];
    }
  | {
      id: string;
      kind: 'exercise';
      exerciseType: 'short_answer' | 'rewrite';
      prompt: string;
      items: TextAnswerItem[];
    }
  | {
      id: string;
      kind: 'exercise';
      exerciseType: 'free_writing';
      prompt: string;
      placeholder?: string;
    }
  | {
      id: string;
      kind: 'conjugation_table';
      title?: string;
      rows: ConjugationRow[];
    }
  | {
      id: string;
      kind: 'comparison_cards';
      columns: ComparisonColumn[];
    }
  | {
      id: string;
      kind: 'vocab_grid';
      title?: string;
      items: VocabularyItem[];
    }
  | {
      id: string;
      kind: 'note_box';
      label: string;
      body: string;
      examples?: string[];
    }
  | {
      id: string;
      kind: 'image';
      src: string;
      alt?: string;
      caption?: string;
      maxWidth?: 'sm' | 'md' | 'lg' | 'full';
    }
  | {
      id: string;
      kind: 'data_table';
      title?: string;
      headers: string[];
      rows: string[][];
      tone?: 'navy' | 'blue' | 'soft';
    };

export interface BookSection {
  id: string;
  type: SectionType;
  title: string;
  pageNumber?: string;
  headingBlue?: string;
  headingDark?: string;
  headingBlueFirst?: boolean;
  blocks: BookBlock[];
  sidebarBlocks?: BookBlock[];
}

export interface InteractiveBook {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  level_key: BookLevelKey;
  level_label: string;
  sort_order: number;
  pdf_url?: string | null;
  cover_color: string;
}

export interface InteractiveChapter {
  id: string;
  book_id: string;
  chapter_number: number;
  title: string;
  subtitle?: string | null;
  pdf_url?: string | null;
  cover_image_url?: string | null;
  sections: BookSection[];
  is_published: boolean;
}

export interface StudentBookProgress {
  id?: string;
  student_name: string;
  chapter_id: string;
  status: 'in_progress' | 'done';
  answered_count: number;
  total_exercises: number;
  last_opened_at: string;
  completed_at?: string | null;
}

export interface ExerciseAnswerData {
  /** For fill_blank: map item.id -> string[] of blank values */
  blanks?: Record<string, string[]>;
  /** For pick_one / short_answer / rewrite: map item.id -> string */
  values?: Record<string, string>;
  /** For free_writing: single string */
  text?: string;
}

export interface ExerciseCheckResult {
  checked: boolean;
  /** For fill_blank: item.id -> boolean[] */
  blankResults?: Record<string, boolean[]>;
  /** For pick_one / short_answer / rewrite: item.id -> boolean */
  itemResults?: Record<string, boolean>;
}

export interface StudentBookAnswer {
  id?: string;
  student_name: string;
  chapter_id: string;
  exercise_id: string;
  answer_data: ExerciseAnswerData;
  check_result?: ExerciseCheckResult | null;
  updated_at?: string;
}

export interface StudentBookNote {
  id: string;
  student_name: string;
  chapter_id: string;
  section_id?: string | null;
  note_type: 'highlight' | 'note';
  quoted_text?: string | null;
  note_text?: string | null;
  highlight_color?: string | null;
  created_at: string;
}

export interface TeacherBookComment {
  id: string;
  student_name: string;
  chapter_id: string;
  exercise_id?: string | null;
  teacher_name: string;
  comment_text: string;
  created_at: string;
}

/**
 * Forgiving answer normalization matching ExamRoom.tsx rules.
 */
export function normalizeBookAnswer(text: string | null | undefined): string {
  if (!text) return '';
  let t = text.toLowerCase().trim();
  t = t.replace(/['`’´]/g, "'");
  t = t.replace(/[/\\,\-|]/g, ' ');

  // Expand common contractions
  t = t.replace(/\baren'?t\b/g, 'are not');
  t = t.replace(/\bisn'?t\b/g, 'is not');
  t = t.replace(/\bdon'?t\b/g, 'do not');
  t = t.replace(/\bdoesn'?t\b/g, 'does not');
  t = t.replace(/\bdidn'?t\b/g, 'did not');
  t = t.replace(/\bcan'?t\b/g, 'can not');
  t = t.replace(/\bcannot\b/g, 'can not');
  t = t.replace(/\bwon'?t\b/g, 'will not');
  t = t.replace(/\bwasn'?t\b/g, 'was not');
  t = t.replace(/\bweren'?t\b/g, 'were not');
  t = t.replace(/\bhasn'?t\b/g, 'has not');
  t = t.replace(/\bhaven'?t\b/g, 'have not');
  t = t.replace(/\bhadn'?t\b/g, 'had not');
  t = t.replace(/\bshouldn'?t\b/g, 'should not');
  t = t.replace(/\bwouldn'?t\b/g, 'would not');
  t = t.replace(/\bcouldn'?t\b/g, 'could not');
  t = t.replace(/\bi'?m\b/g, 'i am');
  t = t.replace(/\byou'?re\b/g, 'you are');
  t = t.replace(/\bwe'?re\b/g, 'we are');
  t = t.replace(/\bthey'?re\b/g, 'they are');
  t = t.replace(/\bhe'?s\b/g, 'he is');
  t = t.replace(/\bshe'?s\b/g, 'she is');
  t = t.replace(/\bit'?s\b/g, 'it is');
  t = t.replace(/\bthat'?s\b/g, 'that is');

  // Strip trailing/extra punctuation and collapse whitespace
  t = t.replace(/[?!.;:]/g, '');
  t = t.replace(/\s+/g, ' ').trim();
  return t;
}

export function isForgivingMatch(
  studentInput: string | null | undefined,
  acceptedAnswers: string[] | undefined
): boolean {
  if (!acceptedAnswers || acceptedAnswers.length === 0) return false;
  const normStudent = normalizeBookAnswer(studentInput);
  if (!normStudent) return false;
  return acceptedAnswers.some((ans) => normalizeBookAnswer(ans) === normStudent);
}

/**
 * Count total answerable exercise units in a chapter (each item/question or free_writing block = 1).
 */
export function countChapterExercises(sections: BookSection[]): number {
  let total = 0;
  for (const sec of sections || []) {
    for (const block of sec.blocks || []) {
      if (block.kind !== 'exercise') continue;
      if (block.exerciseType === 'free_writing') {
        total += 1;
      } else {
        total += block.items?.length || 0;
      }
    }
  }
  return total;
}

/**
 * Count how many exercise items have a non-empty student answer.
 */
export function countAnsweredExercises(
  sections: BookSection[],
  answersMap: Record<string, ExerciseAnswerData>
): number {
  let answered = 0;
  for (const sec of sections || []) {
    for (const block of sec.blocks || []) {
      if (block.kind !== 'exercise') continue;
      const data = answersMap[block.id];
      if (!data) continue;

      if (block.exerciseType === 'free_writing') {
        if (data.text && data.text.trim().length > 0) answered += 1;
      } else if (block.exerciseType === 'fill_blank') {
        for (const item of block.items || []) {
          const blanks = data.blanks?.[item.id] || [];
          const allFilled =
            item.blanks.length > 0 &&
            item.blanks.every((_, idx) => (blanks[idx] || '').trim().length > 0);
          if (allFilled) answered += 1;
        }
      } else {
        for (const item of block.items || []) {
          if ((data.values?.[item.id] || '').trim().length > 0) answered += 1;
        }
      }
    }
  }
  return answered;
}

/**
 * Map a student's class_level string (Beginner, Intermediate, Advanced 1, Advanced 2)
 * to book level rank so we can restrict access to current level/chapter.
 */
export function getLevelRankFromStudentLevel(level?: string | null): number {
  const l = (level || 'Beginner').toLowerCase();
  if (l.includes('advanced 2') || l.includes('alumni') || l.includes('c2')) return 4;
  if (l.includes('advanced')) return 3;
  if (l.includes('intermediate') || l.includes('b1') || l.includes('b2')) return 2;
  return 1; // Beginner (A1/A2)
}

export function getBookLevelRank(levelKey: BookLevelKey): number {
  switch (levelKey) {
    case 'beginner':
      return 1;
    case 'intermediate':
      return 2;
    case 'advanced_vol_3':
      return 3;
    case 'advanced_alumni_vol_2':
      return 4;
    default:
      return 1;
  }
}

export function canStudentAccessChapter(
  bookLevelKey: BookLevelKey,
  chapterNumber: number,
  grammarInfo?: NextChapterInfo | null,
  isDone?: boolean
): boolean {
  if (isDone) return true;
  if (!grammarInfo) {
    // Fallback if no class history yet: allow Beginner Chapter 1
    return bookLevelKey === 'beginner' && chapterNumber <= 1;
  }

  const studentRank = getLevelRankFromStudentLevel(grammarInfo.level);
  const bookRank = getBookLevelRank(bookLevelKey);

  if (bookRank < studentRank) return true;
  if (bookRank > studentRank) return false;
  return chapterNumber <= (grammarInfo.chapter || 1);
}

/**
 * Play text using OpenAI TTS when configured, otherwise browser speechSynthesis.
 */
export function speakBookText(
  text: string,
  callbacks?: { onStart?: () => void; onEnd?: () => void }
): () => void {
  stopCurrentSpeech();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }

  const fallbackBrowserTts = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = 0.95;
      utter.onstart = () => callbacks?.onStart?.();
      utter.onend = () => callbacks?.onEnd?.();
      utter.onerror = () => callbacks?.onEnd?.();
      window.speechSynthesis.speak(utter);
    } else {
      callbacks?.onEnd?.();
    }
  };

  if (hasOpenAiKey()) {
    return playOpenAiSpeech(text, {
      onStart: callbacks?.onStart,
      onEnd: callbacks?.onEnd,
      onError: () => fallbackBrowserTts(),
    });
  }

  fallbackBrowserTts();
  return () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    callbacks?.onEnd?.();
  };
}
