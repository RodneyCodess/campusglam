import { useId, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { errorMessage } from "../api/client";
import { saveMyAvailability } from "../api/availability";
import { useApi } from "../hooks/useApi";
import { formatClock } from "../lib/format";
import "../styles/hours.css";
import type { AvailabilityBlock } from "../types/provider";

// Monday first. day_of_week: 0 = Sunday ... 6 = Saturday.
const DAYS = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 0, label: "Sunday" },
];
const MAX_BLOCKS_PER_DAY = 10; // server limit
const DEFAULT_BLOCK = { start: "10:00", end: "18:00" };

// Every half hour: "00:00" ... "23:30" for starts, "00:30" ... "24:00" for ends.
const HALF_HOURS = Array.from({ length: 49 }, (_, index) => {
  const hours = Math.floor(index / 2);
  return `${String(hours).padStart(2, "0")}:${index % 2 ? "30" : "00"}`;
});
const START_TIMES = HALF_HOURS.slice(0, -1);
const END_TIMES = HALF_HOURS.slice(1);

interface Block {
  start: string;
  end: string;
}

type Week = Record<number, Block[]>;

function toWeek(blocks: AvailabilityBlock[]): Week {
  const week: Week = {};
  for (const day of DAYS) week[day.value] = [];
  for (const block of blocks) {
    week[block.day_of_week]?.push({
      start: block.start_time,
      end: block.end_time,
    });
  }
  for (const day of DAYS) {
    week[day.value].sort((a, b) => a.start.localeCompare(b.start));
  }
  return week;
}

// A problem with one day's blocks, or null when they're fine.
function dayProblem(blocks: Block[]): string | null {
  for (const block of blocks) {
    if (block.start >= block.end) return "End must be after start.";
  }
  const sorted = [...blocks].sort((a, b) => a.start.localeCompare(b.start));
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index].start < sorted[index - 1].end) {
      return "These hours overlap.";
    }
  }
  return null;
}

interface HoursEditorProps {
  initialBlocks: AvailabilityBlock[];
  onSaved: (blocks: AvailabilityBlock[]) => void;
  saveLabel?: string;
  // Extra buttons next to Save (e.g. "Skip for now").
  extraActions?: ReactNode;
  // Show a "Mon-Fri, 10-6" button that fills in the week (still editable).
  showPreset?: boolean;
}

// The preset: Monday to Friday 10 AM to 6 PM, weekends closed.
const PRESET_LABEL = "Mon-Fri, 10-6";
function presetWeek(): Week {
  const week: Week = {};
  for (const day of DAYS) {
    week[day.value] =
      day.value >= 1 && day.value <= 5 ? [{ ...DEFAULT_BLOCK }] : [];
  }
  return week;
}

