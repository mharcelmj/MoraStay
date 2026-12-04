-- ============================================================================
-- MoraStay — Boarding House Management System
-- Sample Anonymized Seed Data (Run AFTER schema.sql in Supabase SQL Editor)
-- ============================================================================
-- Note: Demo user accounts should be registered via Supabase Auth UI or the
-- app's /register page, then promote your admin account with:
--   UPDATE public.profiles SET role = 'admin' WHERE email = 'admin-demo@crimsonstay.app';
-- ============================================================================

INSERT INTO public.rooms (room_number, floor, room_type, capacity, monthly_rate, status, description, image_url)
VALUES
  ('101', 1, 'Single', 1, 5500.00, 'available', 'Quiet ground-floor private room with built-in wardrobe and study desk.', '/rooms/single.jpg'),
  ('102', 1, 'Double', 2, 7200.00, 'available', 'Bright corner double room with twin beds and shared private bathroom.', '/rooms/double.jpg'),
  ('103', 1, 'Studio', 2, 9500.00, 'available', 'Self-contained ground studio with kitchenette counter and private bath.', '/rooms/studio.jpg'),
  ('201', 2, 'Single', 1, 5800.00, 'available', 'Second-floor single room facing the courtyard with natural ventilation.', '/rooms/room-201.jpg'),
  ('202', 2, 'Double', 2, 7500.00, 'available', 'Spacious double-occupancy room with dual study stations and locker.', '/rooms/room-202.jpg'),
  ('203', 2, 'Quad',   4, 11000.00, 'maintenance', 'Four-bed dormitory suite undergoing scheduled plumbing and repainting.', '/rooms/quad.jpg'),
  ('301', 3, 'Studio', 2, 10200.00, 'available', 'Top-floor executive studio with balcony, inverter AC mount, and fiber line.', '/rooms/room-301.jpg'),
  ('302', 3, 'Single', 1, 6000.00, 'available', 'Peaceful upper-floor single unit ideal for graduating students.', '/rooms/room-302.jpg')
ON CONFLICT (room_number) DO NOTHING;

INSERT INTO public.utilities (name, description, default_monthly_fee, is_active)
VALUES
  ('High-Speed Fiber Wi-Fi', 'Dedicated 300 Mbps dual-band floor access point.', 450.00, TRUE),
  ('Water Supply', 'Unlimited domestic water and filtered drinking station access.', 250.00, TRUE),
  ('Air Conditioning', 'Window/split-type inverter AC usage surcharge.', 1200.00, TRUE),
  ('Electricity Base Share', 'Common area & baseline room electricity allocation.', 650.00, TRUE),
  ('Laundry & Drying Bay', 'Weekly washer access and covered rooftop drying rack.', 350.00, TRUE),
  ('Parking Slot (Motorcycle)', 'Gated CCTV-monitored covered motorcycle bay.', 400.00, TRUE)
ON CONFLICT (name) DO NOTHING;

-- Assign Utilities to Rooms (M:N room_utilities junction table)
INSERT INTO public.room_utilities (room_id, utility_id, monthly_fee)
SELECT r.id, u.id, u.default_monthly_fee
FROM public.rooms r
JOIN public.utilities u ON u.name IN ('High-Speed Fiber Wi-Fi', 'Water Supply', 'Electricity Base Share')
ON CONFLICT (room_id, utility_id) DO NOTHING;

-- Add Air Conditioning to Studio and 3rd floor rooms
INSERT INTO public.room_utilities (room_id, utility_id, monthly_fee)
SELECT r.id, u.id, u.default_monthly_fee
FROM public.rooms r
JOIN public.utilities u ON u.name = 'Air Conditioning'
WHERE r.room_type = 'Studio' OR r.floor = 3
ON CONFLICT (room_id, utility_id) DO NOTHING;

-- Seed Safety & Trust Compliance Checklist Items
INSERT INTO public.safety_checklist_items (category, title, description, weight, is_verified, verified_at)
VALUES
  ('fire_safety', 'Fire Extinguishers on Every Floor', 'ABC dry-chemical extinguishers inspected annually on Floors 1–3.', 15, TRUE, NOW()),
  ('fire_safety', 'Illuminated Emergency Exit Signage', 'Battery-backed exit signs and unobstructed fire stairs on all levels.', 15, TRUE, NOW()),
  ('security', '24/7 Hallway & Gate CCTV Coverage', 'HD night-vision cameras with 30-day rolling NVR backup at entryways.', 15, TRUE, NOW()),
  ('security', 'RFID / Biometric Main Gate Access', 'Resident-only electronic gate lock with visitor logbook after 10 PM.', 15, TRUE, NOW()),
  ('sanitation', 'Monthly Water Tank & Pest Sanitation', 'Scheduled cistern cleaning and quarterly licensed pest control.', 15, TRUE, NOW()),
  ('structural', 'Verified Barangay & Fire Safety Permit', 'Updated BFP Fire Safety Inspection Certificate & Sanitary Permit.', 15, TRUE, NOW()),
  ('fire_safety', 'Smoke Detectors in Common Hallways', 'Interconnected photoelectric smoke alarms tested semi-annually.', 10, FALSE, NULL)
