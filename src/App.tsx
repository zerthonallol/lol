import { useEffect, useRef, useState } from "react";
import { VoiceLine } from "@/components/game/VoiceLine";
import type { Ending, EndStats, Game, Hud, Note, TokenColor } from "@/game/Game";
import type { MenuScene } from "@/game/MenuScene";
import { GFX, GFX_KEY, defaultGraphics, type Graphics } from "@/game/settings";
import { Button } from "@/components/ui/button";
import { Send, X, Backpack, Smartphone, ArrowUpRight, Play, Settings2, Trophy, ScanFace, Move, ArrowLeft } from "lucide-react";
import { ApartmentScreen } from "@/components/game/ApartmentScreen";
import { GhostDialog } from "@/components/game/GhostDialog";
import { CONTROL_IMAGES, ITEM_IMAGES } from "@/components/game/media";
import { loadLang, setLang as saveLang, L } from "@/game/i18n";
import type { Lang } from "@/game/story";
import { SKINS, type SkinId } from "@/game/models";
import { TouchControls } from "@/components/game/TouchControls";
import { DIFFICULTY, type Difficulty } from "@/game/difficulty";

type EndingInfo = { title: string; tag: string; text: string; tone: string };
const ENDINGS_RU: Record<Ending, EndingInfo> = {
  death: {
    title: "СМЕРТЬ",
    tag: "Концовка 1 из 3 · Умереть",
    tone: "text-primary",
    text: "Барни нежно надел на вас новогодний колпак. Огни парка погасли один за другим. Утром сторож заметит у карусели ещё одного аниматроника — с очень живыми глазами. А где-то в темноте Митч шепчет: «Я же предупреждал… держись подальше от света».",
  },
  save: {
    title: "СПАСТИ ТОММИ",
    tag: "Концовка 2 из 3 · Освобождение",
    tone: "text-truth",
    text: "Вы выключили фонарь, прижали к груди старого мишку и позвали: «Томми». Барни замер. Оранжевый глаз погас, сломанный костюм раскрылся — и на снег шагнул мальчик, живой и растерянный. Митч улыбнулся в последний раз и растаял в метели. Ворота парка со скрипом распахнулись. Эта ночь наконец закончилась.",
  },
  tommy: {
    title: "К ТОММИ",
    tag: "Концовка 3 из 3 · Попасть к Томми",
    tone: "text-accent",
    text: "Цепь лопнула, люк раскрылся, и вы спустились по тёплой лестнице под арену. Там было лето восемьдесят седьмого: гирлянды, запах попкорна, карусель, которая снова играла. На ковре сидел Томми с пустыми руками — он ждал сорок лет. «Ты вернулся», — сказал он. Вы взяли его за руку. Наверху погас последний щиток, но здесь свет не гаснет никогда.",
  },
};
const ENDINGS_EN: Record<Ending, EndingInfo> = {
  death: { title: "DEATH", tag: "Ending 1 of 3 · To die", tone: "text-primary", text: "Barney gently puts a New Year hat on you. One by one the park's lights go out. By morning the guard will find a second animatronic by the carousel — with very living eyes. Somewhere in the dark Mitch whispers: \"I told you… stay out of the light.\"" },
  save: { title: "SAVE TOMMY", tag: "Ending 2 of 3 · Set free", tone: "text-truth", text: "You switched off the flashlight, held the old teddy to your chest and called out: \"Tommy.\" Barney froze. The orange eye went dark, the broken suit opened — and a boy stepped out onto the snow, alive and bewildered. Mitch smiled one last time and faded into the blizzard. The park gates swung open. This night was finally over." },
  tommy: { title: "TO TOMMY", tag: "Ending 3 of 3 · Reach Tommy", tone: "text-accent", text: "The chain snapped, the hatch opened, and you went down the warm stairs beneath the arena. It was the summer of eighty-seven down there: garlands, the smell of popcorn, a carousel playing again. Tommy sat on the carpet with empty hands — he had waited forty years. \"You came back,\" he said. You took his hand. Upstairs the last fuse box went dark, but down here the light never goes out." },
};
const SEEN_KEY = "park-endings";
const TOKEN_CLS: Record<TokenColor, string> = { red: "bg-primary", blue: "bg-truth", yellow: "bg-accent" };

