// What the live viewer shows of a match: the scoreboard and the Scorecard / Overs /
// Commentary tabs, all built by the mobile app's engine from the scorer's copy.
import { useMemo } from 'react';
import {
  activeMatch, CHIP_COLORS, inningsLabel, inningsList, matchScorecard, matchStatus, nameOfFor, resultLine,
  scoreLine, scoreView, superOverLabel, teamLabel, withTeamNames, liveFeed, innings1BattingTeam, otherTeam,
  type BallChip, type FeedLine, type InningsCard, type Match, type ScoredMatch, type ScoreView,
} from './cricket';
import styles from './Live.module.css';

const Chip = ({ chip }: { chip: BallChip }) => (
  <span className={styles.chip} style={{ background: CHIP_COLORS[chip.kind].bg, color: CHIP_COLORS[chip.kind].fg }}>{chip.label}</span>
);

/** The score now: batting side, big score, run rates, and the crease / break / result. */
export const Scoreboard = ({ record }: { record: ScoredMatch }) => {
  const match = activeMatch(record);
  const view = useMemo(() => scoreView(match, nameOfFor(record)), [match, record]);
  const live = matchStatus(record) === 'live';
  return (
    <section className={styles.scoreboard}>
      <p className={styles.eyebrow}>{teamLabel(record, view.battingTeam)} · {inningsLabel(match, view)}</p>
      <div className={styles.scoreRow}>
        <span className={styles.bigScore}>{view.score}</span>
        <span className={styles.overs}>{view.hero.oversText}</span>
        <span className={styles.aside}>
          <span className={styles.asideValue}>{view.hero.aside.value}</span>
          <span className={styles.asideLabel}>{view.hero.aside.label} {view.hero.aside.sub}</span>
        </span>
      </div>
      <dl className={styles.strip}>
        {view.hero.strip.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <p className={styles.scoreLine}>{scoreLine(record)}</p>
      {!live ? (
        <p className={styles.result}>{resultLine(record) || 'Match ended'}</p>
      ) : match.phase === 'innings_break' ? (
        <p className={styles.result}>Innings break · {teamLabel(record, otherTeam(innings1BattingTeam(match)))} need {match.inn1.runs + 1} to win</p>
      ) : (
        <Crease view={view} />
      )}
      {view.freeHit ? <p className={styles.flag}>Free hit</p> : null}
    </section>
  );
};

const Crease = ({ view }: { view: ScoreView }) => (
  <div className={styles.crease}>
    <table className={styles.table}>
      <thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
      <tbody>
        {view.batters.map((b) => (
          <tr key={b.pid}>
            <td>{b.name}{b.onStrike ? ' *' : ''}</td><td>{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.sr}</td>
          </tr>
        ))}
      </tbody>
    </table>
    {view.bowler ? (
      <p className={styles.muted}>Bowling: <strong>{view.bowler.name}</strong> {view.bowler.overs}-{view.bowler.runs}-{view.bowler.wickets} · Econ {view.bowler.economy}</p>
    ) : null}
    <div className={styles.thisOver} aria-label="This over">
      <span className={styles.muted}>This over</span>
      {view.thisOver.balls.map((chip, i) => <Chip key={i} chip={chip} />)}
      {Array.from({ length: view.thisOver.emptySlots }, (_, i) => <span key={`e${i}`} className={styles.chipEmpty} />)}
    </div>
  </div>
);

const InningsTable = ({ record, card }: { record: ScoredMatch; card: InningsCard }) => (
  <div className={styles.innings}>
    <h3 className={styles.inningsTitle}>{teamLabel(record, card.battingTeam)} <span>{card.total.text}</span></h3>
    <table className={styles.table}>
      <thead><tr><th>Batter</th><th /><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
      <tbody>
        {card.batting.map((b) => (
          <tr key={b.pid}>
            <td>{b.name}{b.mark}</td><td className={styles.muted}>{withTeamNames(record, b.status)}</td>
            <td>{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.sr}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <p className={styles.muted}>
      Extras {card.extras.total} (wd {card.extras.wides}, nb {card.extras.noBalls}, b {card.extras.byes})
      {card.waiting.names.length ? ` · ${card.waiting.label}: ${card.waiting.names.join(', ')}` : ''}
    </p>
    {card.fallOfWickets.length ? (
      <p className={styles.muted}>Fall of wickets: {card.fallOfWickets.map((f) => `${f.score}-${f.wicket} (${f.name}, ${f.over})`).join(' · ')}</p>
    ) : null}
    <table className={styles.table}>
      <thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th><th>Econ</th></tr></thead>
      <tbody>
        {card.bowling.map((b) => (
          <tr key={b.pid}><td>{b.name}</td><td>{b.overs}</td><td>{b.runs}</td><td>{b.wickets}</td><td>{b.economy}</td></tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** Each match played (the main match, then a super over after a tie), each innings' card. */
export const Scorecards = ({ record }: { record: ScoredMatch }) => {
  const nameOf = nameOfFor(record);
  const matches: { label: string; match: Match }[] = [{ label: 'Match', match: record.match }];
  if (record.superOver) matches.push({ label: superOverLabel(record.superOver), match: record.superOver });
  return (
    <>
      {matches.map(({ label, match }) => (
        <div key={label}>
          {matches.length > 1 ? <h2 className={styles.sectionTitle}>{label}</h2> : null}
          {matchScorecard(match, nameOf).map((card) => <InningsTable key={card.inningsNumber} record={record} card={card} />)}
        </div>
      ))}
    </>
  );
};

export const Overs = ({ record }: { record: ScoredMatch }) => {
  const lists = inningsList(activeMatch(record));
  return (
    <>
      {lists.map((list) => (
        <div key={list.team} className={styles.innings}>
          <h3 className={styles.inningsTitle}>{teamLabel(record, list.team)}</h3>
          {list.rows.length ? list.rows.map((row) => (
            <div key={row.number} className={styles.overRow}>
              <span className={styles.overNumber}>Over {row.number}</span>
              <span className={styles.overBalls}>
                {row.chips.map((chip, i) => <Chip key={i} chip={chip} />)}
                {Array.from({ length: row.emptySlots }, (_, i) => <span key={`e${i}`} className={styles.chipEmpty} />)}
              </span>
              <span className={styles.muted}>{row.runs} runs · {row.score}</span>
            </div>
          )) : <p className={styles.muted}>No overs bowled yet.</p>}
        </div>
      ))}
    </>
  );
};

const FeedLineView = ({ record, line }: { record: ScoredMatch; line: FeedLine }) => {
  const names = (text: string) => withTeamNames(record, text);
  switch (line.kind) {
    case 'ball':
      return (
        <div className={styles.feedRow}>
          <span className={styles.feedOver}>{line.over}</span>
          <span><strong>{names(line.title)}</strong>{line.flags.length ? ` · ${line.flags.join(' · ')}` : ''}{line.detail ? <span className={styles.muted}> · {names(line.detail)}</span> : null}</span>
        </div>
      );
    case 'milestone':
      return (
        <div className={styles.feedRow}>
          <span className={styles.feedOver}>{line.over}</span>
          <span><strong>{names(line.title)}</strong> <span className={styles.muted}>{names(line.detail)}</span></span>
        </div>
      );
    case 'over':
      return (
        <div className={`${styles.feedRow} ${styles.feedOverEnd}`}>
          <span className={styles.feedOver}>{line.partial ? `Over ${line.overNum} so far` : `End of over ${line.overNum}`}</span>
          <span>
            <strong>{names(line.score)}</strong> · {line.runs} run{line.runs === 1 ? '' : 's'}
            {line.wickets ? ` · ${line.wickets} wkt${line.wickets === 1 ? '' : 's'}` : ''}
            {line.need !== null ? ` · need ${line.need}` : ''}
          </span>
        </div>
      );
    default:
      return (
        <div className={styles.feedRow}>
          <span className={styles.feedOver} />
          <span className={line.tag === 'result' ? styles.resultText : undefined}>{names(line.text)}</span>
        </div>
      );
  }
};

export const Feed = ({ record }: { record: ScoredMatch }) => {
  const match = activeMatch(record);
  const rows = useMemo(() => liveFeed(match, nameOfFor(record), { title: record.booking.turfName }), [match, record]);
  if (!rows.length) return <p className={styles.muted}>Commentary starts with the first ball.</p>;
  return (
    <ol className={styles.feed}>
      {rows.map(({ line, header }, i) => (
        <li key={i}>
          {header ? <p className={styles.feedHeader}>{header}</p> : null}
          <FeedLineView record={record} line={line} />
        </li>
      ))}
    </ol>
  );
};
