import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type * as Y from 'yjs';
import { escKey, getMetaValue, observeMetaKeys } from '@book/editor/index.js';
import { setMeta } from '../book/hooks';
import { useLocale } from '../i18n/LocaleProvider';
import type { UiKey } from '../i18n/strings';
import { previewIfLoaded } from '../preview/preview';
import { Icon } from '../shell/Icon';
import { applyTextEdit, editorText } from './insert';
import {
  applyInlineTracking,
  INLINE_TRACKING_BY_KEY,
  INLINE_TRACKING_STEPS,
  inspectSelectionTracking,
  TITLE_TRACKING_BY_KEY,
  TITLE_TRACKING_STEPS,
  type BookKerning,
  type InlineTrackKey,
  type SelectionTrackInfo,
  type TitleTrackKey,
} from './inlineTracking';

export type { BookKerning, InlineTrackKey, TitleTrackKey };

/* Writer's toolbar Kerning & tracking control: shown when Project Settings enables
   meta.kerningToolbar. Combines:
   1. Live Heading specimen showing optical kerning + chapter heading tracking
   2. Optical kerning switch (theme.kerning: "on" | "off", matching BEUK:finetune)
   3. Chapter headings tracking (theme.titleTracking: tight | standard | open | wide)
   4. Selected text inline tracking (Tight / Snug / Open / Wide / Display / Clear) */

const VALID_TITLE_TRACKS = new Set<string>(['tight', 'standard', 'open', 'wide']);

export type KerningState = {
  /** Project Settings toggle: whether the Kerning button is shown on the writer's toolbar. */
  toolbarOn: boolean;
  /** Book-wide optical kerning (theme.kerning === 'off' ? 'off' : 'on'). */
  kerning: BookKerning;
  /** Book-wide chapter title tracking (theme.titleTracking). */
  titleTracking: TitleTrackKey;
  /** Book heading font family name if configured. */
  headFont: string;
};

function readKerningState(ydoc: Y.Doc | null): KerningState {
  if (!ydoc) return { toolbarOn: false, kerning: 'on', titleTracking: 'standard', headFont: '' };
  const meta = getMetaValue(ydoc, 'meta') as { kerningToolbar?: unknown } | undefined;
  const theme = getMetaValue(ydoc, 'theme') as { kerning?: unknown; titleTracking?: unknown; headFont?: unknown } | undefined;
  const rawTrack = typeof theme?.titleTracking === 'string' && VALID_TITLE_TRACKS.has(theme.titleTracking) ? (theme.titleTracking as TitleTrackKey) : 'standard';
  return {
    toolbarOn: meta?.kerningToolbar === true,
    kerning: theme?.kerning === 'off' ? 'off' : 'on',
    titleTracking: rawTrack,
    headFont: typeof theme?.headFont === 'string' ? theme.headFont : '',
  };
}

export function useKerningState(ydoc: Y.Doc | null): KerningState {
  const [state, setState] = useState<KerningState>(() => readKerningState(ydoc));
  useEffect(() => {
    setState(readKerningState(ydoc));
    if (!ydoc) return;
    return observeMetaKeys(ydoc, (keys) => {
      if (keys.has('meta') || keys.has('theme')) {
        const next = readKerningState(ydoc);
        setState((cur) =>
          cur.toolbarOn === next.toolbarOn && cur.kerning === next.kerning && cur.titleTracking === next.titleTracking && cur.headFont === next.headFont ? cur : next,
        );
      }
    });
  }, [ydoc]);
  return state;
}

/** Update theme.kerning in Yjs (matching BEUK:finetune: "on" removes the key so untouched defaults stay clean). */
export function setBookKerning(ydoc: Y.Doc, value: BookKerning): void {
  const cur = (getMetaValue(ydoc, 'theme') as Record<string, unknown> | undefined) ?? {};
  const currentVal: BookKerning = cur.kerning === 'off' ? 'off' : 'on';
  if (currentVal === value) return;
  const next: Record<string, unknown> = { ...cur };
  if (value === 'off') next.kerning = 'off';
  else delete next.kerning;
  ydoc.transact(() => {
    setMeta(ydoc, 'theme', next as never);
    setMeta(ydoc, 'activePreset', null as never);
  }, 'kerning-toolbar');
}

/** Update theme.titleTracking in Yjs (matching BEUK:finetune: "standard" removes the key so untouched defaults stay clean). */
export function setBookTitleTracking(ydoc: Y.Doc, value: TitleTrackKey): void {
  const cur = (getMetaValue(ydoc, 'theme') as Record<string, unknown> | undefined) ?? {};
  const currentVal: TitleTrackKey = typeof cur.titleTracking === 'string' && VALID_TITLE_TRACKS.has(cur.titleTracking) ? (cur.titleTracking as TitleTrackKey) : 'standard';
  if (currentVal === value) return;
  const next: Record<string, unknown> = { ...cur };
  if (value === 'standard') delete next.titleTracking;
  else next.titleTracking = value;
  ydoc.transact(() => {
    setMeta(ydoc, 'theme', next as never);
    setMeta(ydoc, 'activePreset', null as never);
  }, 'kerning-toolbar');
  const pv = previewIfLoaded();
  if (pv && typeof pv.api.pvShowTitle === 'function') pv.api.pvShowTitle();
}

