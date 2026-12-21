/** Passive ProTee semantic-log patterns reused from CaddieJ's verified reader. */

export type ProteeEvent =
  | { kind: "ready" }
  | { kind: "finding" }
  | { kind: "hit"; triggerId: string }
  | { kind: "dispatched" };

const READY = /VX status changed:\s*READY FOR SHOT/i;
const FINDING = /VX status changed:\s*FINDING BALL/i;
const TRIGGER = /Received trigger\s+(\d+)\s+buffer image 1 of the\s+\d+/i;
const SENT = /Sending shot to game:/i;

export function eventsFromProteeLine(line: string): ProteeEvent[] {
  const text = line.trim();
  if (!text) return [];
  const events: ProteeEvent[] = [];
  if (READY.test(text)) events.push({ kind: "ready" });
  if (FINDING.test(text)) events.push({ kind: "finding" });
  const trigger = TRIGGER.exec(text);
  if (trigger) events.push({ kind: "hit", triggerId: trigger[1] ?? "" });
  if (SENT.test(text)) events.push({ kind: "dispatched" });
  return events;
}
