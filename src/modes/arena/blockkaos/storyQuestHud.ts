// ============================================================================
// Blockkaos Story — Compact Projector-Readable WoW-Style Quest HUD
// One compact corner quest card + auto-fading dialogue toast (no scenery clutter).
// ============================================================================

import { L } from "../../../i18n/index";
import {
  getRegion1Place,
  getRegion2Objectives,
  getRegion2Place,
  getMajaDialogue,
  isRegion2SideDone,
  isRegion2Stage,
  getStageObjectives,
  getTureDialogue,
  isRegion1Stage,
  isStageSideDone,
  type StoryQuestProgress,
} from "./storyQuest";

export class StoryQuestHud {
  private root: HTMLDivElement | null = null;
  private toastRoot: HTMLDivElement | null = null;
  private lastDialogueKey = "";
  private dialogueShownAt = 0;

  mount(): void {
    if (typeof document === "undefined" || !document.body || this.root) return;
    const el = document.createElement("div");
    el.className = "bk-story-quest-hud";
    el.style.cssText =
      "position:fixed;top:72px;left:18px;z-index:21;display:flex;flex-direction:column;gap:8px;max-width:278px;pointer-events:none;font-family:'Segoe UI','Inter',system-ui,-apple-system,sans-serif;";
    document.body.append(el);
    this.root = el;

    const toast = document.createElement("div");
    toast.className = "bk-story-dialogue-toast";
    toast.style.cssText =
      "position:fixed;bottom:22px;left:18px;z-index:21;max-width:360px;pointer-events:none;font-family:'Segoe UI','Inter',system-ui,-apple-system,sans-serif;transition:opacity 0.5s ease;";
    document.body.append(toast);
    this.toastRoot = toast;
  }

  unmount(): void {
    this.root?.remove();
    this.root = null;
    this.toastRoot?.remove();
    this.toastRoot = null;
  }

