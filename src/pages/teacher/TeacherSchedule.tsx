import { useEffect, useMemo, useState } from "react"
import { supabase } from "@/lib/supabase"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Link } from "react-router-dom"
import { useAuth } from "@/contexts/AuthContext"
import { toLocalDate, getTimeZoneLabel } from "@/lib/dateUtils"
import { fetchUpcomingClassInfo, ClassType, UpcomingExamInfo, getNextLevel, cleanStudentName } from "@/lib/courseUtils"
import { stripWhiteboardTag } from "@/lib/whiteboardUtils"
import { UnlockExamDialog } from "@/components/UnlockExamDialog"
import { ReadOnlyCalendar } from "@/components/calendar/ReadOnlyCalendar"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

/* ---------------------------------------------
   Types
--------------------------------------------- */

import { format } from "date-fns"

type ClassRow = {
  id: number
  student_name: string
  title: string
  date: string
  time: string
  classroom_link?: string | null
  class_grade?: number | null
  is_absent?: boolean | null
  timezone?: string | null
}

type HistoryRow = {
  student_name: string
  class_type: ClassType | null
  class_chapter: string | null
  class_level: string | null
  date: string
  time: string
}

type NextChapterInfo = {
  chapter: number
  level: string
}

type LastFeedbackInfo = {
  notes: string
  teacherName?: string
  date?: string
  classType?: string | null
  classGrade?: number | null
  speakingGrade?: number | null
  listeningGrade?: number | null
  grammarGrade?: number | null
  readingGrade?: number | null
}

type EnrichedClass = ClassRow & {
  studentChapters: Record<string, Partial<Record<ClassType, NextChapterInfo>>>
  upcomingClassTypes: Record<string, ClassType | undefined>
  upcomingExamInfos: Record<string, UpcomingExamInfo | undefined>
  _localDate: Date
  student_names: string[]
  group_classes: ClassRow[]
  studentNotes: Record<string, LastFeedbackInfo>
}

/* ---------------------------------------------
   Constants
--------------------------------------------- */

const MAX_CHAPTERS: Record<ClassType, number> = {
  Grammar: 10,
  "Reading": 20,
  "Listening": 20,
  Club: 20,
  "Conversation Only": 99,
  Exam: 99,
}

/* ---------------------------------------------
   Component
--------------------------------------------- */

