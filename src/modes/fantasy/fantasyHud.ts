import { L, onLocaleChange } from "../../i18n/index";
import {
  getActivePlayer,
  getBestStarsForHole,
  getFantasyPodium,
  type FantasySession,
} from "./fantasyMultiplayer";

export type FantasyWorldTheme = {
  worldClass: string;
  badgeEmoji: string;
  titleSv: string;
  titleEn: string;
  accent: string;
  accentSoft: string;
  bgTint: string;
};

export type FantasyHoleMeta = {
  nameSv: string;
  nameEn: string;
  tipSv: string;
  tipEn: string;
  distanceM: number;
};

export type FantasyHudCallbacks = {
  onSelectHole: (holeIndex: number) => void;
  onNextHole: () => void;
  onSetPlayerCount: (count: number) => void;
  onNextPlayer: () => void;
  onRestart: () => void;
  onExitMenu: () => void;
};

const STYLE_ID = "fantasy-golf-hud-style";

const BASE_CSS = [
  "body.fantasy-active [data-hint]{display:none !important;}",
  ".fg-hud{position:fixed;inset:0;pointer-events:none;z-index:16;font-family:'SF Pro Display','Segoe UI',system-ui,-apple-system,sans-serif;color:#f8fafc;user-select:none;}",
  ".fg-top-left{position:fixed;top:18px;left:20px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;pointer-events:auto;max-width:62vw;}",
  ".fg-pill{display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:16px;background:rgba(10,16,28,0.82);border:1.5px solid var(--fg-accent-soft,rgba(255,255,255,0.28));backdrop-filter:blur(12px);box-shadow:0 10px 26px rgba(0,0,0,0.42);}",
  ".fg-title{font-weight:900;font-size:17px;letter-spacing:0.01em;display:flex;align-items:center;gap:7px;color:#fff;}",
  ".fg-btn{appearance:none;border:none;background:rgba(255,255,255,0.08);color:#f1f5f9;font-weight:800;font-size:14px;padding:7px 11px;border-radius:10px;cursor:pointer;transition:transform 0.12s,background 0.15s;}",
  ".fg-btn:hover{background:rgba(255,255,255,0.18);transform:translateY(-1px);}",
  ".fg-btn.active{background:var(--fg-accent,#38bdf8);color:#09101c;box-shadow:0 0 16px var(--fg-accent-soft,rgba(56,189,248,0.45));}",
  ".fg-hole-grid{position:fixed;top:74px;left:20px;display:none;grid-template-columns:repeat(3,minmax(136px,1fr));gap:8px;padding:12px;border-radius:18px;background:rgba(10,16,28,0.94);border:1.5px solid var(--fg-accent-soft);backdrop-filter:blur(14px);box-shadow:0 18px 40px rgba(0,0,0,0.62);pointer-events:auto;z-index:25;}",
  ".fg-hole-grid.open{display:grid;}",
  ".fg-hole-card{appearance:none;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.06);color:#f8fafc;border-radius:12px;padding:9px 10px;text-align:left;cursor:pointer;display:flex;flex-direction:column;gap:3px;}",
  ".fg-hole-card:hover{background:rgba(255,255,255,0.14);}",
  ".fg-hole-card.current{border-color:var(--fg-accent);background:var(--fg-accent-soft);}",
  ".fg-top-right{position:fixed;top:18px;right:20px;display:flex;flex-direction:column;gap:6px;pointer-events:none;min-width:220px;}",
  ".fg-player-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:7px 13px;border-radius:14px;background:rgba(10,16,28,0.82);border:1.5px solid rgba(255,255,255,0.16);backdrop-filter:blur(12px);box-shadow:0 8px 20px rgba(0,0,0,0.38);transition:transform 0.2s,border-color 0.2s;}",
  ".fg-player-row.active{transform:scale(1.04);border-color:var(--fg-accent);background:rgba(15,24,42,0.92);box-shadow:0 0 22px var(--fg-accent-soft);}",
  ".fg-p-left{display:flex;align-items:center;gap:8px;font-weight:800;font-size:15px;}",
  ".fg-p-dot{width:10px;height:10px;border-radius:999px;flex-shrink:0;}",
  ".fg-p-right{display:flex;align-items:center;gap:10px;font-weight:900;font-size:15px;}",
  ".fg-stars{color:#facc15;letter-spacing:1px;}",
  ".fg-turn-banner{position:fixed;top:82px;left:50%;transform:translateX(-50%) scale(0.92);opacity:0;padding:12px 28px;border-radius:999px;background:rgba(10,16,28,0.92);border:2.5px solid var(--fg-accent);box-shadow:0 16px 40px rgba(0,0,0,0.55),0 0 32px var(--fg-accent-soft);font-size:24px;font-weight:950;letter-spacing:0.02em;color:#fff;transition:opacity 0.25s,transform 0.25s;pointer-events:none;white-space:nowrap;}",
  ".fg-turn-banner.show{opacity:1;transform:translateX(-50%) scale(1);}",
  ".fg-callout{position:fixed;top:148px;left:50%;transform:translateX(-50%) translateY(8px);opacity:0;padding:10px 24px;border-radius:16px;background:linear-gradient(135deg,rgba(15,23,42,0.92),rgba(30,41,59,0.9));border:2px solid var(--fg-accent);box-shadow:0 14px 36px rgba(0,0,0,0.5);font-size:22px;font-weight:900;color:#fef08a;transition:opacity 0.22s,transform 0.22s;pointer-events:none;white-space:nowrap;}",
  ".fg-callout.show{opacity:1;transform:translateX(-50%) translateY(0);}",
  ".fg-bottom{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:14px;padding:10px 20px;border-radius:20px;background:rgba(10,16,28,0.84);border:1.5px solid var(--fg-accent-soft);backdrop-filter:blur(12px);box-shadow:0 14px 34px rgba(0,0,0,0.48);pointer-events:auto;max-width:90vw;}",
  ".fg-hole-info{display:flex;flex-direction:column;gap:2px;}",
  ".fg-hole-name{font-weight:900;font-size:18px;color:#fff;}",
  ".fg-hole-tip{font-weight:600;font-size:14px;color:rgba(241,245,249,0.84);}",
  ".fg-next-btn{appearance:none;border:none;border-radius:14px;padding:11px 20px;font-size:16px;font-weight:900;cursor:pointer;background:var(--fg-accent,#38bdf8);color:#09101c;box-shadow:0 8px 24px var(--fg-accent-soft);transition:transform 0.14s;}",
  ".fg-next-btn:hover{transform:scale(1.05);}",
  ".fg-podium-backdrop{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(6,10,20,0.78);backdrop-filter:blur(10px);pointer-events:auto;z-index:30;}",
  ".fg-podium-backdrop.open{display:flex;}",
  ".fg-podium-card{width:min(680px,92vw);padding:28px 32px;border-radius:26px;background:linear-gradient(160deg,rgba(15,23,42,0.97),rgba(30,41,59,0.95));border:2.5px solid var(--fg-accent);box-shadow:0 28px 70px rgba(0,0,0,0.7),0 0 50px var(--fg-accent-soft);text-align:center;}",
  ".fg-podium-title{font-size:32px;font-weight:950;margin:0 0 6px;color:#fef08a;}",
  ".fg-podium-sub{font-size:16px;color:rgba(241,245,249,0.85);margin:0 0 20px;}",
  ".fg-podium-list{display:flex;flex-direction:column;gap:10px;margin-bottom:22px;}",
  ".fg-podium-row{display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-radius:16px;background:rgba(255,255,255,0.07);border:1.5px solid rgba(255,255,255,0.14);font-size:18px;font-weight:800;}",
  ".fg-podium-row.first{background:rgba(250,204,21,0.16);border-color:#facc15;}",
  ".fg-podium-actions{display:flex;justify-content:center;gap:12px;}",
].join("\n");

