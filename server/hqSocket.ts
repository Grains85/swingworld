import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

// ============================================================================
// Just enough of a WebSocket server (RFC 6455) for the HQ link: text messages
// between programs on this computer. No extensions, no binary messages.
// ============================================================================

/** The most one message may hold (bytes): the link carries small ones; a hole goes over plain HTTP. */
const MAX_MESSAGE = 256 * 1024;

export type HqSocket = {
  send(text: string): void;
  close(): void;
};

export type HqSocketHandlers = {
  onMessage(text: string): void;
  onClose(): void;
};

function frame(opcode: number, payload: Buffer): Buffer {
  const n = payload.length;
  const head = n < 126 ? Buffer.alloc(2) : n < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
  head[0] = 0x80 | opcode;
  if (n < 126) head[1] = n;
  else if (n < 65536) {
    head[1] = 126;
    head.writeUInt16BE(n, 2);
  } else {
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([head, payload]);
}

/** Answers the upgrade request and hands back the open socket, or null if it is not a WebSocket request. */
export function acceptHqSocket(req: IncomingMessage, stream: Duplex, first: Buffer, handlers: HqSocketHandlers): HqSocket | null {
  const key = req.headers["sec-websocket-key"];
  if (typeof key !== "string" || (req.headers.upgrade ?? "").toLowerCase() !== "websocket") {
    stream.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
    return null;
  }
  const accept = createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  // (Unreal's client asks for a sub-protocol and wants it said back)
  const protocol = String(req.headers["sec-websocket-protocol"] ?? "").split(",")[0].trim();
  const named = /^[\w.+-]+$/.test(protocol) ? `Sec-WebSocket-Protocol: ${protocol}\r\n` : "";
  stream.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n${named}\r\n`);
  (stream as Duplex & { setNoDelay?: (on: boolean) => void }).setNoDelay?.(true);

  let buf: Buffer = first;
  let parts: Buffer[] = [];
  let size = 0;
  let open = true;
  const finish = (): void => {
    if (!open) return;
    open = false;
    stream.destroy();
    handlers.onClose();
  };
  const read = (): void => {
    while (open && buf.length >= 2) {
      const fin = (buf[0] & 0x80) !== 0;
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let n = buf[1] & 0x7f;
      let at = 2;
      if (n === 126) {
        if (buf.length < 4) return;
        n = buf.readUInt16BE(2);
        at = 4;
      } else if (n === 127) {
        if (buf.length < 10) return;
        n = Number(buf.readBigUInt64BE(2));
        at = 10;
      }
      // (a client always masks what it sends)
      if (!masked || size + n > MAX_MESSAGE) return finish();
      if (buf.length < at + 4 + n) return;
      const mask = buf.subarray(at, at + 4);
      const data = Buffer.from(buf.subarray(at + 4, at + 4 + n));
      for (let i = 0; i < n; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(at + 4 + n);
      if (opcode === 8) {
        stream.write(frame(8, data.subarray(0, 2)));
        return finish();
      }
      if (opcode === 9) stream.write(frame(10, data));
      else if (opcode === 1 || opcode === 0) {
        parts.push(data);
        size += n;
        if (fin) {
          const text = Buffer.concat(parts).toString("utf8");
          parts = [];
          size = 0;
          handlers.onMessage(text);
        }
      }
    }
  };
  stream.on("data", (chunk: Buffer) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    read();
  });
  stream.on("error", finish);
  stream.on("end", finish);
  stream.on("close", finish);
  // (what came along with the request is read once the caller has the socket in hand)
  if (first.length) queueMicrotask(read);
  return {
    send: (text) => {
      if (open) stream.write(frame(1, Buffer.from(text, "utf8")));
    },
    close: () => {
      if (!open) return;
      stream.write(frame(8, Buffer.from([0x03, 0xe8])));
      finish();
    },
  };
}
