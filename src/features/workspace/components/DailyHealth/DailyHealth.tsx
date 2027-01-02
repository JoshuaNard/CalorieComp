import { Button, Card, InputNumber } from 'antd'
import { Activity, ChevronLeft, ChevronRight, Clock, Flame, Moon, Sunrise } from 'lucide-react'
import { useId, useState } from 'react'
import type { HealthRecord } from '@/features/workspace/types'
import './DailyHealth.css'

type Interval = { startTime?: string; endTime?: string; startUtcOffset?: string; endUtcOffset?: string }
type Stage = Interval & { type: string; averageHeartRate?: number; heartRateSampleCount?: number }
type SleepSession = {
  interval?: Interval
  metadata?: { mainSleep?: boolean; nap?: boolean }
  summary?: { minutesAsleep?: unknown; minutesAwake?: unknown }
  stages?: Stage[]
}

const stageDetails = {
  AWAKE: ['Awake', 'var(--health-coral, #cc744e)'], REM: ['REM', 'var(--health-violet, #9a73cf)'], LIGHT: ['Light', 'var(--health-blue, #4c99cc)'],
  DEEP: ['Deep', 'var(--health-indigo, #696dc4)'], ASLEEP: ['Asleep', 'var(--health-blue, #4c99cc)'], RESTLESS: ['Restless', 'var(--health-rose, #b96b91)'],
} as const

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeZone: 'UTC' })
const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const deviceClock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })

export function localHealthDate(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('-')
}

function numeric(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
}

function duration(minutes: number) {
  const rounded = Math.round(minutes)
  if (!rounded && minutes > 0) return '<1m'
  return rounded < 60 ? `${rounded}m` : `${Math.floor(rounded / 60)}h ${rounded % 60}m`
}

function time(value?: string, offset?: string) {
  const timestamp = Date.parse(value ?? '')
  if (!Number.isFinite(timestamp)) return '—'
  const seconds = offset?.match(/^(-?\d+(?:\.\d+)?)s$/)?.[1]
  return seconds === undefined ? clock.format(timestamp) : deviceClock.format(timestamp + Number(seconds) * 1000)
}

/**
 * Active calories only, the same figure the competition scores. Google Health reports a total that
 * includes an estimated resting burn from your profile, even with no tracker, so it isn't shown here.
 */
function CalorieRing({ active, goal, onGoal }: { active?: number; goal: number; onGoal: (value: number) => void }) {
  const progress = active === undefined ? 0 : Math.min(100, active / goal * 100)
  const ring = `conic-gradient(var(--health-coral, #d54f39) 0% ${progress}%, var(--daily-track) ${progress}% 100%)`
  const remaining = active === undefined ? undefined : Math.max(0, goal - active)

  return (
    <Card className="feature-card daily-card">
      <h3><span className="daily-metric-icon daily-energy-icon"><Flame size={17} aria-hidden="true" /></span> Calories burned</h3>

      <div className="daily-calories">
        <div className="daily-ring" style={{ background: ring }}>
          <div className="daily-ring-center">
            <strong>{active === undefined ? '—' : number.format(active)}</strong>
            <span>of {number.format(goal)} kcal</span>
          </div>
        </div>

        <div className="daily-calorie-details">
          <p>{remaining === undefined ? 'No active calories recorded for this day.' : remaining ? `${number.format(remaining)} kcal to goal` : 'Goal reached'}</p>
          <p className="daily-calorie-note">Active calories from your tracker. Resting calories aren't counted.</p>

          <label className="daily-goal">
            Daily goal
            <InputNumber
              min={1}
              max={50000}
              precision={0}
              value={goal}
              onChange={value => { if (value !== null && value >= 1 && value <= 50000) onGoal(value) }} />

            <span>kcal</span>
          </label>
        </div>
      </div>
    </Card>
  )
}

