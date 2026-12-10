import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BedDouble,
  Building2,
  Calculator,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Columns2,
  Compass,
  Edit3,
  FilePlus2,
  Flame,
  LogOut,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Video,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  createLease,
  createRoom,
  createUtility,
  deleteRoom,
  deleteUtility,
  fetchLeases,
  fetchRoomInspections,
  fetchRoomsWithUtilities,
  fetchRoomWaitlist,
  fetchUtilities,
  joinRoomWaitlist,
  removeRoomWaitlistEntry,
  saveRoomUtilities,
  updateRoom,
  updateUtility,
} from '../lib/api';
import { formatCurrency, formatDate } from '../lib/format';
import { compressRoomPhoto, getRoomImageUrl } from '../lib/roomImages';
import { buildFloorBlueprintRows, getRoomWingLabel } from '../lib/roomLayout';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import type {
  Lease,
  RoomInspection,
  RoomMapLayout,
  RoomPlacementMode,
  RoomStatus,
  RoomType,
  RoomWaitlistEntry,
  RoomWithUtilities,
  Utility,
} from '../types/database';

type VisualRoomStatus = 'available' | 'occupied' | 'reserved' | 'maintenance';

interface MappedRoom extends RoomWithUtilities {
  visualStatus: VisualRoomStatus;
  activeLease: Lease | null;
  pendingLease: Lease | null;
  latestInspection: RoomInspection | null;
}

const BLUEPRINT_STYLES: Record<
  VisualRoomStatus,
  {
    roomBg: string;
    selectedRing: string;
    dot: string;
    badge: string;
    label: string;
    doorColor: string;
  }
> = {
  available: {
    roomBg: 'border-emerald-400/90 bg-emerald-50/90 hover:bg-emerald-100/80 text-emerald-950',
    selectedRing: 'ring-2 ring-emerald-600 ring-offset-2 border-emerald-600 bg-emerald-100/90',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-600 text-white',
    label: 'Vacant',
    doorColor: 'border-emerald-500 bg-white',
  },
  occupied: {
    roomBg: 'border-crimson-300 bg-crimson-50/90 hover:bg-crimson-100/80 text-[#2A0E12]',
    selectedRing: 'ring-2 ring-crimson-700 ring-offset-2 border-crimson-700 bg-crimson-100/95',
    dot: 'bg-crimson-600',
    badge: 'bg-crimson-700 text-white',
    label: 'Occupied',
    doorColor: 'border-crimson-500 bg-white',
  },
  reserved: {
    roomBg: 'border-purple-300 bg-purple-50/90 hover:bg-purple-100/80 text-purple-950',
    selectedRing: 'ring-2 ring-purple-600 ring-offset-2 border-purple-600 bg-purple-100/90',
    dot: 'bg-purple-600',
    badge: 'bg-purple-600 text-white',
    label: 'Reserved',
    doorColor: 'border-purple-500 bg-white',
  },
  maintenance: {
    roomBg: 'border-amber-400 bg-amber-50/90 hover:bg-amber-100/80 text-amber-950',
    selectedRing: 'ring-2 ring-amber-600 ring-offset-2 border-amber-600 bg-amber-100/90',
    dot: 'bg-amber-500',
    badge: 'bg-amber-600 text-white',
    label: 'Maintenance',
    doorColor: 'border-amber-500 bg-white',
  },
};

function BlueprintRoomBlock({
  room,
  selected,
  wing,
  isAdmin,
  onSelect,
}: {
  room: MappedRoom;
  selected: boolean;
  wing: 'north' | 'south';
  isAdmin: boolean;
  onSelect: () => void;
}) {
  const style = BLUEPRINT_STYLES[room.visualStatus];
  const bedCount = Math.min(Math.max(room.capacity, 1), 4);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative flex min-h-[126px] flex-col justify-between rounded-xl border-2 p-3 text-left transition-all ${
        selected ? style.selectedRing : style.roomBg
      }`}
    >
      {/* Exterior wall window strip */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-1/2 h-1.5 w-12 -translate-x-1/2 rounded-full bg-sky-400/60 ${
          wing === 'north' ? '-top-1' : '-bottom-1'
        }`}
      />

      {/* Doorway indicator facing the central corridor */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute left-5 flex h-2.5 w-7 items-center justify-center rounded-sm border-2 ${style.doorColor} ${
          wing === 'north' ? '-bottom-[6px]' : '-top-[6px]'
        }`}
      >
        <span className="h-0.5 w-3.5 rounded-full bg-current opacity-40" />
      </span>

      {/* Top row: Room Number + Status */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="block text-[10px] font-extrabold tracking-widest uppercase opacity-65">
            {room.room_type}
          </span>
          <span className="font-display text-xl font-black leading-none tracking-tight">
            {room.room_number}
          </span>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${style.badge}`}
        >
          {style.label}
        </span>
      </div>

      {/* Middle: Mini Architectural Bed Icons */}
      <div className="my-2 flex items-center gap-1.5">
        <div className="flex items-center gap-1 rounded-lg bg-white/75 px-2 py-1 ring-1 ring-black/5">
          {Array.from({ length: bedCount }).map((_, idx) => (
            <BedDouble key={idx} className="h-3.5 w-3.5 opacity-80" />
          ))}
        </div>
        <span className="text-[11px] font-semibold opacity-75">
          {room.capacity} {room.capacity > 1 ? 'beds' : 'bed'}
        </span>
      </div>

      {/* Bottom: Compact Rate & Occupant Hint */}
      <div className="flex items-center justify-between border-t border-black/10 pt-1.5 text-[11px]">
        <span className="font-display font-extrabold">
          {formatCurrency(room.total_monthly_package)}
          <span className="font-sans text-[10px] font-normal opacity-70">/mo</span>
        </span>
        <span className="max-w-[90px] truncate text-[10px] font-semibold opacity-75">
          {isAdmin && room.activeLease
            ? room.activeLease.tenant_name?.split(' ')[0]
            : `${room.utilities.length} util.`}
        </span>
      </div>
    </button>
  );
}

