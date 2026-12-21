'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { trackProcess } from '@/lib/process-bus';
import type { Character } from '@/lib/types';
import {
  CHARACTER_TEMPLATES,
  TEMPLATE_CATEGORIES,
  hasDuplicateCharacterName,
  pickRandomCharacterName,
  templatesForCategory,
  type CharacterTemplate,
  type TemplateCategory,
} from '@/lib/character-templates';
import {
  buildCharacterSavePayload,
  inferCharacterLook,
  isPolishResultFresh,
  resolveLookForSave,
  studioBackLabel,
  studioPrimaryCta,
  type CharacterLook,
  type CharacterStudioContext,
} from '@/lib/character-flows';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArtworkFrameIcon,
  CategoryIcon,
  CharactersPickIcon,
  CheckIcon,
  DiceRandomIcon,
  EraserToolIcon,
  PencilDrawIcon,
  RefreshPolishIcon,
  SparkleMagicIcon,
  SpinnerIcon,
  TrashClearIcon,
  UndoToolIcon,
  WarningBadgeIcon,
} from './character-studio-icons';
import { api } from './common';
import './character-studio-drawing.css';

const DRAW_SWATCHES = [
  { color: '#2c241b', label: 'Charcoal' },
  { color: '#f97316', label: 'Orange' },
  { color: '#0d9488', label: 'Teal' },
  { color: '#3b82f6', label: 'Blue' },
  { color: '#ec4899', label: 'Pink' },
  { color: '#7c3aed', label: 'Purple' },
] as const;

const DEFAULT_CANVAS_WIDTH = 560;
const DEFAULT_CANVAS_HEIGHT = 320;

function defaultTemplateLook(): CharacterLook {
  const first = CHARACTER_TEMPLATES[0];
  return {
    source: 'Template',
    imageUrl: first.imageUrl,
    spriteUrl: '',
    sketch: '',
    templateId: first.id,
    species: first.species,
  };
}

