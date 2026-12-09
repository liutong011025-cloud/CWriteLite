'use client';

import { ChartNoAxesColumnIncreasing } from 'lucide-react';
import { ADVENTURE_PROGRESS_DIMENSIONS, adventureProgress, adventureProgressLevel, type AdventureRating } from '@/lib/adventure-progress';
import type { Story } from '@/lib/types';

const shortLabels = ['Vocabulary', 'Ideas', 'Structure', 'Grammar', 'Meaning'];
const chartCenter = { x: 150, y: 74 };
const chartRadius = 60;

export function readWritingProgress(mapState: unknown, stories: Story[]) {
  const candidate = mapState && typeof mapState === 'object' && 'adventureRatings' in mapState ? mapState.adventureRatings : null;
  const ratings = candidate && typeof candidate === 'object' && !Array.isArray(candidate)
    ? candidate as Record<string, AdventureRating>
    : {};
  const progress = adventureProgress(ratings);
  const evidence = stories.flatMap(story => {
    const rating = ratings[story.id];
    return rating && adventureProgress({ [story.id]: rating }).count ? [{ story, rating }] : [];
  }).sort((a, b) => b.rating.ratedAt.localeCompare(a.rating.ratedAt));
  return { ...progress, levels: progress.totals.map(adventureProgressLevel), evidence };
}

type WritingProgress = ReturnType<typeof readWritingProgress>;

function vertex(index: number, fraction: number) {
  const angle = index * Math.PI * 2 / 5 - Math.PI / 2;
  return [chartCenter.x + Math.cos(angle) * chartRadius * fraction, chartCenter.y + Math.sin(angle) * chartRadius * fraction];
}

export function LibraryProgressBoard({ progress, onOpen }: { progress: WritingProgress; onOpen: (dimension?: number) => void }) {
  const scale = Math.max(5, ...progress.levels.map(({ level }) => level));
  const outline = ([.2, .4, .6, .8, 1]).map(fraction =>
    shortLabels.map((_, index) => vertex(index, fraction).join(',')).join(' ')
  );
  const vertices = progress.levels.map(({ level }, index) => vertex(index, level / scale));
  return <>
    <h2 id="library-progress-board-title" className="library-progress-board-title">Writing Progress</h2>
    <section className="library-progress-board" aria-labelledby="library-progress-board-title">
      <div className="library-progress-preview">
        <svg viewBox="0 0 300 138" aria-hidden="true" className="library-progress-chart">
          {outline.map((points, index) => <polygon key={points} points={points} fill={index === 4 ? 'none' : 'transparent'} stroke={index === 4 ? '#557951' : '#819872'} strokeWidth={index === 4 ? 1.3 : .6} />)}
          {shortLabels.map((name, index) => {
            const [x, y] = vertex(index, 1);
            return <line key={name} x1={chartCenter.x} y1={chartCenter.y} x2={x} y2={y} stroke="#819872" strokeWidth=".7" />;
          })}
          {progress.count > 0 && <>
            <polygon points={vertices.map(point => point.join(',')).join(' ')} fill="#df9536" fillOpacity=".4" stroke="#a8541e" strokeWidth="2" />
            {vertices.map(([x, y], index) => <circle key={shortLabels[index]} cx={x} cy={y} r="3.5" fill="#fff0a5" stroke="#a8541e" strokeWidth="1.5" />)}
          </>}
        </svg>
        {shortLabels.map((name, index) => <button key={name} type="button" className={'library-progress-label library-progress-label-' + index}
          aria-label={`${ADVENTURE_PROGRESS_DIMENSIONS[index]}, level ${progress.levels[index].level}. See related writing`}
          onClick={() => onOpen(index)}>
          <span>{name}</span><strong>Lv {progress.levels[index].level}</strong>
        </button>)}
      </div>
      <button type="button" className="library-progress-open" onClick={() => onOpen()}>
        <ChartNoAxesColumnIncreasing aria-hidden="true" /><span>View my progress</span>
      </button>
    </section>
  </>;
}

export function LibraryProgressDetails({ progress, dimension, onDimension, onOpenStory }: {
  progress: WritingProgress;
  dimension: number;
  onDimension: (index: number) => void;
  onOpenStory: (story: Story) => void;
}) {
  return <>
    <h2 id="library-dialog-title">Writing Progress</h2>
    <p>{progress.count === 0 ? 'Your adventure begins!' : `${progress.count} ${progress.count === 1 ? 'adventure' : 'adventures'} completed`}</p>
    <div className="library-progress-details">
      {ADVENTURE_PROGRESS_DIMENSIONS.map((name, index) => {
        const { level, stars } = progress.levels[index];
        return <div className="library-progress-detail" key={name} data-selected={index === dimension}>
          <button type="button" aria-pressed={index === dimension} onClick={() => onDimension(index)}>
            <span>{name}</span><strong>Lv {level}</strong>
          </button>
          <span className={'library-progress-track track-' + index} role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={2}
            aria-valuenow={stars} aria-valuetext={`${stars} of 2 stars toward level ${level + 1}`}>
            <i style={{ width: `${stars * 50}%` }} />
          </span>
        </div>;
      })}
    </div>
    <p className="library-progress-caption">Two stars unlock each new level.</p>
    {progress.comment && <blockquote className="library-progress-comment">{progress.comment}</blockquote>}
    <div className="my-library-evidence">
      <strong>{ADVENTURE_PROGRESS_DIMENSIONS[dimension]} in your writing</strong>
      {progress.evidence.length ? progress.evidence.map(({ story, rating }) =>
        <button type="button" key={story.id} onClick={() => onOpenStory(story)}>
          <span>{story.title || 'Untitled'}</span><b>{rating.scores[dimension]}/5 →</b>
        </button>
      ) : <p>Your reviewed adventures will appear here.</p>}
    </div>
  </>;
}
