'use client';

import { Clapperboard, Film, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import './story-theater.css';

type TheaterJob = {
    jobId: string;
    workerJobId?: string | null;
    status: string;
    stage?: string;
    outputUrl?: string | null;
    previewUrl?: string | null;
    createdAt?: string;
};

type FilmList = { configured: boolean; jobs: TheaterJob[] };
type PanelProps = {
    storyId: string;
    beforeGenerate?: () => Promise<void>;
    canGenerate?: boolean;
    endpoint?: string;
    hideWhenEmpty?: boolean;
};

const pollAfter = 5000;
const stageMessages: Record<string, string> = {
    queued: 'Your film is waiting its turn…',
    directing: 'Planning the scenes…',
    cutouts: 'Getting the artwork ready…',
    tts: 'Recording the narration…',
    mixing: 'Mixing the sound…',
    rendering: 'Putting the film together…',
};
const isPending = ({ status }: TheaterJob) => status === 'queued' || status === 'running';

function filmUrl(endpoint: string, storyId: string, workerJobId?: string) {
    const url = new URL(endpoint, window.location.origin);
    url.searchParams.set('storyId', storyId);
    if (workerJobId) url.searchParams.set('workerJobId', workerJobId);
    return url.pathname + url.search;
}

async function readResponse<T>(response: Response, fallback: string): Promise<T> {
    if (!response.ok) {
        const message = response.status === 401 ? 'Please sign in again to see your film.' : fallback;
        throw new Error(message);
    }
    return response.json();
}

export default function StoryTheaterPanel(props: PanelProps) {
    return <TheaterPanel key={`${props.endpoint ?? ''}:${props.storyId}`} {...props} />;
}

function TheaterPanel({ storyId, beforeGenerate, canGenerate = true,
    endpoint = '/api/story-theater', hideWhenEmpty = false }: PanelProps) {
    const [films, setFilms] = useState<FilmList | null>(null);
    const [refresh, setRefresh] = useState(0);
    const [busy, setBusy] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [generateError, setGenerateError] = useState('');
    const [pollError, setPollError] = useState(false);
    const [selectedFilmId, setSelectedFilmId] = useState('');
    const [playbackErrorId, setPlaybackErrorId] = useState('');
    const submitting = useRef(false);
    const mounted = useRef(false);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    useEffect(() => {
        const request = new AbortController();
        const fallback = 'Could not load the films. Please try again.';
        async function load() {
            try {
                const response = await fetch(filmUrl(endpoint, storyId), { cache: 'no-store', signal: request.signal });
                const list = await readResponse<FilmList>(response, fallback);
                if (!Array.isArray(list?.jobs)) throw new Error(fallback);
                if (!request.signal.aborted) setFilms(list);
            } catch (error) {
                if (!request.signal.aborted) setLoadError(error instanceof Error ? error.message : fallback);
            }
        }
        void load();
        return () => request.abort();
    }, [endpoint, refresh, storyId]);

    const pendingJobs = films?.jobs.filter(isPending) ?? [];
    const pendingIds = pendingJobs.flatMap(job => job.workerJobId ? [job.workerJobId] : []).sort().join('|');
    const configured = films?.configured === true;

    useEffect(() => {
        if (!pendingIds || !configured) return;

        const request = new AbortController();
        let timer: ReturnType<typeof setTimeout>;
        let checking = false;

        async function poll() {
            if (checking || document.hidden || request.signal.aborted) return;
            checking = true;
            const checked = await Promise.allSettled(pendingIds.split('|').map(async workerJobId => {
                const response = await fetch(filmUrl(endpoint, storyId, workerJobId), { cache: 'no-store', signal: request.signal });
                const update: Partial<TheaterJob> = response.status === 404 || response.status === 410
                    ? { status: 'failed' }
                    : await readResponse<Partial<TheaterJob>>(response, 'Could not check the film.');
                return { workerJobId, update };
            }));
            checking = false;
            if (request.signal.aborted) return;

            const updates = new Map(checked.flatMap(item => item.status === 'fulfilled'
                ? [[item.value.workerJobId, item.value.update] as const] : []));
            setFilms(current => current && ({ ...current, jobs: current.jobs.map(job => {
                const update = updates.get(job.workerJobId ?? '');
                if (!update) return job;
                return { ...job, ...update, jobId: job.jobId, workerJobId: job.workerJobId };
            }) }));
            setPollError(checked.some(result => result.status === 'rejected'));
            timer = setTimeout(poll, pollAfter);
        }

        function resume() {
            clearTimeout(timer);
            void poll();
        }

        timer = setTimeout(poll, pollAfter);
        document.addEventListener('visibilitychange', resume);
        return () => {
            request.abort();
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', resume);
        };
    }, [configured, endpoint, pendingIds, storyId]);

    const pending = pendingJobs[0];
    const ready = films?.jobs.filter(job => job.status === 'succeeded' && job.outputUrl) ?? [];
    const selectedFilm = ready.find(job => job.jobId === selectedFilmId) ?? ready[0];
    const startDisabled = !beforeGenerate || !canGenerate || !configured || busy || Boolean(pending);

    async function generate() {
        if (startDisabled || submitting.current || !beforeGenerate) return;

        submitting.current = true;
        setBusy(true);
        setGenerateError('');
        let saved = false;
        try {
            await beforeGenerate();
            saved = true;
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ storyId }),
            });
            const job = await readResponse<TheaterJob>(response, 'Could not start your film. Please try again.');
            if (!job?.jobId) throw new Error('Could not start your film. Please try again.');
            if (!mounted.current) return;
            setFilms(current => current && ({
                ...current,
                jobs: [job, ...current.jobs.filter(previous => previous.jobId !== job.jobId)],
            }));
            setSelectedFilmId('');
            setPlaybackErrorId('');
        } catch (error) {
            if (mounted.current) setGenerateError(!saved ? 'Your story could not be saved. Please try again.'
                : error instanceof Error ? error.message : 'Could not start your film. Please try again.');
        } finally {
            submitting.current = false;
            if (mounted.current) setBusy(false);
        }
    }

    if (hideWhenEmpty && !films?.jobs.length && !loadError) return null;

    const failed = films?.jobs[0]?.status === 'failed';
    return <div className="story-theater">
        {beforeGenerate ? <button className="outline-button" type="button" disabled={startDisabled} onClick={() => void generate()}>
            <Clapperboard size={16} aria-hidden="true" /> Make a Short Film
        </button> : <h3 className="story-theater-heading"><Film size={18} aria-hidden="true" /> Short film</h3>}
        {!films && !loadError ? <p className="story-theater-note" role="status">Checking for films…</p> : null}
        {loadError ? <div className="story-theater-message">
            <p role="alert">{loadError}</p>
            <button className="tiny-button" type="button" onClick={() => { setLoadError(''); setRefresh(value => value + 1); }}>Try again</button>
        </div> : null}
        {films && !configured ? <p className="story-theater-note" role="status">Short films are unavailable right now.</p> : null}
        {configured && (busy || pending) ? <div className="story-theater-status" role="status">
            <LoaderCircle size={18} className="story-theater-spinner" aria-hidden="true" />
            <div><strong>{busy ? 'Saving and starting your film…' : stageMessages[pending?.stage ?? pending?.status ?? ''] ?? 'Making your film…'}</strong>
                {!busy && beforeGenerate ? <p>You can come back to it in My Bookshelf.</p> : null}
            </div>
        </div> : null}
        {configured && pending && pollError ? <p className="story-theater-note" role="status">Checking the film again shortly…</p> : null}
        {failed ? <p className="story-theater-message" role="status">The last film could not be made.{beforeGenerate ? ' You can try again.' : ''}</p> : null}
        {generateError ? <p className="story-theater-message" role="alert">{generateError}</p> : null}
        {!beforeGenerate && configured && !films?.jobs.length ? <p className="story-theater-note">This story has no short film yet.</p> : null}
        {configured && selectedFilm ? <div className="story-theater-playback">
            {ready.length > 1 ? <label className="story-theater-versions">Film version
                <select value={selectedFilm.jobId} onChange={event => setSelectedFilmId(event.target.value)}>
                    {ready.map((job, index) => <option value={job.jobId} key={job.jobId}>{index === 0 ? 'Latest film' : `Earlier film ${ready.length - index}`}</option>)}
                </select>
            </label> : null}
            <video key={selectedFilm.jobId} controls playsInline preload="metadata" src={selectedFilm.outputUrl ?? undefined}
                aria-label="Story short film" onError={() => setPlaybackErrorId(selectedFilm.jobId)} />
            {playbackErrorId === selectedFilm.jobId ? <p className="story-theater-note" role="alert">This film could not play. Try reopening it in a moment.</p> : null}
            {selectedFilm.previewUrl ? <a className="story-theater-preview" href={selectedFilm.previewUrl} target="_blank" rel="noopener noreferrer">See film scenes</a> : null}
        </div> : null}
    </div>;
}
