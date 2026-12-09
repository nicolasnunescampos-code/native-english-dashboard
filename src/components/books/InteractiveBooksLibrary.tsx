import React, { useMemo } from 'react';
import {
  InteractiveBook,
  InteractiveChapter,
  StudentBookProgress,
  canStudentAccessChapter,
  countChapterExercises,
  getBookLevelRank,
  getLevelRankFromStudentLevel,
} from '@/lib/interactiveBooks';
import { NextChapterInfo } from '@/lib/courseUtils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Lock,
  Play,
  Sparkles,
  FileText,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export interface FallbackMaterialInfo {
  title: string;
  url: string;
  thumbnailUrl: string;
}

interface InteractiveBooksLibraryProps {
  books: InteractiveBook[];
  chapters: InteractiveChapter[];
  progressList: StudentBookProgress[];
  grammarInfo: NextChapterInfo | null;
  fallbackPdfByLevel: Record<string, string>;
  fallbackMaterialByLevel?: Record<string, FallbackMaterialInfo>;
  onOpenChapter: (book: InteractiveBook, chapter: InteractiveChapter) => void;
  loading?: boolean;
  unlockAll?: boolean;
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

export const InteractiveBooksLibrary: React.FC<InteractiveBooksLibraryProps> = ({
  books,
  chapters,
  progressList,
  grammarInfo,
  fallbackPdfByLevel,
  fallbackMaterialByLevel = {},
  onOpenChapter,
  loading = false,
  unlockAll = false,
}) => {
  const progressByChapterId = useMemo(() => {
    const map: Record<string, StudentBookProgress> = {};
    progressList.forEach((p) => {
      map[p.chapter_id] = p;
    });
    return map;
  }, [progressList]);

  const sortedBooks = useMemo(
    () => [...books].sort((a, b) => a.sort_order - b.sort_order),
    [books]
  );

  // Determine which chapter is currently "In class" based on student's Grammar progression
  const inClassChapterId = useMemo(() => {
    if (!grammarInfo) return null;
    const studentRank = getLevelRankFromStudentLevel(grammarInfo.level);
    const matchingBook = sortedBooks.find(
      (b) => getBookLevelRank(b.level_key) === studentRank
    );
    if (!matchingBook) return null;
    const matchingChapter = chapters.find(
      (c) =>
        c.book_id === matchingBook.id &&
        c.chapter_number === grammarInfo.chapter
    );
    return matchingChapter?.id || null;
  }, [grammarInfo, sortedBooks, chapters]);

  // Determine the "Continue reading" hero chapter:
  // 1) Most recently opened accessible chapter, or 2) "In class" chapter, or 3) first accessible chapter
  const heroTarget = useMemo(() => {
    const accessibleChapters = chapters.filter((ch) => {
      const book = sortedBooks.find((b) => b.id === ch.book_id);
      if (!book) return false;
      const prog = progressByChapterId[ch.id];
      return canStudentAccessChapter(
        book.level_key,
        ch.chapter_number,
        grammarInfo,
        prog?.status === 'done'
      );
    });

    if (accessibleChapters.length === 0) return null;

    // 1. Most recently opened
    const sortedByRecent = [...progressList]
      .sort((a, b) => (b.last_opened_at || '').localeCompare(a.last_opened_at || ''));
    for (const p of sortedByRecent) {
      const ch = accessibleChapters.find((c) => c.id === p.chapter_id);
      if (ch) {
        const book = sortedBooks.find((b) => b.id === ch.book_id)!;
        return { book, chapter: ch, progress: p };
      }
    }

    // 2. In class chapter
    if (inClassChapterId) {
      const ch = accessibleChapters.find((c) => c.id === inClassChapterId);
      if (ch) {
        const book = sortedBooks.find((b) => b.id === ch.book_id)!;
        return { book, chapter: ch, progress: progressByChapterId[ch.id] };
      }
    }

    // 3. First accessible
    const firstCh = accessibleChapters[0];
    const firstBook = sortedBooks.find((b) => b.id === firstCh.book_id)!;
    return { book: firstBook, chapter: firstCh, progress: progressByChapterId[firstCh.id] };
  }, [chapters, sortedBooks, progressList, progressByChapterId, grammarInfo, inClassChapterId]);

  const resolvePdfUrl = (book: InteractiveBook, chapter?: InteractiveChapter) => {
    if (chapter?.pdf_url) return chapter.pdf_url;
    if (book.pdf_url) return book.pdf_url;
    return fallbackPdfByLevel[book.level_key] || '';
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-44 rounded-3xl bg-muted/60" />
        <div className="h-56 rounded-2xl bg-muted/50" />
      </div>
    );
  }