function drawAspectContained(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
) {
  if (!srcW || !srcH || !dstW || !dstH) return;
  const scale = Math.min(dstW / srcW, dstH / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const offsetX = Math.round((dstW - drawW) / 2);
  const offsetY = Math.round((dstH - drawH) / 2);
  ctx.drawImage(source, 0, 0, srcW, srcH, offsetX, offsetY, drawW, drawH);
}

function exportTrimmedTransparentPng(source: HTMLCanvasElement): string {
  const ctx = source.getContext('2d');
  if (!ctx) return source.toDataURL('image/png');
  const { width, height } = source;
  const { data } = ctx.getImageData(0, 0, width, height);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return source.toDataURL('image/png');
  const pad = 14;
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const size = Math.max(cropW, cropH) + pad * 2;
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const outCtx = out.getContext('2d');
  if (!outCtx) return source.toDataURL('image/png');
  outCtx.drawImage(
    source,
    minX,
    minY,
    cropW,
    cropH,
    Math.round((size - cropW) / 2),
    Math.round((size - cropH) / 2),
    cropW,
    cropH,
  );
  return out.toDataURL('image/png');
}

function compositeSketchForAi(source: HTMLCanvasElement): string {
  const offscreen = document.createElement('canvas');
  offscreen.width = source.width;
  offscreen.height = source.height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return source.toDataURL('image/png');
  ctx.fillStyle = '#fffdf5';
  ctx.fillRect(0, 0, offscreen.width, offscreen.height);
  ctx.drawImage(source, 0, 0);
  return offscreen.toDataURL('image/png');
}

export type CharacterStudioProps = {
  initial?: Character;
  context?: CharacterStudioContext;
  existingNames?: string[];
  onSaved: (character: Character) => void | Promise<void>;
  onCancel: () => void;
};

export default function CharacterStudio({
  initial,
  context = 'story',
  existingNames = [],
  onSaved,
  onCancel,
}: CharacterStudioProps) {
  const isEditing = Boolean(initial?.id);
  const initialLook = initial?.id ? inferCharacterLook(initial) : defaultTemplateLook();

  const [mode, setMode] = useState<'templates' | 'draw'>('templates');
  const [activeCategory, setActiveCategory] = useState<TemplateCategory>('all');
  const [committedLook, setCommittedLook] = useState<CharacterLook>(initialLook);
  const [previewLook, setPreviewLook] = useState<CharacterLook | null>(null);
  const [name, setName] = useState(initial?.name ?? '');
  const [nameShake, setNameShake] = useState(false);
  const [namePrompted, setNamePrompted] = useState(false);

  // Template inner-scroll state
  const tplScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollMore, setCanScrollMore] = useState(false);

  // Draw state
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<{ image: string; hasDrawing: boolean }[]>([]);
  const drawingRef = useRef(false);
  const [drawTool, setDrawTool] = useState<'pencil' | 'eraser'>('pencil');
  const [drawColor, setDrawColor] = useState<string>(DRAW_SWATCHES[0].color);
  const [hasDrawn, setHasDrawn] = useState(Boolean(initial?.sketch));
  const hasDrawnRef = useRef(Boolean(initial?.sketch));
  const hasUnappliedDrawingRef = useRef(false);
  const [canUndo, setCanUndo] = useState(false);
  const [hasPolished, setHasPolished] = useState(false);

  // Async state
  const [polishing, setPolishing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const polishPendingRef = useRef(false);
  const polishAbortRef = useRef<AbortController | null>(null);
  const selectionSeqRef = useRef(0);
  const savePendingRef = useRef(false);
  const creationKeyRef = useRef('');
  const nameInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const displayedLook = previewLook ?? committedLook;
  const trimmedName = name.trim();
  const isDuplicate = hasDuplicateCharacterName(trimmedName, existingNames);
  const templates = templatesForCategory(activeCategory);

  function setDrawnState(next: boolean) {
    hasDrawnRef.current = next;
    setHasDrawn(next);
  }

  function showInlineToast(message: string) {
    setToastMsg(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 2600);
  }

  const cancelInFlightPolish = useCallback(() => {
    selectionSeqRef.current += 1;
    if (polishAbortRef.current) {
      polishAbortRef.current.abort();
      polishAbortRef.current = null;
    }
    polishPendingRef.current = false;
    setPolishing(false);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (polishAbortRef.current) {
        polishAbortRef.current.abort();
        polishAbortRef.current = null;
      }
      selectionSeqRef.current += 1;
    };
  }, []);

  const updateTemplateScrollCue = useCallback(() => {
    const el = tplScrollRef.current;
    if (!el) return;
    const remaining = el.scrollHeight - el.clientHeight - el.scrollTop;
    setCanScrollMore(remaining > 8);
  }, []);

  useEffect(() => {
    const el = tplScrollRef.current;
    if (!el || mode !== 'templates') return;
    updateTemplateScrollCue();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateTemplateScrollCue);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mode, activeCategory, updateTemplateScrollCue]);

  function handleSelectCategory(cat: TemplateCategory) {
    setActiveCategory(cat);
    if (tplScrollRef.current) {
      tplScrollRef.current.scrollTop = 0;
    }
    requestAnimationFrame(updateTemplateScrollCue);
  }

  /**
   * Synchronously resizes the transparent canvas to match its container while
   * preserving any drawn strokes (aspect-ratio-fitted and centered) without flicker.
   */
  const syncCanvasSize = useCallback(() => {
    const box = canvasBoxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const targetW = Math.floor(box.clientWidth);
    const targetH = Math.floor(box.clientHeight);
    if (targetW < 120 || targetH < 120) return;
    if (canvas.width === targetW && canvas.height === targetH) return;

    const oldW = canvas.width;
    const oldH = canvas.height;
    let snapshot: HTMLCanvasElement | null = null;
    if (hasDrawnRef.current && oldW > 0 && oldH > 0) {
      snapshot = document.createElement('canvas');
      snapshot.width = oldW;
      snapshot.height = oldH;
      snapshot.getContext('2d')?.drawImage(canvas, 0, 0);
    }

    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, targetW, targetH);
    if (snapshot) {
      drawAspectContained(ctx, snapshot, oldW, oldH, targetW, targetH);
    }
  }, []);

  useEffect(() => {
    const box = canvasBoxRef.current;
    if (!box) return;
    if (mode === 'draw') {
      syncCanvasSize();
    }
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (mode === 'draw') syncCanvasSize();
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [mode, syncCanvasSize]);

  // Load any saved transparent sketch into the canvas without painting an opaque background.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    strokesRef.current = [];
    setCanUndo(false);
    if (initial?.sketch) {
      const img = new Image();
      img.onload = () => {
        const currentCanvas = canvasRef.current;
        const currentCtx = currentCanvas?.getContext('2d');
        if (!currentCanvas || !currentCtx) return;
        currentCtx.globalCompositeOperation = 'source-over';
        currentCtx.clearRect(0, 0, currentCanvas.width, currentCanvas.height);
        drawAspectContained(
          currentCtx,
          img,
          img.naturalWidth || currentCanvas.width,
          img.naturalHeight || currentCanvas.height,
          currentCanvas.width,
          currentCanvas.height,
        );
        setDrawnState(true);
        hasUnappliedDrawingRef.current = false;
      };
      img.src = initial.sketch;
    } else {
      setDrawnState(false);
      hasUnappliedDrawingRef.current = false;
    }
  }, [initial]);

  function selectOrPreviewLook(nextLook: CharacterLook, toastText?: string) {
    setError('');
    if (isEditing) {
      setPreviewLook(nextLook);
      if (toastText) showInlineToast(toastText);
    } else {
      setCommittedLook(nextLook);
      setPreviewLook(null);
      if (toastText) showInlineToast(toastText);
    }
  }

  function handleSelectTemplate(template: CharacterTemplate) {
    cancelInFlightPolish();
    trackProcess('PW_CHAR_TYPE', { templateId: template.id, species: template.species });
    selectOrPreviewLook(
      {
        source: 'Template',
        imageUrl: template.imageUrl,
        spriteUrl: '',
        sketch: '',
        templateId: template.id,
        species: template.species,
      },
      isEditing ? `Previewing ${template.name} — tap Apply Look to use it.` : undefined,
    );
  }

  function handleSurpriseTemplate() {
    const pool = CHARACTER_TEMPLATES.filter((t) => t.id !== displayedLook.templateId);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? CHARACTER_TEMPLATES[0];
    if (activeCategory !== 'all' && !pick.categories.includes(activeCategory)) {
      const nextCat = pick.categories.includes('popular') ? 'popular' : pick.categories[0];
      setActiveCategory(nextCat);
    }
    handleSelectTemplate(pick);
    requestAnimationFrame(() => {
      tplScrollRef.current
        ?.querySelector<HTMLElement>(`[data-template-id="${pick.id}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    showInlineToast(`Picked ${pick.name}!`);
  }

  function getCanvasPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  }

  function pushUndoSnapshot() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    strokesRef.current.push({ image: canvas.toDataURL('image/png'), hasDrawing: hasDrawnRef.current });
    if (strokesRef.current.length > 30) strokesRef.current.shift();
    setCanUndo(strokesRef.current.length > 0);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    cancelInFlightPolish();
    syncCanvasSize();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    pushUndoSnapshot();
    drawingRef.current = true;
    canvas.setPointerCapture(e.pointerId);
    const point = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (drawTool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 20;
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      if (hasDrawnRef.current) hasUnappliedDrawingRef.current = true;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = 5;
      ctx.strokeStyle = drawColor;
      setDrawnState(true);
      hasUnappliedDrawingRef.current = true;
    }
    ctx.lineTo(point.x + 0.01, point.y + 0.01);
    ctx.stroke();
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const point = getCanvasPoint(e);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    if (drawTool === 'pencil') {
      setDrawnState(true);
      hasUnappliedDrawingRef.current = true;
    }
  }

  function handlePointerEnd() {
    drawingRef.current = false;
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) ctx.globalCompositeOperation = 'source-over';
  }

  function handleUndo() {
    cancelInFlightPolish();
    const previous = strokesRef.current.pop();
    setCanUndo(strokesRef.current.length > 0);
    if (!previous) return;
    trackProcess('REV_DRAW_UNDO', () => ({
      beforeSketch: canvasRef.current?.toDataURL('image/png'),
      targetId: initial?.id || 'new-character',
    }));
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawAspectContained(
        ctx,
        img,
        img.naturalWidth || canvas.width,
        img.naturalHeight || canvas.height,
        canvas.width,
        canvas.height,
      );
      setDrawnState(previous.hasDrawing);
      hasUnappliedDrawingRef.current = previous.hasDrawing;
    };
    img.src = previous.image;
  }

  function handleClearCanvas() {
    cancelInFlightPolish();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const before = canvas.toDataURL('image/png');
    pushUndoSnapshot();
    trackProcess('REV_DRAW_CLEAR', { beforeSketch: before, targetId: initial?.id || 'new-character' });
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setDrawnState(false);
    hasUnappliedDrawingRef.current = false;
  }

  function handleSampleSketch() {
    cancelInFlightPolish();
    syncCanvasSize();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    pushUndoSnapshot();
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const unit = Math.min(w, h) / 210;

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Friendly storybook fox outline scaled proportionally to the dynamic canvas
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = Math.max(4, 5 * unit);
    ctx.beginPath();
    ctx.arc(cx, cy - 30 * unit, 34 * unit, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - 28 * unit, cy - 52 * unit);
    ctx.lineTo(cx - 34 * unit, cy - 82 * unit);
    ctx.lineTo(cx - 9 * unit, cy - 60 * unit);
    ctx.moveTo(cx + 28 * unit, cy - 52 * unit);
    ctx.lineTo(cx + 34 * unit, cy - 82 * unit);
    ctx.lineTo(cx + 9 * unit, cy - 60 * unit);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(cx, cy + 38 * unit, 30 * unit, 36 * unit, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = Math.max(5, 6 * unit);
    ctx.beginPath();
    ctx.moveTo(cx - 26 * unit, cy + 4 * unit);
    ctx.quadraticCurveTo(cx, cy + 14 * unit, cx + 26 * unit, cy + 4 * unit);
    ctx.stroke();

    ctx.strokeStyle = '#2c241b';
    ctx.fillStyle = '#2c241b';
    ctx.lineWidth = Math.max(3, 4 * unit);
    ctx.beginPath();
    ctx.arc(cx - 12 * unit, cy - 34 * unit, 3.2 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 12 * unit, cy - 34 * unit, 3.2 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 9 * unit, cy - 20 * unit);
    ctx.quadraticCurveTo(cx, cy - 12 * unit, cx + 9 * unit, cy - 20 * unit);
    ctx.stroke();

    setDrawnState(true);
    hasUnappliedDrawingRef.current = true;
    showInlineToast('Sketch ready — tap "Use My Drawing" or "AI Polish"!');
  }

  function buildCurrentDrawingLook(): CharacterLook | null {
    if (!hasDrawnRef.current || !canvasRef.current) return null;
    const transparentPng = exportTrimmedTransparentPng(canvasRef.current);
    return {
      source: 'My Drawing',
      imageUrl: transparentPng,
      spriteUrl: '',
      sketch: canvasRef.current.toDataURL('image/png'),
      species: initial?.species || '',
    };
  }

  function handleUseMyDrawing() {
    cancelInFlightPolish();
    const drawingLook = buildCurrentDrawingLook();
    if (!drawingLook) {
      showInlineToast('Draw something first, or tap "Try sample sketch"!');
      return;
    }
    hasUnappliedDrawingRef.current = false;
    selectOrPreviewLook(
      drawingLook,
      isEditing
        ? 'Previewing your drawing — tap Apply Look to use it.'
        : 'Applied your original transparent drawing!',
    );
  }

  async function handleAiPolish() {
    if (polishPendingRef.current || savePendingRef.current) return;
    if (!hasDrawnRef.current || !canvasRef.current) {
      showInlineToast('Draw a quick sketch first so AI can polish it!');
      return;
    }
    cancelInFlightPolish();
    const requestSeq = ++selectionSeqRef.current;
    const controller = new AbortController();
    polishAbortRef.current = controller;
    polishPendingRef.current = true;
    setPolishing(true);
    setError('');
    try {
      const rawTransparentPng = canvasRef.current.toDataURL('image/png');
      const aiInputSketch = compositeSketchForAi(canvasRef.current);
      const description = [
        trimmedName ? `Name: ${trimmedName}` : '',
        'Turn this student sketch into a charming full-body children’s storybook character.',
      ]
        .filter(Boolean)
        .join('; ');
      const r = await api(
        '/api/ai',
        {
          kind: 'image',
          elementType: 'character',
          species: initial?.species || 'Character',
          sketch: aiInputSketch,
          description,
        },
        { signal: controller.signal },
      );
      if (!isPolishResultFresh(requestSeq, selectionSeqRef.current, controller.signal.aborted)) {
        return;
      }
      setHasPolished(true);
      hasUnappliedDrawingRef.current = false;
      selectOrPreviewLook(
        {
          source: 'AI Polished',
          imageUrl: r.imageUrl,
          spriteUrl: r.spriteUrl || '',
          sketch: rawTransparentPng,
          species: initial?.species || '',
        },
        isEditing
          ? 'Previewing AI polish — tap Apply Look to use it.'
          : 'AI polished your sketch! Tap "Use My Drawing" anytime to switch back.',
      );
      if (r.spriteStatus === 'failed') {
        setError('Your polished portrait is ready! You can save it and retry the transparent cutout on the drama stage.');
      }
    } catch (e) {
      const isAbort =
        controller.signal.aborted ||
        (e instanceof Error && e.name === 'AbortError') ||
        !isPolishResultFresh(requestSeq, selectionSeqRef.current, false);
      if (isAbort) return;
      setError((e as Error).message);
    } finally {
      if (polishAbortRef.current === controller) {
        polishAbortRef.current = null;
        polishPendingRef.current = false;
        setPolishing(false);
      }
    }
  }

  function handleApplyEditLook() {
    cancelInFlightPolish();
    if (!previewLook) return;
    setCommittedLook(previewLook);
    setPreviewLook(null);
    showInlineToast('New look applied — click Save Changes to keep it.');
  }

  function handleKeepCurrentLook() {
    cancelInFlightPolish();
    setPreviewLook(null);
    showInlineToast('Kept your current portrait.');
  }

  function handleRandomName() {
    const nextName = pickRandomCharacterName(existingNames, name);
    setName(nextName);
    setNamePrompted(false);
    setNameShake(false);
  }

  async function handleSave() {
    if (savePendingRef.current || polishPendingRef.current) return;
    if (!trimmedName) {
      setNamePrompted(true);
      setNameShake(false);
      requestAnimationFrame(() => {
        setNameShake(true);
        nameInputRef.current?.focus();
      });
      showInlineToast('Give your character a name first, or tap Random Name.');
      return;
    }

    const pendingDrawingLook =
      mode === 'draw' && hasUnappliedDrawingRef.current ? buildCurrentDrawingLook() : null;
    const lookToSave = resolveLookForSave({
      committedLook,
      mode,
      hasUnappliedDrawing: hasUnappliedDrawingRef.current,
      pendingDrawingLook,
    });
    if (lookToSave !== committedLook) {
      setCommittedLook(lookToSave);
      setPreviewLook(null);
      hasUnappliedDrawingRef.current = false;
    }

    savePendingRef.current = true;
    creationKeyRef.current ||= crypto.randomUUID();
    setSaving(true);
    setError('');
    try {
      const payload = buildCharacterSavePayload({
        initial,
        name: trimmedName,
        committedLook: lookToSave,
      });
      const r = await api('/api/data', {
        action: 'saveCharacter',
        creationKey: creationKeyRef.current,
        character: payload,
      });
      await onSaved(r.character);
    } catch (e) {
      savePendingRef.current = false;
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const badgeLabel = previewLook ? `Preview · ${previewLook.source}` : committedLook.source;
  const badgeClass =
    'cw-card-badge' +
    (previewLook ? ' preview' : displayedLook.source === 'AI Polished' ? ' ai' : '');
  const previewSrc = displayedLook.spriteUrl || displayedLook.imageUrl;

  return (
    <div className="cw-studio" data-testid="character-studio-v4">
      {/* Slim Single-Row Header */}
      <div className="cw-topbar">
        <button
          type="button"
          className="cw-back-btn"
          onClick={() => {
            cancelInFlightPolish();
            onCancel();
          }}
          disabled={saving}
        >
          <ArrowLeftIcon size={15} />
          <span>{studioBackLabel(context, isEditing)}</span>
        </button>

        <div className="cw-mode-switch" role="tablist" aria-label="Character creation mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'templates'}
            className={`cw-mode-tab ${mode === 'templates' ? 'active' : ''}`}
            onClick={() => setMode('templates')}
          >
            <CharactersPickIcon size={16} />
            <span>Pick a Character</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'draw'}
            className={`cw-mode-tab ${mode === 'draw' ? 'active' : ''}`}
            onClick={() => setMode('draw')}
          >
            <PencilDrawIcon size={16} />
            <span>Draw &amp; AI Polish</span>
          </button>
        </div>

        <span className={`cw-top-right ${isEditing ? 'is-edit' : ''}`}>
          {isEditing ? 'Editing Card' : context === 'drama' ? 'Drama Stage' : 'Story Cast'}
        </span>
      </div>

      {/* Main 2-Column Full-Viewport Stage */}
      <div className="cw-main">
        {/* LEFT PANEL */}
        <section
          className="cw-left-panel"
          aria-label={mode === 'templates' ? 'Character templates' : 'Drawing canvas'}
        >
          {/* Mode 1: Pick a Character */}
          <div className="cw-templates-wrap" hidden={mode !== 'templates'}>
            <div className="cw-cat-bar">
              <div className="cw-cats" role="tablist" aria-label="Character categories">
                {TEMPLATE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={activeCategory === cat.id}
                    className={`cw-cat-pill ${activeCategory === cat.id ? 'active' : ''}`}
                    onClick={() => handleSelectCategory(cat.id)}
                  >
                    <CategoryIcon category={cat.id} size={14} />
                    <span>{cat.label}</span>
                  </button>
                ))}
              </div>
              <button type="button" className="cw-dice-btn" onClick={handleSurpriseTemplate}>
                <DiceRandomIcon size={15} />
                <span>Surprise</span>
              </button>
            </div>

            <div className="cw-tpl-scroll-shell">
              <div
                ref={tplScrollRef}
                className="cw-tpl-scroll"
                onScroll={updateTemplateScrollCue}
                tabIndex={0}
                aria-label="Scrollable character templates"
              >
                <div className="cw-tpl-grid">
                  {templates.map((template) => {
                    const selected =
                      displayedLook.source === 'Template' && displayedLook.templateId === template.id;
                    return (
                      <button
                        key={template.id}
                        type="button"
                        data-template-id={template.id}
                        className={`cw-tpl-card ${selected ? 'selected' : ''}`}
                        aria-pressed={selected}
                        onClick={() => handleSelectTemplate(template)}
                      >
                        {selected && (
                          <span className="cw-tpl-check" aria-hidden="true">
                            <CheckIcon size={12} />
                          </span>
                        )}
                        <div className="cw-tpl-art">
                          <img
                            src={template.imageUrl}
                            alt={template.name}
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                          />
                        </div>
                        <div className="cw-tpl-name">{template.name}</div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    className="cw-tpl-card draw-tile"
                    onClick={() => setMode('draw')}
                  >
                    <div className="cw-draw-tile-icon" aria-hidden="true">
                      <PencilDrawIcon size={28} />
                    </div>
                    <div className="cw-tpl-name">Draw My Own</div>
                  </button>
                </div>
              </div>
              <div
                className={`cw-tpl-scroll-fade ${canScrollMore ? 'visible' : ''}`}
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Mode 2: Draw & AI Polish (kept mounted so drawings persist across tab switches) */}
          <div className="cw-draw-wrap" hidden={mode !== 'draw'}>
            <div className="cw-draw-bar">
              <div className="cw-tools">
                <button
                  type="button"
                  className={`cw-tool ${drawTool === 'pencil' ? 'active' : ''}`}
                  data-process-code="PW_DRAW_TOOL"
                  aria-pressed={drawTool === 'pencil'}
                  onClick={() => setDrawTool('pencil')}
                >
                  <PencilDrawIcon size={15} />
                  <span>Draw</span>
                </button>
                <button
                  type="button"
                  className={`cw-tool ${drawTool === 'eraser' ? 'active' : ''}`}
                  data-process-code="PW_DRAW_TOOL"
                  aria-pressed={drawTool === 'eraser'}
                  onClick={() => setDrawTool('eraser')}
                >
                  <EraserToolIcon size={15} />
                  <span>Erase</span>
                </button>
                <button
                  type="button"
                  className="cw-tool"
                  disabled={!canUndo}
                  onClick={handleUndo}
                  aria-label="Undo drawing"
                >
                  <UndoToolIcon size={15} />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  className="cw-tool"
                  onClick={handleClearCanvas}
                  aria-label="Clear drawing"
                >
                  <TrashClearIcon size={15} />
                  <span>Clear</span>
                </button>
              </div>

              <div className="cw-swatches" role="group" aria-label="Pencil colours">
                {DRAW_SWATCHES.map((swatch) => (
                  <button
                    key={swatch.color}
                    type="button"
                    className={`cw-swatch ${drawTool === 'pencil' && drawColor === swatch.color ? 'active' : ''}`}
                    style={{ background: swatch.color }}
                    aria-label={`${swatch.label} colour`}
                    aria-pressed={drawTool === 'pencil' && drawColor === swatch.color}
                    onClick={() => {
                      setDrawColor(swatch.color);
                      setDrawTool('pencil');
                      trackProcess('PW_DRAW_TOOL', { tool: 'pencil', color: swatch.color });
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="cw-canvas-box" ref={canvasBoxRef}>
              <canvas
                ref={canvasRef}
                width={DEFAULT_CANVAS_WIDTH}
                height={DEFAULT_CANVAS_HEIGHT}
                className="cw-draw-canvas"
                aria-label="Draw your character"
                data-process-sketch="true"
                data-process-tool={drawTool}
                data-process-color={drawColor}
                data-process-target={initial?.id || 'new-character'}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={handlePointerEnd}
              />
              {!hasDrawn && (
                <div className="cw-canvas-hint">
                  <PencilDrawIcon size={24} />
                  <span>Draw your character here…</span>
                </div>
              )}
              <button type="button" className="cw-sample-pill" onClick={handleSampleSketch}>
                <SparkleMagicIcon size={13} />
                <span>Try sample sketch</span>
              </button>
            </div>

            <div className="cw-draw-btns">
              <button
                type="button"
                className="cw-btn-raw"
                disabled={polishing || saving}
                onClick={handleUseMyDrawing}
              >
                <ArtworkFrameIcon size={16} />
                <span>Use My Drawing</span>
              </button>
              <button
                type="button"
                className="cw-btn-ai"
                disabled={polishing || saving}
                onClick={() => void handleAiPolish()}
              >
                {polishing ? (
                  <>
                    <SpinnerIcon size={15} />
                    <span>Polishing…</span>
                  </>
                ) : hasPolished ? (
                  <>
                    <RefreshPolishIcon size={15} />
                    <span>Re-polish</span>
                  </>
                ) : (
                  <>
                    <SparkleMagicIcon size={15} />
                    <span>AI Polish</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT PANEL: Unified Live Character Card */}
        <section className="cw-card" aria-label="Character preview card">
          <span className={badgeClass}>{badgeLabel}</span>

          <div className="cw-stage">
            <div className="cw-stage-shadow" aria-hidden="true" />
            <div className="cw-stage-art">
              {previewSrc ? (
                <img
                  src={previewSrc}
                  alt={trimmedName || 'Character preview'}
                  decoding="async"
                  draggable={false}
                />
              ) : null}
            </div>
          </div>

          {isEditing && previewLook && (
            <div className="cw-edit-apply-bar">
              <button type="button" className="cw-apply-btn" onClick={handleApplyEditLook}>
                <CheckIcon size={14} />
                <span>Apply Look</span>
              </button>
              <button type="button" className="cw-keep-btn" onClick={handleKeepCurrentLook}>
                Keep Current
              </button>
            </div>
          )}

          <div className="cw-inline-name-wrap">
            <div className="cw-name-bar">
              <input
                ref={nameInputRef}
                type="text"
                aria-label="Character name"
                className={`cw-name-input ${nameShake ? 'shake' : ''}`}
                placeholder="Name me..."
                value={name}
                maxLength={80}
                onAnimationEnd={() => setNameShake(false)}
                onChange={(e) => {
                  setName(e.target.value);
                  if (e.target.value.trim()) setNamePrompted(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSave();
                  }
                }}
              />
              <button
                type="button"
                className="cw-rand-icon-btn"
                title="Random Name"
                aria-label="Random Name"
                onClick={handleRandomName}
              >
                <DiceRandomIcon size={20} />
              </button>
            </div>

            <div className="cw-name-meta" role="status">
              {namePrompted && !trimmedName ? (
                <span className="cw-prompt-needed">
                  Give your character a name first, or tap the dice!
                </span>
              ) : isDuplicate ? (
                <span className="cw-warn">
                  <WarningBadgeIcon size={14} />
                  <span>&ldquo;{trimmedName}&rdquo; is already in your story</span>
                </span>
              ) : isEditing && previewLook ? (
                <span>Preview only — tap Apply Look to replace portrait</span>
              ) : trimmedName ? (
                <span>
                  {isEditing
                    ? 'Ready to save changes'
                    : context === 'drama'
                      ? 'Ready for your drama stage!'
                      : 'Ready to start writing!'}
                </span>
              ) : (
                <>
                  <span>Tap</span>
                  <DiceRandomIcon size={14} />
                  <span>for a random name</span>
                </>
              )}
            </div>
          </div>

          {error && (
            <p role="alert" className="cw-error">
              {error}
            </p>
          )}

          <button
            type="button"
            className={`cw-save-btn ${!trimmedName ? 'needs-name' : ''}`}
            disabled={saving || polishing}
            onClick={() => void handleSave()}
          >
            <span>{saving ? 'Saving…' : studioPrimaryCta(context, isEditing)}</span>
            {!saving && !isEditing && <ArrowRightIcon size={17} />}
          </button>
        </section>
      </div>

      <div className={`cw-toast ${toastMsg ? 'show' : ''}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}
