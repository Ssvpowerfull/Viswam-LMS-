import { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { LoadError } from '@/components/LoadError';
import { loadErrorMessage, loadFailed } from '@/lib/http-error';
import { API_BASE_URL } from '@/lib/api-config';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Event {
  _id?: string;
  id?: string;
  name: string;
  date: string;
  startDate?: string;
  endDate?: string;
  type?: 'event' | 'exam' | 'holiday';
  eventKind?: string;
  examType?: string;
  examId?: string;
  photo?: string;
  description?: string;
  createdAt?: string;
  updatedAt?: string;
}

export default function AdminCalendar() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [events, setEvents] = useState<Event[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);

  const monthKey = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;

  useEffect(() => {
    fetchEvents();
  }, [monthKey]);

  const fetchEvents = async () => {
    try {
      setIsLoading(true);
      setLoadError('');
      setEvents([]); // never show the previous month's events while this one loads or after it fails (F-2)
      const token = localStorage.getItem('authToken');
      const response = await fetch(
        `${API_BASE_URL}/api/admin/calendar/events?month=${monthKey}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        }
      );

      if (!response.ok) {
        throw loadFailed(response, 'the calendar');
      }

      const payload = await response.json();
      const rows = Array.isArray(payload?.data) ? payload.data : [];
      const calendarEvents: Event[] = rows.map((row: Record<string, unknown>) => {
        const eventType = String(row.eventType || '');
        let type: Event['type'] = 'event';
        if (eventType === 'exam') type = 'exam';
        else if (eventType === 'holiday') type = 'holiday';

        return {
          id: String(row.id || ''),
          name: String(row.title || 'Untitled'),
          date: String(row.startDate || ''),
          startDate: String(row.startDate || ''),
          endDate: String(row.endDate || row.startDate || ''),
          type,
          examType: row.examType ? String(row.examType) : undefined,
          description: row.description ? String(row.description) : '',
          photo: row.photo ? String(row.photo) : undefined,
        };
      });

      setEvents(calendarEvents);
    } catch (error) {
      console.error('Error fetching events:', error);
      setLoadError(loadErrorMessage(error, 'the calendar'));
    } finally {
      setIsLoading(false);
    }
  };

  // Get first day of month
  const getFirstDayOfMonth = (date: Date) => {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  };

  // Get last day of month
  const getLastDayOfMonth = (date: Date) => {
    return new Date(date.getFullYear(), date.getMonth() + 1, 0);
  };

  // Generate calendar days
  const calendarDays = useMemo(() => {
    const firstDay = getFirstDayOfMonth(currentDate);
    const lastDay = getLastDayOfMonth(currentDate);
    const startDate = new Date(firstDay);
    startDate.setDate(startDate.getDate() - startDate.getDay()); // Start from Sunday
    
    const days: Date[] = [];
    const current = new Date(startDate);
    
    // Generate 42 days (6 weeks)
    for (let i = 0; i < 42; i++) {
      days.push(new Date(current));
      current.setDate(current.getDate() + 1);
    }
    
    return days;
  }, [currentDate]);

  // Get events for a specific date
  const getEventsForDate = (date: Date) => {
    // Normalize date to midnight in local timezone for accurate comparison
    const normalizedDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const dateStr = `${normalizedDate.getFullYear()}-${String(normalizedDate.getMonth() + 1).padStart(2, '0')}-${String(normalizedDate.getDate()).padStart(2, '0')}`;
    
    return events.filter(event => {
      const start = event.startDate || event.date;
      const end = event.endDate || event.date;
      const startDateObj = new Date(start);
      const endDateObj = new Date(end);
      const normalizedStartDate = new Date(startDateObj.getFullYear(), startDateObj.getMonth(), startDateObj.getDate());
      const normalizedEndDate = new Date(endDateObj.getFullYear(), endDateObj.getMonth(), endDateObj.getDate());
      const startStr = `${normalizedStartDate.getFullYear()}-${String(normalizedStartDate.getMonth() + 1).padStart(2, '0')}-${String(normalizedStartDate.getDate()).padStart(2, '0')}`;
      const endStr = `${normalizedEndDate.getFullYear()}-${String(normalizedEndDate.getMonth() + 1).padStart(2, '0')}-${String(normalizedEndDate.getDate()).padStart(2, '0')}`;

      return dateStr >= startStr && dateStr <= endStr;
    });
  };

  // Check if date is today
  const isToday = (date: Date) => {
    const today = new Date();
    return date.toDateString() === today.toDateString();
  };

  // Check if date is in current month
  const isCurrentMonth = (date: Date) => {
    return date.getMonth() === currentDate.getMonth() && 
           date.getFullYear() === currentDate.getFullYear();
  };

  // Navigate months
  const goToPreviousMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const goToNextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

  const goToToday = () => {
    setCurrentDate(new Date());
  };

  const handleViewEvent = (event: Event, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedEvent(event);
    setIsViewDialogOpen(true);
  };

  // Get month name
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
    'July', 'August', 'September', 'October', 'November', 'December'];
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Color coding for events (cycling through colors)
  const eventColors = [
    'bg-green-500',
    'bg-blue-500',
    'bg-pink-500',
    'bg-purple-500',
    'bg-yellow-500',
    'bg-orange-500',
  ];

  const getEventColor = (event: Event, index: number) => {
    if (event.type === 'exam') return 'bg-blue-600';
    if (event.type === 'holiday') return 'bg-amber-600';
    return eventColors[index % eventColors.length];
  };

  const eventTypeLabel = (event: Event) => {
    if (event.type === 'exam') return 'Exam';
    if (event.type === 'holiday') return 'Holiday';
    return 'Event';
  };

  const monthlyEvents = useMemo(() => {
    const monthStart = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
    const monthEnd = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0);
    const startMs = monthStart.getTime();
    const endMs = monthEnd.getTime();

    return events
      .filter((event) => {
        const eventStart = new Date(event.startDate || event.date).getTime();
        const eventEnd = new Date(event.endDate || event.date).getTime();
        return eventStart <= endMs && eventEnd >= startMs;
      })
      .sort((a, b) => {
        const aTime = new Date(a.startDate || a.date).getTime();
        const bTime = new Date(b.startDate || b.date).getTime();
        return aTime - bTime;
      });
  }, [events, currentDate]);

  const monthlyEventsByDate = useMemo(() => {
    const grouped = monthlyEvents.reduce<Record<string, Event[]>>((acc, event) => {
      const key = new Date(event.startDate || event.date).toDateString();
      if (!acc[key]) acc[key] = [];
      acc[key].push(event);
      return acc;
    }, {});
    return Object.entries(grouped).sort(
      ([a], [b]) => new Date(a).getTime() - new Date(b).getTime()
    );
  }, [monthlyEvents]);

  return (
    <div className="space-y-3 sm:space-y-4 lg:space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl sm:text-3xl font-bold text-gray-900">Calendar</h2>
          <p className="text-sm sm:text-base text-gray-600 mt-1">View-only — events are added by Super Admin</p>
        </div>
        <Button onClick={goToToday} variant="outline" className="shrink-0">
          Today
        </Button>
      </div>

      {/* Calendar Navigation */}
      <Card>
        <CardContent className="p-3 sm:p-6">
          <div className="flex items-center justify-between gap-2 sm:gap-4 mb-4 sm:mb-6">
            <div className="flex items-center gap-2 sm:gap-4">
              <Button variant="outline" size="icon" onClick={goToPreviousMonth} className="h-6 w-6 sm:h-7 sm:w-7 lg:h-8 lg:w-8 sm:h-10 sm:w-10">
                <ChevronLeft className="h-3 w-3 sm:h-4 sm:w-4" />
              </Button>
              <h3 className="text-base sm:text-lg sm:text-2xl font-semibold text-gray-900">
                {monthNames[currentDate.getMonth()]} {currentDate.getFullYear()}
              </h3>
              <Button variant="outline" size="icon" onClick={goToNextMonth} className="h-6 w-6 sm:h-7 sm:w-7 lg:h-8 lg:w-8 sm:h-10 sm:w-10">
                <ChevronRight className="h-3 w-3 sm:h-4 sm:w-4" />
              </Button>
            </div>
          </div>

          {/* Mobile agenda */}
          <div className="sm:hidden mb-4">
            <h4 className="text-xs sm:text-sm font-semibold text-sky-900 mb-2">Upcoming This Month</h4>
            {loadError ? null : monthlyEventsByDate.length === 0 ? (
              <p className="text-xs sm:text-sm text-gray-500">No events or exams scheduled this month.</p>
            ) : (
              <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                {monthlyEventsByDate.map(([dateKey, dayEvents]) => (
                  <div key={dateKey} className="rounded-lg border border-sky-100 bg-white p-2.5">
                    <p className="text-xs font-semibold text-sky-700 mb-2">
                      {new Date(dateKey).toLocaleDateString(undefined, {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                    <div className="space-y-1.5">
                      {dayEvents.map((event, idx) => (
                        <button
                          key={event._id || event.id || `${event.name}-${idx}`}
                          type="button"
                          onClick={() => handleViewEvent(event)}
                          className="w-full rounded-md border border-sky-100 bg-sky-50 text-left px-2 py-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs sm:text-sm font-medium text-sky-900 truncate">{event.name}</p>
                            <Badge className={event.type === 'exam' ? 'bg-blue-100 text-blue-700' : event.type === 'holiday' ? 'bg-amber-100 text-amber-800' : 'bg-orange-100 text-orange-700'}>
                              {eventTypeLabel(event)}
                            </Badge>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Calendar Grid (tablet/desktop) */}
          <div className="hidden sm:block overflow-x-auto pb-1">
            <div className="min-w-[700px]">
              <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                {/* Day Headers */}
                {dayNames.map((day) => (
                  <div key={day} className="text-center text-[11px] sm:text-sm font-semibold text-gray-600 py-1.5 sm:py-2">
                    <span className="sm:hidden">{day.slice(0, 2)}</span>
                    <span className="hidden sm:inline">{day}</span>
                  </div>
                ))}

                {/* Calendar Days */}
                {calendarDays.map((date, index) => {
                  const dayEvents = getEventsForDate(date);
                  const isCurrentMonthDay = isCurrentMonth(date);
                  const isTodayDate = isToday(date);

                  return (
                    <motion.div
                      key={index}
                      className={`
                        min-h-[116px] sm:min-h-[100px] border border-gray-200 rounded-lg p-1.5 sm:p-2
                        relative
                        ${!isCurrentMonthDay ? 'bg-gray-50 opacity-50' : 'bg-white'}
                        ${isTodayDate ? 'ring-2 ring-orange-500' : ''}
                      `}
                    >
                      <div
                        className={`
                          text-xs sm:text-sm font-medium mb-1
                          ${isTodayDate ? 'text-orange-600 font-bold' : 'text-gray-700'}
                          ${!isCurrentMonthDay ? 'text-gray-400' : ''}
                        `}
                      >
                        {date.getDate()}
                      </div>

                      {/* Events */}
                      <div className="space-y-1">
                        {dayEvents.slice(0, 3).map((event, eventIndex) => {
                          const eventId = event._id || event.id || `event-${eventIndex}`;
                          return (
                            <div
                              key={eventId}
                              className={`
                                text-[10px] sm:text-xs px-1.5 py-1 rounded truncate text-white cursor-pointer
                                ${getEventColor(event, eventIndex)}
                                hover:opacity-80
                              `}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleViewEvent(event, e);
                              }}
                              title={event.name}
                            >
                              {event.type === 'exam' ? `Exam: ${event.name}` : event.name}
                            </div>
                          );
                        })}
                        {dayEvents.length > 3 && (
                          <div className="text-[10px] sm:text-xs text-gray-500 font-medium">
                            +{dayEvents.length - 3} more
                          </div>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>

          {loadError ? (
            <LoadError message={loadError} onRetry={fetchEvents} className="mt-5 border-t border-sky-100" />
          ) : !isLoading && (
            <div className="mt-5 border-t border-sky-100 pt-4">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm sm:text-base font-semibold text-sky-900">This Month Events</h4>
                <span className="text-xs text-sky-600">{monthlyEvents.length} scheduled</span>
              </div>
              {monthlyEvents.length === 0 ? (
                <p className="text-xs sm:text-sm text-gray-500">No events or exams scheduled this month.</p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {monthlyEvents.map((event, idx) => {
                    const start = new Date(event.startDate || event.date);
                    const end = new Date(event.endDate || event.date);
                    const isRange = start.toDateString() !== end.toDateString();
                    return (
                      <button
                        type="button"
                        key={event._id || event.id || `${event.name}-${idx}`}
                        onClick={() => handleViewEvent(event)}
                        className="w-full text-left rounded-lg border border-sky-100 bg-white hover:bg-sky-50 px-3 py-2 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs sm:text-sm font-medium text-sky-900 truncate">{event.name}</p>
                          <Badge className={event.type === 'exam' ? 'bg-blue-100 text-blue-700' : event.type === 'holiday' ? 'bg-amber-100 text-amber-800' : 'bg-orange-100 text-orange-700'}>
                            {eventTypeLabel(event)}
                          </Badge>
                        </div>
                        <p className="text-xs text-sky-700 mt-1">
                          {start.toLocaleDateString()}
                          {isRange ? ` - ${end.toLocaleDateString()}` : ''}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* View Event Dialog */}
      <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selectedEvent?.name}</DialogTitle>
          </DialogHeader>
          {selectedEvent && (
            <div className="space-y-4">
              {selectedEvent.photo && (
                <div className="w-full h-64 rounded-lg overflow-hidden">
                  <img
                    src={selectedEvent.photo}
                    alt={selectedEvent.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div>
                <Label>Date</Label>
                <p className="text-gray-700">
                  {new Date(selectedEvent.startDate || selectedEvent.date).toLocaleDateString('en-US', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                  })}
                </p>
              </div>
              {selectedEvent.endDate && selectedEvent.endDate !== selectedEvent.startDate && (
                <div>
                  <Label>End Date</Label>
                  <p className="text-gray-700">
                    {new Date(selectedEvent.endDate).toLocaleDateString('en-US', {
                      weekday: 'long',
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    })}
                  </p>
                </div>
              )}
              {selectedEvent.type === 'exam' && (
                <div>
                  <Label>Type</Label>
                  <p className="text-gray-700">Exam ({selectedEvent.examType || 'scheduled'})</p>
                </div>
              )}
              {selectedEvent.description && (
                <div>
                  <Label>Description</Label>
                  <p className="text-gray-700 whitespace-pre-wrap">{selectedEvent.description}</p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