ON CONFLICT (title) DO NOTHING;

-- Seed Digital House Rules & Policies
INSERT INTO public.house_rules (category, title, description, is_mandatory, effective_date, display_order)
VALUES
  ('curfew', 'Main Gate Curfew & RFID Access (11:00 PM)', 'Main gate locks at 11:00 PM nightly. Registered residents may still enter quietly using their personal RFID keycard; late arrivals must notify the landlord in advance.', TRUE, '2026-08-01', 1),
  ('visitors', 'Visitor Hours & Registration Policy', 'Visitors are welcome in the ground-floor lounge and rooms from 8:00 AM to 9:00 PM. All visitors must sign the lobby logbook and present a valid ID. Overnight guests require written landlord approval.', TRUE, '2026-08-01', 2),
  ('noise', 'Quiet Study Hours (10:00 PM – 6:00 AM)', 'Keep music, calls, and hallway conversations at low volume during quiet hours so fellow students and working residents can rest and study undisturbed.', TRUE, '2026-08-01', 3),
  ('cleanliness', 'Room & Common Area Cleanliness', 'Dispose of segregated trash daily at the ground-floor bin area. Keep shared pantries, laundry bays, and hallways clear of shoes, boxes, and food waste.', TRUE, '2026-08-01', 4),
  ('payments', 'Monthly Rent & Utility Due Date Policy', 'Monthly rent and utilities are due on or before the 5th of each month via Xendit Online Checkout (GCash, Maya, Card, GrabPay, QRPh) or Cash. Invoices unpaid 5 days past due incur follow-up notices.', TRUE, '2026-08-01', 5),
  ('safety', 'No Open-Flame Cooking or Unauthorized Appliances', 'Gas stoves, candles, and unapproved high-wattage heaters are prohibited inside sleeping quarters. Only induction cookers in designated studio kitchenettes are allowed.', TRUE, '2026-08-01', 6);

-- Seed Emergency Information Hub Resources
INSERT INTO public.emergency_resources (resource_type, title, contact_number, location, description, priority_order)
VALUES
  ('hotline', 'National Emergency Hotline', '911', 'Nationwide', 'Immediate dispatch for fire, medical, police, and rescue emergencies.', 1),
  ('hotline', 'Bureau of Fire Protection (Local Station)', '(02) 8426-0219', 'District Fire Station (1.2 km)', '24/7 fire suppression and rescue response team.', 2),
  ('hotline', 'Local Police Precinct', '(02) 8925-8417', 'Barangay Precinct 4', '24/7 security patrol and incident response.', 3),
  ('hotline', 'Nearest 24/7 Hospital & ER', '(02) 8723-0101', 'Metro Medical Center (800 m)', 'Emergency room, ambulance, and urgent outpatient care.', 4),
  ('exit', 'Primary Main Entrance Stairwell', NULL, 'Ground Floor — Front Lobby', 'Direct access to Mabini Street assembly zone with battery-backed exit sign.', 1),
  ('exit', 'Rear Fire Escape Stairway', NULL, 'Floors 1–3 — East Wing Rear', 'Dedicated steel fire exit leading directly to the open courtyard gate.', 2),
  ('exit', 'Designated Evacuation Assembly Area', NULL, 'Open Courtyard & Front Parking Lot', 'Gather here after evacuating for landlord headcount and safety clearance.', 3),
  ('equipment', 'ABC Dry-Chemical Fire Extinguishers (3 Units)', NULL, 'Hallway Center — Floors 1, 2 & 3', 'Rated for electrical, paper, and kitchen fires. Pull pin, Aim, Squeeze, Sweep (PASS).', 1),
  ('equipment', 'Emergency First-Aid & Trauma Kit', NULL, 'Ground Floor Front Desk Cabinet', 'Stocked with sterile gauze, antiseptic, burn gel, bandages, and emergency flashlight.', 2),
  ('equipment', 'Main Electrical Breaker & Water Shutoff', NULL, 'Ground Floor Utility Alcove (Left of Stairs)', 'Clearly labeled floor breakers and main domestic water shutoff valve.', 3),
  ('guidance', 'Fire Evacuation Protocol', NULL, 'All Floors', '1. Trigger the nearest alarm and shout "FIRE". 2. Feel doors before opening; stay low under smoke. 3. Use the nearest unobstructed stairwell (never store items on stairs). 4. Proceed to the Courtyard Assembly Area and call 911.', 1),
  ('guidance', 'Earthquake Response (Duck, Cover & Hold)', NULL, 'All Floors', '1. Drop under a sturdy study desk away from glass windows. 2. Cover your head and neck until shaking stops. 3. Evacuate calmly to the open courtyard once tremors subside and check in with the landlord.', 2),
  ('guidance', 'Typhoon & Power Outage Protocol', NULL, 'All Floors', '1. Secure all windows and unplug sensitive electronics. 2. Emergency hallway LEDs turn on automatically for up to 8 hours. 3. Store drinking water from the ground-floor filtration station.', 3);