export class FantasyHud {
  private readonly root: HTMLDivElement | null = null;
  private readonly holeGrid: HTMLDivElement | null = null;
  private readonly scoreboard: HTMLDivElement | null = null;
  private readonly turnBanner: HTMLDivElement | null = null;
  private readonly calloutEl: HTMLDivElement | null = null;
  private readonly holeNameEl: HTMLDivElement | null = null;
  private readonly holeTipEl: HTMLDivElement | null = null;
  private readonly nextHoleBtn: HTMLButtonElement | null = null;
  private readonly holeLabelBtn: HTMLButtonElement | null = null;
  private readonly nextPlayerBtn: HTMLButtonElement | null = null;
  private readonly playerBtns: HTMLButtonElement[] = [];
  private readonly podiumBackdrop: HTMLDivElement | null = null;
  private readonly podiumCard: HTMLDivElement | null = null;
  private readonly unsubLocale: () => void;

  private theme: FantasyWorldTheme;
  private holes: FantasyHoleMeta[];
  private callbacks: FantasyHudCallbacks;
  private lastSession: FantasySession | null = null;
  private turnTimer: number | null = null;
  private calloutTimer: number | null = null;

  constructor(
    theme: FantasyWorldTheme,
    holes: FantasyHoleMeta[],
    callbacks: FantasyHudCallbacks,
  ) {
    this.theme = theme;
    this.holes = holes;
    this.callbacks = callbacks;
    this.unsubLocale = onLocaleChange(() => {
      if (this.lastSession) this.sync(this.lastSession);
    });

    if (typeof document === "undefined" || typeof document.getElementById !== "function" || !document.body || !document.head) return;

    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = BASE_CSS;
      document.head.appendChild(style);
    }
    document.body.classList.add("fantasy-active", theme.worldClass);

