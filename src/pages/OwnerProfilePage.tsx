import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Briefcase,
  Calendar,
  DoorOpen,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  fetchBoardingHouseTrustScore,
  fetchOwnerProfiles,
  fetchRoomsWithUtilities,
} from '../lib/api';
import { formatDate } from '../lib/format';
import { UserAvatar } from '../components/UserAvatar';
import type {
  BoardingHouseTrustScore,
  Profile,
  RoomWithUtilities,
} from '../types/database';

export function OwnerProfilePage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [owners, setOwners] = useState<Profile[]>([]);
  const [trustScore, setTrustScore] = useState<BoardingHouseTrustScore | null>(null);
  const [rooms, setRooms] = useState<RoomWithUtilities[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetchOwnerProfiles(),
      fetchBoardingHouseTrustScore(),
      fetchRoomsWithUtilities(),
    ])
      .then(([ownerRows, scoreData, roomRows]) => {
        setOwners(ownerRows);
        setTrustScore(scoreData);
        setRooms(roomRows);
      })
      .catch((err) => {
        showToast(
          err instanceof Error ? err.message : 'Unable to load owner profile.',
          'error'
        );
      })
      .finally(() => setLoading(false));
  }, [showToast]);

  const availableRoomsCount = rooms.filter((r) => r.status === 'available').length;

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="h-44 animate-pulse rounded-2xl bg-crimson-100/60" />
        <div className="h-52 animate-pulse rounded-2xl bg-white" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
            Boarding House Owner Profile
          </h1>
          <p className="mt-0.5 text-sm text-[#6B4B4B]">
            Verified landlord contact information, management overview, and resident trust
            rating.
          </p>
        </div>

        {isAdmin && (
          <Link
            to="/profile"
            className="inline-flex items-center gap-2 self-start rounded-xl border border-crimson-300 bg-crimson-50 px-4 py-2 text-xs font-bold text-crimson-800 transition hover:bg-crimson-600 hover:text-white sm:self-auto"
          >
            Edit My Owner Profile
          </Link>
        )}
      </div>

      {owners.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#DFC4C4] bg-white p-12 text-center">
          <p className="font-display text-base font-bold text-[#1F1212]">
            No owner profile found yet.
          </p>
        </div>
      ) : (
        owners.map((owner) => (
          <div key={owner.id} className="space-y-5">
            {/* Crimson Hero Identity Banner */}
            <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#8B111C] via-[#6B0F1A] to-[#3B060D] p-6 text-white shadow-lg shadow-crimson-950/20 sm:p-8">
              <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-3xl" />

              <div className="relative z-10 flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
                <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                  <UserAvatar
                    name={owner.full_name}
                    avatarUrl={owner.avatar_url}
                    role="admin"
                    size="xl"
                    className="bg-white/15 text-white ring-2 ring-white/30"
                  />

                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-rose-100 ring-1 ring-white/25">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                      Verified Property Owner
                    </span>
                    <h2 className="mt-2 font-display text-2xl font-extrabold">
                      {owner.full_name}
                    </h2>
                    {owner.occupation_or_school && (
                      <p className="mt-0.5 flex items-center gap-1.5 text-sm font-medium text-rose-100/90">
                        <Briefcase className="h-4 w-4 text-rose-200" />
                        {owner.occupation_or_school}
                      </p>
                    )}
                    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-rose-200/80">
                      <Calendar className="h-3.5 w-3.5" />
                      Managing MoraStay since {formatDate(owner.created_at)}
                    </p>
                  </div>
                </div>

                {!isAdmin && (
                  <Link
                    to="/messages"
                    data-hero-cta="light"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[#7F1D1D] shadow-sm transition hover:bg-rose-50"
                  >
                    <MessageSquare className="h-4 w-4" />
                    Message Owner
                  </Link>
                )}
              </div>

              {owner.bio && (
                <p className="relative z-10 mt-5 max-w-2xl rounded-xl bg-black/20 p-4 text-sm leading-relaxed text-rose-100/95 ring-1 ring-white/10">
                  {owner.bio}
                </p>
              )}
            </section>

            {/* Contact Details & Property Trust Summary */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
              {/* Contact Information */}
              <section className="space-y-4 rounded-2xl border border-[#EFE0E0] bg-white p-6 shadow-xs md:col-span-7">
                <h3 className="border-b border-[#F4E6E6] pb-2.5 font-display text-base font-bold text-[#1F1212]">
                  Contact & Office Information
                </h3>

                <div className="space-y-3.5 text-sm">
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-crimson-50 text-crimson-700">
                      <Phone className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[11px] font-bold tracking-wide text-[#7C5A5A] uppercase">
                        Phone Number
                      </p>
                      {owner.phone ? (
                        <a
                          href={`tel:${owner.phone}`}
                          className="font-semibold text-[#1F1212] hover:text-crimson-700 hover:underline"
                        >
                          {owner.phone}
                        </a>
                      ) : (
                        <p className="text-[#856262]">Not provided</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-crimson-50 text-crimson-700">
                      <Mail className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[11px] font-bold tracking-wide text-[#7C5A5A] uppercase">
                        Email Address
                      </p>
                      <a
                        href={`mailto:${owner.email}`}
                        className="break-all font-semibold text-[#1F1212] hover:text-crimson-700 hover:underline"
                      >
                        {owner.email}
                      </a>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-crimson-50 text-crimson-700">
                      <MapPin className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[11px] font-bold tracking-wide text-[#7C5A5A] uppercase">
                        Property / Office Address
                      </p>
                      <p className="font-semibold text-[#1F1212]">
                        {owner.home_address || 'MoraStay Front Desk'}
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Landlord Track Record & Quick Links */}
              <section className="flex flex-col justify-between space-y-4 rounded-2xl border border-[#EFE0E0] bg-white p-6 shadow-xs md:col-span-5">
                <div className="space-y-4">
                  <h3 className="border-b border-[#F4E6E6] pb-2.5 font-display text-base font-bold text-[#1F1212]">
                    Residence Track Record
                  </h3>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-crimson-50/70 p-3.5 text-center">
                      <p className="font-display text-2xl font-extrabold text-crimson-700">
                        {trustScore?.composite_trust_score ?? 90}
                        <span className="text-xs font-semibold text-[#7C5A5A]">/100</span>
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold text-[#5C3D3D]">
                        Trust Score
                      </p>
                    </div>

                    <div className="rounded-xl bg-amber-50/70 p-3.5 text-center">
                      <p className="inline-flex items-center justify-center gap-1 font-display text-2xl font-extrabold text-[#1F1212]">
                        {(trustScore?.avg_responsiveness_rating ?? 0).toFixed(1)}
                        <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold text-[#5C3D3D]">
                        Responsiveness
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-[#6B4B4B]">
                    Managing <strong>{rooms.length} total rooms</strong> ({availableRoomsCount}{' '}
                    currently available) with{' '}
                    <strong>{trustScore?.total_reviews ?? 0} verified resident review(s)</strong>.
                  </p>
                </div>

                <div className="flex flex-col gap-2 pt-2">
                  <Link
                    to="/safety-trust"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-crimson-200 bg-crimson-50 px-4 py-2 text-xs font-bold text-crimson-800 transition hover:bg-crimson-100"
                  >
                    <Award className="h-4 w-4" />
                    View Safety Audit & Reviews
                  </Link>
                  <Link
                    to="/rooms"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5CFCF] bg-white px-4 py-2 text-xs font-bold text-[#4A2C2C] transition hover:bg-crimson-50"
                  >
                    <DoorOpen className="h-4 w-4" />
                    Browse Managed Rooms
                  </Link>
                </div>
              </section>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