// Weekly hours: each day is closed, or open in one or more from-to blocks.
// Saving replaces the whole schedule (PUT /api/availability/mine).
export default function HoursEditor({
  initialBlocks,
  onSaved,
  saveLabel = "Save hours",
  extraActions,
  showPreset = false,
}: HoursEditorProps) {
  const api = useApi();
  const id = useId();
  const [week, setWeek] = useState<Week>(() => toWeek(initialBlocks));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function updateDay(day: number, blocks: Block[]) {
    setWeek((prev) => ({ ...prev, [day]: blocks }));
    setNotice(null);
  }

  function addBlock(day: number) {
    const blocks = week[day];
    const last = blocks[blocks.length - 1];
    // Start a new block an hour after the last one ends, when there's room.
    let next = DEFAULT_BLOCK;
    if (last) {
      const startIndex = Math.min(
        HALF_HOURS.indexOf(last.end) + 2,
        START_TIMES.length - 1,
      );
      const endIndex = Math.min(startIndex + 4, HALF_HOURS.length - 1);
      next = { start: HALF_HOURS[startIndex], end: HALF_HOURS[endIndex] };
    }
    updateDay(day, [...blocks, next]);
  }

  const problems = Object.fromEntries(
    DAYS.map((day) => [day.value, dayProblem(week[day.value])]),
  ) as Record<number, string | null>;
  const hasProblem = Object.values(problems).some(Boolean);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (hasProblem) {
      setError("Fix the highlighted days first.");
      return;
    }
    const blocks: AvailabilityBlock[] = DAYS.flatMap((day) =>
      week[day.value].map((block) => ({
        day_of_week: day.value,
        start_time: block.start,
        end_time: block.end,
      })),
    );
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveMyAvailability(api, blocks);
      setWeek(toWeek(saved.blocks));
      setNotice(
        saved.blocks.length === 0
          ? "Saved. No hours, so no bookings."
          : "Hours saved.",
      );
      onSaved(saved.blocks);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="hours" onSubmit={handleSubmit} noValidate>
      <div className="hours-top">
        <p className="hours-intro">All times are New York time.</p>
        {showPreset && (
          <button
            type="button"
            className="hours-preset"
            disabled={saving}
            onClick={() => {
              setWeek(presetWeek());
              setError(null);
              setNotice(`Filled in ${PRESET_LABEL}. You can still change it.`);
            }}
          >
            {PRESET_LABEL}
          </button>
        )}
      </div>
      <ul className="hours-days">
        {DAYS.map((day) => {
          const blocks = week[day.value];
          const open = blocks.length > 0;
          const problemId = `${id}-problem-${day.value}`;
          return (
            <li
              key={day.value}
              className={`hours-day${problems[day.value] ? " hours-day--invalid" : ""}`}
            >
              <div className="hours-day-head">
                <span className="hours-day-name" id={`${id}-day-${day.value}`}>
                  {day.label}
                </span>
                <label className="hours-toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={open}
                    onChange={() =>
                      updateDay(day.value, open ? [] : [DEFAULT_BLOCK])
                    }
                    aria-label={`Open on ${day.label}`}
                  />
                  <span aria-hidden="true">{open ? "Open" : "Closed"}</span>
                </label>
              </div>

              {open && (
                <div
                  className="hours-blocks"
                  role="group"
                  aria-labelledby={`${id}-day-${day.value}`}
                  aria-describedby={problems[day.value] ? problemId : undefined}
                >
                  {blocks.map((block, index) => (
                    <div key={index} className="hours-block">
                      <label className="hours-field">
                        <span className="hours-visually-hidden">
                          {day.label} block {index + 1} from
                        </span>
                        <span aria-hidden="true" className="hours-field-label">
                          From
                        </span>
                        <select
                          className="hours-select"
                          value={block.start}
                          onChange={(event) =>
                            updateDay(
                              day.value,
                              blocks.map((other, otherIndex) =>
                                otherIndex === index
                                  ? { ...other, start: event.target.value }
                                  : other,
                              ),
                            )
                          }
                        >
                          {START_TIMES.map((time) => (
                            <option key={time} value={time}>
                              {formatClock(time)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="hours-field">
                        <span className="hours-visually-hidden">
                          {day.label} block {index + 1} to
                        </span>
                        <span aria-hidden="true" className="hours-field-label">
                          To
                        </span>
                        <select
                          className="hours-select"
                          value={block.end}
                          onChange={(event) =>
                            updateDay(
                              day.value,
                              blocks.map((other, otherIndex) =>
                                otherIndex === index
                                  ? { ...other, end: event.target.value }
                                  : other,
                              ),
                            )
                          }
                        >
                          {END_TIMES.map((time) => (
                            <option key={time} value={time}>
                              {formatClock(time)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="hours-remove"
                        onClick={() =>
                          updateDay(
                            day.value,
                            blocks.filter(
                              (_, otherIndex) => otherIndex !== index,
                            ),
                          )
                        }
                        aria-label={`Remove ${day.label} ${formatClock(block.start)} to ${formatClock(block.end)}`}
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    </div>
                  ))}
                  {blocks.length < MAX_BLOCKS_PER_DAY && (
                    <button
                      type="button"
                      className="hours-add"
                      onClick={() => addBlock(day.value)}
                    >
                      + Add more hours
                    </button>
                  )}
                  {problems[day.value] && (
                    <p id={problemId} className="hours-problem">
                      {problems[day.value]}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <p className="hours-error" role="alert">
        {error}
      </p>
      <p className="hours-notice" role="status">
        {notice}
      </p>

      <div className="hours-actions">
        {extraActions}
        <button type="submit" className="hours-button" disabled={saving}>
          {saving ? "Saving…" : saveLabel}
        </button>
      </div>
    </form>
  );
}