    const root = document.createElement("div");
    root.className = "fg-hud";
    root.style.setProperty("--fg-accent", theme.accent);
    root.style.setProperty("--fg-accent-soft", theme.accentSoft);
    this.root = root;

    // Top-left bar
    const topLeft = document.createElement("div");
    topLeft.className = "fg-top-left";

    const titlePill = document.createElement("div");
    titlePill.className = "fg-pill fg-title";
    titlePill.innerHTML = `<span>${theme.badgeEmoji}</span><span data-title></span>`;
    topLeft.appendChild(titlePill);

    // Hole nav pill
    const holePill = document.createElement("div");
    holePill.className = "fg-pill";
    const prevBtn = document.createElement("button");
    prevBtn.className = "fg-btn";
    prevBtn.textContent = "◀";
    prevBtn.onclick = () => {
      if (this.lastSession) {
        const prev = (this.lastSession.currentHole + this.holes.length - 1) % this.holes.length;
        this.callbacks.onSelectHole(prev);
      }
    };
    const holeLabelBtn = document.createElement("button");
    holeLabelBtn.className = "fg-btn active";
    holeLabelBtn.onclick = () => this.holeGrid?.classList.toggle("open");
    this.holeLabelBtn = holeLabelBtn;
    const nextBtn = document.createElement("button");
    nextBtn.className = "fg-btn";
    nextBtn.textContent = "▶";
    nextBtn.onclick = () => {
      if (this.lastSession) {
        const next = (this.lastSession.currentHole + 1) % this.holes.length;
        this.callbacks.onSelectHole(next);
      }
    };
    holePill.append(prevBtn, holeLabelBtn, nextBtn);
    topLeft.appendChild(holePill);

    // Multiplayer 1P-4P pill
    const mpPill = document.createElement("div");
    mpPill.className = "fg-pill";
    for (let c = 1; c <= 4; c++) {
      const b = document.createElement("button");
      b.className = "fg-btn";
      b.textContent = `${c}P`;
      b.onclick = () => this.callbacks.onSetPlayerCount(c);
      this.playerBtns.push(b);
      mpPill.appendChild(b);
    }
    const nextPlayerBtn = document.createElement("button");
    nextPlayerBtn.className = "fg-btn";
    nextPlayerBtn.onclick = () => this.callbacks.onNextPlayer();
    this.nextPlayerBtn = nextPlayerBtn;
    mpPill.appendChild(nextPlayerBtn);

    const restartBtn = document.createElement("button");
    restartBtn.className = "fg-btn";
    restartBtn.textContent = "↻";
    restartBtn.title = "Restart";
    restartBtn.onclick = () => this.callbacks.onRestart();
    mpPill.appendChild(restartBtn);
    topLeft.appendChild(mpPill);

    root.appendChild(topLeft);

    // Expandable 9-hole picker grid
    const holeGrid = document.createElement("div");
    holeGrid.className = "fg-hole-grid";
    this.holeGrid = holeGrid;
    root.appendChild(holeGrid);

