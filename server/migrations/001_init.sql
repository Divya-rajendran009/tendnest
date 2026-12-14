-- TendNest initial schema.
-- All money columns are integers in the currency's minor unit (paise for INR).
-- All locations are WGS84 geography points (longitude, latitude).

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- People -------------------------------------------------------------------

CREATE TABLE users (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone       text NOT NULL UNIQUE CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  name        text CHECK (name IS NULL OR char_length(name) BETWEEN 1 AND 80),
  is_admin    boolean NOT NULL DEFAULT false,
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE otp_challenges (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone        text NOT NULL,
  code_hash    text NOT NULL,
  attempts     integer NOT NULL DEFAULT 0,
  expires_at   timestamptz NOT NULL,
  consumed_at  timestamptz,
  ip           text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_challenges_phone_created_idx ON otp_challenges (phone, created_at DESC);

CREATE TABLE sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- Where we operate ---------------------------------------------------------

CREATE TABLE zones (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,60}$'),
  name            text NOT NULL,
  center          geography(Point, 4326) NOT NULL,
  radius_m        integer NOT NULL CHECK (radius_m BETWEEN 500 AND 200000),
  currency        char(3) NOT NULL DEFAULT 'INR',
  timezone        text NOT NULL DEFAULT 'Asia/Kolkata',
  min_help_offer  integer NOT NULL DEFAULT 4900 CHECK (min_help_offer > 0),
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX zones_center_gix ON zones USING gist (center);

-- What we offer ------------------------------------------------------------

CREATE TABLE services (
  id            text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{2,60}$'),
  name          text NOT NULL,
  description   text NOT NULL,
  category      text NOT NULL,
  skill         text NOT NULL CHECK (skill IN ('cleaning', 'cooking', 'laundry', 'plumbing', 'electrical', 'carpentry', 'errands', 'roadside', 'odd_jobs')),
  duration_min  integer NOT NULL CHECK (duration_min BETWEEN 15 AND 480),
  price         integer NOT NULL CHECK (price > 0),
  currency      char(3) NOT NULL DEFAULT 'INR',
  active        boolean NOT NULL DEFAULT true,
  sort_order    integer NOT NULL DEFAULT 0
);

-- Helpers (service professionals and nearby helpers) -----------------------

CREATE TABLE helper_profiles (
  user_id              uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status               text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'suspended')),
  skills               text[] NOT NULL CHECK (
                         cardinality(skills) BETWEEN 1 AND 9
                         AND skills <@ ARRAY['cleaning', 'cooking', 'laundry', 'plumbing', 'electrical', 'carpentry', 'errands', 'roadside', 'odd_jobs']
                       ),
  bio                  text CHECK (bio IS NULL OR char_length(bio) <= 500),
  is_online            boolean NOT NULL DEFAULT false,
  location             geography(Point, 4326),
  location_updated_at  timestamptz,
  verified_at          timestamptz,
  verified_by          uuid REFERENCES users(id),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_online OR location IS NOT NULL)
);
CREATE INDEX helper_profiles_online_location_gix ON helper_profiles USING gist (location)
  WHERE is_online AND status = 'verified';

-- Jobs: both catalogue bookings and open "help nearby" requests ------------

