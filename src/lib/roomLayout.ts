import type { RoomMapLayout, RoomPlacementMode } from '../types/database';

const LAYOUT_TAG_REGEX = /\n?\[\[layout:(top|bottom|next_to)(?::([^\]]+))?\]\]\s*$/i;

/**
 * Extracts optional floor-plan placement metadata embedded at the end of a room
 * description so custom layout persists across devices/Supabase without requiring
 * an extra database column migration.
 */
export function parseRoomDescriptionLayout(
  rawDescription: string | null | undefined,
  explicitLayout?: RoomMapLayout | null
): { description: string | null; map_layout: RoomMapLayout | null } {
  const raw = rawDescription ?? '';
  const match = raw.match(LAYOUT_TAG_REGEX);

  let parsedLayout: RoomMapLayout | null = explicitLayout ?? null;
  if (match) {
    const placement = match[1].toLowerCase() as RoomPlacementMode;
    const anchor = match[2]?.trim() || null;
    parsedLayout =
      placement === 'next_to' && anchor
        ? { placement: 'next_to', anchor_room: anchor }
        : placement === 'top' || placement === 'bottom'
          ? { placement, anchor_room: null }
          : null;
  }

  const cleaned = raw.replace(LAYOUT_TAG_REGEX, '').trim();
  return {
    description: cleaned || null,
    map_layout: parsedLayout,
  };
}

/**
 * Encodes clean description text together with optional floor-plan placement
 * metadata for persistence in the `rooms.description` column.
 */
export function encodeRoomDescriptionLayout(
  description: string | null | undefined,
  mapLayout?: RoomMapLayout | null
): string | null {
  const cleaned = (description ?? '').replace(LAYOUT_TAG_REGEX, '').trim();

  let tag = '';
  if (mapLayout?.placement === 'top') {
    tag = '[[layout:top]]';
  } else if (mapLayout?.placement === 'bottom') {
    tag = '[[layout:bottom]]';
  } else if (mapLayout?.placement === 'next_to' && mapLayout.anchor_room?.trim()) {
    tag = `[[layout:next_to:${mapLayout.anchor_room.trim()}]]`;
  }

  if (!tag) return cleaned || null;
  return cleaned ? `${cleaned}\n${tag}` : tag;
}

export interface LayoutableRoom {
  id: string;
  room_number: string;
  created_at?: string;
  map_layout?: RoomMapLayout | null;
}

function compareRoomsOrder(a: LayoutableRoom, b: LayoutableRoom): number {
  const timeA = a.created_at ? Date.parse(a.created_at) : 0;
  const timeB = b.created_at ? Date.parse(b.created_at) : 0;
  if (timeA !== timeB) return timeA - timeB;
  return a.room_number.localeCompare(b.room_number, undefined, { numeric: true });
}

/**
 * Computes architectural floor blueprint rows for North (top) and South (bottom)
 * wings without splitting or reshuffling existing rooms when a new room is added.
 *
 * - Existing rooms without explicit `map_layout` keep their original base split.
 * - `placement: 'top'` adds a dedicated full-width row at the top of North Wing.
 * - `placement: 'bottom'` adds a dedicated full-width row at the bottom of South Wing.
 * - `placement: 'next_to'` extends horizontally right beside the chosen `anchor_room`
 *   in the exact same row (supporting chained placements).
 */
export function buildFloorBlueprintRows<T extends LayoutableRoom>(
  floorRooms: T[],
  visibleIds?: Set<string>
): { northRows: T[][]; southRows: T[][] } {
  const sorted = [...floorRooms].sort((a, b) =>
    a.room_number.localeCompare(b.room_number, undefined, { numeric: true })
  );

  const baseRooms: T[] = [];
  const topRooms: T[] = [];
  const bottomRooms: T[] = [];
  const nextToRooms: T[] = [];

  for (const room of sorted) {
    const placement = room.map_layout?.placement;
    if (placement === 'top') {
      topRooms.push(room);
    } else if (placement === 'bottom') {
      bottomRooms.push(room);
    } else if (placement === 'next_to' && room.map_layout?.anchor_room) {
      nextToRooms.push(room);
    } else {
      baseRooms.push(room);
    }
  }

  const northRows: T[][] = [];
  const southRows: T[][] = [];

  if (baseRooms.length > 0) {
    const splitIdx = Math.ceil(baseRooms.length / 2);
    const baseNorth = baseRooms.slice(0, splitIdx);
    const baseSouth = baseRooms.slice(splitIdx);
    if (baseNorth.length > 0) northRows.push(baseNorth);
    if (baseSouth.length > 0) southRows.push(baseSouth);
  }

  // Dedicated full-width rows on Top (North) or Bottom (South) — never splits existing rooms
  for (const room of topRooms.sort(compareRoomsOrder)) {
    northRows.unshift([room]);
  }
  for (const room of bottomRooms.sort(compareRoomsOrder)) {
    southRows.push([room]);
  }

  // Extend horizontally beside the selected anchor room (supports chains)
  let pendingNext = nextToRooms.sort(compareRoomsOrder);
  let progressed = true;
  while (pendingNext.length > 0 && progressed) {
    progressed = false;
    const stillPending: T[] = [];

    for (const room of pendingNext) {
      const anchorKey = (room.map_layout?.anchor_room ?? '').trim().toLowerCase();
      let inserted = false;

      const tryInsert = (rows: T[][]) => {
        for (const row of rows) {
          const anchorIdx = row.findIndex(
            (r) => r.room_number.trim().toLowerCase() === anchorKey
          );
          if (anchorIdx !== -1) {
            row.splice(anchorIdx + 1, 0, room);
            return true;
          }
        }
        return false;
      };

      inserted = tryInsert(northRows) || tryInsert(southRows);
      if (inserted) {
        progressed = true;
      } else {
        stillPending.push(room);
      }
    }

    pendingNext = stillPending;
  }

  // Graceful fallback if an anchor room was deleted or moved to another floor
  for (const room of pendingNext) {
    if (northRows.length === 0) {
      northRows.push([room]);
    } else {
      southRows.push([room]);
    }
  }

  if (!visibleIds) {
    return { northRows, southRows };
  }

  return {
    northRows: northRows
      .map((row) => row.filter((r) => visibleIds.has(r.id)))
      .filter((row) => row.length > 0),
    southRows: southRows
      .map((row) => row.filter((r) => visibleIds.has(r.id)))
      .filter((row) => row.length > 0),
  };
}

/**
 * Returns a human-readable wing location label for an existing room on a floor.
 */
export function getRoomWingLabel<T extends LayoutableRoom>(
  roomNumber: string,
  floorRooms: T[]
): 'Top / North Wing' | 'Bottom / South Wing' {
  const { northRows } = buildFloorBlueprintRows(floorRooms);
  const key = roomNumber.trim().toLowerCase();
  for (const row of northRows) {
    if (row.some((r) => r.room_number.trim().toLowerCase() === key)) {
      return 'Top / North Wing';
    }
  }
  return 'Bottom / South Wing';
}