    // Top-right player scoreboard
    const scoreboard = document.createElement("div");
    scoreboard.className = "fg-top-right";
    this.scoreboard = scoreboard;
    root.appendChild(scoreboard);

    // Turn banner & hit callout
    const turnBanner = document.createElement("div");
    turnBanner.className = "fg-turn-banner";
    this.turnBanner = turnBanner;
    root.appendChild(turnBanner);

    const callout = document.createElement("div");
    callout.className = "fg-callout";
    this.calloutEl = callout;
    root.appendChild(callout);

    // Bottom hole bar
    const bottom = document.createElement("div");
    bottom.className = "fg-bottom";
    const info = document.createElement("div");
    info.className = "fg-hole-info";
    const holeNameEl = document.createElement("div");
    holeNameEl.className = "fg-hole-name";
    const holeTipEl = document.createElement("div");
    holeTipEl.className = "fg-hole-tip";
    this.holeNameEl = holeNameEl;
    this.holeTipEl = holeTipEl;
    info.append(holeNameEl, holeTipEl);

    const nextHoleBtn = document.createElement("button");
    nextHoleBtn.className = "fg-next-btn";
    nextHoleBtn.onclick = () => this.callbacks.onNextHole();
    this.nextHoleBtn = nextHoleBtn;
    bottom.append(info, nextHoleBtn);
    root.appendChild(bottom);

    // Podium modal
    const podiumBackdrop = document.createElement("div");
    podiumBackdrop.className = "fg-podium-backdrop";
    const podiumCard = document.createElement("div");
    podiumCard.className = "fg-podium-card";
    podiumBackdrop.appendChild(podiumCard);
    this.podiumBackdrop = podiumBackdrop;
    this.podiumCard = podiumCard;
    root.appendChild(podiumBackdrop);