export default function App() {
  const [lang, setLanguage] = useState<Lang>("ru");
  const ENDINGS = lang === "ru" ? ENDINGS_RU : ENDINGS_EN;
  const [skin, setSkin] = useState<SkinId>("classic");
  const [inventory, setInventory] = useState(false);
  const [ghost, setGhost] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const [starting, setStarting] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menuBox = useRef<HTMLDivElement>(null);
  const game = useRef<Game | null>(null);
  const menu = useRef<MenuScene | null>(null);
  const [screen, setScreen] = useState<"menu" | "apartment" | "difficulty" | "play" | "end">("menu");
  const [panel, setPanel] = useState<"main" | "controls" | "endings" | "graphics" | "skins">("main");
  const [gfx, setGfx] = useState<Graphics>("medium");
  const [isTouch, setIsTouch] = useState(false);
  const [ending, setEnding] = useState<{ e: Ending; s: EndStats } | null>(null);
  const [seen, setSeen] = useState<Ending[]>([]);
  const [hud, setHud] = useState<Hud | null>(null);
  const [bearLine, setBearLine] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [arcade, setArcade] = useState<{ open: boolean; left: TokenColor[]; msg: string }>({ open: false, left: [], msg: "" });

  useEffect(() => {
    setLanguage(loadLang());
    const savedSkin = localStorage.getItem("park-skin");
    if (savedSkin && savedSkin in SKINS) setSkin(savedSkin as SkinId);
    const resize = () => setPortrait(window.matchMedia("(pointer: coarse)").matches && window.innerHeight > window.innerWidth);
    resize(); window.addEventListener("resize", resize);
    try { setSeen((JSON.parse(localStorage.getItem(SEEN_KEY) || "[]") as string[]).filter((k) => ["death", "save", "tommy"].includes(k)) as Ending[]); } catch { /* ignore */ }
    const saved = localStorage.getItem(GFX_KEY) as Graphics | null;
    setGfx(saved && saved in GFX ? saved : defaultGraphics());
    setIsTouch(window.matchMedia("(pointer: coarse)").matches);
    return () => window.removeEventListener("resize", resize);
  }, []);

  useEffect(() => {
    if (screen === "play" || screen === "apartment" || screen === "difficulty" || !menuBox.current) return;
    let alive = true;
    import("@/game/MenuScene").then(({ MenuScene }) => {
      if (alive && menuBox.current) { menu.current = new MenuScene(menuBox.current); menu.current.setSkin(skin); }
    });
    return () => { alive = false; menu.current?.dispose(); menu.current = null; };
  }, [screen]);

  useEffect(() => { menu.current?.setSkin(skin); }, [skin]);
  useEffect(() => {
    const on = (e: Event) => setBearLine((e as CustomEvent<string | null>).detail);
    window.addEventListener("bear-line", on);
    return () => window.removeEventListener("bear-line", on);
  }, []);
  const openInventory = () => { if (!game.current || ghost || note || arcade.open) return; game.current.openModal(); setInventory(true); };
  const closeInventory = () => { setInventory(false); game.current?.closeModal(); };
  const startIntro = async () => {
    if (isTouch) {
      try { await document.documentElement.requestFullscreen(); } catch { /* unsupported */ }
      try { await (window.screen.orientation as ScreenOrientation & { lock?: (s: string) => Promise<void> }).lock?.("landscape"); } catch { /* rotate prompt remains available */ }
    }
    setNote(null); setInventory(false); setGhost(false); setArcade({ open: false, left: [], msg: "" }); setScreen("apartment");
  };
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");
  const start = async (diff: Difficulty = difficulty) => {
    if (starting || !box.current) return;
    setStarting(true);
    const { Game } = await import("@/game/Game");
    game.current?.dispose();
    setHud(null);
    setScreen("play");
    const container = box.current;
    if (!container) { setStarting(false); return; }
    game.current = new Game(container, {
      onHud: setHud,
      onNote: setNote,
      onArcade: () => setArcade({ open: true, left: [...(game.current?.tokens ?? [])], msg: L("Вставьте жетоны в правильном порядке", "Insert tokens in the right order") }),
      onInventory: () => { game.current?.openModal(); setInventory(true); },
      onGhost: () => setGhost(true),
      onEnd: (e, s) => {
        setEnding({ e, s });
        setSeen((prev) => {
          const next = prev.includes(e) ? prev : [...prev, e];
          localStorage.setItem(SEEN_KEY, JSON.stringify(next));
          return next;
        });
        setTimeout(() => { game.current?.dispose(); game.current = null; setScreen("end"); }, 50);
      },
    }, gfx, skin, diff);
    setStarting(false);
    game.current.lock();
  };
  useEffect(() => () => game.current?.dispose(), []);
  // DEVHOOK-START
  useEffect(() => { if (location.hash === "#dev") (window as any).__dev = { diff: () => setScreen("difficulty"), start: (d: Difficulty) => start(d), game: () => game.current }; });
  // DEVHOOK-END

  const insert = (c: TokenColor) => {
    const g = game.current;
    if (!g) return;
    const r = g.insertToken(c);
    if (r === "wrong") setArcade({ open: true, left: [...g.tokens], msg: L("СИРЕНА! Неверный порядок — попробуйте ещё", "SIREN! Wrong order — try again") });
    else if (r === "solved") { setArcade({ open: false, left: [], msg: "" }); g.closeModal(); }
    else setArcade((a) => ({ ...a, left: a.left.filter((_x, i) => i !== a.left.indexOf(c)), msg: L("Щёлк…", "Click…") }));
  };

  const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

  return (
    <div className="fixed inset-0 overflow-hidden bg-background font-sans text-foreground">
      <div ref={box} className="absolute inset-0" />

      {screen === "play" && hud && (
        <div className="pointer-events-none absolute inset-0 p-3 text-xs tracking-normal md:p-5 md:text-sm">
          <div className="panel-glass inline-flex flex-col gap-2 rounded px-4 py-3">
            <Bar label={L("Фонарик", "Flashlight")} v={hud.battery} cls="bg-accent" />
            <Bar label={L("Выносливость", "Stamina")} v={hud.stamina} cls="bg-truth" />
            <div className="text-muted-foreground">{L("Щитки", "Fuse boxes")} <span className="text-foreground">{hud.gens}/3</span> · {L("Записи", "Records")} <span className="text-foreground">{hud.notes.length}/{hud.notesTotal}</span></div>
            {hud.slots.length > 0 && <div className="text-muted-foreground">{hud.slots.map((s) => `${s.label}×${s.count}`).join(" · ")}</div>}
          </div>
          {hud.chase && <div className="absolute inset-0 animate-pulse shadow-[inset_0_0_160px_var(--glow)]" />}
          <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/70" />
          {hud.prompt && <div className={`absolute left-0 w-full text-center text-lg ${isTouch ? "bottom-40" : "bottom-24"}`}><span className="panel-glass rounded px-3 py-1">{isTouch ? <img src={CONTROL_IMAGES.hand} alt="" className="inline-block h-7 w-7 object-contain" /> : "[E]"} {hud.prompt}</span></div>}
          {hud.message && <div className="absolute top-28 left-0 w-full px-6 text-center text-sm md:top-16 md:text-lg">{hud.message}</div>}
          {hud.paused && !isTouch && <div className="absolute inset-0 grid place-items-center bg-background/70 font-display text-2xl">{L("Кликните, чтобы продолжить", "Click to continue")}</div>}
        </div>
      )}

      {screen === "play" && hud && isTouch && !note && !arcade.open && !inventory && !ghost && (
        <TouchControls game={game} prompt={hud.prompt} flashlight={hud.flashlight} onInventory={openInventory} />
      )}

      {screen === "play" && hud && isTouch && !note && !arcade.open && !inventory && !ghost && hud.slots.some((x) => x.id === "firecracker") && <Button variant="outline" size="icon" className="absolute right-5 top-20 z-30 h-12 w-12" aria-label={L("Бросить хлопушку", "Throw firecracker")} onClick={() => game.current?.useItem("firecracker")}><img src={ITEM_IMAGES.firecracker} alt="" className="h-8 w-8" /></Button>}
      {screen === "apartment" && <ApartmentScreen lang={lang} onDone={() => setScreen("difficulty")} />}
      {screen === "difficulty" && (
        <div className="absolute inset-0 z-40 grid place-items-center bg-background p-6">
          <div className="fade-up w-full max-w-lg text-center">
            <h2 className="title-3d text-4xl md:text-5xl">{L("Выберите сложность", "Choose difficulty")}</h2>
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              {(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => (
                <Button key={d} variant="outline" disabled={starting} className="panel-glass h-auto flex-col items-start gap-1 rounded px-5 py-4 text-left" onClick={() => { setDifficulty(d); start(d); }}>
                  <span className="font-display text-xl">{lang === "ru" ? DIFFICULTY[d].ru : DIFFICULTY[d].en}</span>
                  <span className="whitespace-normal text-sm text-muted-foreground">{lang === "ru" ? DIFFICULTY[d].ruHint : DIFFICULTY[d].enHint}</span>
                </Button>
              ))}
            </div>
          </div>
        </div>
      )}
      {screen === "play" && !isTouch && !inventory && !ghost && <Button variant="outline" size="icon" className="absolute right-5 top-5" title={L("Инвентарь", "Inventory")} aria-label={L("Инвентарь", "Inventory")} onClick={openInventory}><Backpack /></Button>}
      {inventory && hud && <div className="absolute inset-0 grid place-items-center bg-background/80 p-4"><section className="game-dialog panel-glass w-full max-w-xl rounded p-5">
        <div className="flex justify-between items-center mb-4"><h2 className="font-display text-2xl">{L("Инвентарь", "Inventory")} · {hud.slots.length}/6</h2><Button variant="ghost" size="icon" aria-label={L("Закрыть", "Close")} onClick={closeInventory}><X /></Button></div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{Array.from({ length: 6 }, (_, i) => { const item = hud.slots[i]; return <div key={i} className="min-w-0 border border-border p-2 text-center"><div className="aspect-square">{item && <img src={ITEM_IMAGES[item.id]} alt={item.label} className="h-full w-full object-contain" />}</div><p className="text-xs break-words">{item ? `${item.label} ×${item.count}` : "—"}</p>{item?.id === "firecracker" && <Button variant="link" size="sm" className="h-auto p-0 text-xs text-accent" onClick={() => { closeInventory(); game.current?.useItem("firecracker"); }}>{L("Бросить (Q)", "Throw (Q)")}</Button>}</div>; })}</div>
        <h3 className="mt-5 mb-2 text-muted-foreground">{L("Записи", "Records")} · {hud.notes.length}/{hud.notesTotal}</h3>{hud.notes.map((n, i) => <Button key={i} variant="link" className="block h-auto whitespace-normal text-left" onClick={() => { setInventory(false); setNote(n); }}>{n.title}</Button>)}
      </section></div>}
      {ghost && hud && <GhostDialog lang={lang} notes={hud.notes.length} gens={hud.gens} teddy={hud.slots.some((x) => x.id === "teddy")} onClose={() => { setGhost(false); game.current?.closeModal(); }} onChoice={(id) => game.current?.completeStoryChoice(id)} />}
      {portrait && <div className="absolute inset-0 z-50 grid place-items-center bg-background/95 p-6 text-center"><div><Smartphone className="mx-auto mb-5 h-16 w-16 rotate-90 text-accent" /><h2 className="font-display text-2xl">{L("Поверните телефон", "Rotate your phone")}</h2><p className="mt-2 text-muted-foreground">{L("Горизонтальная ориентация", "Landscape orientation")}</p></div></div>}
      {note && (
        <div className="absolute inset-0 grid place-items-center bg-background/80 p-4">
          <div className="panel-glass fade-up max-w-md rounded p-6 whitespace-pre-line">
            <h2 className="mb-3 font-display text-xl">{note.title}</h2>
            {note.voice ? <VoiceLine lang={lang} id={note.voice} text={note.text} /> : note.text}
            <Button variant="ghost" className="mt-5 block text-accent underline" onClick={() => { setNote(null); game.current?.closeModal(); }}>{L("Закрыть", "Close")}</Button>
          </div>
        </div>
      )}

      {arcade.open && (
        <div className="absolute inset-0 grid place-items-center bg-background/80 p-4">
          <div className="panel-glass fade-up w-full max-w-sm rounded p-6 text-center">
            <h2 className="font-display text-2xl">TOKEN TRIAL</h2>
            <p className="mt-2 text-muted-foreground">{arcade.msg}</p>
            <div className="mt-5 flex justify-center gap-4">
              {arcade.left.map((c, i) => (
                <Button variant="ghost" key={i} aria-label={`Жетон ${c}`} onClick={() => insert(c)} className={`h-14 w-14 rounded-full border-4 border-foreground/30 transition-transform hover:scale-110 ${TOKEN_CLS[c]}`} />
              ))}
            </div>
            <Button variant="ghost" className="mt-6 text-accent underline" onClick={() => { setArcade({ open: false, left: [], msg: "" }); game.current?.closeModal(); }}>{L("Отойти", "Leave")}</Button>
          </div>
        </div>
      )}

      {(screen === "menu" || screen === "end") && (
        <div className="absolute inset-0">
          <div ref={menuBox} className="absolute inset-0" />
          <div className="vignette pointer-events-none absolute inset-0" />
          <div className="menu-film pointer-events-none absolute inset-0" />
          {bearLine && <div className="pointer-events-none absolute inset-x-0 bottom-8 px-6 text-center"><span className="cutscene-caption inline-block max-w-2xl rounded px-4 py-2 text-base italic text-foreground/90 md:text-lg">{L("Барни", "Barney")}: «{bearLine}»</span></div>}
          <header className="menu-masthead absolute inset-x-0 top-0 flex items-center justify-between px-6 py-5 md:px-12">
            <span className="font-sans text-xs uppercase text-foreground/80">ZERTHONAL <span className="text-muted-foreground">/ GAMES</span></span>
            <div className="flex items-center gap-3">
              <div className="flex" role="group" aria-label="Language">{(["ru", "en"] as const).map((l) => <Button key={l} size="sm" variant="ghost" className="menu-language" aria-pressed={lang === l} onClick={() => { saveLang(l); setLanguage(l); }}>{l.toUpperCase()}</Button>)}</div>
              <Button variant="ghost" size="icon" asChild><a href="https://t.me/zerthonalgames" target="_blank" rel="noopener noreferrer" aria-label="Telegram" title="Telegram"><Send className="h-4 w-4" /></a></Button>
            </div>
          </header>
          <div className="menu-stage absolute inset-0 flex items-center px-6 md:px-12">
            <div className={`menu-panel fade-up w-full ${panel === "main" ? "menu-main" : "menu-subpanel"}`}>
              {screen === "end" && ending ? (
                <>
                  <p className="text-sm uppercase tracking-normal text-muted-foreground">{ENDINGS[ending.e].tag}</p>
                  <h1 className={`title-3d mt-2 text-5xl md:text-6xl ${ENDINGS[ending.e].tone}`}>{ENDINGS[ending.e].title}</h1>
                  <p className="mt-5 text-lg leading-relaxed text-foreground/85">{ENDINGS[ending.e].text}</p>
                  <p className="mt-4 text-sm text-muted-foreground">{L("Время", "Time")} {fmt(ending.s.time)} · {L("Щитки", "Fuse boxes")} {ending.s.gens}/3 · {L("Записи", "Records")} {ending.s.notes}/{ending.s.notesTotal} · {L("Концовки", "Endings")} {seen.length}/3</p>
                  <nav className="mt-8">
                    <MenuItem onClick={startIntro} onHover={(v) => menu.current?.setFocus(v)}>{L("Ещё раз", "Try again")}</MenuItem>
                    <MenuItem onClick={() => { setScreen("menu"); setPanel("main"); }}>{L("В меню", "Main menu")}</MenuItem>
                  </nav>
                </>
              ) : (
                <>
                  <p className="menu-eyebrow text-xs uppercase text-accent">{L("Парк «Весёлые Горки» / Закрыт с 1987", "Happy Hills / Closed since 1987")}</p>
                  <h1 className="menu-title mt-5">{lang === "ru" ? <>ЗАБЫТЫЙ<br /><span>ПАРК</span></> : <>FORGOTTEN<br /><span>PARK</span></>}</h1>
                  {panel === "main" && (
                    <nav className="menu-navigation mt-8">
                      <Button variant="ghost" className="menu-play" onClick={startIntro} onMouseEnter={() => menu.current?.setFocus(1)} onMouseLeave={() => menu.current?.setFocus(0)} onFocus={() => menu.current?.setFocus(1)} onBlur={() => menu.current?.setFocus(0)}><Play className="h-5 w-5" /><span>{L("Начать игру", "Begin game")}</span><ArrowUpRight className="ml-auto h-5 w-5" /></Button>
                      <div className="menu-options">
                        <MenuItem onClick={() => setPanel("graphics")}><Settings2 />{L("Настройки", "Settings")}</MenuItem>
                        <MenuItem onClick={() => setPanel("controls")}><Move />{L("Управление", "Controls")}</MenuItem>
                        <MenuItem onClick={() => setPanel("skins")}><ScanFace />{L("Облик Барни", "Barney's look")}</MenuItem>
                        <MenuItem onClick={() => setPanel("endings")}><Trophy />{L("Концовки", "Endings")}<span className="ml-auto text-xs text-accent">{seen.length} / 3</span></MenuItem>
                      </div>
                    </nav>
                  )}
                  {panel === "skins" && <div className="mt-5">{(Object.keys(SKINS) as SkinId[]).map((id) => <Button key={id} variant="ghost" className="flex w-full justify-start text-lg" aria-pressed={skin === id} onClick={() => { setSkin(id); localStorage.setItem("park-skin", id); }}>{skin === id ? "●" : "○"} {SKINS[id][lang]}</Button>)}<MenuItem onClick={() => setPanel("main")}>{L("Назад", "Back")}</MenuItem></div>}
                  {panel === "controls" && (
                    <div className="mt-8 space-y-1 text-lg text-foreground/85">
                      {isTouch ? (<>
                        <p>{L("Левая часть экрана — джойстик", "Left side — movement")}</p>
                        <p>{L("Правая часть — свайп, чтобы осмотреться", "Right side — look around")}</p>
                        <div className="flex gap-3">{Object.values(CONTROL_IMAGES).map((img) => <img key={img} src={img} alt="" className="h-10 w-10 object-contain" />)}</div>
                      </>) : (<>
                        <p>{L("WASD — идти, Shift — бежать", "WASD — move, Shift — sprint")}</p>
                        <p>{L("Мышь — осмотреться, E / клик — действие", "Mouse — look, E / click — interact")}</p>
                        <p>{L("F — фонарик, Q — бросить хлопушку, Tab — инвентарь", "F — flashlight, Q — throw firecracker, Tab — inventory")}</p>
                      </>)}
                      <p className="pt-2 text-muted-foreground">{L("Верните свет парку: запустите 3 щитка. Три пути: погибнуть, спасти Томми или спуститься к нему. Свет и шум привлекают Аниматроника.", "Bring the light back: repair 3 fuse boxes. Three fates: die, save Tommy, or go down to him. Light and noise attract Barney.")}</p>
                      <MenuItem onClick={() => setPanel("main")}>{L("Назад", "Back")}</MenuItem>
                    </div>
                  )}
                  {panel === "graphics" && (
                    <div className="mt-8 space-y-3">
                      {(Object.keys(GFX) as Graphics[]).map((k) => (
                        <Button variant="ghost"
                          key={k}
                          onClick={() => { setGfx(k); localStorage.setItem(GFX_KEY, k); }}
                          className={`panel-glass block w-full rounded px-4 py-3 text-left transition-colors ${gfx === k ? "border border-accent text-accent" : "text-foreground/85"}`}
                        >
                          <div className="font-display text-lg">{lang === "ru" ? GFX[k].label : k}</div>
                          <div className="text-sm text-muted-foreground">
                            {k === "low" && L("Для слабых телефонов: без теней и тумана, меньше снега", "Older phones: no shadows or ground fog, less snow")}
                            {k === "medium" && L("Баланс: туман, искры, чёткая картинка", "Balanced: fog, sparks, clear image")}
                            {k === "high" && L("Тени, сглаживание, плотный снегопад, отражения", "Shadows, antialiasing, heavy snowfall, reflections")}
                          </div>
                        </Button>
                      ))}
                      <MenuItem onClick={() => setPanel("main")}>{L("Назад", "Back")}</MenuItem>
                    </div>
                  )}
                  {panel === "endings" && (
                    <div className="mt-8 space-y-3">
                      {(Object.keys(ENDINGS) as Ending[]).map((k) => (
                        <div key={k} className="panel-glass rounded px-4 py-2">
                          <div className={`font-display ${seen.includes(k) ? ENDINGS[k].tone : "text-muted-foreground"}`}>{seen.includes(k) ? ENDINGS[k].title : "???"}</div>
                          <div className="text-sm text-muted-foreground">{ENDINGS[k].tag}</div>
                        </div>
                      ))}
                      <MenuItem onClick={() => setPanel("main")}>{L("Назад", "Back")}</MenuItem>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
          <footer className="menu-footer pointer-events-none absolute inset-x-0 bottom-0 flex justify-between px-6 py-5 text-xs text-muted-foreground md:px-12"><span>{L("НОЧЬ 01 / НОВОГОДНЯЯ МЕТЕЛЬ ❄", "NIGHT 01 / NEW YEAR BLIZZARD ❄")}</span><span>{L("ТРИ КОНЦОВКИ · ОДНА НОЧЬ", "THREE ENDINGS · ONE NIGHT")}</span></footer>
        </div>
      )}
    </div>
  );
}

function MenuItem({ children, onClick, onHover }: { children: React.ReactNode; onClick: () => void; onHover?: (v: number) => void }) {
  return (
    <Button variant="ghost" className="menu-item h-auto whitespace-normal justify-start hover:bg-transparent" onClick={onClick} onMouseEnter={() => onHover?.(1)} onMouseLeave={() => onHover?.(0)} onFocus={() => onHover?.(1)} onBlur={() => onHover?.(0)}>
      {typeof children === "string" && (children === "Назад" || children === "Back") && <ArrowLeft className="h-4 w-4" />}
      {children}
    </Button>
  );
}

function Bar({ label, v, cls }: { label: string; v: number; cls: string }) {
  return (
    <div className="w-44">
      <div className="flex justify-between text-xs text-muted-foreground"><span>{label}</span><span>{v}%</span></div>
      <div className="mt-1 h-1.5 rounded bg-muted"><div className={`h-full rounded ${cls}`} style={{ width: `${v}%` }} /></div>
    </div>
  );
}