  if (sortedBooks.length === 0) {
    return (
      <div className="rounded-3xl border border-border/60 bg-card/70 backdrop-blur-xl p-8 text-center space-y-3">
        <BookOpen className="w-10 h-10 mx-auto text-[#4F7FDF]" />
        <h3 className="text-lg font-bold book-reader-heading">
          Interactive Grammar Books Coming Soon
        </h3>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          No interactive books have been published yet. You can still access your Grammar PDFs below if available.
        </p>
        {Object.entries(fallbackPdfByLevel).length > 0 && (
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            {Object.entries(fallbackPdfByLevel).map(([lvl, url]) => (
              <Button key={lvl} asChild variant="outline" size="sm" className="gap-1.5">
                <a href={url} target="_blank" rel="noreferrer">
                  <FileText className="w-4 h-4" />
                  Open {lvl} PDF
                </a>
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in">
      {/* CONTINUE READING BANNER */}
      {heroTarget && (
        <div
          className="relative overflow-hidden rounded-3xl border border-white/40 dark:border-white/10 shadow-xl"
          style={{
            background: `linear-gradient(135deg, ${heroTarget.book.cover_color || '#4F7FDF'} 0%, #24489B 100%)`,
          }}
        >
          <div className="absolute -right-8 -top-8 opacity-10 pointer-events-none">
            <MapleLeafIcon className="w-56 h-56 text-white" />
          </div>

          <div className="relative z-10 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 text-white">
            <div className="space-y-2.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-white/20 hover:bg-white/25 text-white border-0 backdrop-blur-sm text-xs font-semibold">
                  <Sparkles className="w-3 h-3 mr-1" />
                  Continue reading
                </Badge>
                <Badge variant="outline" className="border-white/40 text-white text-xs">
                  {heroTarget.book.level_label}
                </Badge>
                {heroTarget.chapter.id === inClassChapterId && (
                  <Badge className="bg-emerald-400/25 text-emerald-100 border border-emerald-300/40 text-xs">
                    In class
                  </Badge>
                )}
              </div>

              <h2 className="text-2xl sm:text-3xl font-bold book-reader-heading tracking-tight">
                Chapter {heroTarget.chapter.chapter_number}: {heroTarget.chapter.title}
              </h2>

              {heroTarget.chapter.subtitle && (
                <p className="text-sm sm:text-base text-blue-100/90 book-reader-body">
                  {heroTarget.chapter.subtitle}
                </p>
              )}

              {(() => {
                const total =
                  heroTarget.progress?.total_exercises ||
                  countChapterExercises(heroTarget.chapter.sections);
                const answered = heroTarget.progress?.answered_count || 0;
                const pct = total > 0 ? Math.round((answered / total) * 100) : 0;
                return (
                  <div className="pt-1 max-w-sm space-y-1.5">
                    <div className="flex justify-between text-xs text-blue-100 font-medium">
                      <span>
                        {answered} / {total} exercises answered
                      </span>
                      <span>{pct}%</span>
                    </div>
                    <Progress
                      value={pct}
                      className="h-2 bg-white/20 [&>div]:bg-white"
                    />
                  </div>
                );
              })()}
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Button
                size="lg"
                onClick={() => onOpenChapter(heroTarget.book, heroTarget.chapter)}
                className="min-h-[44px] bg-white text-[#24489B] hover:bg-blue-50 font-bold shadow-md gap-2 rounded-xl"
              >
                <Play className="w-4 h-4 fill-current" />
                Continue reading
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* NETFLIX-STYLE HORIZONTAL ROWS PER LEVEL */}
      <div className="space-y-8">
        {sortedBooks.map((book) => {
          const bookChapters = chapters
            .filter((c) => c.book_id === book.id && c.is_published)
            .sort((a, b) => a.chapter_number - a.chapter_number);
          const bookPdfUrl = resolvePdfUrl(book);
          const fallbackMat = fallbackMaterialByLevel[book.level_key];
          const pdfCoverSrc = fallbackMat?.thumbnailUrl;
          const pdfTitle = fallbackMat?.title || `${book.title} (PDF)`;

          const renderPdfCoverCard = () => {
            if (!bookPdfUrl) return null;
            return (
              <div className="snap-start shrink-0 w-[180px] sm:w-[195px] rounded-2xl border border-border/60 bg-card/85 backdrop-blur-md overflow-hidden flex flex-col justify-between shadow-xs hover:shadow-md transition-all">
                <div className="w-full h-36 bg-muted/40 flex items-center justify-center p-2.5 overflow-hidden">
                  {pdfCoverSrc ? (
                    <img
                      src={pdfCoverSrc}
                      alt={pdfTitle}
                      className="h-full w-auto object-contain rounded-sm shadow-sm"
                    />
                  ) : (
                    <BookOpen className="w-10 h-10 text-[#4F7FDF]" />
                  )}
                </div>
                <div className="p-3 pt-2 flex flex-col gap-2.5 flex-1 justify-between">
                  <p className="font-bold text-xs sm:text-[13px] leading-snug line-clamp-2 text-foreground">
                    {pdfTitle}
                  </p>
                  <Button
                    asChild
                    size="sm"
                    className="w-full min-h-[40px] rounded-full bg-[#38BDF8] hover:bg-[#0EA5E9] text-white font-semibold gap-1.5 shadow-xs"
                  >
                    <a href={bookPdfUrl} target="_blank" rel="noreferrer">
                      <span>Open Material</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </Button>
                </div>
              </div>
            );
          };

          return (
            <section key={book.id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-3 h-7 rounded-full"
                    style={{ backgroundColor: book.cover_color || '#4F7FDF' }}
                  />
                  <div>
                    <h3 className="text-lg sm:text-xl font-bold book-reader-heading text-foreground">
                      {book.level_label}
                    </h3>
                    {book.subtitle && (
                      <p className="text-xs text-muted-foreground">
                        {book.subtitle}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {bookChapters.length === 0 ? (
                <div className="flex flex-wrap items-stretch gap-4">
                  {renderPdfCoverCard()}
                  <div className="flex-1 min-w-[220px] rounded-2xl border border-dashed border-border/70 bg-muted/20 p-6 flex items-center text-sm text-muted-foreground">
                    Interactive chapters for {book.level_label} will be published soon.
                  </div>
                </div>
              ) : (
                <div className="flex gap-4 overflow-x-auto pb-3 snap-x snap-mandatory scrollbar-thin">
                  {renderPdfCoverCard()}
                  {bookChapters.map((chapter, idx) => {
                    const prog = progressByChapterId[chapter.id];
                    const isDone = prog?.status === 'done';
                    const isInClass = chapter.id === inClassChapterId;
                    const accessible =
                      unlockAll ||
                      canStudentAccessChapter(
                        book.level_key,
                        chapter.chapter_number,
                        grammarInfo,
                        isDone
                      );
                    const prevChapter = idx > 0 ? bookChapters[idx - 1] : null;
                    const prevDone = prevChapter
                      ? progressByChapterId[prevChapter.id]?.status === 'done'
                      : false;
                    const isUpNext =
                      !isDone && !isInClass && accessible && (prevDone || idx === 0);

                    const totalEx =
                      prog?.total_exercises ||
                      countChapterExercises(chapter.sections);
                    const answeredEx = prog?.answered_count || 0;
                    const pct =
                      isDone
                        ? 100
                        : totalEx > 0
                        ? Math.round((answeredEx / totalEx) * 100)
                        : 0;

                    return (
                      <div
                        key={chapter.id}
                        className={cn(
                          'snap-start shrink-0 w-[230px] sm:w-[250px] rounded-2xl border transition-all flex flex-col overflow-hidden bg-card/80 backdrop-blur-md shadow-sm',
                          accessible
                            ? 'hover:shadow-lg hover:-translate-y-0.5 border-border/70 cursor-pointer'
                            : 'opacity-70 border-border/40 cursor-not-allowed'
                        )}
                        onClick={() => {
                          if (accessible) onOpenChapter(book, chapter);
                        }}
                      >
                        {/* Chapter Cover */}
                        <div
                          className="relative h-32 p-4 flex flex-col justify-between text-white"
                          style={{
                            background: accessible
                              ? `linear-gradient(145deg, ${book.cover_color || '#4F7FDF'} 0%, #24489B 100%)`
                              : 'linear-gradient(145deg, #64748b 0%, #334155 100%)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-widest text-white/90">
                              <MapleLeafIcon className="w-3.5 h-3.5" />
                              Ch. {chapter.chapter_number}
                            </span>

                            {isDone ? (
                              <Badge className="bg-emerald-500/90 hover:bg-emerald-500 text-white border-0 text-[10px] px-2 py-0.5 gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                Done
                              </Badge>
                            ) : isInClass ? (
                              <Badge className="bg-amber-400 text-slate-950 hover:bg-amber-400 border-0 text-[10px] px-2 py-0.5 font-bold">
                                In class
                              </Badge>
                            ) : isUpNext ? (
                              <Badge className="bg-white/25 text-white hover:bg-white/30 border-0 text-[10px] px-2 py-0.5">
                                Up next
                              </Badge>
                            ) : !accessible ? (
                              <Badge className="bg-black/35 text-white/90 border-0 text-[10px] px-2 py-0.5 gap-1">
                                <Lock className="w-3 h-3" />
                                Locked
                              </Badge>
                            ) : null}
                          </div>

                          <h4 className="font-bold text-base leading-snug line-clamp-2 book-reader-heading">
                            {chapter.title}
                          </h4>
                        </div>

                        {/* Card Footer */}
                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                          <p className="text-xs text-muted-foreground line-clamp-2 book-reader-body">
                            {chapter.subtitle || `${book.title} • Chapter ${chapter.chapter_number}`}
                          </p>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-muted-foreground font-medium">
                              <span>
                                {totalEx > 0
                                  ? `${answeredEx} / ${totalEx} answered`
                                  : 'Reading & Notes'}
                              </span>
                              <span>{pct}%</span>
                            </div>
                            <Progress value={pct} className="h-1.5" />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