    document.body.appendChild(root);
  }

  sync(session: FantasySession): void {
    this.lastSession = session;
    if (!this.root) return;

    const titleSpan = this.root.querySelector("[data-title]");
    if (titleSpan) titleSpan.textContent = L(this.theme.titleSv, this.theme.titleEn);

    if (this.holeLabelBtn) {
      this.holeLabelBtn.textContent = L(
        `Hål ${session.currentHole + 1}/${session.totalHoles}`,
        `Hole ${session.currentHole + 1}/${session.totalHoles}`,
      );
    }

    this.playerBtns.forEach((b, i) => {
      b.classList.toggle("active", session.players.length === i + 1);
    });

    if (this.nextPlayerBtn) {
      this.nextPlayerBtn.style.display = session.players.length > 1 ? "inline-flex" : "none";
      this.nextPlayerBtn.textContent = L("Nästa spelare →", "Next Player →");
    }

    // Update 9-hole picker cards
    if (this.holeGrid) {
      this.holeGrid.innerHTML = "";
      this.holes.forEach((h, idx) => {
        const card = document.createElement("button");
        card.className = `fg-hole-card${idx === session.currentHole ? " current" : ""}`;
        const stars = getBestStarsForHole(session, idx);
        const starStr = "★".repeat(stars) + "☆".repeat(3 - stars);
        card.innerHTML = `<span style="font-weight:900;font-size:13px;">${idx + 1}. ${L(h.nameSv, h.nameEn)}</span><span style="font-size:12px;color:#facc15;">${starStr} · ${h.distanceM} m</span>`;
        card.onclick = () => {
          this.holeGrid?.classList.remove("open");
          this.callbacks.onSelectHole(idx);
        };
        this.holeGrid?.appendChild(card);
      });
    }

    // Update scoreboard
    if (this.scoreboard) {
      this.scoreboard.innerHTML = "";
      session.players.forEach((p, idx) => {
        const row = document.createElement("div");
        const isActive = idx === session.activePlayerIndex;
        row.className = `fg-player-row${isActive ? " active" : ""}`;
        row.innerHTML = `
          <div class="fg-p-left">
            <span class="fg-p-dot" style="background:${p.color};box-shadow:0 0 8px ${p.color};"></span>
            <span>${p.avatar} ${p.name}</span>
          </div>
          <div class="fg-p-right">
            <span class="fg-stars">★${p.totalStars}</span>
            <span>${p.score}</span>
          </div>
        `;
        this.scoreboard?.appendChild(row);
      });
    }

    // Bottom hole bar
    const meta = this.holes[session.currentHole] ?? this.holes[0];
    if (this.holeNameEl && meta) {
      this.holeNameEl.textContent = `${L("Hål", "Hole")} ${session.currentHole + 1}: ${L(meta.nameSv, meta.nameEn)} · ${meta.distanceM} m`;
    }
    if (this.holeTipEl && meta) {
      const active = getActivePlayer(session);
      const turnPrefix = session.players.length > 1 ? `${active.avatar} ${active.name}: ` : "";
      this.holeTipEl.textContent = turnPrefix + L(meta.tipSv, meta.tipEn);
    }
    if (this.nextHoleBtn) {
      const isLast = session.currentHole + 1 >= session.totalHoles;
      this.nextHoleBtn.textContent = isLast
        ? L("Prispall 🏆", "Podium 🏆")
        : L("Nästa hål →", "Next Hole →");
      this.nextHoleBtn.style.opacity = session.holeCleared ? "1" : "0.86";
    }

    // Podium modal
    if (this.podiumBackdrop && this.podiumCard) {
      this.podiumBackdrop.classList.toggle("open", session.roundFinished);
      if (session.roundFinished) {
        const entries = getFantasyPodium(session);
        const rowsHtml = entries
          .map(
            (e) => `
            <div class="fg-podium-row${e.rank === 1 ? " first" : ""}">
              <span>#${e.rank} ${e.player.avatar} ${e.player.name}</span>
              <span style="font-size:14px;color:#fde047;">${L(e.awardSv, e.awardEn)}</span>
              <span>★${e.player.totalStars}/${session.totalHoles * 3} · ${e.player.score} p</span>
            </div>`,
          )
          .join("");
        this.podiumCard.innerHTML = `
          <h2 class="fg-podium-title">${this.theme.badgeEmoji} ${L("Prispall!", "Victory Podium!")}</h2>
          <p class="fg-podium-sub">${L("Alla 9 hål klara i", "All 9 holes completed in")} ${L(this.theme.titleSv, this.theme.titleEn)}!</p>
          <div class="fg-podium-list">${rowsHtml}</div>
          <div class="fg-podium-actions">
            <button class="fg-next-btn" data-play-again>${L("Spela igen ↻", "Play Again ↻")}</button>
            <button class="fg-btn" style="padding:11px 18px;font-size:16px;" data-go-menu>${L("Till menyn", "Back to Menu")}</button>
          </div>
        `;
        const playAgain = this.podiumCard.querySelector("[data-play-again]") as HTMLButtonElement | null;
        if (playAgain) playAgain.onclick = () => this.callbacks.onRestart();
        const goMenu = this.podiumCard.querySelector("[data-go-menu]") as HTMLButtonElement | null;
        if (goMenu) goMenu.onclick = () => this.callbacks.onExitMenu();
      }
    }
  }

  showTurnBanner(session: FantasySession): void {
    if (!this.turnBanner || session.players.length <= 1) return;
    const p = getActivePlayer(session);
    this.turnBanner.textContent = L(
      `DIN TUR: ${p.avatar} ${p.name}!`,
      `YOUR TURN: ${p.avatar} ${p.name}!`,
    );
    this.turnBanner.style.borderColor = p.color;
    this.turnBanner.classList.add("show");
    if (this.turnTimer !== null) window.clearTimeout(this.turnTimer);
    this.turnTimer = window.setTimeout(() => {
      this.turnBanner?.classList.remove("show");
    }, 2400);
  }

  showCallout(text: string, durationMs = 2200): void {
    if (!this.calloutEl) return;
    this.calloutEl.textContent = text;
    this.calloutEl.classList.add("show");
    if (this.calloutTimer !== null) window.clearTimeout(this.calloutTimer);
    this.calloutTimer = window.setTimeout(() => {
      this.calloutEl?.classList.remove("show");
    }, durationMs);
  }

  dispose(): void {
    this.unsubLocale();
    if (this.turnTimer !== null) window.clearTimeout(this.turnTimer);
    if (this.calloutTimer !== null) window.clearTimeout(this.calloutTimer);
    if (typeof document !== "undefined" && document.body?.classList) {
      document.body.classList.remove("fantasy-active", this.theme.worldClass);
    }
    this.root?.remove();
  }
}
