/**
 * [VI] Chọn ô nào được xem video trong phòng học (mục 10, G4-01): mỗi người xem tối đa 9 ô video, các ô còn lại chỉ hiện
 *      avatar và không tải hình (tiết kiệm băng thông). Thứ tự ưu tiên: người đang chia sẻ màn hình, chính mình, GV/admin,
 *      người vừa nói gần nhất, rồi theo thứ tự vào phòng. Thuần, có test riêng.
 * [EN] Picks which tiles show video in the room (section 10, G4-01): each viewer sees at most 9 video tiles, the rest
 *      show an avatar and download no video (saving bandwidth). Priority: screen sharers, yourself, teachers/admins, the
 *      most recent speakers, then join order. Pure, tested on its own.
 * @req 10, 4P
 */

/** [VI] Số ô video tối đa mỗi người xem. / [EN] Most video tiles per viewer. */
export const MAX_VIDEO_TILES = 9;

/** [VI] Một người trong phòng, nhìn từ góc chọn ô. / [EN] One person, as the tile picker sees them. */
export interface TileCandidate {
  identity: string;
  isLocal: boolean;
  isHost: boolean;
  sharingScreen: boolean;
  /** [VI] Lần nói gần nhất (ms), 0 nếu chưa nói. / [EN] Last spoke (ms), 0 if never. */
  lastSpokeAt: number;
  /** [VI] Thứ tự vào phòng. / [EN] Join order. */
  joinOrder: number;
}

const rank = (c: TileCandidate) =>
  [
    c.sharingScreen ? 0 : 1,
    c.isLocal ? 0 : 1,
    c.isHost ? 0 : 1,
    -c.lastSpokeAt,
    c.joinOrder,
  ] as const;

/**
 * [VI] Sắp xếp người trong phòng theo thứ tự hiện ô. / [EN] Orders people by tile priority.
 * @req 10
 */
export function orderTiles<T extends TileCandidate>(candidates: readonly T[]): T[] {
  return [...candidates].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    for (let i = 0; i < ra.length; i += 1) {
      const diff = (ra[i] ?? 0) - (rb[i] ?? 0);
      if (diff !== 0) return diff;
    }
    return 0;
  });
}

/**
 * [VI] Những người được xem video: tối đa 9 người đầu theo thứ tự ưu tiên.
 * [EN] Who gets video: the first 9 people by priority.
 * @req 10
 */
export function videoIdentities(
  candidates: readonly TileCandidate[],
  max = MAX_VIDEO_TILES,
): Set<string> {
  return new Set(
    orderTiles(candidates)
      .slice(0, max)
      .map((c) => c.identity),
  );
}
