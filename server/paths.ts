import os from "node:os";
import path from "node:path";

export function defaultProteeRoot(): string | null {
  if (process.env.PROTEE_ROOT_PATH) return process.env.PROTEE_ROOT_PATH;
  if (process.env.APPDATA) return path.join(process.env.APPDATA, "ProTeeUnited");
  if (process.env.USERPROFILE) {
    return path.join(process.env.USERPROFILE, "AppData", "Roaming", "ProTeeUnited");
  }
  return null;
}

export function defaultRoundFile(): string | null {
  if (process.env.GSPRO_ROUND_FILE_PATH) return process.env.GSPRO_ROUND_FILE_PATH;
  const profile = process.env.USERPROFILE ?? (process.platform === "win32" ? os.homedir() : null);
  if (!profile) return null;
  return path.join(profile, "AppData", "LocalLow", "GSPro", "GSPro", "currentRound.dat");
}

export function defaultPlayerLog(): string | null {
  if (process.env.SWINGWORLD_PLAYER_LOG) return process.env.SWINGWORLD_PLAYER_LOG;
  if (process.env.GSPRO_PLAYER_LOG_PATH) return process.env.GSPRO_PLAYER_LOG_PATH;
  const profile = process.env.USERPROFILE ?? (process.platform === "win32" ? os.homedir() : null);
  if (!profile) return null;
  return path.join(profile, "AppData", "LocalLow", "GSPro", "GSPro", "Player.log");
}

export function todayLogPath(root: string, day = new Date()): string {
  const stamp = [
    day.getFullYear(),
    String(day.getMonth() + 1).padStart(2, "0"),
    String(day.getDate()).padStart(2, "0"),
  ].join("-");
  return path.join(root, "Logs", `LogFile-${stamp}.txt`);
}