function useSectionTitle(sectionMap: Y.Map<unknown> | null): string {
  const read = () => {
    if (!sectionMap) return '';
    const v = sectionMap.get(escKey('title'));
    return typeof v === 'string' ? v.trim() : '';
  };
  const [title, setTitle] = useState(read);
  useEffect(() => {
    setTitle(read());
    if (!sectionMap) return;
    const on = () => setTitle(read());
    sectionMap.observe(on);
    return () => sectionMap.unobserve(on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionMap]);
  return title;
}

const EMPTY_SEL: SelectionTrackInfo = {
  hasSelection: false,
  selectedChars: 0,
  enclosing: null,
  activeStep: null,
  hasTrackedInside: false,
  canApply: false,
  canClear: false,
};

function useSelectionTrackInfo(editor: Editor | null, active: boolean): SelectionTrackInfo {
  const read = (): SelectionTrackInfo => {
    if (!editor || editor.isDestroyed) return EMPTY_SEL;
    return inspectSelectionTracking(editorText(editor));
  };
  const [info, setInfo] = useState<SelectionTrackInfo>(read);
  useEffect(() => {
    if (!active || !editor || editor.isDestroyed) {
      setInfo(EMPTY_SEL);
      return;
    }
    const sync = () => {
      const next = read();
      setInfo((cur) =>
        cur.hasSelection === next.hasSelection &&
        cur.selectedChars === next.selectedChars &&
        cur.activeStep === next.activeStep &&
        cur.canApply === next.canApply &&
        cur.canClear === next.canClear &&
        cur.hasTrackedInside === next.hasTrackedInside
          ? cur
          : next,
      );
    };
    sync();
    editor.on('selectionUpdate', sync);
    editor.on('transaction', sync);
    return () => {
      editor.off('selectionUpdate', sync);
      editor.off('transaction', sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, active]);
  return info;
}

const TITLE_STEP_LABEL: Readonly<Record<TitleTrackKey, UiKey>> = {
  tight: 'type.titleSpacingTight',
  standard: 'type.titleSpacingStandard',
  open: 'type.titleSpacingOpen',
  wide: 'type.titleSpacingWide',
};

const INLINE_STEP_LABEL: Readonly<Record<InlineTrackKey, UiKey>> = {
  tight: 'type.titleSpacingTight',
  snug: 'next.kerning.stepSnug',
  open: 'type.titleSpacingOpen',
  wide: 'type.titleSpacingWide',
  display: 'next.kerning.stepDisplay',
};

type Props = {
  ydoc: Y.Doc | null;
  editor?: Editor | null;
  sectionMap?: Y.Map<unknown> | null;
};

export function KerningButton({ ydoc, editor = null, sectionMap = null }: Props) {
  const { t } = useLocale();
  const { toolbarOn, kerning, titleTracking, headFont } = useKerningState(ydoc);
  const sectionTitle = useSectionTitle(sectionMap);
  const [open, setOpen] = useState(false);
  const selInfo = useSelectionTrackInfo(editor, open);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toolbarOn) setOpen(false);
  }, [toolbarOn]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (wrapRef.current && target && !wrapRef.current.contains(target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !btnRef.current || !popRef.current) return;
    const br = btnRef.current.getBoundingClientRect();
    const pop = popRef.current;
    const pw = pop.offsetWidth || 356;
    const ph = pop.offsetHeight || 420;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(8, Math.min(br.left, vw - pw - 8));
    const top = Math.min(br.bottom + 6, Math.max(8, vh - ph - 8));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }, [open]);

  if (!toolbarOn || !ydoc) return null;

  const stateLabel = t(kerning === 'off' ? 'type.kerningOff' : 'type.kerningOn');
  const activeHeadingStep = TITLE_TRACKING_BY_KEY[titleTracking];
  const specimenTitle = sectionTitle || t('next.kerning.fallbackTitle');
  const specimenFont = headFont ? `"${headFont}", "EB Garamond", Georgia, serif` : '"EB Garamond", Georgia, serif';
  const modified = kerning === 'off' || titleTracking !== 'standard';

  const applySelectionTrack = (action: InlineTrackKey | 'clear') => {
    if (!editor || editor.isDestroyed) return;
    const next = applyInlineTracking(editorText(editor), action);
    if (!next) return;
    applyTextEdit(editor, next);
    editor.view.focus();
  };

  const selectedStatus = selInfo.activeStep
    ? t('next.kerning.trackedState', {
        label: t(INLINE_STEP_LABEL[selInfo.activeStep]),
        em: INLINE_TRACKING_BY_KEY[selInfo.activeStep].emLabel,
      })
    : selInfo.canApply
      ? t('next.kerning.selectedCount', { n: selInfo.selectedChars })
      : t('next.kerning.highlightHint');

  return (
    <div className="kn-wrap" ref={wrapRef}>
      <button
        ref={btnRef}
        type="button"
        className={'tool-btn kn-trigger' + (open || modified ? ' is-open' : '')}
        id="btnKerning"
        data-collapse={3}
        data-kerning={kerning}
        data-title-tracking={titleTracking}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-pressed={open || modified}
        title={t('next.kerning.title', { state: stateLabel })}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="kn-av" aria-hidden="true">
          AV
        </span>
        <span className="tl">{t('next.kerning.btnLabel')}</span>
      </button>

      {open && (
        <div
          className="cp-pop kn-pop"
          id="knPop"
          role="dialog"
          aria-label={t('next.kerning.popTitle')}
          ref={popRef}
          onMouseDown={(e) => {
            // Keep the writer's chapter selection intact when clicking controls inside the popover
            e.preventDefault();
          }}
        >
          <div className="kn-head">
            <h3 className="kn-title">{t('next.kerning.popTitle')}</h3>
            <button
              type="button"
              className="kn-close"
              id="knClose"
              aria-label={t('next.kerning.close')}
              onClick={() => {
                setOpen(false);
                btnRef.current?.focus();
              }}
            >
              <Icon name="X" />
            </button>
          </div>

          <div className="kn-specimen-card">
            <div className="kn-specimen-top">
              <span className="kn-specimen-lab">{t('next.kerning.specimenLabel')}</span>
              <span className="kn-specimen-readout" id="knSpecimenReadout">
                {t('next.kerning.specimenReadout', { state: stateLabel, em: activeHeadingStep.emLabel })}
              </span>
            </div>
            <div
              className="kn-specimen"
              data-kerning={kerning}
              data-title-tracking={titleTracking}
              style={{
                fontFamily: specimenFont,
                letterSpacing: activeHeadingStep.em === 0 ? '0em' : `${activeHeadingStep.em}em`,
              }}
            >
              AV · To · Wa — {specimenTitle}
            </div>
          </div>

          <div className="kn-sec kn-optical-row">
            <div className="kn-optical-copy">
              <span className="kn-sec-h">{t('next.kerning.opticalLabel')}</span>
              <span className="kn-sec-sub">{t('next.kerning.opticalDesc')}</span>
            </div>
            <div className="kn-switch-wrap">
              <button
                type="button"
                role="switch"
                id="knOpticalSwitch"
                className={'kn-switch' + (kerning === 'on' ? ' is-on' : '')}
                aria-checked={kerning === 'on'}
                aria-label={t('next.kerning.opticalLabel')}
                data-kn-opt={kerning === 'on' ? 'off' : 'on'}
                onClick={() => setBookKerning(ydoc, kerning === 'on' ? 'off' : 'on')}
              >
                <span className="kn-switch-thumb" aria-hidden="true" />
              </button>
              <span className="kn-switch-val">{stateLabel}</span>
            </div>
          </div>

          <div className="kn-sec">
            <div className="kn-sec-row">
              <span className="kn-sec-h">{t('next.kerning.headingsLabel')}</span>
            </div>
            <div className="kn-grid-4" role="group" aria-label={t('next.kerning.headingsLabel')}>
              {TITLE_TRACKING_STEPS.map((step) => {
                const isActive = titleTracking === step.key;
                return (
                  <button
                    key={step.key}
                    type="button"
                    className={'kn-tile' + (isActive ? ' is-active' : '')}
                    data-kn-heading={step.key}
                    aria-pressed={isActive}
                    onClick={() => setBookTitleTracking(ydoc, step.key)}
                  >
                    <span className="kn-tile-name">{t(TITLE_STEP_LABEL[step.key])}</span>
                    <span className="kn-tile-em">{step.emLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="kn-sec">
            <div className="kn-sec-row">
              <span className="kn-sec-h">{t('next.kerning.selectedLabel')}</span>
              <span className="kn-sec-hint" id="knSelectedHint">
                {selectedStatus}
              </span>
            </div>
            <div className="kn-grid-3" role="group" aria-label={t('next.kerning.selectedLabel')}>
              {INLINE_TRACKING_STEPS.map((step) => {
                const isActive = selInfo.activeStep === step.key;
                return (
                  <button
                    key={step.key}
                    type="button"
                    className={'kn-tile' + (isActive ? ' is-active' : '')}
                    data-kn-track={step.key}
                    aria-pressed={isActive}
                    disabled={!selInfo.canApply}
                    onClick={() => applySelectionTrack(step.key)}
                  >
                    <span className="kn-tile-name">{t(INLINE_STEP_LABEL[step.key])}</span>
                    <span className="kn-tile-em">{step.emLabel}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className="kn-tile kn-tile-clear"
                data-kn-track="clear"
                disabled={!selInfo.canClear}
                onClick={() => applySelectionTrack('clear')}
              >
                <span className="kn-tile-name">{t('next.kerning.clear')}</span>
                <span className="kn-tile-em">{t('next.kerning.reset')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