CREATE TABLE jobs (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code                 text NOT NULL UNIQUE,
  kind                 text NOT NULL CHECK (kind IN ('booking', 'help')),
  customer_id          uuid NOT NULL REFERENCES users(id),
  helper_id            uuid REFERENCES users(id),
  zone_id              uuid NOT NULL REFERENCES zones(id),
  status               text NOT NULL CHECK (status IN (
                         'pending_payment', 'searching', 'assigned', 'arrived',
                         'in_progress', 'completed', 'cancelled', 'expired')),
  title                text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  description          text CHECK (description IS NULL OR char_length(description) <= 1000),
  category             text NOT NULL,
  required_skills      text[] NOT NULL CHECK (cardinality(required_skills) >= 1),
  address              text NOT NULL CHECK (char_length(address) BETWEEN 5 AND 300),
  location             geography(Point, 4326) NOT NULL,
  scheduled_for        timestamptz,
  duration_min         integer NOT NULL CHECK (duration_min BETWEEN 15 AND 720),
  window_start         timestamptz,
  window_end           timestamptz,
  dispatch_radius_m    integer NOT NULL CHECK (dispatch_radius_m > 0),
  currency             char(3) NOT NULL,
  subtotal             integer NOT NULL CHECK (subtotal >= 0),
  item_budget          integer NOT NULL DEFAULT 0 CHECK (item_budget >= 0),
  platform_fee         integer NOT NULL CHECK (platform_fee >= 0),
  total                integer NOT NULL,
  helper_payout        integer NOT NULL CHECK (helper_payout >= 0),
  amount_paid          integer NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  payment_status       text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'refund_pending', 'refunded')),
  payment_ref          text,
  item_cost            integer CHECK (item_cost IS NULL OR item_cost >= 0),
  payout_amount        integer CHECK (payout_amount IS NULL OR payout_amount >= 0),
  payout_status        text NOT NULL DEFAULT 'none' CHECK (payout_status IN ('none', 'pending', 'paid')),
  start_code           char(4) NOT NULL CHECK (start_code ~ '^[0-9]{4}$'),
  start_code_attempts  integer NOT NULL DEFAULT 0,
  expires_at           timestamptz,
  cancelled_by         uuid REFERENCES users(id),
  cancel_reason        text CHECK (cancel_reason IS NULL OR char_length(cancel_reason) <= 300),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  paid_at              timestamptz,
  assigned_at          timestamptz,
  arrived_at           timestamptz,
  started_at           timestamptz,
  completed_at         timestamptz,
  cancelled_at         timestamptz,

  CONSTRAINT jobs_total_ck CHECK (total = subtotal + item_budget + platform_fee),
  CONSTRAINT jobs_paid_not_over_ck CHECK (amount_paid <= total),
  CONSTRAINT jobs_item_cost_ck CHECK (item_cost IS NULL OR item_cost <= item_budget),
  CONSTRAINT jobs_window_ck CHECK (window_start IS NULL OR window_end > window_start),
  CONSTRAINT jobs_helper_matches_status_ck CHECK (
    CASE
      WHEN status IN ('assigned', 'arrived', 'in_progress', 'completed') THEN helper_id IS NOT NULL AND window_start IS NOT NULL
      WHEN status IN ('pending_payment', 'searching') THEN helper_id IS NULL
      ELSE true
    END
  ),
  CONSTRAINT jobs_not_own_helper_ck CHECK (helper_id IS NULL OR helper_id <> customer_id),
  -- A helper can never hold two active jobs whose time windows overlap,
  -- even if two accept requests race each other.
  CONSTRAINT jobs_helper_no_overlap EXCLUDE USING gist (
    helper_id WITH =,
    tstzrange(window_start, window_end) WITH &&
  ) WHERE (status IN ('assigned', 'arrived', 'in_progress'))
);
CREATE INDEX jobs_searching_location_gix ON jobs USING gist (location) WHERE status = 'searching';
CREATE INDEX jobs_customer_idx ON jobs (customer_id, created_at DESC);
CREATE INDEX jobs_helper_idx ON jobs (helper_id, created_at DESC) WHERE helper_id IS NOT NULL;
CREATE INDEX jobs_expiry_idx ON jobs (expires_at) WHERE status IN ('pending_payment', 'searching');

CREATE TABLE job_items (
  job_id        uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  service_id    text NOT NULL REFERENCES services(id),
  name          text NOT NULL,
  unit_price    integer NOT NULL CHECK (unit_price > 0),
  quantity      integer NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  duration_min  integer NOT NULL CHECK (duration_min > 0),
  PRIMARY KEY (job_id, service_id)
);

-- Every state change, for support and disputes.
CREATE TABLE job_events (
  id           bigserial PRIMARY KEY,
  job_id       uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  actor_id     uuid REFERENCES users(id),
  type         text NOT NULL,
  from_status  text,
  to_status    text,
  data         jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX job_events_job_idx ON job_events (job_id, id);

CREATE TABLE reviews (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id       uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  reviewer_id  uuid NOT NULL REFERENCES users(id),
  reviewee_id  uuid NOT NULL REFERENCES users(id),
  rating       smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment      text CHECK (comment IS NULL OR char_length(comment) <= 500),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_id, reviewer_id),
  CHECK (reviewer_id <> reviewee_id)
);
CREATE INDEX reviews_reviewee_idx ON reviews (reviewee_id);

CREATE TABLE notifications (
  id          bigserial PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        text NOT NULL,
  title       text NOT NULL,
  body        text NOT NULL,
  data        jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, id DESC);
