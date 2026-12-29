'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Home,
  Maximize2,
  Minimize2,
  Moon,
  Move,
  OctagonX,
  Pin,
  PinOff,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ZevaRobot } from './ZevaRobot';
import {
  clampOverlayPosition,
  computeRoamWaypoint,
  getHomeOverlayPosition,
  getMovementTransitionMs,
} from './ZevaMotionController';
import type { ZevaRobotConfig, ZevaState } from '@/lib/zeva-spec';
import type { ZevaActivityId } from '@/lib/zeva-emotion';
import type { ZevaMessage } from '@/lib/zeva-conversations';

export interface ZevaRobotOverlayProps {
  visible: boolean;
  state: ZevaState;
  activity?: ZevaActivityId | null;
  statusLabel: string;
  config: ZevaRobotConfig;
  isMuted: boolean;
  isSleeping: boolean;
  audioLevelRef?: React.MutableRefObject<number>;
  recentMessages: ZevaMessage[];
  onClose: () => void;
  onOpenChat: () => void;
  onToggleMute: () => void;
  onToggleSleep: () => void;
  onToggleMovement: () => void;
  onEmergencyStop: () => void;
  onUpdateConfig: (patch: Partial<ZevaRobotConfig>) => void;
  onWave: () => void;
}

export function ZevaRobotOverlay({
  visible,
  state,
  activity = null,
  statusLabel,
  config,
  isMuted,
  isSleeping,
  audioLevelRef,
  recentMessages,
  onClose,
  onOpenChat,
  onToggleMute,
  onToggleSleep,
  onToggleMovement,
  onEmergencyStop,
  onUpdateConfig,
  onWave,
}: ZevaRobotOverlayProps) {
  const [minimized, setMinimized] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 24, y: 120 });

  const dragOffsetRef = useRef({ dx: 0, dy: 0 });
  const roamStepRef = useRef(0);
  const homeRef = useRef<{ x: number; y: number }>({ x: 24, y: 120 });
  const widgetWidth = minimized ? 76 : showDrawer ? 340 : 196;
  const widgetHeight = minimized ? 76 : 204;

  // Initialize safely inside viewport bounds
  useEffect(() => {
    if (!visible) return;
    const t = window.setTimeout(() => {
      const vp = { width: window.innerWidth, height: window.innerHeight };
      const size = { width: widgetWidth, height: widgetHeight };
      const initial = config.overlayPosition
        ? clampOverlayPosition(config.overlayPosition, size, vp)
        : getHomeOverlayPosition(size, vp);
      homeRef.current = initial;
      setPos(initial);
    }, 0);
    return () => window.clearTimeout(t);
  }, [visible, widgetWidth, widgetHeight, config.overlayPosition]);

  // Keep inside viewport on window resize
  useEffect(() => {
    if (!visible) return;
    const onResize = () => {
      const vp = { width: window.innerWidth, height: window.innerHeight };
      const size = { width: widgetWidth, height: widgetHeight };
      setPos((prev) => clampOverlayPosition(prev, size, vp));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [visible, widgetWidth, widgetHeight]);

  // Free roaming path when enabled (strictly UI widget motion, never moves OS mouse)
  useEffect(() => {
    if (
      !visible ||
      !config.freeMovement ||
      config.reducedMotion ||
      isSleeping ||
      dragging ||
      minimized ||
      showDrawer ||
      config.motionMode === 'focus' ||
      config.motionMode === 'stationary' ||
      config.motionMode === 'sleep'
    ) {
      return undefined;
    }

    const modeSpec =
      config.motionMode === 'energetic'
        ? 2800
        : config.motionMode === 'playful'
        ? 4200
        : config.motionMode === 'calm'
        ? 9500
        : 6800;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      roamStepRef.current += 1;
      const vp = { width: window.innerWidth, height: window.innerHeight };
      const size = { width: widgetWidth, height: widgetHeight };
      const next = computeRoamWaypoint(homeRef.current, config.motionMode, roamStepRef.current, size, vp);
      setPos(next);
    }, Math.round(modeSpec / Math.max(0.5, config.movementSpeed)));

    return () => window.clearInterval(timer);
  }, [
    visible,
    config.freeMovement,
    config.reducedMotion,
    config.motionMode,
    config.movementSpeed,
    isSleeping,
    dragging,
    minimized,
    showDrawer,
    widgetWidth,
    widgetHeight,
  ]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragOffsetRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }, [pos.x, pos.y]);

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging) return;
      const vp = { width: window.innerWidth, height: window.innerHeight };
      const size = { width: widgetWidth, height: widgetHeight };
      const next = clampOverlayPosition(
        { x: e.clientX - dragOffsetRef.current.dx, y: e.clientY - dragOffsetRef.current.dy },
        size,
        vp
      );
      setPos(next);
      homeRef.current = next;
    },
    [dragging, widgetWidth, widgetHeight]
  );

  const onPointerUp = useCallback(() => {
    if (!dragging) return;
    setDragging(false);
    onUpdateConfig({ overlayPosition: homeRef.current });
  }, [dragging, onUpdateConfig]);

  const returnHome = useCallback(() => {
    const vp = { width: window.innerWidth, height: window.innerHeight };
    const home = getHomeOverlayPosition({ width: widgetWidth, height: widgetHeight }, vp);
    homeRef.current = home;
    setPos(home);
    onUpdateConfig({ overlayPosition: home });
  }, [widgetWidth, widgetHeight, onUpdateConfig]);

  if (!visible) return null;

  const transitionMs = dragging ? 0 : getMovementTransitionMs(config.motionMode, config.movementSpeed);
  const previewMsgs = recentMessages.slice(-4);

  return (
    <div
      className="fixed z-40 select-none"
      style={{
        left: pos.x,
        top: pos.y,
        transition: dragging ? 'none' : `left ${transitionMs}ms ease-in-out, top ${transitionMs}ms ease-in-out`,
      }}
    >
      {minimized ? (
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          className="flex flex-col items-center gap-1 rounded-full bg-[#09122A]/90 border border-cyan-400/40 p-1.5 shadow-2xl shadow-cyan-500/20 backdrop-blur-md cursor-grab active:cursor-grabbing"
        >
          <ZevaRobot
            state={state}
            config={config}
            audioLevelRef={audioLevelRef}
            sizePx={56}
            onClick={() => setMinimized(false)}
            ariaLabel="Restore ZEVA overlay"
          />
        </div>
      ) : (
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          className="flex items-start gap-2 rounded-2xl border border-cyan-400/30 bg-[#070E22]/92 p-2.5 shadow-2xl shadow-blue-950/70 backdrop-blur-xl cursor-grab active:cursor-grabbing"
        >
          <div className="flex flex-col items-center w-[172px]">
            <div className="w-full flex items-center justify-between text-[10px] text-slate-300 px-1 mb-1">
              <span className="font-medium tracking-wide truncate">ZEVA · {statusLabel}</span>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ overlayPinned: !config.overlayPinned })}
                  title={config.overlayPinned ? 'Unpin overlay' : 'Pin overlay'}
                  className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-cyan-300"
                >
                  {config.overlayPinned ? <Pin className="w-3 h-3" /> : <PinOff className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  title="Minimize"
                  className="p-1 rounded hover:bg-white/10 text-slate-300 hover:text-white"
                >
                  <Minimize2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  title="Close overlay"
                  className="p-1 rounded hover:bg-rose-500/20 text-slate-300 hover:text-rose-300"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>

            <ZevaRobot
              state={state}
              activity={activity}
              config={config}
              audioLevelRef={audioLevelRef}
              sizePx={116}
              onClick={onWave}
              onDoubleClick={onOpenChat}
              ariaLabel="ZEVA floating companion — click to interact, double-click to chat"
            />

            <div className="mt-1.5 flex items-center justify-center gap-1">
              <button
                type="button"
                onClick={returnHome}
                title="Return home"
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
              >
                <Home className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleMovement}
                title={config.freeMovement ? 'Disable free movement' : 'Enable free movement'}
                className={`p-1.5 rounded-lg transition-colors ${
                  config.freeMovement
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'bg-white/5 hover:bg-white/10 text-slate-300'
                }`}
              >
                <Move className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                title={isMuted ? 'Unmute voice' : 'Mute voice'}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5 text-amber-300" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={onToggleSleep}
                title={isSleeping ? 'Wake ZEVA' : 'Sleep mode'}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
              >
                {isSleeping ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setShowDrawer((v) => !v)}
                title="Toggle recent chat"
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onEmergencyStop}
                title="Emergency Stop"
                className="p-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-300"
              >
                <OctagonX className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {showDrawer && (
            <div className="w-[152px] max-h-[180px] overflow-y-auto border-l border-white/10 pl-2 flex flex-col gap-1.5">
              <div className="text-[10px] font-medium text-cyan-300">Recent Chat</div>
              {previewMsgs.length === 0 ? (
                <p className="text-[11px] text-slate-400">No messages yet.</p>
              ) : (
                previewMsgs.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg px-2 py-1 text-[11px] leading-snug ${
                      m.role === 'user' ? 'bg-blue-500/20 text-blue-100' : 'bg-white/5 text-slate-200'
                    }`}
                  >
                    <p className="line-clamp-3">{m.text}</p>
                  </div>
                ))
              )}
              <button
                type="button"
                onClick={onOpenChat}
                className="mt-auto text-[11px] text-cyan-300 hover:underline text-left"
              >
                Open full chat
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
