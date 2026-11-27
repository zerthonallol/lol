import { useEffect, useRef, useState } from "react";
import type { Apartment, AptHud } from "@/game/Apartment";
import type { Game } from "@/game/Game";
import type { Lang } from "@/game/story";
import { TouchControls } from "./TouchControls";
import { Button } from "@/components/ui/button";
import { TriangleAlert, CornerUpLeft, CornerUpRight } from "lucide-react";

// Live apartment -> stairs -> drive and breakdown -> park gate.
export function ApartmentScreen({ lang, onDone }: { lang: Lang; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const apt = useRef<Apartment | null>(null);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [entered, setEntered] = useState(false);
  const [hud, setHud] = useState<AptHud | null>(null);
  const [isTouch, setIsTouch] = useState(false);
  const film = Boolean(hud?.flashback?.film);
  const L = (ru: string, en: string) => (lang === "ru" ? ru : en);

  useEffect(() => {
    setIsTouch(window.matchMedia("(pointer: coarse)").matches);
    let alive = true;
    import("@/game/Apartment").then(({ Apartment }) => {
      if (!alive || !box.current) return;
      apt.current = new Apartment(box.current, {
        onHud: setHud, onProgress: setProgress,
        onReady: () => setTimeout(() => alive && setReady(true), 900),
        onDone: () => setTimeout(() => alive && onDone(), 1500),
      }, lang);
    });
    return () => { alive = false; apt.current?.dispose(); apt.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enter = () => { setEntered(true); apt.current?.lock(); };

  return (
    <div className="absolute inset-0 z-30 bg-background">
      <div ref={box} className="absolute inset-0" style={film ? { filter: "sepia(0.3) contrast(1.06) saturate(1.12)" } : undefined} onClick={() => entered && apt.current?.lock()} />
      {entered && hud && (
        <div className="pointer-events-none absolute inset-0 p-4 text-sm md:p-6">
          {film && <><div className="fb-vignette absolute inset-0" /><div className="fb-grain absolute inset-0" /></>}
          {hud.flashback && hud.flashback.white > 0.003 && <div className="absolute inset-0 bg-white" style={{ opacity: hud.flashback.white, transition: "opacity 80ms linear" }} />}
          {film && hud.flashback?.chapter && <div key={hud.flashback.chapter} className="fb-chapter absolute inset-x-0 top-[28%] text-center"><span className="font-display text-4xl tracking-[0.18em] md:text-6xl">{hud.flashback.chapter}</span></div>}
          {hud.objective && <div className="panel-glass inline-block rounded px-4 py-2"><span className="text-muted-foreground">{L("Цель", "Goal")}: </span>{hud.objective}</div>}
          {hud.waypoint && <div className="absolute -translate-x-1/2 -translate-y-1/2 text-center text-accent" style={{ left: `${hud.waypoint.x * 100}%`, top: `${hud.waypoint.y * 100}%` }}>
            <div className="panel-glass mx-auto grid h-10 w-10 place-items-center rounded">{hud.waypoint.behind ? (hud.waypoint.x < 0.5 ? <CornerUpLeft /> : <CornerUpRight />) : <TriangleAlert />}</div>
            <span className="panel-glass mt-1 inline-block rounded px-2 py-1 text-xs">{film ? "" : `${L("Место для знака", "Triangle location")} · `}{hud.waypoint.distance} {L("м", "m")}</span>
          </div>}
          <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/70" />
          {hud.prompt && <div className={`absolute left-0 w-full text-center text-lg ${isTouch ? "bottom-40" : "bottom-28"}`}><span className="panel-glass rounded px-3 py-1">{isTouch ? "" : "[E] "}{hud.prompt}</span></div>}
          {hud.subtitle && <div className="absolute bottom-10 left-0 w-full px-6 text-center"><span className="cutscene-caption inline-block max-w-3xl rounded px-4 py-2 text-base md:text-lg">{hud.subtitle}</span></div>}
          {hud.note && (
            <div className="notice-paper absolute left-1/2 top-1/2 w-[min(92vw,30rem)] -translate-x-1/2 -translate-y-1/2 rounded-sm px-7 py-6">
              <h3 className="mb-3 text-center text-xl font-bold tracking-wide">{hud.note.title}</h3>
              <p className="whitespace-pre-line text-base leading-relaxed">{hud.note.body}</p>
              <p className="notice-paper-hint mt-5 text-center text-xs">{isTouch ? L("Нажмите кнопку действия, чтобы убрать", "Tap the action button to put it away") : L("[E] — убрать", "[E] — put away")}</p>
            </div>
          )}
          {hud.paused && !isTouch && <div className="absolute inset-0 grid place-items-center bg-background/60 font-display text-2xl">{L("Кликните, чтобы продолжить", "Click to continue")}</div>}
          <div className="absolute inset-0 bg-background" style={{ opacity: hud.fade, transition: "opacity 90ms linear" }} />
        </div>
      )}
      {entered && hud && isTouch && (
        <TouchControls game={apt as unknown as React.MutableRefObject<Game | null>} prompt={hud.prompt} flashlight={hud.flashlight} onInventory={() => {}} />
      )}
      {!entered && (
        <div className="absolute inset-0 z-10">
          <div className="cutscene-caption absolute inset-x-0 bottom-0 px-6 pb-10 pt-24 text-center">
            <p className="mx-auto max-w-2xl text-muted-foreground">{L("23:41. Седьмой этаж. Ливень не прекращается третьи сутки…", "11:41 PM. Seventh floor. The downpour hasn't stopped in three days…")}</p>
            {ready ? (
              <Button variant="ghost" onClick={enter} className="mt-6 h-auto whitespace-normal font-display text-2xl tracking-widest">{L("Нажмите, чтобы начать", "Click to begin")}</Button>
            ) : (
              <div className="mx-auto mt-6 h-1 w-64 overflow-hidden rounded bg-muted">
                <div className="h-full bg-accent transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
