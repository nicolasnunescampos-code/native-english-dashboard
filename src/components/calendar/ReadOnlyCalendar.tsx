import React, { useEffect, useState, useCallback } from 'react';
import { Calendar, dateFnsLocalizer, Event as CalendarEvent, View, EventProps } from 'react-big-calendar';
import { format, parse, startOfWeek, endOfWeek, getDay } from 'date-fns';
import { enUS } from 'date-fns/locale';
import { fromZonedTime } from 'date-fns-tz';
import { supabase, Class, Teacher } from '@/lib/supabase';
import { useToast } from '@/hooks/use-toast';
import { Card } from '@/components/ui/card';
import { getCalendarEventAppearance } from '@/lib/utils';
import 'react-big-calendar/lib/css/react-big-calendar.css';

const locales = {
    'en-US': enUS,
};

const localizer = dateFnsLocalizer({
    format,
    parse,
    startOfWeek,
    getDay,
    locales,
});

// Custom Event Interface mapping to our data
interface CalendarClassEvent extends CalendarEvent {
    resource: Class & { color?: string }; 
}

const CustomEvent = ({ event }: EventProps<CalendarClassEvent>) => {
    const cls = event.resource;
    const { status, textColor, isDarkText } = getCalendarEventAppearance(cls?.color, cls?.is_absent, cls?.class_grade);

    const titleClass =
        status === 'absent'
            ? 'text-red-700 dark:text-red-300'
            : status === 'graded'
            ? 'text-foreground'
            : isDarkText
            ? 'text-slate-950 font-black drop-shadow-xs'
            : 'text-white';

    const subClass =
        status === 'absent'
            ? 'text-red-600/90 dark:text-red-300/90'
            : status === 'graded'
            ? 'text-muted-foreground'
            : isDarkText
            ? 'text-slate-900 font-bold opacity-90'
            : 'text-white/90';

    const linkClass =
        status === 'absent'
            ? 'text-red-700 dark:text-red-300 underline'
            : status === 'graded'
            ? 'text-foreground/80 underline'
            : isDarkText
            ? 'text-slate-800 font-semibold underline'
            : 'opacity-75';

    return (
        <div 
            className="h-full w-full flex flex-col justify-start overflow-hidden p-0.5"
            style={{ color: textColor }}
            title={`${event.title}\n${format(event.start!, 'h:mm a')} - ${format(event.end!, 'h:mm a')}\nJoin: ${event.resource?.link_url || 'No link'}`}
        >
            <div className={`font-bold text-[9px] sm:text-[10px] leading-[1.1] line-clamp-2 break-words ${titleClass}`}>
                {event.title}
            </div>
            <div className={`text-[8px] sm:text-[9px] leading-none mt-0.5 truncate ${subClass}`}>
                {format(event.start!, 'h:mm a')}
            </div>
            {event.resource?.link_url && (
                <div className={`text-[8px] mt-0.5 truncate ${linkClass}`}>
                    Join link
                </div>
            )}
        </div>
    );
};

interface ReadOnlyCalendarProps {
    role: 'student' | 'teacher';
    identifier: string; // studentName or teacherName
    compact?: boolean;
    onEventClick?: (event: CalendarClassEvent) => void;
}