  update(
    progress: StoryQuestProgress,
    stageIndex: number,
    shotsTaken: number,
    isTraveling: boolean,
    showRegionBanner: boolean,
  ): void {
    if (!this.root) return;
    if (!isRegion1Stage(stageIndex) && !isRegion2Stage(stageIndex)) {
      this.root.style.display = "none";
      if (this.toastRoot) this.toastRoot.style.display = "none";
      return;
    }
    this.root.style.display = "flex";

    const isR2 = isRegion2Stage(stageIndex);
    const place = isR2 ? getRegion2Place(stageIndex) : getRegion1Place(stageIndex)!;
    const objectives = isR2 ? getRegion2Objectives(progress, stageIndex) : getStageObjectives(progress, stageIndex);
    const dialogue = isR2 ? getMajaDialogue(progress, stageIndex) : getTureDialogue(progress, stageIndex, shotsTaken);
    const sideDone = isR2 ? isRegion2SideDone(progress, stageIndex) : isStageSideDone(progress, stageIndex);
    const completedCount = isR2
      ? (progress.region2.stage0Done ? 1 : 0) + (progress.region2.stage1Done ? 1 : 0) + (progress.region2.stage2Done ? 1 : 0)
      : (progress.region1.bellRung ? 1 : 0) + (progress.region1.tntLeft && progress.region1.tntRight ? 1 : 0) + (progress.region1.bossDefeated ? 1 : 0);

    const objRows = objectives
      .map((o) => {
        const icon = o.done
          ? "<span style='color:#4ade80;font-weight:900;margin-right:6px;'>✓</span>"
          : "<span style='color:#ffd84d;font-weight:900;margin-right:6px;'>□</span>";
        const color = o.done ? "#a7f3d0;text-decoration:line-through;opacity:0.85;" : "#ffffff;";
        const count = o.progressText ? " <span style='color:#ffd84d;'>(" + o.progressText + ")</span>" : "";
        return (
          "<div style='font-size:15px;font-weight:800;line-height:1.28;color:" + color + "'>" +
          icon +
          L(o.label.sv, o.label.en) +
          count +
          "</div>"
        );
      })
      .join("");

    const sideRow =
      "<div style='margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.12);font-size:12.5px;font-weight:700;color:" +
      (sideDone ? "#86efac;text-decoration:line-through;" : "#cbd5e1;") +
      "'>" +
      (sideDone ? "★ " : "☆ ") +
      L(place.sideTargetLabel.sv, place.sideTargetLabel.en) +
      "</div>";

    const travelBadge = isTraveling
      ? "<div style='margin-top:5px;padding:3px 8px;border-radius:6px;background:rgba(56,189,248,0.22);border:1px solid #38bdf8;color:#7dd3fc;font-size:12px;font-weight:800;'>🧭 " +
        L("RESER LÄNGS DALVÄGEN…", "TRAVELING…") +
        "</div>"
      : "";

    const r1 = progress.region1;
    const earnedXp = isR2 ? progress.xp : Math.max(progress.xp,
      (r1.bellRung ? 100 : 0) + (r1.tntLeft && r1.tntRight ? 200 : 0) + (r1.bossDefeated ? 400 : 0) +
      (r1.side0 ? 50 : 0) + (r1.side1 ? 50 : 0) + (r1.side2 ? 50 : 0));
    const questCard = !isR2
      ? "<div data-bk-quest-line style='background:rgba(10,19,36,0.84);border:1.5px solid rgba(255,216,77,0.85);border-radius:10px;padding:6px 12px;box-shadow:0 6px 20px rgba(0,0,0,0.42);white-space:nowrap;display:flex;gap:10px;align-items:center;'>" +
        "<span style='color:#ffd84d;font-size:15px;font-weight:900;'>" + L(place.title.sv, place.title.en) + "</span>" +
        "<span style='color:#a7f3d0;font-size:13px;font-weight:900;'>" + completedCount + "/3</span>" +
        "<span style='color:#ffd84d;font-size:13px;font-weight:900;'>★ " + earnedXp + " XP</span></div>"
      : "<div style='background:rgba(10,19,36,0.84);backdrop-filter:blur(6px);border:1.5px solid rgba(255,216,77,0.85);border-radius:10px;padding:10px 13px;box-shadow:0 6px 20px rgba(0,0,0,0.42);'>" +
      "<div style='display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:4px;white-space:nowrap;'>" +
      "<span style='color:#4ade80;font-size:11.5px;font-weight:900;letter-spacing:0.06em;'>◆ " +
      (isR2 ? L("KRISTALLGRUVAN", "CRYSTAL MINES") : L("SMARAGDDALEN", "EMERALD VALLEY")) +
      "</span>" +
      "<span style='color:#ffd84d;font-size:12.5px;font-weight:900;'>" +
      completedCount + "/3 · ★ " + progress.xp + " XP" +
      "</span>" +
      "</div>" +
      "<div style='color:#ffd84d;font-size:17px;font-weight:900;margin-bottom:6px;text-shadow:0 1px 3px rgba(0,0,0,0.7);'>" +
      L(place.title.sv, place.title.en) +
      "</div>" +
      "<div style='display:flex;flex-direction:column;gap:3px;'>" +
      objRows +
      "</div>" +
      sideRow +
      travelBadge +
      "</div>";

    const bannerCard = showRegionBanner
      ? "<div data-bk-region1-banner style='background:linear-gradient(135deg,rgba(12,34,24,0.94),rgba(14,24,46,0.94));border:2px solid #ffd84d;border-radius:12px;padding:12px 14px;box-shadow:0 8px 26px rgba(0,0,0,0.55);text-align:center;'>" +
        "<div style='color:#ffd84d;font-size:17px;font-weight:900;'>★ " +
        L("SMARAGDDALEN KLAR!", "EMERALD VALLEY CLEAR!") +
        " ★</div>" +
        "<div style='color:#a7f3d0;font-size:12.5px;font-weight:800;margin-top:5px;'>◆ " +
        L("Smaragdnyckel", "Emerald Key") +
        " · ♛ " +
        L("Dalens Hjälte", "Valley Hero") +
        " · ✦ " +
        L("Gyllene Spår", "Golden Trail") +
        "</div>" +
        "<div style='color:#38bdf8;font-size:12px;font-weight:900;margin-top:4px;letter-spacing:0.05em;'>" +
        (isR2 ? L("AKT 3 UPPLÅST: HIMMELSTOPPARNA", "ACT 3 UNLOCKED: SKY PEAKS") : L("AKT 2 UPPLÅST: KRISTALLGRUVAN", "ACT 2 UNLOCKED: CRYSTAL MINES")) +
        "</div>" +
        "</div>"
      : "";

    this.root.innerHTML = questCard + bannerCard;

    // Auto-fading bottom-left dialogue toast (only shows when dialogue changes, fades after 4.5s!)
    if (this.toastRoot && isRegion1Stage(stageIndex)) this.toastRoot.style.display = "none";
    else if (this.toastRoot) {
      const key = dialogue ? stageIndex + ":" + dialogue.sv : "";
      const now = typeof performance !== "undefined" ? performance.now() : Date.now();
      if (key && key !== this.lastDialogueKey) {
        this.lastDialogueKey = key;
        this.dialogueShownAt = now;
      }
      const age = now - this.dialogueShownAt;
      if (dialogue && age < 4500 && !isTraveling) {
        this.toastRoot.style.display = "block";
        this.toastRoot.style.opacity = age > 3800 ? "0" : "1";
        this.toastRoot.innerHTML =
          "<div style='background:rgba(12,22,42,0.86);backdrop-filter:blur(6px);border:1.5px solid #38bdf8;border-radius:10px;padding:8px 12px;box-shadow:0 4px 16px rgba(0,0,0,0.42);display:flex;align-items:center;gap:8px;'>" +
          "<span style='font-size:18px;'>🔨</span>" +
          "<div><span style='color:#7dd3fc;font-size:11px;font-weight:900;letter-spacing:0.04em;'>" +
          (isR2 ? L("MAJA", "MAJA") : L("TURE", "TURE")) +
          ": </span><span style='color:#ffffff;font-size:14.5px;font-weight:800;'>“" +
          L(dialogue.sv, dialogue.en) +
          "”</span></div></div>";
      } else {
        this.toastRoot.style.display = "none";
      }
    }
  }
}
