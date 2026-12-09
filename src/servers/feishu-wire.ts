import { Frame as frameType } from "./feishu-wire.generated.js";

export type FeishuFrame = {
  SeqID: string;
  LogID: string;
  service: number;
  method: number;
  headers: Array<{ key: string; value: string }>;
  payloadEncoding?: string;
  payloadType?: string;
  payload?: Uint8Array;
  LogIDNew?: string;
};

export function encodeFeishuFrame(frame: FeishuFrame): Uint8Array {
  for (const value of [frame.SeqID, frame.LogID]) {
    if (!/^(0|[1-9][0-9]*)$/u.test(value) || BigInt(value) > 0xffff_ffff_ffff_ffffn) {
      throw new Error("Feishu frame IDs must be uint64 decimal strings.");
    }
  }
  const message = frameType.fromObject(frame);
  const error = frameType.verify(message);
  if (error) {
    throw new Error(error);
  }
  return frameType.encode(message).finish();
}

export function decodeFeishuFrame(bytes: Uint8Array): FeishuFrame {
  return frameType.toObject(frameType.decode(bytes), {
    longs: String,
    arrays: true,
  }) as FeishuFrame;
}

export function feishuHeader(frame: FeishuFrame, key: string): string | undefined {
  return frame.headers.find((header) => header.key === key)?.value;
}