export const ReadOnlyCalendar: React.FC<ReadOnlyCalendarProps> = ({ role, identifier, compact, onEventClick }) => {
    const { toast } = useToast();
    const [events, setEvents] = useState<CalendarClassEvent[]>([]);
    const [teachers, setTeachers] = useState<Teacher[]>([]);
    const [loading, setLoading] = useState(true);

    const [currentRange, setCurrentRange] = useState<{ start: Date; end: Date }>({
        start: startOfWeek(new Date()),
        end: endOfWeek(new Date())
    });

    const fetchTeachers = async () => {
        const { data: teachersData } = await supabase.from('teachers').select('*');
        if (teachersData) setTeachers(teachersData);
        return teachersData || [];
    };

    const fetchClasses = async (start: Date, end: Date, teachersList?: Teacher[]) => {
        setLoading(true);

        const startDateStr = format(start, 'yyyy-MM-dd');
        const endDateStr = format(end, 'yyyy-MM-dd');

        let query = supabase
            .from('classes')
            .select(`*`)
            .gte('date', startDateStr)
            .lte('date', endDateStr)
            .order('date', { ascending: true })
            .order('time', { ascending: true });

        // Filter based on role
        if (role === 'student') {
            let matchedClassIds: number[] = [];
            const { data: studentData } = await supabase.from('students').select('id').ilike('student_name', identifier).maybeSingle();
            if (studentData?.id) {
                const { data: assignments } = await supabase.from('class_assignments').select('class_id').eq('student_id', studentData.id);
                if (assignments) matchedClassIds = assignments.map(a => a.class_id);
            }

            if (matchedClassIds.length > 0) {
                query = query.or(`id.in.(${matchedClassIds.join(',')}),student_name.ilike.%${identifier}%`);
            } else {
                query = query.ilike('student_name', `%${identifier}%`);
            }
        } else if (role === 'teacher') {
            query = query.or(`title.ilike.%${identifier}%,title.eq.${identifier}`);
        }

        const { data, error } = await query;

        if (error) {
            toast({ title: 'Error loading classes', description: error.message, variant: 'destructive' });
            setLoading(false);
            return;
        }

        if (data) {
            const validData = data.filter((cls: any) => {
                if (cls.status === 'cancelled' || cls.status === 'rescheduled') return false;
                if (cls.notes && (cls.notes.includes('[Cancelled]') || cls.notes.includes('[Rescheduled]'))) return false;
                return true;
            });
            const rawEvents: CalendarClassEvent[] = validData.map((cls: any) => {
                const dateStr = cls.date;
                const startTimeStr = cls.start_time || cls.time || '10:00';
                const timeZone = cls.timezone || 'America/Sao_Paulo';

                let eventStart;
                try {
                    const timePart = startTimeStr.includes('T') ? startTimeStr.split('T')[1].substring(0, 5) : startTimeStr;
                    eventStart = fromZonedTime(`${dateStr} ${timePart}:00`, timeZone);
                } catch(e) {
                    if (startTimeStr.includes('T')) eventStart = new Date(startTimeStr);
                    else eventStart = new Date(`${dateStr}T${startTimeStr}`);
                }

                let eventEnd;
                try {
                    if (cls.end_time) {
                        const endPart = cls.end_time.includes('T') ? cls.end_time.split('T')[1].substring(0, 5) : cls.end_time;
                        eventEnd = fromZonedTime(`${dateStr} ${endPart}:00`, timeZone);
                    } else {
                        eventEnd = new Date(eventStart.getTime() + 50 * 60 * 1000);
                    }
                } catch(e) {
                    if (cls.end_time && cls.end_time.includes('T')) eventEnd = new Date(cls.end_time);
                    else if (cls.end_time) eventEnd = new Date(`${dateStr}T${cls.end_time}`);
                    else eventEnd = new Date(eventStart.getTime() + 50 * 60 * 1000);
                }

                if (isNaN(eventStart.getTime())) eventStart = new Date();
                if (isNaN(eventEnd.getTime()) || eventEnd <= eventStart) {
                    eventEnd = new Date(eventStart.getTime() + 50 * 60 * 1000);
                }

                const currentTeachers = teachersList || teachers;
                const teacher = currentTeachers.find(t => t.id === cls.teacher_id);
                let color = '#3788d8';
                
                if (teacher) {
                    color = teacher.color;
                } else {
                    const tName = cls.title || '';
                    if (tName.includes('-')) {
                        const parts = tName.split('-');
                        const lastPart = parts[parts.length - 1].trim();
                        const t = currentTeachers.find(t => lastPart.toLowerCase().includes(t.name.toLowerCase()));
                        if (t) color = t.color;
                    }
                }

                return {
                    title: cls.title + (cls.status === 'draft' ? ' (Draft)' : ''),
                    start: eventStart,
                    end: eventEnd,
                    resource: {
                        ...cls,
                        color,
                    },
                };
            });
            
            // Group events by event_id to merge legitimate group classes (but keep double bookings separate)
            const grouped = new Map<string, CalendarClassEvent>();
            rawEvents.forEach(evt => {
                // If it has an event_id, use it. Otherwise, use its unique DB id so it doesn't merge with anything else.
                const key = evt.resource.event_id || `unique-${evt.resource.id}`;
                
                if (grouped.has(key) && evt.resource.event_id) {
                    const existing = grouped.get(key)!;
                    
                    const getStudentName = (title: string) => title.split("'s class")[0].trim();
                    const name1 = getStudentName(existing.title);
                    const name2 = getStudentName(evt.title);
                    
                    if (!name1.includes(name2) && !name2.includes(name1)) {
                        const combinedName = `${name1} and ${name2}`;
                        const suffix = existing.title.includes(' - ') ? ` - ${existing.title.split(' - ')[1]}` : '';
                        existing.title = `${combinedName}'s class${suffix}`;
                    }
                    
                    if (existing.resource.student_name && evt.resource.student_name && !existing.resource.student_name.includes(evt.resource.student_name)) {
                        existing.resource.student_name = `${existing.resource.student_name}, ${evt.resource.student_name}`;
                    }
                    
                    if (evt.resource.id) {
                        if (!existing.resource.merged_ids) existing.resource.merged_ids = [existing.resource.id];
                        existing.resource.merged_ids.push(evt.resource.id);
                    }

                    // Merge absent & graded status across group students
                    const existingGraded = !existing.resource.is_absent && existing.resource.class_grade !== null && existing.resource.class_grade !== undefined;
                    const evtGraded = !evt.resource.is_absent && evt.resource.class_grade !== null && evt.resource.class_grade !== undefined;
                    existing.resource.is_absent = Boolean(existing.resource.is_absent) && Boolean(evt.resource.is_absent);
                    if (existingGraded || evtGraded) {
                        existing.resource.class_grade = existingGraded ? existing.resource.class_grade : evt.resource.class_grade;
                    }
                } else {
                    grouped.set(key, { ...evt });
                }
            });

            setEvents(Array.from(grouped.values()));
        }
        setLoading(false);
    };

    useEffect(() => {
        const init = async () => {
            const fetchedTeachers = await fetchTeachers();
            fetchClasses(currentRange.start, currentRange.end, fetchedTeachers);
        };
        if (identifier) {
            init();
        }
    }, [identifier]);

    useEffect(() => {
        if (teachers.length > 0 && identifier) {
            fetchClasses(currentRange.start, currentRange.end);
        }
    }, [currentRange, teachers, identifier]);

    useEffect(() => {
        const handleRescheduled = () => {
            fetchClasses(currentRange.start, currentRange.end);
        };
        window.addEventListener('class-rescheduled', handleRescheduled);
        return () => {
            window.removeEventListener('class-rescheduled', handleRescheduled);
        };
    }, [currentRange]);

    const handleRangeChange = useCallback((range: Date[] | { start: Date; end: Date }) => {
        let start, end;
        if (Array.isArray(range)) {
            start = range[0];
            end = range[range.length - 1];
        } else {
            start = range.start;
            end = range.end;
        }
        setCurrentRange({ start, end });
    }, []);

    const { min, max } = React.useMemo(() => {
        if (events.length === 0) {
            return {
                min: new Date(1970, 1, 1, 5, 0, 0),
                max: new Date(1970, 1, 1, 23, 0, 0),
            };
        }

        let minHour = 5;
        let maxHour = 22;

        events.forEach(evt => {
            const startH = evt.start!.getHours();
            const endH = evt.end!.getHours();
            const endM = evt.end!.getMinutes();
            if (startH < minHour) minHour = startH;
            
            let calcEndH = endH;
            if (endM > 0) calcEndH++;
            if (calcEndH > maxHour) maxHour = calcEndH;
        });

        minHour = Math.min(5, Math.max(0, minHour - 1));
        maxHour = Math.max(22, Math.min(23, maxHour + 1));

        return {
            min: new Date(1970, 1, 1, minHour, 0, 0),
            max: new Date(1970, 1, 1, maxHour, 59, 59),
        };
    }, [events]);

    const eventStyleGetter = (event: CalendarClassEvent) => {
        const cls = event.resource;
        const { backgroundColor, border, textColor } = getCalendarEventAppearance(cls.color, cls.is_absent, cls.class_grade);

        return {
            style: {
                backgroundColor,
                borderRadius: '4px',
                opacity: 1,
                border,
                color: textColor,
                display: 'block'
            }
        };
    };

    return (
        <Card className={`${compact ? 'h-[24rem]' : 'h-[calc(100vh-12rem)]'} p-4 relative bg-card`}>
            {loading && (
                <div className="absolute inset-0 bg-background/50 flex items-center justify-center z-10">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                </div>
            )}
            <Calendar
                localizer={localizer}
                events={events}
                startAccessor="start"
                endAccessor="end"
                style={{ height: '100%' }}
                defaultView="week"
                views={compact ? ['week'] : ['month', 'week', 'day']}
                components={{
                    event: CustomEvent
                }}
                min={min}
                max={max}
                eventPropGetter={eventStyleGetter}
                onRangeChange={handleRangeChange}
                onSelectEvent={(event) => {
                    if (onEventClick) onEventClick(event);
                }}
                popup
                selectable={false} // Read only
                toolbar={!compact} // Hide toolbar in compact mode if desired, but actually week switching is useful! Let's keep toolbar so they can switch weeks.
            />
        </Card>
    );
};