export default function TeacherSchedule() {
  const { teacherName, loading: authLoading } = useAuth()

  const [classes, setClasses] = useState<EnrichedClass[]>([])
  const [loading, setLoading] = useState(true)

  /* ---------------------------------------------
     Load schedule when teacher is known
  --------------------------------------------- */

  useEffect(() => {
    if (!teacherName) return
    loadSchedule(teacherName)
  }, [teacherName])

  async function loadSchedule(teacherName: string) {
    setLoading(true)

    const today = new Date()
    const nextWeek = new Date(today);
    nextWeek.setDate(today.getDate() + 7);

    const todayStr = format(today, "yyyy-MM-dd");
    const nextWeekStr = format(nextWeek, "yyyy-MM-dd");

    // 0. Get Teacher ID from name
    const { data: teacherData } = await supabase
      .from('teachers')
      .select('id')
      .ilike('name', teacherName)
      .maybeSingle();

    const teacherId = teacherData?.id;

    /* 1️⃣ Upcoming classes for THIS teacher (Legacy + Relational) */

    // A. Legacy
    let legacy: any[] = []
    const { data, error } = await supabase
      .from("classes")
      .select("*")
      .gte("date", todayStr)
      .lte("date", nextWeekStr) // Limit to 7 days
      .or(`title.eq.${teacherName},title.ilike.%- ${teacherName}%`)
      .order("date", { ascending: true })
      .order("time", { ascending: true })

    if (error) console.error(error)
    legacy = data || []

    // B. New Relational (Skipped to prevent 400 errors since DB lacks teacher_id and class_assignments)
    let relational: any[] = [];

    // Helper: Parse to minutes for sorting/dedup
    const getMinutes = (cls: any) => {
      let tStr = cls.start_time || cls.time || "00:00";
      if (tStr.includes('T')) {
        // ISO Date: Extract time part
        // Assumption: We want strict HH:mm visual time regardless of TZ, or Local?
        // "12:00" legacy is usually local.
        // Let's try to extract HH:mm substring if it exists, or Date parse
        const d = new Date(tStr);
        return d.getHours() * 60 + d.getMinutes();
      }
      // "HH:mm" or "HH:mm:ss"
      const [h, m] = tStr.split(':').map(Number);
      return (h || 0) * 60 + (m || 0);
    };

    const formatTime = (minutes: number) => {
      const h = Math.floor(minutes / 60).toString().padStart(2, '0');
      const m = (minutes % 60).toString().padStart(2, '0');
      return `${h}:${m}`;
    };

    // 1. Normalize All
    const normalized = [
      ...(legacy || []),
      ...relational.map(cls => ({
        ...cls,
        student_name: cls.class_assignments?.map((a: any) => a.students?.student_name).filter(Boolean).join(', ') || 'Unknown Student',
        time: cls.start_time || cls.time
      }))
    ].map(cls => {
      const mins = getMinutes(cls);
      return {
        ...cls,
        _minutes: mins,
        _cleanTime: formatTime(mins),
        _cleanDate: cls.date // YYYY-MM-DD
      };
    });

    // 2. Group overlapping students into single class blocks
    // Key: Date + Time(HH:mm) + Title (fallback to student name if title empty)
    const uniqueMap = new Map();
    normalized.forEach(item => {
      const titleKey = item.title ? item.title.trim() : item.student_name.trim();
      const key = `${item._cleanDate}|${item._cleanTime}|${titleKey.toLowerCase()}`;

      if (uniqueMap.has(key)) {
        const existing = uniqueMap.get(key);
        // Add student entry logic gracefully
        if (item.student_name && !existing.student_names.includes(item.student_name)) {
          existing.student_names.push(item.student_name);
          existing.group_classes.push(item);
        }
      } else {
        uniqueMap.set(key, { ...item, student_names: item.student_name ? [item.student_name] : [], group_classes: [item] });
      }
    });

    // 3. Sort Combined (Date -> Time)
    const combined = Array.from(uniqueMap.values()).sort((a, b) => {
      if (a._cleanDate !== b._cleanDate) {
        return a._cleanDate.localeCompare(b._cleanDate);
      }
      return a._minutes - b._minutes;
    }).map(cls => ({
      ...cls,
      time: cls._cleanTime // Force display to match sort
    }));

    const studentNames = Array.from(
      new Set(combined.flatMap(c => c.student_names?.length > 0 ? c.student_names : [c.student_name]))
    )

    /* 2️⃣ Past graded history (Legacy logic) */
    // Note: Query variations of student names (cleaned, raw, and with 's class) to catch all records
    const allQueryNames = new Set<string>();
    studentNames.forEach(name => {
      if (name) {
        allQueryNames.add(name);
        const cleaned = cleanStudentName(name);
        if (cleaned) {
          allQueryNames.add(cleaned);
          allQueryNames.add(`${cleaned}'s class`);
        }
      }
    });

    const [{ data: history }, { data: teachersData }] = await Promise.all([
      supabase
        .from("classes")
        .select("student_name, title, teacher_id, class_type, class_chapter, class_level, date, time, notes, class_grade, speaking_grade, listening_grade, grammar_grade, reading_grade")
        .in("student_name", Array.from(allQueryNames))
        .not("class_grade", "is", null),
      supabase
        .from("teachers")
        .select("id, name"),
    ])

    const teacherNameById: Record<string, string> = {}
    teachersData?.forEach((t: any) => {
      if (t.id && t.name) teacherNameById[t.id] = t.name
    })

    /* 3️⃣ Enrich classes with next chapters */
    const enriched = combined.map(cls => {
      const actualStudents = cls.student_names?.length > 0 ? cls.student_names : [cls.student_name];
      const studentChapters: Record<string, Partial<Record<ClassType, NextChapterInfo>>> = {};

      for (const student of actualStudents) {
        const sClean = cleanStudentName(student).toLowerCase();
        const studentHistory = history?.filter(h => {
          const hClean = cleanStudentName(h.student_name).toLowerCase();
          if (hClean === sClean) return true;
          const groupNames = hClean.split(/,| and /).map(x => x.trim());
          return groupNames.includes(sClean);
        }) ?? [];
        const nextChapters: Partial<Record<ClassType, NextChapterInfo>> = {};

        for (const type of ["Grammar", "Reading", "Listening", "Club (Reading)", "Club (Listening)", "Club"] as ClassType[]) {
          const last = studentHistory
            .filter(
              h =>
                h.class_type === type &&
                h.class_chapter &&
                h.class_chapter !== "N/A"
            )
            .sort(
              (a, b) =>
                `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
            )[0];

          if (!last) continue;

          const lastChapter = Number(last.class_chapter);
          if (Number.isNaN(lastChapter)) continue;

          let nextChapter = lastChapter + 1;
          let nextLevel = last.class_level || "Beginner";

          if (nextChapter > MAX_CHAPTERS[type]) {
            nextChapter = 1;
            nextLevel = getNextLevel(nextLevel);
          }

          nextChapters[type] = {
            chapter: nextChapter,
            level: nextLevel,
          };
        }
        studentChapters[student] = nextChapters;
      }

      const studentNotes: Record<string, LastFeedbackInfo> = {}
      for (const student of actualStudents) {
        const sClean = cleanStudentName(student).toLowerCase();
        const studentHistoryWithNotes = history?.filter(h => {
          const hClean = cleanStudentName(h.student_name).toLowerCase();
          const matches = hClean === sClean || hClean.split(/,| and /).map(x => x.trim()).includes(sClean);
          return matches && h.notes;
        }) ?? []
        // Sort to get the most recent class with notes
        const lastClassWithNotes = studentHistoryWithNotes.sort(
            (a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)
        )[0]
        if (lastClassWithNotes && lastClassWithNotes.notes) {
            const cleaned = stripWhiteboardTag(lastClassWithNotes.notes)
            if (cleaned) {
              const titleParts = (lastClassWithNotes.title || '').split(' - ')
              const titleTeacher = titleParts.length > 1 ? titleParts[titleParts.length - 1].trim() : undefined
              const resolvedTeacher =
                (lastClassWithNotes.teacher_id && teacherNameById[lastClassWithNotes.teacher_id]) ||
                titleTeacher

              studentNotes[student] = {
                notes: cleaned,
                teacherName: resolvedTeacher,
                date: lastClassWithNotes.date,
                classType: lastClassWithNotes.class_type,
                classGrade: lastClassWithNotes.class_grade,
                speakingGrade: lastClassWithNotes.speaking_grade,
                listeningGrade: lastClassWithNotes.listening_grade,
                grammarGrade: lastClassWithNotes.grammar_grade,
                readingGrade: lastClassWithNotes.reading_grade,
              }
            }
        }
      }

      const _localDate = toLocalDate(cls.date, cls.time, cls.timezone)
      return { ...cls, studentChapters, _localDate, studentNotes }
    })

    // Fetch upcoming types and exam details for each unique student efficiently
    const upcomingTypes: Record<string, ClassType> = {}
    const upcomingExams: Record<string, UpcomingExamInfo | undefined> = {}
    await Promise.all(studentNames.map(async name => {
      if (name) {
        const info = await fetchUpcomingClassInfo(name)
        upcomingTypes[name] = info.type
        if (info.examInfo) {
          upcomingExams[name] = info.examInfo
        }
      }
    }))

    const finalEnriched: EnrichedClass[] = enriched.map(cls => {
      const actualStudents = cls.student_names?.length > 0 ? cls.student_names : [cls.student_name];
      const classUpcomingTypes: Record<string, ClassType | undefined> = {};
      const classUpcomingExamInfos: Record<string, UpcomingExamInfo | undefined> = {};
      
      for (const student of actualStudents) {
        classUpcomingTypes[student] = upcomingTypes[student];
        classUpcomingExamInfos[student] = upcomingExams[student];
      }

      return {
        ...cls,
        upcomingClassTypes: classUpcomingTypes,
        upcomingExamInfos: classUpcomingExamInfos
      };
    })

    setClasses(finalEnriched)
    setLoading(false)
  }

  /* ---------------------------------------------
     Group by weekday (Sorted)
  --------------------------------------------- */

  const grouped = useMemo(() => {
    const map: Record<string, EnrichedClass[]> = {}
    const dateMap: Record<string, string> = {} // DayName -> DateStr mapping for sorting

    for (const cls of classes) {
      // Group by LOCAL date
      const weekday = format(cls._localDate, "EEEE") // e.g. "Monday"

      if (!map[weekday]) {
        map[weekday] = []
        dateMap[weekday] = format(cls._localDate, "yyyy-MM-dd")
      }
      map[weekday].push(cls)
    }

    // Sort days by earliest date
    return Object.entries(map).sort((a, b) => {
      return dateMap[a[0]].localeCompare(dateMap[b[0]]);
    });
  }, [classes])


  /* ---------------------------------------------
     Render guards
  --------------------------------------------- */

  if (authLoading || loading) {
    return <p className="text-muted-foreground">Loading schedule…</p>
  }

  /* ---------------------------------------------
     Render
  --------------------------------------------- */

  return (
    <div className="space-y-8">
      
      <Card className="shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            📅 Calendar View
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border overflow-hidden">
            <ReadOnlyCalendar 
              role="teacher" 
              identifier={teacherName || ''} 
              onEventClick={(event: any) => {
                const ids = [event.resource.id, ...(event.resource.merged_ids || [])];
                for (const id of ids) {
                  if (!id) continue;
                  const el = document.getElementById(`class-block-${id}`);
                  if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    // Highlight effect
                    const originalBorder = el.style.borderColor;
                    const originalShadow = el.style.boxShadow;
                    el.style.transition = 'all 0.3s ease';
                    el.style.borderColor = 'hsl(var(--primary))';
                    el.style.boxShadow = '0 0 0 1px hsl(var(--primary))';
                    setTimeout(() => {
                      el.style.borderColor = originalBorder;
                      el.style.boxShadow = originalShadow;
                    }, 2000);
                    break;
                  }
                }
              }}
            />
          </div>
        </CardContent>
      </Card>

      <h2 className="text-xl font-semibold flex items-center gap-2 mt-8">
        📅 Upcoming Classes List
      </h2>

      {grouped.map(([day, dayClasses]) => (
        <div key={day}>
          <h2 className="text-lg font-semibold mb-4">{day}</h2>

          <div className="space-y-4">
            {dayClasses.map(cls => (
              <div
                key={cls.id || cls.student_name + cls.time}
                id={`class-block-${cls.id}`}
                className="rounded-xl border bg-card text-card-foreground p-5 shadow-sm flex justify-between"
              >
                <div>
                  <h3 className="font-semibold text-lg">
                    {cls.title && cls.title.includes(' - ') 
                      ? cls.title.split(' - ')[0] 
                      : `${cls.student_names?.length > 0 ? cls.student_names.map(cleanStudentName).join(', ') : cleanStudentName(cls.student_name)}'s class`}
                  </h3>
                  <p className="text-sm font-medium text-foreground/80 my-1">
                    Students: {cls.student_names?.length > 0 ? cls.student_names.map(cleanStudentName).join(', ') : cleanStudentName(cls.student_name)}
                  </p>
                  <p className="text-sm text-muted-foreground flex items-center gap-1">
                    class at {format(cls._localDate, "HH:mm")}
                    <span className="text-xs opacity-70">({getTimeZoneLabel()})</span>
                  </p>

                  <div className="mt-3 space-y-3">
                    {(cls.student_names?.length > 0 ? cls.student_names : [cls.student_name]).map((student) => {
                      const studentClean = cleanStudentName(student);
                      const upType = cls.upcomingClassTypes?.[student] || cls.upcomingClassTypes?.[studentClean];
                      const examInfo = cls.upcomingExamInfos?.[student] || cls.upcomingExamInfos?.[studentClean];
                      const sChaps = cls.studentChapters?.[student] || cls.studentChapters?.[studentClean] || {};
                      const isMulti = (cls.student_names?.length || 0) > 1;
                      
                      return (
                        <div key={student} className="flex flex-col gap-1.5">
                           {isMulti && <span className="text-xs font-semibold text-muted-foreground uppercase">{studentClean.split(' ')[0]}</span>}
                           <div className="flex flex-wrap gap-2">
                             {upType && (
                               <Badge variant={upType === 'Grammar' ? 'default' : (upType === 'Exam' ? 'destructive' : 'secondary')} className="uppercase">
                                 {upType}
                               </Badge>
                             )}
                             {upType === 'Exam' && examInfo && (
                               <Badge variant="outline" className="border-destructive/40 text-destructive bg-destructive/5 font-semibold">
                                 {examInfo.level} • Chapters {examInfo.chapters}
                               </Badge>
                             )}
                             {upType !== 'Exam' && Object.entries(sChaps).map(
                               ([type, info]) =>
                                 info && (
                                   <Badge key={type} variant="secondary">
                                     {type}: Chapter {info.chapter} ({info.level})
                                   </Badge>
                                 )
                             )}
                           </div>
                        </div>
                      );
                    })}
                  </div>

                  {Object.keys(cls.studentNotes || {}).length > 0 && (
                    <div className="mt-4 space-y-2 border-t pt-3 border-border/50">
                      {Object.entries(cls.studentNotes).map(([student, info]) => {
                        const gradeItems = [
                          { label: 'Overall', value: info.classGrade },
                          { label: 'Speaking', value: info.speakingGrade },
                          { label: 'Listening', value: info.listeningGrade },
                          { label: 'Grammar', value: info.grammarGrade },
                          { label: 'Reading', value: info.readingGrade },
                        ].filter((g) => g.value !== null && g.value !== undefined)

                        return (
                          <div key={student} className="text-sm bg-muted/50 p-3 rounded-md space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-primary">
                                {cleanStudentName(student).split(' ')[0]}'s last feedback:
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                {info.teacherName && (
                                  <Badge variant="outline" className="text-[11px] font-medium">
                                    Teacher: {info.teacherName}
                                  </Badge>
                                )}
                                {info.classType && (
                                  <Badge variant="secondary" className="text-[11px]">
                                    {info.classType}
                                  </Badge>
                                )}
                                {info.date && (
                                  <span>{info.date}</span>
                                )}
                              </div>
                            </div>

                            <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">{info.notes}</p>

                            {gradeItems.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {gradeItems.map((g) => (
                                  <Badge
                                    key={g.label}
                                    variant="outline"
                                    className="text-[11px] bg-background/70 font-medium"
                                  >
                                    {g.label}: <span className="font-bold ml-1 text-foreground">{g.value}</span>
                                  </Badge>
                                ))}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2 min-w-[140px] items-end justify-center">
                  {(cls.group_classes || []).map((studentCls: any) => {
                    const studentClean = cleanStudentName(studentCls.student_name);
                    const studentFirst = studentClean.split(' ')[0] || studentClean;
                    return (
                    <div key={studentCls.id} className="flex flex-col gap-2 w-full">
                      {studentCls.class_grade !== null || studentCls.is_absent ? (
                        <Link to={`/teacher/grade?class=${studentCls.id}`}>
                          <Button
                            variant="outline"
                            size="sm"
                            className={
                              studentCls.is_absent 
                                ? "w-full border-red-600 text-red-700 hover:bg-red-50 dark:border-red-500 dark:text-red-400 dark:hover:bg-red-950/30"
                                : "w-full border-green-600 text-green-700 hover:bg-green-50 dark:border-green-500 dark:text-green-400 dark:hover:bg-green-950/30"
                            }
                          >
                            ✓ {studentFirst}
                          </Button>
                        </Link>
                      ) : (
                        <Link to={`/teacher/grade?class=${studentCls.id}`}>
                          <Button size="sm" className="w-full">
                            Grade {studentFirst}
                          </Button>
                        </Link>
                      )}

                      {/* EXAM UNLOCK BUTTON */}
                      {(cls.upcomingClassTypes?.[studentCls.student_name] === 'Exam' || 
                        cls.upcomingClassTypes?.[studentClean] === 'Exam') && (
                        <UnlockExamDialog 
                          studentName={studentCls.student_name} 
                          variant="destructive"
                          size="sm"
                          className="w-full"
                        />
                      )}
                    </div>
                  );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
