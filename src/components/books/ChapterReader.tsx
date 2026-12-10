import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { fetchAllAudios } from '@/lib/audioCatalog';
import {
  BookBlock,
  ExerciseAnswerData,
  ExerciseCheckResult,
  InteractiveBook,
  InteractiveChapter,
  StudentBookProgress,
  countAnsweredExercises,
  countChapterExercises,
  isForgivingMatch,
  speakBookText,
} from '@/lib/interactiveBooks';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  HelpCircle,
  Loader2,
  RotateCcw,
  Star,
  Volume2,
  Square,
  X,
  XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface ChapterReaderProps {
  studentName: string;
  book: InteractiveBook;
  chapter: InteractiveChapter;
  pdfUrl?: string;
  initialProgress?: StudentBookProgress;
  onBack: () => void;
  onProgressUpdated?: (progress: StudentBookProgress) => void;
}

const MapleLeafIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 1.5l1.9 4.2 3.1-1.3-1 4.4 3.5-0.9-1.8 2.6 2.3 1.5-3.9 1.6.6 2.4-3.7-.7V22h-2v-6.7l-3.7.7.6-2.4L4 12l2.3-1.5-1.8-2.6 3.5.9-1-4.4 3.1 1.3L12 1.5z" />
  </svg>
);

export const ChapterReader: React.FC<ChapterReaderProps> = ({
  studentName,
  book,
  chapter,
  pdfUrl,
  initialProgress,
  onBack,
  onProgressUpdated,
}) => {
  const [answersMap, setAnswersMap] = useState<Record<string, ExerciseAnswerData>>({});
  const [checksMap, setChecksMap] = useState<Record<string, ExerciseCheckResult>>({});
  const [loadingAnswers, setLoadingAnswers] = useState(true);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [activeSectionId, setActiveSectionId] = useState<string>(
    chapter.sections?.[0]?.id || ''
  );
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [chapterAudioUrl, setChapterAudioUrl] = useState<string | null>(null);
  const stopAudioRef = useRef<(() => void) | null>(null);
  const saveTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  // Load matching recorded reading audio from Audio Materials catalog
  useEffect(() => {
    let mounted = true;
    const categoryMap: Record<string, string> = {
      beginner: 'Beginner',
      intermediate: 'Intermediate',
      advanced_vol_3: 'Advanced 1',
      advanced_alumni_vol_2: 'Advanced 2',
    };
    const targetCategory = categoryMap[book.level_key] || '';

    fetchAllAudios()
      .then((audios) => {
        if (!mounted) return;
        const chNum = chapter.chapter_number;
        const chRegex = new RegExp(`\\b(?:chapter|ch\\.?)\\s*0*${chNum}\\b`, 'i');
        const categoryAudios = targetCategory
          ? audios.filter(
              (a) => (a.category || '').toLowerCase() === targetCategory.toLowerCase()
            )
          : audios;

        const match =
          categoryAudios.find((a) => chRegex.test(a.title || '')) ||
          categoryAudios.find((a) =>
            (a.title || '').toLowerCase().includes((chapter.title || '').toLowerCase())
          );

        setChapterAudioUrl(match?.url || null);
      })
      .catch((err) => {
        console.error('Error loading chapter audio:', err);
      });

    return () => {
      mounted = false;
    };
  }, [book.level_key, chapter.chapter_number, chapter.title]);

  const totalExercises = useMemo(
    () => countChapterExercises(chapter.sections || []),
    [chapter.sections]
  );

  const answeredCount = useMemo(
    () => countAnsweredExercises(chapter.sections || [], answersMap),
    [chapter.sections, answersMap]
  );

  const progressPct =
    totalExercises > 0 ? Math.round((answeredCount / totalExercises) * 100) : 0;

  // Load saved answers for this student + chapter and record last_opened_at
  useEffect(() => {
    let mounted = true;
    const loadSaved = async () => {
      setLoadingAnswers(true);
      try {
        const { data, error } = await supabase
          .from('student_book_answers')
          .select('exercise_id, answer_data, check_result')
          .eq('student_name', studentName)
          .eq('chapter_id', chapter.id);

        if (!error && data && mounted) {
          const nextAnswers: Record<string, ExerciseAnswerData> = {};
          const nextChecks: Record<string, ExerciseCheckResult> = {};
          data.forEach((row: any) => {
            nextAnswers[row.exercise_id] = row.answer_data || {};
            if (row.check_result) nextChecks[row.exercise_id] = row.check_result;
          });
          setAnswersMap(nextAnswers);
          setChecksMap(nextChecks);
        }

        // Upsert progress last_opened_at
        const nowIso = new Date().toISOString();
        const upsertPayload: StudentBookProgress = {
          student_name: studentName,
          chapter_id: chapter.id,
          status: initialProgress?.status === 'done' ? 'done' : 'in_progress',
          answered_count: initialProgress?.answered_count || 0,
          total_exercises: totalExercises,
          last_opened_at: nowIso,
          completed_at: initialProgress?.completed_at || null,
        };
        await supabase
          .from('student_book_progress')
          .upsert(upsertPayload, { onConflict: 'student_name,chapter_id' });
      } catch (err) {
        console.error('Error loading saved chapter answers:', err);
      } finally {
        if (mounted) setLoadingAnswers(false);
      }
    };

    loadSaved();

    return () => {
      mounted = false;
      Object.values(saveTimersRef.current).forEach(clearTimeout);
      stopAudioRef.current?.();
    };
  }, [studentName, chapter.id]);

  // Persist a single exercise answer + update overall chapter progress
  const persistExercise = useCallback(
    async (
      exerciseId: string,
      answerData: ExerciseAnswerData,
      checkResult: ExerciseCheckResult | null,
      latestAnswersMap: Record<string, ExerciseAnswerData>
    ) => {
      setSaveState('saving');
      try {
        const nowIso = new Date().toISOString();
        await supabase.from('student_book_answers').upsert(
          {
            student_name: studentName,
            chapter_id: chapter.id,
            exercise_id: exerciseId,
            answer_data: answerData,
            check_result: checkResult,
            updated_at: nowIso,
          },
          { onConflict: 'student_name,chapter_id,exercise_id' }
        );

        const nextAnswered = countAnsweredExercises(
          chapter.sections || [],
          latestAnswersMap
        );
        const progressPayload: StudentBookProgress = {
          student_name: studentName,
          chapter_id: chapter.id,
          status: initialProgress?.status === 'done' ? 'done' : 'in_progress',
          answered_count: nextAnswered,
          total_exercises: totalExercises,
          last_opened_at: nowIso,
          completed_at: initialProgress?.completed_at || null,
        };

        await supabase
          .from('student_book_progress')
          .upsert(progressPayload, { onConflict: 'student_name,chapter_id' });

        onProgressUpdated?.(progressPayload);
        setSaveState('saved');
      } catch (err) {
        console.error('Autosave error:', err);
        setSaveState('idle');
      }
    },
    [studentName, chapter.id, chapter.sections, totalExercises, initialProgress, onProgressUpdated]
  );

  const scheduleAutosave = (
    exerciseId: string,
    nextAnswerData: ExerciseAnswerData,
    nextCheckResult: ExerciseCheckResult | null,
    nextAnswersMap: Record<string, ExerciseAnswerData>
  ) => {
    setSaveState('saving');
    if (saveTimersRef.current[exerciseId]) {
      clearTimeout(saveTimersRef.current[exerciseId]);
    }
    saveTimersRef.current[exerciseId] = setTimeout(() => {
      persistExercise(exerciseId, nextAnswerData, nextCheckResult, nextAnswersMap);
    }, 650);
  };

  const updateAnswer = (
    exerciseId: string,
    updater: (prev: ExerciseAnswerData) => ExerciseAnswerData
  ) => {
    setAnswersMap((prev) => {
      const updated = updater(prev[exerciseId] || {});
      const nextMap = { ...prev, [exerciseId]: updated };
      // Clear previous check result on edit so student can retry cleanly
      const clearedCheck = null;
      setChecksMap((cPrev) => {
        const copy = { ...cPrev };
        delete copy[exerciseId];
        return copy;
      });
      scheduleAutosave(exerciseId, updated, clearedCheck, nextMap);
      return nextMap;
    });
  };

  const handleCheckExercise = (block: Extract<BookBlock, { kind: 'exercise' }>) => {
    const data = answersMap[block.id] || {};
    let result: ExerciseCheckResult = { checked: true };

    if (block.exerciseType === 'fill_blank') {
      const blankResults: Record<string, boolean[]> = {};
      block.items.forEach((item) => {
        const studentBlanks = data.blanks?.[item.id] || [];
        blankResults[item.id] = item.blanks.map((slot, idx) =>
          isForgivingMatch(studentBlanks[idx], slot.acceptedAnswers)
        );
      });
      result.blankResults = blankResults;
    } else if (
      block.exerciseType === 'pick_one' ||
      block.exerciseType === 'short_answer' ||
      block.exerciseType === 'rewrite'
    ) {
      const itemResults: Record<string, boolean> = {};
      block.items.forEach((item) => {
        if (item.acceptedAnswers && item.acceptedAnswers.length > 0) {
          itemResults[item.id] = isForgivingMatch(
            data.values?.[item.id],
            item.acceptedAnswers
          );
        }
      });
      result.itemResults = itemResults;
    }

    setChecksMap((prev) => ({ ...prev, [block.id]: result }));
    persistExercise(block.id, data, result, answersMap);
  };

  const handleResetExercise = (exerciseId: string) => {
    const empty: ExerciseAnswerData = {};
    setAnswersMap((prev) => {
      const nextMap = { ...prev, [exerciseId]: empty };
      persistExercise(exerciseId, empty, null, nextMap);
      return nextMap;
    });
    setChecksMap((prev) => {
      const copy = { ...prev };
      delete copy[exerciseId];
      return copy;
    });
  };

  const handleCheckAllAutoExercises = () => {
    for (const sec of chapter.sections || []) {
      for (const block of sec.blocks || []) {
        if (block.kind === 'exercise' && block.exerciseType !== 'free_writing') {
          const hasAutoCheck =
            block.exerciseType === 'fill_blank' ||
            block.items.some((it) => it.acceptedAnswers && it.acceptedAnswers.length > 0);
          if (hasAutoCheck) {
            handleCheckExercise(block);
          }
        }
      }
    }
  };

  const handleToggleSpeech = (audioId: string, text: string, recordedUrl?: string | null) => {
    if (playingAudioId === audioId) {
      stopAudioRef.current?.();
      stopAudioRef.current = null;
      setPlayingAudioId(null);
      return;
    }

    stopAudioRef.current?.();
    stopAudioRef.current = null;
    setPlayingAudioId(audioId);

    if (recordedUrl) {
      const audio = new Audio(recordedUrl);
      let cancelled = false;
      const stop = () => {
        cancelled = true;
        audio.pause();
        audio.currentTime = 0;
      };
      audio.onended = () => {
        if (!cancelled) {
          setPlayingAudioId((curr) => (curr === audioId ? null : curr));
        }
      };
      audio.onerror = () => {
        if (!cancelled) {
          // Fallback to TTS if recorded file fails
          stopAudioRef.current = speakBookText(text, {
            onStart: () => setPlayingAudioId(audioId),
            onEnd: () => {
              setPlayingAudioId((curr) => (curr === audioId ? null : curr));
            },
          });
        }
      };
      audio.play().catch(() => {
        if (!cancelled) {
          stopAudioRef.current = speakBookText(text, {
            onStart: () => setPlayingAudioId(audioId),
            onEnd: () => {
              setPlayingAudioId((curr) => (curr === audioId ? null : curr));
            },
          });
        }
      });
      stopAudioRef.current = stop;
      return;
    }

    stopAudioRef.current = speakBookText(text, {
      onStart: () => setPlayingAudioId(audioId),
      onEnd: () => {
        setPlayingAudioId((curr) => (curr === audioId ? null : curr));
      },
    });
  };

  const scrollToSection = (sectionId: string) => {
    setActiveSectionId(sectionId);
    const el = sectionRefs.current[sectionId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const renderFormattedInline = (text: string) => {
    // Supports **bold** and ==blue== and ~~highlight~~
    const parts = text.split(/(\*\*[^*]+\*\*|==[^=]+==|~~[^~]+~~)/g);
    return parts.map((part, j) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={j} className="font-bold text-foreground">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('==') && part.endsWith('==')) {
        return (
          <strong key={j} className="font-bold text-[#4F7FDF]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('~~') && part.endsWith('~~')) {
        return (
          <mark
            key={j}
            className="bg-amber-200/80 dark:bg-amber-400/30 text-foreground px-1 rounded-xs"
          >
            {part.slice(2, -2)}
          </mark>
        );
      }
      return <React.Fragment key={j}>{part}</React.Fragment>;
    });
  };

  const renderExplanationBody = (body: string) => {
    return body.split('\n').map((line, i) => (
      <p key={i} className="leading-relaxed min-h-[1rem]">
        {renderFormattedInline(line)}
      </p>
    ));
  };

  const renderBlock = (block: BookBlock, inSidebar = false) => {
    // DIALOGUE BLOCK
    if (block.kind === 'dialogue') {
      const fullText = block.lines.map((l) => `${l.speaker}: ${l.text}`).join('. ');
      const audioId = `dialogue-${block.id}`;
      const isPlaying = playingAudioId === audioId;

      return (
        <div key={block.id} className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            {block.title ? (
              <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
                {block.title}
              </h3>
            ) : (
              <span />
            )}
            <Button
              type="button"
              variant={isPlaying ? 'destructive' : 'ghost'}
              size="sm"
              onClick={() => handleToggleSpeech(audioId, fullText, chapterAudioUrl)}
              className="min-h-[36px] h-9 px-3 rounded-lg gap-1.5 text-xs text-[#4F7FDF] hover:bg-[#4F7FDF]/10"
            >
              {isPlaying ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stop
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  Listen
                </>
              )}
            </Button>
          </div>

          <div className="space-y-1.5">
            {block.lines.map((line, idx) => (
              <div
                key={idx}
                className="group flex items-start justify-between gap-2 py-0.5 rounded-lg hover:bg-[#4F7FDF]/[0.04] px-1.5 -mx-1.5 transition-colors"
              >
                <p className="text-[14px] sm:text-[15px] leading-[1.6] text-zinc-800 dark:text-zinc-200">
                  <strong className="font-bold text-zinc-950 dark:text-white mr-1.5">
                    {line.speaker}:
                  </strong>
                  <span>{line.text}</span>
                </p>
                <button
                  type="button"
                  onClick={() => handleToggleSpeech(`${audioId}-${idx}`, line.text)}
                  title="Listen to this line"
                  className="opacity-60 group-hover:opacity-100 min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-muted-foreground hover:text-[#4F7FDF] shrink-0 transition-opacity"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }

    // READING PASSAGE BLOCK
    if (block.kind === 'reading_passage') {
      const fullText = block.paragraphs.join(' ');
      const audioId = `passage-${block.id}`;
      const isPlaying = playingAudioId === audioId;

      return (
        <div key={block.id} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            {block.title ? (
              <h3 className="text-lg sm:text-xl font-extrabold book-reader-heading uppercase tracking-tight text-zinc-950 dark:text-white">
                {block.title}
              </h3>
            ) : (
              <span />
            )}
            <Button
              type="button"
              variant={isPlaying ? 'destructive' : 'ghost'}
              size="sm"
              onClick={() => handleToggleSpeech(audioId, fullText, chapterAudioUrl)}
              className="min-h-[36px] h-9 px-3 rounded-lg gap-1.5 text-xs text-[#4F7FDF] hover:bg-[#4F7FDF]/10 shrink-0"
            >
              {isPlaying ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Stop
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  Listen
                </>
              )}
            </Button>
          </div>
          <div className="space-y-3 text-[14px] sm:text-[15px] leading-[1.65] text-zinc-800 dark:text-zinc-200">
            {block.paragraphs.map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
        </div>
      );
    }

    // GRAMMAR EXPLANATION BLOCK
    if (block.kind === 'explanation') {
      return (
        <div key={block.id} className="space-y-3">
          {block.title && (
            <h3 className="text-base sm:text-lg font-bold book-reader-heading text-zinc-950 dark:text-white">
              {block.title}
            </h3>
          )}
          <div className="space-y-1.5 text-[14px] sm:text-[15px] text-zinc-800 dark:text-zinc-200">
            {renderExplanationBody(block.body)}
          </div>
          {block.tip && (
            <div className="pt-3 border-t-2 border-dotted border-zinc-300 dark:border-zinc-700 text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 space-y-1">
              <span className="font-bold text-[#4F7FDF] mr-1.5">Tip:</span>
              <span>{block.tip}</span>
            </div>
          )}
        </div>
      );
    }

    // NOTE BOX (Obs: / Tip: in sidebar)
    if (block.kind === 'note_box') {
      return (
        <div
          key={block.id}
          className="pt-3 border-t-2 border-dotted border-zinc-400/70 dark:border-zinc-600 space-y-1.5 text-xs sm:text-[13px] leading-relaxed text-zinc-800 dark:text-zinc-200"
        >
          <p>
            <strong className="font-bold text-[#4F7FDF] mr-1">{block.label}</strong>
            {renderFormattedInline(block.body)}
          </p>
          {block.examples && block.examples.length > 0 && (
            <div className="pt-1 space-y-0.5">
              <p className="font-bold text-zinc-900 dark:text-zinc-100">Ex:</p>
              <ul className="space-y-0.5 pl-3 list-disc">
                {block.examples.map((ex, i) => (
                  <li key={i}>{renderFormattedInline(ex)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    }

    // CONJUGATION TABLE (I | AM, YOU | ARE, etc.)
    if (block.kind === 'conjugation_table') {
      return (
        <div key={block.id} className="space-y-1.5">
          {block.title && (
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
              {block.title}
            </p>
          )}
          <div className="space-y-1">
            {block.rows.map((row, idx) => {
              const toneClass =
                row.tone === 'navy'
                  ? 'bg-[#1755A6] text-white'
                  : row.tone === 'teal'
                  ? 'bg-[#25C2C7] text-white'
                  : 'bg-[#63B0F5] text-white';
              return (
                <div
                  key={idx}
                  className="grid grid-cols-2 rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 shadow-2xs text-sm sm:text-base font-extrabold tracking-wide"
                >
                  <div className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 py-1.5 px-3 text-center">
                    {row.left}
                  </div>
                  <div className={cn('py-1.5 px-3 text-center', toneClass)}>
                    {row.right}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // 3-COLUMN COMPARISON CARDS (Affirmative / Negative / Interrogative)
    if (block.kind === 'comparison_cards') {
      return (
        <div key={block.id} className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          {block.columns.map((col, cIdx) => {
            const headerBg =
              col.tone === 'navy'
                ? 'bg-[#20519F]'
                : col.tone === 'sky'
                ? 'bg-[#82B4F5]'
                : 'bg-[#4F8DF0]';
            const borderCol =
              col.tone === 'navy'
                ? 'border-[#20519F]/40'
                : col.tone === 'sky'
                ? 'border-[#82B4F5]/50'
                : 'border-[#4F8DF0]/45';
            const iconColor =
              col.tone === 'navy'
                ? 'text-[#20519F] border-[#20519F]'
                : col.tone === 'sky'
                ? 'text-[#6FA5F2] border-[#6FA5F2]'
                : 'text-[#4F8DF0] border-[#4F8DF0]';

            return (
              <div
                key={cIdx}
                className={cn(
                  'rounded-xl border bg-[#F5F9FF] dark:bg-slate-900/70 overflow-hidden flex flex-col justify-between',
                  borderCol
                )}
              >
                <div>
                  <div
                    className={cn(
                      'py-2 px-3 text-center text-white font-extrabold text-sm tracking-wider uppercase',
                      headerBg
                    )}
                  >
                    {col.title}
                  </div>
                  <div className="flex justify-center py-3">
                    <div
                      className={cn(
                        'w-8 h-8 rounded-full border-2 flex items-center justify-center bg-white dark:bg-slate-950',
                        iconColor
                      )}
                    >
                      {col.icon === 'check' && <Check className="w-4 h-4 stroke-[2.5]" />}
                      {col.icon === 'x' && <X className="w-4 h-4 stroke-[2.5]" />}
                      {col.icon === 'question' && (
                        <span className="font-extrabold text-sm">?</span>
                      )}
                    </div>
                  </div>
                  <ul className="px-4 pb-4 space-y-2 text-xs sm:text-[13px] text-zinc-800 dark:text-zinc-200">
                    {col.items.map((item, iIdx) => (
                      <li key={iIdx} className="flex items-start gap-1.5">
                        <span className="text-zinc-900 dark:text-zinc-100 font-bold">•</span>
                        <span>{renderFormattedInline(item)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="px-4 pb-3 flex items-center gap-2 text-[#4F7FDF]/60">
                  <div className="h-px flex-1 bg-current opacity-40" />
                  <Star className="w-3 h-3 fill-current" />
                  <div className="h-px flex-1 bg-current opacity-40" />
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    // VISUAL VOCABULARY GRID (e.g. The Alphabet)
    if (block.kind === 'vocab_grid') {
      return (
        <div key={block.id} className="space-y-4">
          {block.title && (
            <h3 className="text-base font-bold book-reader-heading text-zinc-800 dark:text-zinc-200">
              {block.title}
            </h3>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {block.items.map((item) => {
              const audioId = `vgrid-${item.id}`;
              const isPlaying = playingAudioId === audioId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    handleToggleSpeech(
                      audioId,
                      item.letter ? `${item.letter}. ${item.term}` : item.term
                    )
                  }
                  className={cn(
                    'group rounded-xl border p-2.5 flex flex-col items-center text-center gap-1.5 transition-all min-h-[112px] justify-between',
                    isPlaying
                      ? 'border-[#4F7FDF] bg-[#4F7FDF]/10 ring-2 ring-[#4F7FDF]/30'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-slate-900/60 hover:border-[#4F7FDF]/60 hover:shadow-xs'
                  )}
                >
                  {(item.letter || item.ipa) && (
                    <div className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      {item.letter && <span className="text-sm mr-1">{item.letter}</span>}
                      {item.ipa && (
                        <span className="font-normal text-muted-foreground">
                          - {item.ipa}
                        </span>
                      )}
                    </div>
                  )}
                  {item.icon && (
                    <div className="text-3xl sm:text-4xl leading-none py-1 select-none">
                      {item.icon}
                    </div>
                  )}
                  <div className="w-full py-1 px-2 rounded-md bg-[#EBF2FE] dark:bg-[#4F7FDF]/20 text-zinc-900 dark:text-zinc-100 font-semibold text-xs truncate flex items-center justify-center gap-1">
                    <span>{item.term}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    // IMAGE BLOCK (book illustrations & visual grids)
    if (block.kind === 'image') {
      const resolvedSrc = block.src.startsWith('http')
        ? block.src
        : `${import.meta.env.BASE_URL}${block.src.replace(/^\/+/, '')}`;
      const maxWClass =
        block.maxWidth === 'sm'
          ? 'max-w-[240px]'
          : block.maxWidth === 'md'
          ? 'max-w-md'
          : block.maxWidth === 'lg'
          ? 'max-w-2xl'
          : 'max-w-full';

      return (
        <figure key={block.id} className="space-y-1.5">
          <div
            className={cn(
              'mx-auto rounded-xl overflow-hidden bg-white p-1.5 dark:shadow-sm',
              maxWClass
            )}
          >
            <img
              src={resolvedSrc}
              alt={block.alt || 'Book illustration'}
              loading="lazy"
              className="w-full h-auto object-contain rounded-lg"
            />
          </div>
          {block.caption && (
            <figcaption className="text-center text-xs text-muted-foreground">
              {block.caption}
            </figcaption>
          )}
        </figure>
      );
    }

    // DATA TABLE BLOCK (Grammar charts: -S/-ES, Some/Any/No, Quantifiers, Frequency)
    if (block.kind === 'data_table') {
      const headerBg =
        block.tone === 'soft'
          ? 'bg-[#C7DAF9] text-[#173E7A] dark:bg-[#20519F] dark:text-white'
          : block.tone === 'blue'
          ? 'bg-[#4F7FDF] text-white'
          : 'bg-[#1D488E] text-white';

      return (
        <div key={block.id} className="space-y-2">
          {block.title && (
            <h4 className="text-sm font-bold book-reader-heading text-zinc-900 dark:text-zinc-100">
              {block.title}
            </h4>
          )}
          <div className="overflow-x-auto rounded-xl border border-[#4F7FDF]/35">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead>
                <tr className={headerBg}>
                  {block.headers.map((h, i) => (
                    <th
                      key={i}
                      className="py-2.5 px-3 font-extrabold uppercase tracking-wider border-r last:border-r-0 border-white/20"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={cn(
                      'border-t border-[#4F7FDF]/20',
                      rIdx % 2 === 0
                        ? 'bg-white dark:bg-slate-950/60'
                        : 'bg-[#F4F8FF] dark:bg-slate-900/50'
                    )}
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={cn(
                          'py-2.5 px-3 align-top border-r last:border-r-0 border-[#4F7FDF]/15 whitespace-pre-line leading-relaxed',
                          cIdx === 0 && 'font-bold text-[#1D488E] dark:text-[#7AA5F8]'
                        )}
                      >
                        {renderFormattedInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // VOCABULARY LIST BLOCK (e.g., Countries & Nationalities in sidebar or standard vocab)
    if (block.kind === 'vocabulary') {
      return (
        <div key={block.id} className="space-y-2.5">
          {block.title && !inSidebar && (
            <h3 className="text-base font-bold book-reader-heading text-zinc-950 dark:text-white">
              {block.title}
            </h3>
          )}
          <div className={cn(inSidebar ? 'space-y-1.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5')}>
            {block.items.map((item) => {
              const audioId = `vocab-${item.id}`;
              const isPlaying = playingAudioId === audioId;
              if (inSidebar) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleToggleSpeech(audioId, item.term)}
                    className={cn(
                      'w-full text-left flex items-center justify-between gap-2 py-1 px-1.5 -mx-1.5 rounded-lg text-[13px] transition-colors',
                      isPlaying
                        ? 'bg-[#4F7FDF]/15 text-[#4F7FDF]'
                        : 'hover:bg-muted/60 text-zinc-800 dark:text-zinc-200'
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {item.icon && <span className="text-base shrink-0">{item.icon}</span>}
                      <span className="truncate">{renderFormattedInline(item.term)}</span>
                    </span>
                    <Volume2 className="w-3 h-3 shrink-0 opacity-50" />
                  </button>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    handleToggleSpeech(
                      audioId,
                      item.example ? `${item.term}. ${item.example}` : item.term
                    )
                  }
                  className={cn(
                    'min-h-[52px] text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-3',
                    isPlaying
                      ? 'border-[#4F7FDF] bg-[#4F7FDF]/10'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-slate-900/50 hover:border-[#4F7FDF]/50'
                  )}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-bold text-sm text-[#4F7FDF] flex items-center gap-1.5">
                      {item.icon && <span>{item.icon}</span>}
                      <span>{item.term}</span>
                    </div>
                    {item.translation && (
                      <div className="text-xs text-muted-foreground">{item.translation}</div>
                    )}
                    {item.example && (
                      <div className="text-xs italic text-foreground/80 pt-0.5">
                        “{item.example}”
                      </div>
                    )}
                  </div>
                  <Volume2
                    className={cn(
                      'w-4 h-4 shrink-0 mt-1',
                      isPlaying ? 'text-[#4F7FDF] animate-pulse' : 'text-muted-foreground'
                    )}
                  />
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    // EXERCISE BLOCK
    if (block.kind === 'exercise') {
      const ans = answersMap[block.id] || {};
      const check = checksMap[block.id];
      const hasAutoCheck =
        block.exerciseType === 'fill_blank' ||
        (block.exerciseType !== 'free_writing' &&
          block.items.some((it) => it.acceptedAnswers && it.acceptedAnswers.length > 0));

      // Split leading number e.g. "1. Fill in..." so the number renders in book blue
      const numMatch = block.prompt.match(/^(\d+\.)\s*(.*)$/);

      return (
        <div key={block.id} className="space-y-3.5 pt-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="text-[14px] sm:text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">
              {numMatch ? (
                <>
                  <span className="font-extrabold text-[#4F7FDF] mr-1.5">{numMatch[1]}</span>
                  <span>{numMatch[2]}</span>
                </>
              ) : (
                block.prompt
              )}
            </h3>
            {!hasAutoCheck && (
              <Badge variant="secondary" className="text-[10px] shrink-0">
                Teacher review
              </Badge>
            )}
          </div>

          {/* PICK ONE */}
          {block.exerciseType === 'pick_one' && (
            <div className="space-y-3 pl-1">
              {block.items.map((item) => {
                const selected = ans.values?.[item.id] || '';
                const isChecked = check?.checked;
                const isCorrect = check?.itemResults?.[item.id];

                return (
                  <div key={item.id} className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-[14px] sm:text-[15px] text-zinc-800 dark:text-zinc-200">
                      <span>{item.question}</span>
                      <div className="inline-flex flex-wrap gap-1.5">
                        {item.options.map((opt) => {
                          const isSelected = selected === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                updateAnswer(block.id, (prev) => ({
                                  ...prev,
                                  values: { ...(prev.values || {}), [item.id]: opt },
                                }))
                              }
                              className={cn(
                                'min-h-[36px] sm:min-h-[34px] px-3 rounded-lg text-xs sm:text-sm font-semibold border transition-all',
                                isSelected && isChecked && isCorrect
                                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                                  : isSelected && isChecked && isCorrect === false
                                  ? 'bg-red-500/15 border-red-500 text-red-700 dark:text-red-300'
                                  : isSelected
                                  ? 'bg-[#4F7FDF] border-[#4F7FDF] text-white'
                                  : 'bg-zinc-50 dark:bg-slate-900 border-zinc-300 dark:border-zinc-700 hover:border-[#4F7FDF] text-foreground'
                              )}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {isChecked && isCorrect === false && item.hint && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                        <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                        Hint: {item.hint}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* FILL IN THE BLANK */}
          {block.exerciseType === 'fill_blank' && (
            <div className="space-y-2.5 pl-1">
              {block.items.map((item) => {
                const parts = item.template.split('{{blank}}');
                const studentBlanks = ans.blanks?.[item.id] || [];
                const blankResults = check?.blankResults?.[item.id];
                const anyWrong = blankResults?.some((r) => !r);
                const firstWrongHint = blankResults
                  ? item.blanks.find((_, bIdx) => !blankResults[bIdx])?.hint
                  : undefined;

                return (
                  <div key={item.id} className="space-y-1">
                    <div className="text-[14px] sm:text-[15px] leading-relaxed flex flex-wrap items-center gap-1.5 text-zinc-800 dark:text-zinc-200">
                      {parts.map((part, pIdx) => (
                        <React.Fragment key={pIdx}>
                          {part && <span>{part}</span>}
                          {pIdx < parts.length - 1 && (
                            <Input
                              value={studentBlanks[pIdx] || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateAnswer(block.id, (prev) => {
                                  const curr = [...(prev.blanks?.[item.id] || [])];
                                  curr[pIdx] = val;
                                  return {
                                    ...prev,
                                    blanks: { ...(prev.blanks || {}), [item.id]: curr },
                                  };
                                });
                              }}
                              placeholder="____"
                              className={cn(
                                'inline-flex w-24 sm:w-28 h-9 text-sm font-semibold text-center rounded-none border-0 border-b-2 border-zinc-400 dark:border-zinc-600 bg-transparent focus-visible:ring-0 focus-visible:border-[#4F7FDF] px-1',
                                blankResults?.[pIdx] === true &&
                                  'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 rounded-md',
                                blankResults?.[pIdx] === false &&
                                  'border-red-500 bg-red-500/10 text-red-700 dark:text-red-300 rounded-md'
                              )}
                            />
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                    {check?.checked && anyWrong && firstWrongHint && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5 pl-4">
                        <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                        Hint: {firstWrongHint}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* SHORT ANSWER & REWRITE */}
          {(block.exerciseType === 'short_answer' ||
            block.exerciseType === 'rewrite') && (
            <div className="space-y-3 pl-1">
              {block.items.map((item) => {
                const val = ans.values?.[item.id] || '';
                const isChecked = check?.checked;
                const isCorrect = check?.itemResults?.[item.id];
                const isAuto = item.acceptedAnswers && item.acceptedAnswers.length > 0;

                return (
                  <div key={item.id} className="space-y-1">
                    <div
                      className={cn(
                        'flex flex-col gap-1.5',
                        item.question.length <= 35 && 'sm:flex-row sm:items-center sm:gap-2'
                      )}
                    >
                      <span className="text-[14px] sm:text-[15px] text-zinc-800 dark:text-zinc-200">
                        {renderFormattedInline(item.question)}
                      </span>
                      <div className="relative flex-1 min-w-[200px]">
                        <Input
                          value={val}
                          onChange={(e) =>
                            updateAnswer(block.id, (prev) => ({
                              ...prev,
                              values: { ...(prev.values || {}), [item.id]: e.target.value },
                            }))
                          }
                          placeholder="Write your answer..."
                          className={cn(
                            'h-9 rounded-none border-0 border-b-2 border-zinc-400/80 dark:border-zinc-600 bg-transparent focus-visible:ring-0 focus-visible:border-[#4F7FDF] text-sm pr-8 px-1',
                            isAuto &&
                              isChecked &&
                              isCorrect === true &&
                              'border-emerald-500 bg-emerald-500/10 rounded-md px-2',
                            isAuto &&
                              isChecked &&
                              isCorrect === false &&
                              'border-red-500 bg-red-500/10 rounded-md px-2'
                          )}
                        />
                        {isAuto && isChecked && isCorrect === true && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 absolute right-2 top-1/2 -translate-y-1/2" />
                        )}
                        {isAuto && isChecked && isCorrect === false && (
                          <XCircle className="w-4 h-4 text-red-600 absolute right-2 top-1/2 -translate-y-1/2" />
                        )}
                      </div>
                    </div>
                    {isAuto && isChecked && isCorrect === false && item.hint && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                        <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                        Hint: {item.hint}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* FREE WRITING */}
          {block.exerciseType === 'free_writing' && (
            <Textarea
              value={ans.text || ''}
              onChange={(e) =>
                updateAnswer(block.id, () => ({ text: e.target.value }))
              }
              placeholder={block.placeholder || 'Write your answer here...'}
              rows={5}
              className="book-lined-textarea rounded-none border-0 border-t border-zinc-300 dark:border-zinc-700 bg-transparent focus-visible:ring-0 text-sm sm:text-[15px] resize-y"
            />
          )}

          {/* Check My Answers / Retry Controls */}
          {hasAutoCheck && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handleCheckExercise(block)}
                  className="min-h-[40px] rounded-xl bg-[#4F7FDF] hover:bg-[#3e6bc7] text-white font-semibold gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Check my answers
                </Button>
                {check?.checked && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleResetExercise(block.id)}
                    className="min-h-[40px] rounded-xl text-xs gap-1.5 text-muted-foreground"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Try again
                  </Button>
                )}
              </div>
              <span className="text-[11px] text-muted-foreground">
                Practice • Unlimited retries
              </span>
            </div>
          )}
        </div>
      );
    }

    return null;
  };

  return (
    <div className="min-h-screen pb-24 sm:pb-12 space-y-6 animate-fade-in">
      {/* STICKY READER HEADER */}
      <div className="sticky top-0 z-30 -mx-2 px-3 py-3 rounded-2xl border border-border/60 bg-background/85 backdrop-blur-xl shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              variant="ghost"
              size="sm"
              onClick={onBack}
              className="min-h-[44px] px-3 rounded-xl gap-1.5 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Library</span>
            </Button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-widest text-[#4F7FDF]">
                  <MapleLeafIcon className="w-3.5 h-3.5" />
                  {book.level_label} • Ch. {chapter.chapter_number}
                </span>
                {saveState === 'saving' && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Saving...
                  </span>
                )}
                {saveState === 'saved' && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    <Check className="w-3 h-3" />
                    Saved just now
                  </span>
                )}
              </div>
              <h1 className="text-base sm:text-lg font-bold book-reader-heading truncate">
                {chapter.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex flex-col items-end min-w-[140px]">
              <span className="text-[11px] font-semibold text-muted-foreground">
                {answeredCount} / {totalExercises} answered
              </span>
              <Progress value={progressPct} className="h-1.5 w-36 mt-1 [&>div]:bg-[#4F7FDF]" />
            </div>

            {pdfUrl && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="min-h-[44px] rounded-xl gap-1.5 text-xs"
              >
                <a href={pdfUrl} target="_blank" rel="noreferrer">
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Download PDF</span>
                  <span className="sm:hidden">PDF</span>
                </a>
              </Button>
            )}
          </div>
        </div>

        {/* Mobile progress bar */}
        <div className="sm:hidden space-y-1">
          <div className="flex justify-between text-[11px] text-muted-foreground font-medium">
            <span>{answeredCount} / {totalExercises} answered</span>
            <span>{progressPct}%</span>
          </div>
          <Progress value={progressPct} className="h-1.5 [&>div]:bg-[#4F7FDF]" />
        </div>

        {/* Section Jump Tabs (horizontally scrollable on phone) */}
        <div className="flex gap-2 overflow-x-auto pb-0.5 no-scrollbar">
          {(chapter.sections || []).map((sec) => {
            const isActive = activeSectionId === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                className={cn(
                  'min-h-[44px] px-4 rounded-xl text-xs font-semibold uppercase tracking-wider shrink-0 transition-all border',
                  isActive
                    ? 'bg-[#4F7FDF] text-white border-[#4F7FDF] shadow-xs'
                    : 'bg-muted/50 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted'
                )}
              >
                {sec.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* BOOK CONTENT */}
      {loadingAnswers ? (
        <div className="p-12 text-center text-muted-foreground flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#4F7FDF]" />
          Loading your chapter...
        </div>
      ) : (
        <div className="max-w-4xl mx-auto space-y-10 book-reader-body">
          {(chapter.sections || []).map((section, secIdx) => {
            const pageNum =
              section.pageNumber || String(secIdx + 1).padStart(2, "0");
            const hasSidebar =
              section.sidebarBlocks && section.sidebarBlocks.length > 0;

            return (
              <section
                key={section.id}
                ref={(el) => {
                  sectionRefs.current[section.id] = el;
                }}
                className="scroll-mt-40 relative rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-slate-950/90 shadow-lg overflow-hidden"
              >
                {/* Left black book spine bar */}
                <div className="absolute inset-y-0 left-0 w-2.5 sm:w-3.5 bg-zinc-900 dark:bg-zinc-800" />

                <div className="pl-7 pr-5 sm:pl-12 sm:pr-10 pt-7 sm:pt-10 pb-14 space-y-6">
                  {/* Thin all-caps section header with maple leaf + underline */}
                  <div className="border-b-2 border-zinc-900 dark:border-zinc-200 pb-2.5 flex items-center gap-3">
                    <h2 className="book-reader-heading text-3xl sm:text-[42px] leading-none font-light uppercase tracking-[0.06em] text-zinc-950 dark:text-white">
                      {section.title}
                    </h2>
                    <MapleLeafIcon className="w-7 h-7 sm:w-9 sm:h-9 text-[#4F7FDF] shrink-0" />
                  </div>

                  {/* Optional two-tone book heading (e.g. WELCOME & NATIONALITIES / VERB TO BE) */}
                  {(section.headingBlue || section.headingDark) && (
                    <h3 className="book-reader-heading text-xl sm:text-2xl font-extrabold uppercase tracking-tight">
                      {section.headingBlueFirst !== false ? (
                        <>
                          {section.headingBlue && (
                            <span className="text-[#4F7FDF] mr-1.5">
                              {section.headingBlue}
                            </span>
                          )}
                          {section.headingDark && (
                            <span className="text-zinc-950 dark:text-white">
                              {section.headingDark}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          {section.headingDark && (
                            <span className="text-zinc-950 dark:text-white mr-1.5">
                              {section.headingDark}
                            </span>
                          )}
                          {section.headingBlue && (
                            <span className="text-[#4F7FDF]">
                              {section.headingBlue}
                            </span>
                          )}
                        </>
                      )}
                    </h3>
                  )}

                  {/* Main body (+ optional right dotted-divider sidebar) */}
                  {hasSidebar ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
                      <div className="lg:col-span-7 space-y-6">
                        {(section.blocks || []).map((block) =>
                          renderBlock(block, false)
                        )}
                      </div>
                      <aside className="lg:col-span-5 lg:border-l-2 lg:border-dotted lg:border-zinc-400/80 dark:lg:border-zinc-600 lg:pl-6 space-y-5">
                        {section.sidebarBlocks!.map((block) =>
                          renderBlock(block, true)
                        )}
                      </aside>
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {(section.blocks || []).map((block) =>
                        renderBlock(block, false)
                      )}
                    </div>
                  )}
                </div>

                {/* Bottom center book page number badge */}
                <div className="absolute bottom-0 left-1/2 -translate-x-1/2 px-5 py-1 rounded-t-full bg-zinc-900 dark:bg-zinc-800 text-white text-xs font-extrabold tracking-widest">
                  {pageNum}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {/* MOBILE PINNED BOTTOM CHECK BAR */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 p-3 bg-background/90 backdrop-blur-xl border-t border-border/60">
        <Button
          type="button"
          onClick={handleCheckAllAutoExercises}
          className="w-full min-h-[44px] rounded-xl bg-[#4F7FDF] hover:bg-[#3e6bc7] text-white font-bold gap-2 shadow-md"
        >
          <CheckCircle2 className="w-4 h-4" />
          Check my answers
        </Button>
      </div>
    </div>
  );
};
