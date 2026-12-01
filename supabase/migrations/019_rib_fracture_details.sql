-- Optional structured rib fracture admission details. Existing records remain unchanged.
alter table public.patients
  add column if not exists rib_reason text check (rib_reason in ('RTA','Assault','Fall','Other')),
  add column if not exists rib_reason_other text check (char_length(rib_reason_other) <= 500),
  add column if not exists rib_right integer[] check (cardinality(rib_right) <= 12 and array_position(rib_right, null) is null and rib_right <@ array[1,2,3,4,5,6,7,8,9,10,11,12]),
  add column if not exists rib_left integer[] check (cardinality(rib_left) <= 12 and array_position(rib_left, null) is null and rib_left <@ array[1,2,3,4,5,6,7,8,9,10,11,12]),
  add column if not exists rib_injuries text[] check (cardinality(rib_injuries) <= 4 and array_position(rib_injuries, null) is null and rib_injuries <@ array['Pneumothorax','Lung contusion','Haemothorax','Flail chest']),
  add column if not exists rib_injury_other text check (char_length(rib_injury_other) <= 500);