function NightSleep({ sessions }: { sessions: SleepSession[] }) {
  const [preview, setPreview] = useState<number>()
  const [pinned, setPinned] = useState<number>()
  const detailId = useId()
  const nights = sessions.filter(session => session && !session.metadata?.nap)

  const sleep = nights.find(session => session.metadata?.mainSleep) ??
    [...nights].sort((a, b) => (numeric(b.summary?.minutesAsleep) ?? 0) - (numeric(a.summary?.minutesAsleep) ?? 0))[0]

  const start = Date.parse(sleep?.interval?.startTime ?? '')
  const end = Date.parse(sleep?.interval?.endTime ?? '')

  const stages = (Array.isArray(sleep?.stages) ? sleep.stages : []).flatMap(stage => {
    if (!stage || !Object.hasOwn(stageDetails, stage.type)) return []
    const from = Date.parse(stage.startTime ?? '')
    const to = Date.parse(stage.endTime ?? '')
    if (!(to > from && from >= start && to <= end)) return []
    const [label, color] = stageDetails[stage.type as keyof typeof stageDetails]
    return [{ ...stage, from, to, label, color }]
  }).sort((a, b) => a.from - b.from)

  const asleep = numeric(sleep?.summary?.minutesAsleep)
  const awake = numeric(sleep?.summary?.minutesAwake)

  const stageTotals = Object.entries(stageDetails).flatMap(([type, [label, color]]) => {
    const periods = stages.filter(stage => stage.type === type)
    if (!periods.length) return []
    const minutes = periods.reduce((sum, stage) => sum + (stage.to - stage.from) / 60000, 0)
    let samples = 0
    let weightedHeartRate = 0

    for (const stage of periods) {
      if (!stage.averageHeartRate || !stage.heartRateSampleCount) continue
      samples += stage.heartRateSampleCount
      weightedHeartRate += stage.averageHeartRate * stage.heartRateSampleCount
    }

    return [{ type, label, color, minutes, samples, weightedHeartRate, averageHeartRate: samples ? Math.round(weightedHeartRate / samples) : undefined }]
  })

  const selection = preview ?? pinned
  const selected = selection === undefined ? undefined : stages[selection]

  const periodTime = (stage: Stage) =>
    `${time(stage.startTime, stage.startUtcOffset ?? sleep?.interval?.startUtcOffset)} – ${time(stage.endTime, stage.endUtcOffset ?? sleep?.interval?.endUtcOffset)}`

  const heartRate = (stage: Stage) => stage.averageHeartRate && stage.heartRateSampleCount
    ? <>{Math.round(stage.averageHeartRate)} bpm <small>· {stage.heartRateSampleCount} samples</small></>
    : 'No heart-rate reading'

  const laneHeight = 42
  const laneByType = new Map(stageTotals.map((stage, index) => [stage.type, index * laneHeight + laneHeight / 2]))
  const timePosition = (timestamp: number) => `${(timestamp - start) / (end - start) * 100}%`

  const nightMinutes = (end - start) / 60000
  const sleepStages = stageTotals.filter(stage => ['LIGHT', 'DEEP', 'REM', 'ASLEEP'].includes(stage.type))
  const sleepSamples = sleepStages.reduce((sum, stage) => sum + stage.samples, 0)

  const sleepBpm = sleepSamples
    ? Math.round(sleepStages.reduce((sum, stage) => sum + stage.weightedHeartRate, 0) / sleepSamples)
    : undefined

  const sleepShare = asleep !== undefined && nightMinutes > 0 && asleep <= nightMinutes
    ? asleep / nightMinutes * 100 : undefined

  const bed = time(sleep?.interval?.startTime, sleep?.interval?.startUtcOffset)
  const wake = time(sleep?.interval?.endTime, sleep?.interval?.endUtcOffset)

  return (
    <Card className="feature-card daily-card daily-sleep-card">
      <div className="daily-sleep-header">
        <h3><span className="daily-metric-icon daily-moon"><Moon size={17} aria-hidden="true" /></span> Overnight sleep</h3>
      </div>

      {!sleep ? <p>No main sleep session recorded for this date.</p> : (
        <>
          <div className="daily-sleep-hero">
            <div className="daily-sleep-duration">
              <span>Time asleep</span>
              <strong>{asleep === undefined ? '—' : duration(asleep)}</strong>
              {Number.isFinite(nightMinutes) && nightMinutes > 0 && <span>Sleep window · {duration(nightMinutes)}</span>}
            </div>

            {sleepShare !== undefined && (
              <div
                className="daily-sleep-orbit"
                style={{ background: `conic-gradient(var(--health-violet, #9474d8) 0% ${sleepShare}%, var(--violet-line) ${sleepShare}% 100%)` }}
              >
                <div><strong>{Math.round(sleepShare)}%</strong><span>of window asleep</span></div>
              </div>
            )}
          </div>

          <dl className="daily-sleep-highlights">
            {bed !== '—' && <div><dt><Clock size={14} aria-hidden="true" />Bedtime</dt><dd>{bed}</dd></div>}
            {wake !== '—' && <div><dt><Sunrise size={14} aria-hidden="true" />Wake time</dt><dd>{wake}</dd></div>}
            {sleepBpm !== undefined && <div><dt><Activity size={14} aria-hidden="true" />Avg while asleep</dt><dd>{sleepBpm} <small>bpm</small></dd></div>}
          </dl>

          {stages.length ? (
            <>
              <div className="daily-sleep-plot">
                <div className="daily-plot-heading">
                  <h4>Sleep stages</h4>
                  {awake !== undefined && <span className="daily-awake"><i />{duration(awake)} awake</span>}
                </div>

                <div className="daily-sleep-chart">
                  <div className="daily-sleep-lanes" aria-hidden="true">
                    {stageTotals.map(stage => <span key={stage.type}>{stage.label}</span>)}
                  </div>

                  <div
                    className="daily-sleep-stages"
                    role="group"
                    aria-label="Sleep timeline"
                    style={{ height: stageTotals.length * laneHeight }}
                    onPointerLeave={() => setPreview(undefined)}
                    onPointerMove={event => { if (event.target === event.currentTarget) setPreview(undefined) }}
                    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setPreview(undefined) }}
                    onKeyDown={event => {
                      if (event.key === 'Escape') {
                        setPreview(undefined)
                        setPinned(undefined)
                      }
                    }}
                  >
                    {stages.slice(1).map((stage, index) => {
                      const previous = stages[index]
                      const from = laneByType.get(previous.type) ?? 0
                      const to = laneByType.get(stage.type) ?? 0
                      if (previous.to !== stage.from || from === to) return null
                      return (
                        <i
                          key={index}
                          className="daily-stage-transition"
                          aria-hidden="true"
                          style={{
                            left: timePosition(stage.from), top: Math.min(from, to), height: Math.abs(from - to),
                          }} />
                      )
                    })}

                    {stages.map((stage, index) => (
                      <button
                        key={index}
                        type="button"
                        aria-label={`${stage.label}, ${periodTime(stage)}`}
                        aria-controls={detailId}
                        aria-pressed={pinned === index}
                        data-current={selection === index}
                        onPointerEnter={event => { if (event.pointerType === 'mouse') setPreview(index) }}
                        onFocus={() => setPreview(index)}
                        onClick={() => {
                          setPinned(current => current === index ? undefined : index)
                          setPreview(undefined)
                        }}
                        style={{
                          left: timePosition(stage.from),
                          width: `${(stage.to - stage.from) / (end - start) * 100}%`,
                          background: stage.color,
                          top: laneByType.get(stage.type),
                        }} />
                    ))}
                  </div>

                  <div className="daily-sleep-time-axis" aria-hidden="true">
                    <span>{time(sleep.interval?.startTime, sleep.interval?.startUtcOffset)}</span>
                    <span>{time(sleep.interval?.endTime, sleep.interval?.endUtcOffset)}</span>
                  </div>
                </div>

                <div
                  className="daily-stage-detail"
                  id={detailId}
                  aria-live="polite"
                >
                  {selected ? (
                    <>
                      <strong><i style={{ background: selected.color }} />{selected.label}</strong>
                      <span>{periodTime(selected)} · {duration((selected.to - selected.from) / 60000)}</span>
                      <span className="daily-detail-heart">{heartRate(selected)}</span>
                    </>
                  ) : <span>Choose a sleep period to see its details.</span>}
                </div>
              </div>

              <dl className="daily-stage-totals" aria-label="Sleep stage totals and average heart rates">
                {stageTotals.map(stage => (
                  <div key={stage.type} data-current={selected?.type === stage.type}>
                    <dt><i style={{ background: stage.color }} />{stage.label}</dt>
                    <dd>{duration(stage.minutes)}</dd>
                    <dd>{stage.averageHeartRate === undefined ? 'No heart-rate reading' : `Avg ${stage.averageHeartRate} bpm`}</dd>

                    {nightMinutes > 0 && (
                      <span className="daily-stage-meter" aria-hidden="true">
                        <i style={{
                          background: stage.color, width: `${Math.min(100, stage.minutes / nightMinutes * 100)}%`,
                        }} />
                      </span>
                    )}
                  </div>
                ))}
              </dl>
            </>
          ) : <p>Sleep stages aren’t available for this session.</p>}
        </>
      )}
    </Card>
  )
}