export function RoomMapPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [activeTab, setActiveTab] = useState<'map' | 'utilities'>('map');
  const [rooms, setRooms] = useState<MappedRoom[]>([]);
  const [utilities, setUtilities] = useState<Utility[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedFloor, setSelectedFloor] = useState<number>(1);
  const [statusFilter, setStatusFilter] = useState<VisualRoomStatus | 'all'>('all');
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Tenant Request Lease Modal
  const [requestRoom, setRequestRoom] = useState<MappedRoom | null>(null);
  const [leaseForm, setLeaseForm] = useState({
    start_date: '2026-12-01',
    end_date: '2027-11-30',
    notes: '',
  });

  // Admin Room Create/Edit Modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomWithUtilities | null>(null);
  const [roomForm, setRoomForm] = useState({
    room_number: '',
    floor: 1,
    room_type: 'Single' as RoomType,
    capacity: 1,
    monthly_rate: 5500,
    status: 'available' as RoomStatus,
    description: '',
    image_url: null as string | null,
    placement: 'bottom' as 'default' | RoomPlacementMode,
    anchor_room: '',
  });

  // Admin Room Utilities Assignment Modal
  const [assignRoom, setAssignRoom] = useState<RoomWithUtilities | null>(null);
  const [selectedUtils, setSelectedUtils] = useState<Record<string, number>>({});

  // Admin Utility Catalog Create/Edit Modal
  const [utilModalOpen, setUtilModalOpen] = useState(false);
  const [editingUtil, setEditingUtil] = useState<Utility | null>(null);
  const [utilForm, setUtilForm] = useState({
    name: '',
    description: '',
    default_monthly_fee: 300,
    is_active: true,
  });

  // Admin Delete Confirmations
  const [deleteTargetRoom, setDeleteTargetRoom] = useState<RoomWithUtilities | null>(null);
  const [deleteTargetUtil, setDeleteTargetUtil] = useState<Utility | null>(null);

  // Room Upgrade & Transfer Waitlist
  const [waitlist, setWaitlist] = useState<RoomWaitlistEntry[]>([]);
  const [waitlistModalRoom, setWaitlistModalRoom] = useState<MappedRoom | null>(null);
  const [waitlistNote, setWaitlistNote] = useState('');

  const loadMap = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const [roomRows, leaseRows, inspRows, utilRows, waitlistRows] = await Promise.all([
          fetchRoomsWithUtilities(),
          fetchLeases(user),
          fetchRoomInspections(),
          fetchUtilities(),
          fetchRoomWaitlist(user),
        ]);

        const mapped: MappedRoom[] = roomRows.map((room) => {
          const activeLease =
            leaseRows.find((l) => l.room_id === room.id && l.status === 'active') ?? null;
          const pendingLease =
            leaseRows.find((l) => l.room_id === room.id && l.status === 'pending') ?? null;
          const latestInspection = inspRows.find((i) => i.room_id === room.id) ?? null;

          let visualStatus: VisualRoomStatus = room.status;
          if (room.status === 'available' && pendingLease) {
            visualStatus = 'reserved';
          }

          return {
            ...room,
            visualStatus,
            activeLease,
            pendingLease,
            latestInspection,
          };
        });

        setRooms(mapped);
        setUtilities(utilRows);
        setWaitlist(waitlistRows);
        setSelectedRoomId((prev) => {
          if (prev && mapped.some((r) => r.id === prev)) return prev;
          const firstFloorRoom = mapped.find((r) => r.floor === 1) ?? mapped[0];
          return firstFloorRoom ? firstFloorRoom.id : null;
        });
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load floor map.', 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, showToast]
  );

  useLiveSync({
    enabled: Boolean(user),
    tables: ['rooms', 'utilities', 'room_utilities', 'leases', 'room_inspections', 'room_waitlist'],
    onSync: () => loadMap(true),
  });

  useEffect(() => {
    loadMap();
  }, [loadMap]);

  // Tenant: Join / Leave Room Upgrade Waitlist
  const handleJoinWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !waitlistModalRoom) return;
    setSaving(true);
    try {
      await joinRoomWaitlist({
        room_id: waitlistModalRoom.id,
        tenant_id: user.id,
        notes: waitlistNote,
      });
      showToast(`You joined the upgrade waitlist for Room ${waitlistModalRoom.room_number}!`);
      setWaitlistModalRoom(null);
      setWaitlistNote('');
      await loadMap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to join waitlist.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveWaitlist = async (entryId: string, label: string) => {
    setSaving(true);
    try {
      await removeRoomWaitlistEntry(entryId);
      showToast(label, 'info');
      await loadMap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update waitlist.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Tenant: Request Lease directly from Floor Map
  const openRequestLease = (room: MappedRoom) => {
    setRequestRoom(room);
    setLeaseForm({
      start_date: '2026-12-01',
      end_date: '2027-11-30',
      notes: '',
    });
  };

  const handleRequestLease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !requestRoom) return;
    setSaving(true);
    try {
      await createLease({
        tenant_id: user.id,
        room_id: requestRoom.id,
        start_date: leaseForm.start_date,
        end_date: leaseForm.end_date,
        monthly_rent: requestRoom.monthly_rate,
        security_deposit: requestRoom.monthly_rate,
        status: 'pending',
        notes: leaseForm.notes,
      });
      showToast(
        `Lease request for Room ${requestRoom.room_number} submitted for owner approval!`
      );
      setRequestRoom(null);
      await loadMap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit lease request.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Admin: Quick status & photo upload
  const handleQuickStatus = async (roomId: string, status: RoomStatus) => {
    setSaving(true);
    try {
      await updateRoom(roomId, { status });
      showToast(`Room status updated to ${status}.`);
      await loadMap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRoomPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetRoom = rooms.find((r) => r.id === selectedRoomId);
    if (!file || !targetRoom) return;
    setSaving(true);
    try {
      const dataUrl = await compressRoomPhoto(file);
      await updateRoom(targetRoom.id, { image_url: dataUrl });
      showToast(`Photo updated for Room ${targetRoom.room_number}!`);
      await loadMap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload room photo.', 'error');
    } finally {
      setSaving(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  // Admin: Room Create / Edit / Delete
  const openCreateRoom = () => {
    setEditingRoom(null);
    const sameFloorRooms = rooms
      .filter((r) => r.floor === selectedFloor)
      .sort((a, b) => a.room_number.localeCompare(b.room_number, undefined, { numeric: true }));
    setRoomForm({
      room_number: '',
      floor: selectedFloor,
      room_type: 'Single',
      capacity: 1,
      monthly_rate: 5500,
      status: 'available',
      description: '',
      image_url: null,
      placement: sameFloorRooms.length > 0 ? 'bottom' : 'top',
      anchor_room: sameFloorRooms[sameFloorRooms.length - 1]?.room_number ?? '',
    });
    setRoomModalOpen(true);
  };

  const openEditRoom = (room: RoomWithUtilities) => {
    setEditingRoom(room);
    const sameFloorOtherRooms = rooms
      .filter((r) => r.floor === room.floor && r.id !== room.id)
      .sort((a, b) => a.room_number.localeCompare(b.room_number, undefined, { numeric: true }));
    setRoomForm({
      room_number: room.room_number,
      floor: room.floor,
      room_type: room.room_type,
      capacity: room.capacity,
      monthly_rate: room.monthly_rate,
      status: room.status,
      description: room.description ?? '',
      image_url: room.image_url ?? null,
      placement: room.map_layout?.placement ?? 'default',
      anchor_room:
        room.map_layout?.anchor_room ??
        sameFloorOtherRooms[0]?.room_number ??
        '',
    });
    setRoomModalOpen(true);
  };

  const handleRoomFormFloorChange = (nextFloor: number) => {
    const candidateAnchors = rooms
      .filter((r) => r.floor === nextFloor && r.id !== editingRoom?.id)
      .sort((a, b) => a.room_number.localeCompare(b.room_number, undefined, { numeric: true }));
    setRoomForm((prev) => {
      const anchorStillValid = candidateAnchors.some(
        (r) => r.room_number.toLowerCase() === prev.anchor_room.toLowerCase()
      );
      const nextAnchor = anchorStillValid
        ? prev.anchor_room
        : candidateAnchors[candidateAnchors.length - 1]?.room_number ?? '';
      const nextPlacement =
        prev.placement === 'next_to' && candidateAnchors.length === 0
          ? 'bottom'
          : prev.placement;
      return {
        ...prev,
        floor: nextFloor,
        anchor_room: nextAnchor,
        placement: nextPlacement,
      };
    });
  };

  const handleRoomFormPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressRoomPhoto(file);
      setRoomForm((prev) => ({ ...prev, image_url: compressed }));
      showToast('Room photo attached!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load photo.', 'error');
    }
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomForm.room_number.trim() || roomForm.monthly_rate <= 0) {
      showToast('Enter a valid room number and positive monthly rate.', 'error');
      return;
    }
    if (roomForm.placement === 'next_to' && !roomForm.anchor_room.trim()) {
      showToast('Select an existing room on this floor to extend next to.', 'error');
      return;
    }

    const mapLayout: RoomMapLayout | null =
      roomForm.placement === 'default'
        ? null
        : roomForm.placement === 'next_to'
          ? { placement: 'next_to', anchor_room: roomForm.anchor_room.trim() }
          : { placement: roomForm.placement, anchor_room: null };

    const payload = {
      room_number: roomForm.room_number.trim(),
      floor: roomForm.floor,
      room_type: roomForm.room_type,
      capacity: roomForm.capacity,
      monthly_rate: roomForm.monthly_rate,
      status: roomForm.status,
      description: roomForm.description,
      image_url: roomForm.image_url,
      map_layout: mapLayout,
    };

    setSaving(true);
    try {
      if (editingRoom) {
        await updateRoom(editingRoom.id, payload);
        showToast(`Room ${payload.room_number} updated.`);
      } else {
        const created = await createRoom(payload);
        showToast(`Room ${payload.room_number} added to Floor ${payload.floor}.`);
        setSelectedFloor(payload.floor);
        if (created?.id) setSelectedRoomId(created.id);
      }
      setRoomModalOpen(false);
      await loadMap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save room.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!deleteTargetRoom) return;
    setSaving(true);
    try {
      await deleteRoom(deleteTargetRoom.id);
      showToast(`Room ${deleteTargetRoom.room_number} deleted.`);
      setDeleteTargetRoom(null);
      await loadMap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete room.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Admin: Assign Utilities to Room
  const openAssignUtilities = (room: RoomWithUtilities) => {
    const map: Record<string, number> = {};
    for (const u of room.utilities) {
      map[u.utility_id] = u.monthly_fee;
    }
    setSelectedUtils(map);
    setAssignRoom(room);
  };

  const toggleUtilityForRoom = (u: Utility) => {
    setSelectedUtils((prev) => {
      const next = { ...prev };
      if (u.id in next) {
        delete next[u.id];
      } else {
        next[u.id] = Number(u.default_monthly_fee);
      }
      return next;
    });
  };

  const handleSaveRoomUtilities = async () => {
    if (!assignRoom) return;
    setSaving(true);
    try {
      const assignments = Object.entries(selectedUtils).map(([utility_id, monthly_fee]) => ({
        utility_id,
        monthly_fee: Math.max(0, Number(monthly_fee) || 0),
      }));
      await saveRoomUtilities(assignRoom.id, assignments);
      showToast(`Utilities saved for Room ${assignRoom.room_number}.`);
      setAssignRoom(null);
      await loadMap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update utilities.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Admin: Utilities Catalog CRUD
  const openCreateUtil = () => {
    setEditingUtil(null);
    setUtilForm({ name: '', description: '', default_monthly_fee: 300, is_active: true });
    setUtilModalOpen(true);
  };

  const openEditUtil = (u: Utility) => {
    setEditingUtil(u);
    setUtilForm({
      name: u.name,
      description: u.description ?? '',
      default_monthly_fee: Number(u.default_monthly_fee),
      is_active: u.is_active,
    });
    setUtilModalOpen(true);
  };

  const handleSaveUtility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!utilForm.name.trim()) return;
    setSaving(true);
    try {
      if (editingUtil) {
        await updateUtility(editingUtil.id, utilForm);
        showToast(`Utility "${utilForm.name}" updated.`);
      } else {
        await createUtility(utilForm);
        showToast(`Utility "${utilForm.name}" added to catalog.`);
      }
      setUtilModalOpen(false);
      await loadMap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save utility.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUtility = async () => {
    if (!deleteTargetUtil) return;
    setSaving(true);
    try {
      await deleteUtility(deleteTargetUtil.id);
      showToast(`Utility "${deleteTargetUtil.name}" deleted.`);
      setDeleteTargetUtil(null);
      await loadMap();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete utility.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const floors = Array.from(new Set(rooms.map((r) => r.floor))).sort((a, b) => a - b);
  const activeFloor = floors.includes(selectedFloor) ? selectedFloor : floors[0] ?? 1;

  const floorRoomsAll = rooms
    .filter((r) => r.floor === activeFloor)
    .sort((a, b) => a.room_number.localeCompare(b.room_number, undefined, { numeric: true }));

  const filteredFloorRooms = floorRoomsAll.filter(
    (r) => statusFilter === 'all' || r.visualStatus === statusFilter
  );

  const visibleFloorIds = new Set(filteredFloorRooms.map((r) => r.id));
  const { northRows, southRows } = buildFloorBlueprintRows(floorRoomsAll, visibleFloorIds);

  const formFloorRooms = rooms
    .filter((r) => r.floor === roomForm.floor)
    .sort((a, b) => a.room_number.localeCompare(b.room_number, undefined, { numeric: true }));
  const formAnchorCandidates = formFloorRooms.filter((r) => r.id !== editingRoom?.id);

  const selectedRoom =
    rooms.find((r) => r.id === selectedRoomId) ?? filteredFloorRooms[0] ?? rooms[0] ?? null;

  const counts = {
    available: rooms.filter((r) => r.visualStatus === 'available').length,
    occupied: rooms.filter((r) => r.visualStatus === 'occupied').length,
    reserved: rooms.filter((r) => r.visualStatus === 'reserved').length,
    maintenance: rooms.filter((r) => r.visualStatus === 'maintenance').length,
  };

  const handleFloorChange = (floorNum: number) => {
    setSelectedFloor(floorNum);
    const firstOnFloor = rooms.find((r) => r.floor === floorNum);
    if (firstOnFloor) setSelectedRoomId(firstOnFloor.id);
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            {activeTab === 'utilities' ? 'Utilities Catalog' : 'Interactive Floor Map'}
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            {isAdmin
              ? 'Select any room on the floor plan to edit details, manage utilities, or update status.'
              : 'Explore each floor of MoraStay Residence, inspect room details, and request a lease.'}
          </p>
        </div>

        {isAdmin && (
          <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
            <div className="inline-flex shrink-0 rounded-xl border border-[#ECD6D6] bg-white p-1">
              <button
                type="button"
                onClick={() => setActiveTab('map')}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === 'map'
                    ? 'bg-crimson-600 text-white'
                    : 'text-[#6B4B4B] hover:text-crimson-700'
                }`}
              >
                Floor Map ({rooms.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('utilities')}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === 'utilities'
                    ? 'bg-crimson-600 text-white'
                    : 'text-[#6B4B4B] hover:text-crimson-700'
                }`}
              >
                Utilities ({utilities.length})
              </button>
            </div>

            {activeTab === 'map' ? (
              <button
                type="button"
                onClick={openCreateRoom}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-crimson-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-crimson-700"
              >
                <Plus className="h-4 w-4" />
                Add Room
              </button>
            ) : (
              <button
                type="button"
                onClick={openCreateUtil}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-crimson-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-crimson-700"
              >
                <Plus className="h-4 w-4" />
                Add Utility
              </button>
            )}
          </div>
        )}
      </div>

      {activeTab === 'map' ? (
        <>
          {/* Building Level Tabs + Status Filter Pills */}
          <div className="flex flex-col justify-between gap-2.5 rounded-2xl border border-[#EFE0E0] bg-white p-3.5 xl:flex-row xl:items-center">
            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 xl:pb-0">
              <span className="mr-1 inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-bold text-[#7C5A5A] uppercase">
                <Building2 className="h-3.5 w-3.5 text-crimson-600" />
                Level:
              </span>
              {floors.map((f) => {
                const floorVacant = rooms.filter(
                  (r) => r.floor === f && r.visualStatus === 'available'
                ).length;
                const isSelected = activeFloor === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => handleFloorChange(f)}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      isSelected
                        ? 'bg-crimson-700 text-white shadow-sm'
                        : 'bg-[#FCF8F8] text-[#5C3D3D] ring-1 ring-[#EFE0E0] hover:bg-crimson-50'
                    }`}
                  >
                    <span>Floor {f}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {floorVacant} free
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 xl:pb-0">
              {(['all', 'available', 'occupied', 'reserved', 'maintenance'] as const).map((st) => {
                const active = statusFilter === st;
                if (st === 'all') {
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter('all')}
                      className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold transition ${
                        active
                          ? 'bg-[#1F1212] text-white'
                          : 'bg-stone-100 text-[#5C3D3D] hover:bg-stone-200'
                      }`}
                    >
                      All ({rooms.length})
                    </button>
                  );
                }
                const meta = BLUEPRINT_STYLES[st];
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(active ? 'all' : st)}
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ring-1 transition ${
                      active
                        ? 'bg-crimson-700 text-white ring-crimson-800'
                        : 'bg-white text-[#4A2C2C] ring-[#E8D2D2] hover:bg-crimson-50'
                    }`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} />
                    {meta.label} ({counts[st]})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Split Workspace: Left = Architectural Blueprint | Right = Live Unit Inspector */}
          {loading ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="h-[460px] animate-pulse rounded-2xl bg-white lg:col-span-7" />
              <div className="h-[460px] animate-pulse rounded-2xl bg-white lg:col-span-5" />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
              {/* LEFT: Architectural Floor Plan Blueprint */}
              <section className="overflow-hidden rounded-2xl border-2 border-[#7F1D1D]/25 bg-white shadow-sm lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#580C15] via-[#7F1D1D] to-[#6B0F1A] px-5 py-3 text-white">
                  <div className="flex items-center gap-2.5">
                    <Compass className="h-4 w-4 text-rose-200" />
                    <div>
                      <h2 className="font-display text-sm font-extrabold tracking-wider uppercase">
                        Level {activeFloor} — Architectural Floor Plan
                      </h2>
                      <p className="text-[11px] text-rose-200/85">
                        MoraStay Residence • {floorRoomsAll.length} Units on Floor {activeFloor}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold tracking-wider uppercase">
                    <span>N ↑</span>
                    <span className="opacity-50">|</span>
                    <span>Scale Schematic</span>
                  </div>
                </div>

                {/* Blueprint Grid Canvas */}
                <div className="blueprint-grid-canvas p-3.5 sm:p-4">
                  <div className="relative rounded-2xl border-[3px] border-[#4A1218] bg-white/85 p-3 shadow-inner sm:p-3.5">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-[72px_1fr_72px]">
                      {/* WEST WING: Main Stairwell / Lobby */}
                      <div className="flex flex-row items-center justify-between rounded-xl border-2 border-dashed border-[#C7A3A3] bg-[#F8EFEF] p-3 text-center md:flex-col md:justify-center md:gap-2">
                        <span className="text-[10px] font-extrabold tracking-widest text-[#7F1D1D] uppercase">
                          West
                        </span>
                        <div className="flex flex-col items-center gap-1">
                          <div className="flex w-10 flex-col gap-0.5">
                            <span className="h-1 w-full rounded-xs bg-[#8B111C]/45" />
                            <span className="h-1 w-full rounded-xs bg-[#8B111C]/35" />
                            <span className="h-1 w-full rounded-xs bg-[#8B111C]/25" />
                            <span className="h-1 w-full rounded-xs bg-[#8B111C]/20" />
                          </div>
                          <span className="text-[11px] font-extrabold text-[#4A1218]">
                            {activeFloor === 1 ? 'Main Lobby' : 'Stairs'}
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold text-[#7C5A5A]">
                          {activeFloor === 1 ? 'Entry Gate' : 'Up / Down'}
                        </span>
                      </div>

                      {/* CENTER: North Wing Rooms + Central Corridor + South Wing Rooms */}
                      <div className="flex flex-col gap-3">
                        {filteredFloorRooms.length === 0 ? (
                          <div className="flex min-h-[260px] items-center justify-center rounded-xl border border-dashed border-[#DFC4C4] bg-white/80 p-6 text-center text-sm text-[#7C5A5A]">
                            No rooms on Floor {activeFloor} match the selected status filter.
                          </div>
                        ) : (
                          <>
                            {/* NORTH WING */}
                            {northRows.length > 0 && (
                              <div>
                                <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-extrabold tracking-widest text-[#7C5A5A] uppercase">
                                  <span>North Wing (Street View)</span>
                                  <span>Blue Bars = Windows</span>
                                </div>
                                <div className="space-y-3">
                                  {northRows.map((row, rowIdx) => (
                                    <div
                                      key={`north-row-${rowIdx}-${row.map((r) => r.id).join('-')}`}
                                      className={
                                        row.length === 1
                                          ? 'grid grid-cols-1 gap-3'
                                          : row.length === 2
                                            ? 'grid grid-cols-1 gap-3 sm:grid-cols-2'
                                            : 'grid grid-flow-col auto-cols-[minmax(160px,1fr)] gap-3 overflow-x-auto pb-1'
                                      }
                                    >
                                      {row.map((room) => (
                                        <BlueprintRoomBlock
                                          key={room.id}
                                          room={room}
                                          selected={selectedRoom?.id === room.id}
                                          wing="north"
                                          isAdmin={isAdmin}
                                          onSelect={() => setSelectedRoomId(room.id)}
                                        />
                                      ))}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* CENTRAL CORRIDOR */}
                            <div className="relative flex flex-wrap items-center justify-between gap-2 rounded-xl border-y-2 border-dashed border-[#D6B4B4] bg-[#FBF4F4] px-4 py-3 text-[11px] font-bold text-[#6B4B4B]">
                              <span className="inline-flex items-center gap-1.5 text-[#7F1D1D]">
                                <Video className="h-3.5 w-3.5" />
                                CCTV
                              </span>
                              <span className="tracking-[0.2em] text-[#8A5A5A] uppercase">
                                ← Floor {activeFloor} Main Hallway →
                              </span>
                              <div className="flex items-center gap-3">
                                <span
                                  title="Floor Wi-Fi Access Point"
                                  className="inline-flex items-center gap-1 text-sky-700"
                                >
                                  <Wifi className="h-3.5 w-3.5" />
                                  AP-{activeFloor}
                                </span>
                                <span
                                  title="Fire Extinguisher Station"
                                  className="inline-flex items-center gap-1 text-amber-700"
                                >
                                  <Flame className="h-3.5 w-3.5" />
                                  Ext.
                                </span>
                              </div>
                            </div>

                            {/* SOUTH WING */}
                            {southRows.length > 0 && (
                              <div>
                                <div className="space-y-3">
                                  {southRows.map((row, rowIdx) => (
                                    <div
                                      key={`south-row-${rowIdx}-${row.map((r) => r.id).join('-')}`}
                                      className={
                                        row.length === 1
                                          ? 'grid grid-cols-1 gap-3'
                                          : row.length === 2
                                            ? 'grid grid-cols-1 gap-3 sm:grid-cols-2'
                                            : 'grid grid-flow-col auto-cols-[minmax(160px,1fr)] gap-3 overflow-x-auto pb-1'
                                      }
                                    >
                                      {row.map((room) => (
                                        <BlueprintRoomBlock
                                          key={room.id}
                                          room={room}
                                          selected={selectedRoom?.id === room.id}
                                          wing="south"
                                          isAdmin={isAdmin}
                                          onSelect={() => setSelectedRoomId(room.id)}
                                        />
                                      ))}
                                    </div>
                                  ))}
                                </div>
                                <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] font-extrabold tracking-widest text-[#7C5A5A] uppercase">
                                  <span>South Wing (Courtyard View)</span>
                                  <span>White Tabs = Room Doors</span>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {/* EAST WING: Emergency Fire Exit */}
                      <div className="flex flex-row items-center justify-between rounded-xl border-2 border-dashed border-emerald-400/80 bg-emerald-50/70 p-3 text-center md:flex-col md:justify-center md:gap-2">
                        <span className="text-[10px] font-extrabold tracking-widest text-emerald-800 uppercase">
                          East
                        </span>
                        <div className="flex flex-col items-center gap-1">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-xs">
                            <LogOut className="h-4 w-4" />
                          </span>
                          <span className="text-[11px] font-extrabold text-emerald-950">
                            Fire Exit
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold text-emerald-800">
                          {activeFloor === 1 ? 'Laundry Bay' : 'Emergency Stairs'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-medium text-[#7C5A5A]">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-crimson-600" />
                      Click any room block on the blueprint to preview photos, utilities & request a
                      lease.
                    </span>
                    <span>24/7 CCTV & Emergency Lighting Active</span>
                  </div>
                </div>
              </section>

              {/* RIGHT: Live Selected Unit Inspector Panel */}
              <aside className="overflow-hidden rounded-2xl border border-[#EFE0E0] bg-white shadow-sm lg:sticky lg:top-6 lg:col-span-5">
                {selectedRoom ? (
                  <div>
                    {/* Room Interior Photo Preview */}
                    <div className="relative h-60 w-full overflow-hidden bg-[#2D0D11] sm:h-64">
                      <img
                        src={getRoomImageUrl(selectedRoom.room_type, selectedRoom.image_url)}
                        alt={`Room ${selectedRoom.room_number} interior`}
                        className="h-full w-full object-cover"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                      <div className="absolute right-3 top-3 rounded-full dark:bg-[#120b0c]/85 dark:backdrop-blur-xs">
                        <StatusBadge value={selectedRoom.visualStatus} />
                      </div>
                      <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between text-white">
                        <div>
                          <span className="text-[10px] font-bold tracking-widest text-rose-200 uppercase">
                            Floor {selectedRoom.floor} • {selectedRoom.room_type}
                          </span>
                          <h3 className="font-display text-2xl font-extrabold leading-tight">
                            Room {selectedRoom.room_number}
                          </h3>
                        </div>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => photoInputRef.current?.click()}
                              className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] font-bold text-crimson-800 shadow-sm transition hover:bg-white"
                            >
                              <Camera className="h-3 w-3" />
                              Photo
                            </button>
                            <input
                              ref={photoInputRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleRoomPhotoUpload}
                              className="hidden"
                            />
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-4 p-5">
                      {/* Admin Quick Status & Room Management Controls */}
                      {isAdmin && (
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] px-3 py-2">
                            <span className="text-xs font-bold text-[#5C3D3D]">Room Status</span>
                            <select
                              value={selectedRoom.status}
                              disabled={saving}
                              onChange={(e) =>
                                handleQuickStatus(selectedRoom.id, e.target.value as RoomStatus)
                              }
                              aria-label="Update room status"
                              className="rounded-lg border border-[#E5CFCF] bg-white px-2.5 py-1 text-xs font-bold text-[#1F1212] outline-none focus:border-crimson-600"
                            >
                              <option value="available">Available</option>
                              <option value="occupied">Occupied</option>
                              <option value="maintenance">Maintenance</option>
                            </select>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openAssignUtilities(selectedRoom)}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-crimson-50 px-3 py-2 text-xs font-bold text-crimson-800 transition hover:bg-crimson-100"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              Utilities
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditRoom(selectedRoom)}
                              className="inline-flex items-center gap-1 rounded-xl border border-[#E8D2D2] px-3 py-2 text-xs font-bold text-[#5C3D3D] transition hover:bg-crimson-50 hover:text-crimson-700"
                              title="Edit room"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTargetRoom(selectedRoom)}
                              className="rounded-xl border border-[#E8D2D2] p-2 text-crimson-700 transition hover:bg-crimson-600 hover:text-white"
                              title="Delete room"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}

                      <p className="text-xs leading-relaxed text-[#5C3D3D]">
                        {selectedRoom.description || 'Furnished residential boarding unit.'}
                      </p>

                      {/* Pricing Summary */}
                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-crimson-50/75 p-3 text-center">
                        <div>
                          <p className="text-[10px] font-semibold text-[#7C5A5A]">Base Rent</p>
                          <p className="mt-0.5 font-display text-xs font-extrabold text-[#1F1212]">
                            {formatCurrency(selectedRoom.monthly_rate)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold text-[#7C5A5A]">Utilities</p>
                          <p className="mt-0.5 font-display text-xs font-extrabold text-[#1F1212]">
                            {formatCurrency(selectedRoom.total_utilities_fee)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold text-[#7C5A5A]">Total / Mo</p>
                          <p className="mt-0.5 font-display text-xs font-extrabold text-crimson-700">
                            {formatCurrency(selectedRoom.total_monthly_package)}
                          </p>
                        </div>
                      </div>

                      {/* Quick Facts */}
                      <div className="space-y-2 text-xs">
                        <div className="flex items-center justify-between text-[#4A2C2C]">
                          <span className="inline-flex items-center gap-1.5 text-[#6B4B4B]">
                            <Users className="h-3.5 w-3.5 text-crimson-600" />
                            Capacity
                          </span>
                          <span className="font-bold">
                            Up to {selectedRoom.capacity}{' '}
                            {selectedRoom.capacity > 1 ? 'boarders' : 'boarder'}
                          </span>
                        </div>
                        {selectedRoom.latestInspection && (
                          <div className="flex items-center justify-between text-[#4A2C2C]">
                            <span className="inline-flex items-center gap-1.5 text-[#6B4B4B]">
                              <ClipboardCheck className="h-3.5 w-3.5 text-crimson-600" />
                              Last Inspection
                            </span>
                            <span className="font-bold capitalize">
                              {selectedRoom.latestInspection.overall_status.replace('_', ' ')} (
                              {formatDate(selectedRoom.latestInspection.inspection_date)})
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Occupant Info for Admin */}
                      {isAdmin && (selectedRoom.activeLease || selectedRoom.pendingLease) && (
                        <div className="rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] p-3 text-xs">
                          {selectedRoom.activeLease && (
                            <p className="text-[#3D2222]">
                              <strong>Occupant:</strong> {selectedRoom.activeLease.tenant_name}
                              <span className="block text-[11px] text-[#6B4B4B]">
                                {formatDate(selectedRoom.activeLease.start_date)} →{' '}
                                {formatDate(selectedRoom.activeLease.end_date)}
                              </span>
                            </p>
                          )}
                          {selectedRoom.pendingLease && (
                            <p className="mt-1 text-purple-800">
                              <strong>Pending Reservation:</strong>{' '}
                              {selectedRoom.pendingLease.tenant_name}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Included Utilities */}
                      <div>
                        <p className="flex items-center gap-1 text-[11px] font-bold text-[#5C3D3D] uppercase">
                          <Zap className="h-3.5 w-3.5 text-crimson-600" />
                          Included Utilities ({selectedRoom.utilities.length})
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {selectedRoom.utilities.map((u) => (
                            <span
                              key={u.utility_id}
                              className="rounded-lg border border-[#EFE0E0] bg-[#FCF8F8] px-2 py-0.5 text-[11px] font-medium text-[#3D2222]"
                            >
                              {u.name}{' '}
                              <strong className="text-crimson-700">
                                +{formatCurrency(u.monthly_fee)}
                              </strong>
                            </span>
                          ))}
                          {selectedRoom.utilities.length === 0 && (
                            <span className="text-xs italic text-[#9B7373]">
                              No utilities assigned yet
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Admin: Upgrade Waitlist for this room */}
                      {isAdmin &&
                        waitlist.filter((w) => w.room_id === selectedRoom.id).length > 0 && (
                          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
                            <p className="flex items-center gap-1.5 font-bold text-amber-900 uppercase">
                              <Clock className="h-3.5 w-3.5" />
                              Room Upgrade Waitlist (
                              {waitlist.filter((w) => w.room_id === selectedRoom.id).length})
                            </p>
                            <div className="mt-2 space-y-2">
                              {waitlist
                                .filter((w) => w.room_id === selectedRoom.id)
                                .map((w) => (
                                  <div
                                    key={w.id}
                                    className="flex items-start justify-between gap-2 rounded-lg bg-white/85 px-2.5 py-2"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-bold text-[#1F1212]">
                                        {w.tenant_name}
                                        {w.current_room_number && (
                                          <span className="ml-1 font-normal text-[#6B4B4B]">
                                            (from Room {w.current_room_number})
                                          </span>
                                        )}
                                      </p>
                                      {w.notes && (
                                        <p className="mt-0.5 text-[11px] text-[#5C3D3D]">
                                          “{w.notes}”
                                        </p>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() =>
                                        handleRemoveWaitlist(
                                          w.id,
                                          `Removed ${w.tenant_name} from waitlist.`
                                        )
                                      }
                                      className="shrink-0 text-[11px] font-bold text-crimson-700 hover:underline"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}

                      {/* Primary Action Buttons */}
                      <div className="space-y-2 border-t border-[#F4E6E6] pt-3">
                        {isAdmin ? (
                          <Link
                            to="/inspections"
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-crimson-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-crimson-700"
                          >
                            <Wrench className="h-3.5 w-3.5" />
                            Open Inspections & Logs
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        ) : selectedRoom.visualStatus === 'available' ? (
                          <button
                            type="button"
                            onClick={() => openRequestLease(selectedRoom)}
                            className="flex w-full items-center justify-center gap-2 rounded-xl bg-crimson-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-crimson-700"
                          >
                            <FilePlus2 className="h-4 w-4" />
                            Request Lease for Room {selectedRoom.room_number}
                          </button>
                        ) : selectedRoom.visualStatus === 'occupied' ? (
                          (() => {
                            const myWaitlist = waitlist.find(
                              (w) => w.room_id === selectedRoom.id && w.tenant_id === user?.id
                            );
                            const isMyOwnRoom = selectedRoom.activeLease?.tenant_id === user?.id;
                            if (isMyOwnRoom) {
                              return (
                                <div className="w-full rounded-xl bg-emerald-50 py-2.5 text-center text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
                                  Your Current Room
                                </div>
                              );
                            }
                            if (myWaitlist) {
                              return (
                                <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">
                                  <span className="inline-flex items-center gap-1.5">
                                    <CheckCircle2 className="h-4 w-4" />
                                    On Upgrade Waitlist
                                  </span>
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() =>
                                      handleRemoveWaitlist(
                                        myWaitlist.id,
                                        `Left waitlist for Room ${selectedRoom.room_number}.`
                                      )
                                    }
                                    className="text-crimson-700 hover:underline"
                                  >
                                    Leave
                                  </button>
                                </div>
                              );
                            }
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  setWaitlistModalRoom(selectedRoom);
                                  setWaitlistNote('');
                                }}
                                className="flex w-full items-center justify-center gap-2 rounded-xl border border-crimson-300 bg-crimson-50 px-4 py-2.5 text-xs font-bold text-crimson-800 transition hover:bg-crimson-100"
                              >
                                <Clock className="h-4 w-4" />
                                Join Waitlist for Room {selectedRoom.room_number}
                              </button>
                            );
                          })()
                        ) : (
                          <div className="w-full rounded-xl bg-stone-100 py-2.5 text-center text-xs font-semibold text-stone-500">
                            {selectedRoom.visualStatus === 'reserved'
                              ? 'Pending Lease Reservation'
                              : 'Under Maintenance'}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          <Link
                            to="/budget-calculator"
                            className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#E5CFCF] px-2.5 py-2 text-[11px] font-bold text-[#5C3D3D] transition hover:bg-crimson-50"
                          >
                            <Calculator className="h-3.5 w-3.5" />
                            Budget Calc
                          </Link>
                          <Link
                            to="/utility-splitter"
                            className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#E5CFCF] px-2.5 py-2 text-[11px] font-bold text-[#5C3D3D] transition hover:bg-crimson-50"
                          >
                            <Users className="h-3.5 w-3.5" />
                            Utility Split
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-center text-sm text-[#7C5A5A]">
                    Select a room on the floor plan to inspect its details.
                  </div>
                )}
              </aside>
            </div>
          )}
        </>
      ) : (
        /* Admin Utilities Catalog Tab */
        <div className="overflow-hidden rounded-2xl border border-[#EFE0E0] bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EFE0E0] bg-crimson-50/70 text-xs font-bold tracking-wide text-crimson-900 uppercase">
                <tr>
                  <th className="px-5 py-3.5">Utility Name</th>
                  <th className="px-5 py-3.5">Description</th>
                  <th className="px-5 py-3.5">Default Monthly Fee</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4E6E6]">
                {utilities.map((u) => (
                  <tr key={u.id} className="hover:bg-crimson-50/30">
                    <td className="px-5 py-3.5 font-semibold text-[#1F1212]">{u.name}</td>
                    <td className="px-5 py-3.5 text-xs text-[#6B4B4B]">{u.description || '—'}</td>
                    <td className="px-5 py-3.5 font-display font-bold text-crimson-700">
                      {formatCurrency(Number(u.default_monthly_fee))}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge value={u.is_active ? 'active' : 'ended'} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditUtil(u)}
                          className="rounded-lg border border-[#E8D2D2] p-1.5 text-[#5C3D3D] hover:bg-crimson-50 hover:text-crimson-700"
                          title="Edit utility"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTargetUtil(u)}
                          className="rounded-lg border border-[#E8D2D2] p-1.5 text-crimson-700 hover:bg-crimson-600 hover:text-white"
                          title="Delete utility"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tenant Join Upgrade Waitlist Modal */}
      <Modal
        open={Boolean(waitlistModalRoom)}
        onClose={() => setWaitlistModalRoom(null)}
        title={`Join Waitlist — Room ${waitlistModalRoom?.room_number}`}
        subtitle="Get notified first when this room opens up for upgrade or transfer"
      >
        {waitlistModalRoom && (
          <form onSubmit={handleJoinWaitlist} className="space-y-4">
            <div className="rounded-xl bg-crimson-50/70 p-3.5 text-xs text-[#4A2C2C]">
              <strong>
                Room {waitlistModalRoom.room_number} ({waitlistModalRoom.room_type}, Floor{' '}
                {waitlistModalRoom.floor})
              </strong>{' '}
              — {formatCurrency(waitlistModalRoom.total_monthly_package)}/mo total package.
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Preferred Transfer Timeline / Note (Optional)
              </label>
              <textarea
                rows={2}
                value={waitlistNote}
                onChange={(e) => setWaitlistNote(e.target.value)}
                placeholder="e.g., Looking to transfer next semester or as soon as available..."
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              />
            </div>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setWaitlistModalRoom(null)}
                className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
              >
                {saving ? 'Joining...' : 'Join Waitlist'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Tenant Request Lease Modal */}
      <Modal
        open={Boolean(requestRoom)}
        onClose={() => setRequestRoom(null)}
        title={`Request Lease — Room ${requestRoom?.room_number}`}
        subtitle="Creates a pending lease request for Owner review & approval"
      >
        {requestRoom && (
          <form onSubmit={handleRequestLease} className="space-y-4">
            <div className="rounded-xl bg-crimson-50/70 p-3.5 text-sm">
              <p className="font-bold text-[#1F1212]">
                {requestRoom.room_type} • Floor {requestRoom.floor}
              </p>
              <p className="mt-0.5 text-xs text-[#6B4B4B]">
                Monthly Rent: <strong>{formatCurrency(requestRoom.monthly_rate)}</strong> +
                Utilities: <strong>{formatCurrency(requestRoom.total_utilities_fee)}</strong> ={' '}
                <strong className="text-crimson-700">
                  {formatCurrency(requestRoom.total_monthly_package)}/mo
                </strong>
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                  Move-In Date *
                </label>
                <input
                  type="date"
                  value={leaseForm.start_date}
                  onChange={(e) => setLeaseForm({ ...leaseForm, start_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                  Lease End Date *
                </label>
                <input
                  type="date"
                  value={leaseForm.end_date}
                  onChange={(e) => setLeaseForm({ ...leaseForm, end_date: e.target.value })}
                  className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                  required
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Notes / Special Requests
              </label>
              <textarea
                rows={3}
                value={leaseForm.notes}
                onChange={(e) => setLeaseForm({ ...leaseForm, notes: e.target.value })}
                placeholder="Preferred move-in time, semester duration, or requests..."
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRequestRoom(null)}
                className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
              >
                {saving ? 'Submitting...' : 'Submit Lease Request'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Admin Room Create/Edit Modal */}
      <Modal
        open={roomModalOpen}
        onClose={() => setRoomModalOpen(false)}
        title={editingRoom ? `Edit Room ${editingRoom.room_number}` : 'Add New Boarding Room'}
        subtitle="Configure room number, floor placement, type, capacity, and monthly rate"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
                Room Number *
              </label>
              <input
                type="text"
                value={roomForm.room_number}
                onChange={(e) => setRoomForm({ ...roomForm, room_number: e.target.value })}
                placeholder="e.g., 303"
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Floor *</label>
              <input
                type="number"
                min={1}
                max={20}
                value={roomForm.floor}
                onChange={(e) => handleRoomFormFloorChange(Number(e.target.value))}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
          </div>

          {/* Floor Plan Placement Options */}
          <div className="space-y-2.5 rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-bold text-[#1F1212]">
                Floor Plan Placement (Floor {roomForm.floor})
              </label>
              {editingRoom && (
                <button
                  type="button"
                  onClick={() => setRoomForm((prev) => ({ ...prev, placement: 'default' }))}
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold transition ${
                    roomForm.placement === 'default'
                      ? 'bg-crimson-600 text-white'
                      : 'border border-[#E5CFCF] bg-white text-[#5C3D3D] hover:bg-crimson-50'
                  }`}
                >
                  Keep Default Slot
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setRoomForm((prev) => ({ ...prev, placement: 'top' }))}
                className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition ${
                  roomForm.placement === 'top'
                    ? 'border-crimson-500 bg-crimson-50/70 ring-1 ring-crimson-300'
                    : 'border-[#EFE0E0] bg-white hover:border-crimson-300'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1F1212]">
                  <ArrowUp className="h-3.5 w-3.5 text-crimson-600" />
                  Add on Top
                </span>
                <span className="text-[11px] leading-snug text-[#6B4B4B]">
                  New full row in North Wing
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRoomForm((prev) => ({ ...prev, placement: 'bottom' }))}
                className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition ${
                  roomForm.placement === 'bottom'
                    ? 'border-crimson-500 bg-crimson-50/70 ring-1 ring-crimson-300'
                    : 'border-[#EFE0E0] bg-white hover:border-crimson-300'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1F1212]">
                  <ArrowDown className="h-3.5 w-3.5 text-crimson-600" />
                  Add on Bottom
                </span>
                <span className="text-[11px] leading-snug text-[#6B4B4B]">
                  New full row in South Wing
                </span>
              </button>

              <button
                type="button"
                disabled={formAnchorCandidates.length === 0}
                onClick={() =>
                  setRoomForm((prev) => ({
                    ...prev,
                    placement: 'next_to',
                    anchor_room:
                      prev.anchor_room ||
                      formAnchorCandidates[formAnchorCandidates.length - 1]?.room_number ||
                      '',
                  }))
                }
                className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  roomForm.placement === 'next_to'
                    ? 'border-crimson-500 bg-crimson-50/70 ring-1 ring-crimson-300'
                    : 'border-[#EFE0E0] bg-white hover:border-crimson-300'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1F1212]">
                  <Columns2 className="h-3.5 w-3.5 text-crimson-600" />
                  Extend Next To
                </span>
                <span className="text-[11px] leading-snug text-[#6B4B4B]">
                  {formAnchorCandidates.length > 0
                    ? 'Beside an existing room'
                    : `No rooms on Floor ${roomForm.floor} yet`}
                </span>
              </button>
            </div>

            {roomForm.placement === 'next_to' && formAnchorCandidates.length > 0 && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#5C3D3D]">
                  Extend Next to Which Room? *
                </label>
                <select
                  value={roomForm.anchor_room}
                  onChange={(e) => setRoomForm((prev) => ({ ...prev, anchor_room: e.target.value }))}
                  className="w-full rounded-xl border border-[#E5CFCF] bg-white px-3 py-2 text-xs font-semibold text-[#1F1212] outline-none focus:border-crimson-600"
                  required
                >
                  {formAnchorCandidates.map((candidate) => (
                    <option key={candidate.id} value={candidate.room_number}>
                      Room {candidate.room_number} — {candidate.room_type} (
                      {getRoomWingLabel(candidate.room_number, formFloorRooms)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-[#6B4B4B]">
              {roomForm.placement === 'top' &&
                `Room ${roomForm.room_number || 'new'} will be added as its own full-width row at the top (North Wing) without splitting existing rooms.`}
              {roomForm.placement === 'bottom' &&
                `Room ${roomForm.room_number || 'new'} will be added as its own full-width row at the bottom (South Wing) without splitting existing rooms.`}
              {roomForm.placement === 'next_to' &&
                `Room ${roomForm.room_number || 'new'} will extend side-by-side right next to Room ${roomForm.anchor_room || 'selected'}; all other rows remain unchanged.`}
              {roomForm.placement === 'default' &&
                'Keeps this room in its original floor plan position without modifying other rooms.'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Room Type</label>
              <select
                value={roomForm.room_type}
                onChange={(e) =>
                  setRoomForm({ ...roomForm, room_type: e.target.value as RoomType })
                }
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="Single">Single</option>
                <option value="Double">Double</option>
                <option value="Quad">Quad</option>
                <option value="Studio">Studio</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Capacity</label>
              <input
                type="number"
                min={1}
                max={8}
                value={roomForm.capacity}
                onChange={(e) => setRoomForm({ ...roomForm, capacity: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Status</label>
              <select
                value={roomForm.status}
                onChange={(e) => setRoomForm({ ...roomForm, status: e.target.value as RoomStatus })}
                className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              >
                <option value="available">Available</option>
                <option value="occupied">Occupied</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Base Monthly Rate (PHP) *
            </label>
            <input
              type="number"
              min={100}
              step="50"
              value={roomForm.monthly_rate}
              onChange={(e) => setRoomForm({ ...roomForm, monthly_rate: Number(e.target.value) })}
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Room Photo</label>
            <div className="flex items-center gap-3 rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] p-2.5">
              <img
                src={getRoomImageUrl(roomForm.room_type, roomForm.image_url)}
                alt="Room preview"
                className="h-16 w-24 shrink-0 rounded-lg object-cover"
              />
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-crimson-700">
                  <Camera className="h-3.5 w-3.5" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleRoomFormPhoto}
                    className="hidden"
                  />
                </label>
                {roomForm.image_url && (
                  <button
                    type="button"
                    onClick={() => setRoomForm({ ...roomForm, image_url: null })}
                    className="rounded-lg border border-[#E5CFCF] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5C3D3D] hover:bg-crimson-50"
                  >
                    Use Default
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Description</label>
            <textarea
              rows={3}
              value={roomForm.description}
              onChange={(e) => setRoomForm({ ...roomForm, description: e.target.value })}
              placeholder="Furnishings, ventilation, study desk, bathroom details..."
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setRoomModalOpen(false)}
              className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingRoom ? 'Update Room' : 'Create Room'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Admin Room Utilities Assignment Modal */}
      <Modal
        open={Boolean(assignRoom)}
        onClose={() => setAssignRoom(null)}
        title={`Room ${assignRoom?.room_number} — Utility Assignments`}
        subtitle="Select included utilities and customize monthly fees for this room"
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-3">
          {utilities.map((u) => {
            const checked = u.id in selectedUtils;
            return (
              <div
                key={u.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                  checked ? 'border-crimson-300 bg-crimson-50/70' : 'border-[#EFE0E0] bg-white'
                }`}
              >
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleUtilityForRoom(u)}
                    className="mt-1 h-4 w-4 accent-crimson-600"
                  />
                  <div>
                    <p className="text-sm font-bold text-[#1F1212]">{u.name}</p>
                    <p className="text-xs text-[#6B4B4B]">{u.description}</p>
                  </div>
                </label>

                {checked && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-[#6B4B4B]">PHP</span>
                    <input
                      type="number"
                      min={0}
                      step="10"
                      value={selectedUtils[u.id]}
                      onChange={(e) =>
                        setSelectedUtils((prev) => ({
                          ...prev,
                          [u.id]: Number(e.target.value),
                        }))
                      }
                      className="w-24 rounded-lg border border-crimson-300 bg-white px-2.5 py-1 text-right text-sm font-bold text-crimson-800 outline-none focus:border-crimson-600"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-between rounded-xl bg-crimson-50 px-4 py-3">
          <span className="text-xs font-bold text-crimson-900 uppercase">
            Assigned Utilities Total
          </span>
          <span className="font-display text-base font-extrabold text-crimson-700">
            {formatCurrency(
              Object.values(selectedUtils).reduce((sum, fee) => sum + Number(fee || 0), 0)
            )}
          </span>
        </div>

        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setAssignRoom(null)}
            className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveRoomUtilities}
            className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Assignments'}
          </button>
        </div>
      </Modal>

      {/* Admin Utility Catalog Modal */}
      <Modal
        open={utilModalOpen}
        onClose={() => setUtilModalOpen(false)}
        title={editingUtil ? `Edit Utility: ${editingUtil.name}` : 'Add Utility / Amenity'}
        subtitle="Create reusable utility add-ons assignable across rooms"
      >
        <form onSubmit={handleSaveUtility} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Utility Name *
            </label>
            <input
              type="text"
              value={utilForm.name}
              onChange={(e) => setUtilForm({ ...utilForm, name: e.target.value })}
              placeholder="e.g., Mini Fridge Surcharge"
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">
              Default Monthly Fee (PHP) *
            </label>
            <input
              type="number"
              min={0}
              step="10"
              value={utilForm.default_monthly_fee}
              onChange={(e) =>
                setUtilForm({ ...utilForm, default_monthly_fee: Number(e.target.value) })
              }
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#5C3D3D]">Description</label>
            <textarea
              rows={2}
              value={utilForm.description}
              onChange={(e) => setUtilForm({ ...utilForm, description: e.target.value })}
              className="w-full rounded-xl border border-[#E5CFCF] px-3 py-2 text-sm outline-none focus:border-crimson-600"
            />
          </div>
          <label className="flex items-center gap-2 text-sm font-medium text-[#3D2222]">
            <input
              type="checkbox"
              checked={utilForm.is_active}
              onChange={(e) => setUtilForm({ ...utilForm, is_active: e.target.checked })}
              className="h-4 w-4 accent-crimson-600"
            />
            Active in catalog
          </label>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setUtilModalOpen(false)}
              className="rounded-xl border border-[#E5CFCF] px-4 py-2 text-sm font-semibold text-[#5C3D3D] hover:bg-crimson-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-crimson-600 px-5 py-2 text-sm font-semibold text-white hover:bg-crimson-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingUtil ? 'Update Utility' : 'Create Utility'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Admin Delete Confirmations */}
      <ConfirmDialog
        open={Boolean(deleteTargetRoom)}
        onClose={() => setDeleteTargetRoom(null)}
        onConfirm={handleDeleteRoom}
        loading={saving}
        title={`Delete Room ${deleteTargetRoom?.room_number}?`}
        message="This permanently removes the room and its utility assignments. Rooms linked to existing leases or maintenance tickets cannot be deleted."
      />
      <ConfirmDialog
        open={Boolean(deleteTargetUtil)}
        onClose={() => setDeleteTargetUtil(null)}
        onConfirm={handleDeleteUtility}
        loading={saving}
        title={`Delete Utility "${deleteTargetUtil?.name}"?`}
        message="Utilities currently assigned to one or more rooms cannot be deleted until unassigned."
      />
    </div>
  );
}
