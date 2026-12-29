// ============================================================================
// Blockkaos Story — Projector-Readable WoW-Style Quest Log & Dialogue HUD
// Readable from 3.4m on a 4m x 3m golf simulator projector.
// ============================================================================

import { L } from "../../../i18n/index";
import {
  getRegion1Place,
  getStageObjectives,
  getTureDialogue,
  isRegion1Stage,
  type StoryQuestProgress,
} from "./storyQuest";

export class StoryQuestHud {
  private root: HTMLDivElement | null = null;

  mount(): void {
    if (typeof document === "undefined" || !document.body || this.root) return;
    const el = document.createElement("div");
    el.className = "bk-story-quest-hud";
    el.style.cssText =
      "position:fixed;top:92px;left:24px;z-index:21;display:flex;flex-direction:column;gap:12px;max-width:390px;pointer-events:none;font-family:'Segoe UI','Inter',system-ui,-apple-system,sans-serif;";
    document.body.append(el);
    this.root = el;
  }

  unmount(): void {
    this.root?.remove();
    this.root = null;
  }

  update(
    progress: StoryQuestProgress,
    stageIndex: number,
    shotsTaken: number,
    isTraveling: boolean,
    showRegionBanner: boolean,
  ): void {
    if (!this.root) return;
    if (!isRegion1Stage(stageIndex)) {
      this.root.style.display = "none";
      return;
    }
    this.root.style.display = "flex";

    const place = getRegion1Place(stageIndex)!;
    const objectives = getStageObjectives(progress, stageIndex);
    const dialogue = getTureDialogue(progress, stageIndex, shotsTaken);
    const completedCount =
      (progress.region1.bellRung ? 1 : 0) +
      (progress.region1.tntLeft && progress.region1.tntRight ? 1 : 0) +
      (progress.region1.bossDefeated ? 1 : 0);

    const objRows = objectives
      .map((o) => {
        const icon = o.done
          ? "<span style='color:#4ade80;font-weight:900;margin-right:8px;'>✓</span>"
          : "<span style='color:#ffd84d;font-weight:900;margin-right:8px;'>□</span>";
        const color = o.done ? "#a7f3d0;text-decoration:line-through;opacity:0.85;" : "#ffffff;";
        const count = o.progressText ? " <span style='color:#ffd84d;'>(" + o.progressText + ")</span>" : "";
        return (
          "<div style='font-size:18px;font-weight:800;line-height:1.3;color:" + color + "'>" +
          icon +
          L(o.label.sv, o.label.en) +
          count +
          "</div>"
        );
      })
      .join("");

    const travelBadge = isTraveling
      ? "<div style='margin-top:6px;padding:4px 10px;border-radius:6px;background:rgba(56,189,248,0.22);border:1px solid #38bdf8;color:#7dd3fc;font-size:14px;font-weight:800;letter-spacing:0.04em;'>🧭 " +
        L("RESER LÄNGS DALVÄGEN…", "TRAVELING ALONG THE ROAD…") +
        "</div>"
      : "";

    const badges: string[] = [];
    if (progress.emeraldKey) badges.push("◆ " + L("Smaragdnyckel", "Emerald Key"));
    if (progress.valleyHero) badges.push("♛ " + L("Dalens Hjälte", "Valley Hero"));
    if (progress.goldenDriverTrail) badges.push("✦ " + L("Gyllene Bollspår", "Golden Trail"));

    const badgeRow =
      badges.length > 0
        ? "<div style='margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,216,77,0.25);display:flex;flex-wrap:wrap;gap:6px;font-size:13px;font-weight:800;color:#fde68a;'>" +
          badges.map((b) => "<span style='background:rgba(255,216,77,0.16);padding:3px 8px;border-radius:6px;'>" + b + "</span>").join("") +
          "</div>"
        : "";

    const questCard =
      "<div style='background:rgba(10,19,36,0.90);border:2px solid #ffd84d;border-radius:12px;padding:14px 18px;box-shadow:0 8px 28px rgba(0,0,0,0.48);'>" +
      "<div style='display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;'>" +
      "<span style='color:#4ade80;font-size:14px;font-weight:900;letter-spacing:0.06em;'>◆ " +
      L("SMARAGDDALEN", "EMERALD VALLEY") +
      "</span>" +
      "<span style='color:#ffd84d;font-size:15px;font-weight:900;'>" +
      completedCount + "/3 · ★ " + progress.xp + " XP" +
      "</span>" +
      "</div>" +
      "<div style='color:#ffd84d;font-size:22px;font-weight:900;margin-bottom:10px;text-shadow:0 2px 4px rgba(0,0,0,0.65);'>" +
      L(place.title.sv, place.title.en) +
      "</div>" +
      "<div style='display:flex;flex-direction:column;gap:6px;'>" +
      objRows +
      "</div>" +
      travelBadge +
      badgeRow +
      "</div>";

    const dialogueCard = dialogue
      ? "<div style='background:rgba(14,26,48,0.92);border:2px solid #38bdf8;border-radius:12px;padding:12px 16px;box-shadow:0 6px 22px rgba(0,0,0,0.45);display:flex;align-items:flex-start;gap:10px;'>" +
        "<div style='font-size:26px;line-height:1;'>🔨</div>" +
        "<div>" +
        "<div style='color:#7dd3fc;font-size:13px;font-weight:900;letter-spacing:0.05em;margin-bottom:2px;'>" +
        L("BYGGMÄSTARE TURE", "MASTER BUILDER TURE") +
        "</div>" +
        "<div style='color:#ffffff;font-size:18px;font-weight:800;line-height:1.25;'>" +
        "“" + L(dialogue.sv, dialogue.en) + "”" +
        "</div>" +
        "</div>" +
        "</div>"
      : "";

    const bannerCard = showRegionBanner
      ? "<div data-bk-region1-banner style='background:linear-gradient(135deg,rgba(12,32,24,0.96),rgba(14,24,46,0.96));border:3px solid #ffd84d;border-radius:14px;padding:16px 20px;box-shadow:0 10px 32px rgba(0,0,0,0.6);text-align:center;'>" +
        "<div style='color:#ffd84d;font-size:22px;font-weight:900;letter-spacing:0.04em;'>★ " +
        L("SMARAGDDALEN KLAR!", "EMERALD VALLEY CLEAR!") +
        " ★</div>" +
        "<div style='color:#a7f3d0;font-size:16px;font-weight:800;margin-top:8px;'>◆ " +
        L("Smaragdnyckel", "Emerald Key") +
        " · ♛ " +
        L("Dalens Hjälte", "Valley Hero") +
        " · ✦ " +
        L("Gyllene Bollspår", "Golden Trail") +
        "</div>" +
        "<div style='color:#38bdf8;font-size:15px;font-weight:900;margin-top:6px;letter-spacing:0.06em;'>" +
        L("AKT 2 UPPLÅST: KRISTALLGRUVAN", "ACT 2 UNLOCKED: CRYSTAL MINES") +
        "</div>" +
        "</div>"
      : "";

    this.root.innerHTML = questCard + dialogueCard + bannerCard;
  }
}