export default function DailyHealth({ records, date, earliest, today, username, onDateChange }: {
  records: HealthRecord[]; date: string; earliest: string; today: string; username: string; onDateChange: (date: string) => void
}) {
  const goalKey = `caloriecomp.calorie-goal.${username}`

  const [goal, setGoal] = useState(() => {
    const saved = numeric(localStorage.getItem(goalKey))
    return saved && saved <= 50000 ? saved : 700
  })

  const day = new Map(records.filter(record => record.date === date).map(record => [record.type, record]))
  const active = day.get('active-energy-burned')?.value
  const sessions = day.get('sleep')?.value.sessions
  const steps = numeric(day.get('steps')?.value.countSum ?? day.get('steps')?.value.count)
  const distance = numeric(day.get('distance')?.value.millimetersSum)

  const move = (offset: number) => {
    const next = new Date(`${date}T00:00:00Z`)
    next.setUTCDate(next.getUTCDate() + offset)
    onDateChange(next.toISOString().slice(0, 10))
  }

  return (
    <section className="daily-health" aria-label="Daily health">
      <div className="daily-date">
        <h2>{date === today ? 'Today' : 'Daily stats'} <small>{dateFormat.format(new Date(`${date}T00:00:00Z`))}</small></h2>

        <div className="daily-date-controls">
          <Button
            icon={<ChevronLeft size={16} />}
            aria-label="Previous day"
            disabled={date <= earliest}
            onClick={() => move(-1)} />

          <input
            type="date"
            aria-label="Health date"
            value={date}
            min={earliest}
            max={today}
            onChange={event => {
              if (event.target.value >= earliest && event.target.value <= today) onDateChange(event.target.value)
            }} />

          <Button
            icon={<ChevronRight size={16} />}
            aria-label="Next day"
            disabled={date >= today}
            onClick={() => move(1)} />
        </div>
      </div>

      {(steps !== undefined || distance !== undefined) && (
        <div className="daily-quick-stats">
          {steps !== undefined && <span><strong>{number.format(steps)}</strong> steps</span>}
          {distance !== undefined && <span><strong>{number.format(distance / 1000000)}</strong> km</span>}
        </div>
      )}

      <CalorieRing
        active={numeric(active?.kcalSum ?? active?.calories)}
        goal={goal}
        onGoal={value => { setGoal(value); localStorage.setItem(goalKey, String(value)) }} />

      <NightSleep key={date} sessions={Array.isArray(sessions) ? sessions : []} />
    </section>
  )
}
