-- Tekit Sushi — to'liq ma'lumotlar bazasi sxemasi.
-- Ishga tushirish:  psql "$DATABASE_URL" -f db/schema.sql
-- Eslatma: ilova ishga tushganda kerakli jadvallarni o'zi ham yaratadi
-- (CREATE TABLE IF NOT EXISTS). Bu fayl — nusxa/ko'chirish va yangi server
-- uchun bitta to'liq sxema.

-- ============ foydalanuvchilar (bot + mini app) ============
CREATE TABLE IF NOT EXISTS bot_users (
  tg_id      BIGINT PRIMARY KEY,
  name       TEXT,
  username   TEXT,
  lang       TEXT,
  phone      TEXT,
  addr       TEXT,
  lat        DOUBLE PRECISION,
  lon        DOUBLE PRECISION,
  role       TEXT,                       -- 'admin' — admin panelga kirish huquqi
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============ buyurtmalar ============
CREATE TABLE IF NOT EXISTS orders (
  id                  BIGSERIAL PRIMARY KEY,
  tg_user_id          BIGINT,
  name                TEXT,
  phone               TEXT,
  address             TEXT,
  branch              TEXT,                -- olib ketish uchun filial id
  delivery_type       TEXT,                -- 'delivery' | 'pickup'
  payment             TEXT,                -- 'cash' | 'online'
  items               JSONB,               -- [{id, title, q, price}]
  total               INT,                 -- menyudan hisoblangan summa (server)
  note                TEXT,
  delivery_time       TEXT,                -- 'YYYY-MM-DD HH:MM' yoki null (imkon qadar tez)
  promo_code          TEXT,
  discount            INT DEFAULT 0,
  status              TEXT DEFAULT 'new',  -- new|confirmed|delivering|done|cancelled
  status_note         TEXT,
  status_at           TIMESTAMPTZ,
  payment_status      TEXT DEFAULT 'pending', -- pending|paid|failed
  paid_at             TIMESTAMPTZ,
  change_amount       INT,                 -- naqd pul qaytimi
  delivery_provider   TEXT,
  delivery_external_id TEXT,
  delivery_status     TEXT,
  delivery_data       JSONB,               -- Millennium webhook: haydovchi, mashina, kordinata, summa
  payment_external_id TEXT,
  payment_url         TEXT,
  delivery_fee        INT DEFAULT 0,
  grand_total         INT,                 -- total - discount + delivery_fee
  client_ref          TEXT,                -- dublikatdan saqlash (idempotentlik)
  lat                 DOUBLE PRECISION,
  lon                 DOUBLE PRECISION,
  created_at          TIMESTAMPTZ DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS orders_client_ref_uidx ON orders (client_ref);

-- ============ menyu ============
CREATE TABLE IF NOT EXISTS menu_categories (
  slug         TEXT PRIMARY KEY,
  sort         INT DEFAULT 0,
  title_uz     TEXT, title_ru TEXT, title_en TEXT,
  emoji        TEXT,
  active       BOOLEAN DEFAULT true,
  sale_active  BOOLEAN DEFAULT false,
  sale_percent INT DEFAULT 0
);

CREATE TABLE IF NOT EXISTS menu_items (
  id           TEXT PRIMARY KEY,
  slug         TEXT,
  cat          TEXT,
  price        INT DEFAULT 0,
  img          TEXT,                       -- /api/img?id=... yoki /sauces/*.jpg
  t_uz TEXT, t_ru TEXT, t_en TEXT,
  d_uz TEXT, d_ru TEXT, d_en TEXT,
  pcs          INT DEFAULT 0,
  weight       TEXT,
  hit          BOOLEAN DEFAULT false,
  active       BOOLEAN DEFAULT true,
  sort         INT DEFAULT 0,
  sale_active  BOOLEAN DEFAULT false,
  sale_percent INT DEFAULT 0,
  sale_price   INT,
  kcal INT, protein INT, fat INT, carbs INT,
  spicy BOOLEAN,                             -- NULL = eski qator (nom bo'yicha aniqlanadi)
);

-- ============ rasmlar (upload.js yuklaydi, img.js ko'rsatadi) ============
CREATE TABLE IF NOT EXISTS menu_imgs (
  id         TEXT PRIMARY KEY,             -- 'up_<uuid>'
  mime       TEXT NOT NULL,
  data       BYTEA NOT NULL,               -- rasm BAZADA saqlanadi (katta fayllar DB hajmini oshiradi)
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============ promo kodlar ============
CREATE TABLE IF NOT EXISTS promos (
  code    TEXT PRIMARY KEY,
  percent INT NOT NULL,
  active  BOOLEAN NOT NULL DEFAULT true
);
INSERT INTO promos (code, percent) VALUES ('TEKIT10', 10) ON CONFLICT (code) DO NOTHING;

-- ============ sozlamalar (admin panel kiritadi) ============
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,                  -- pickup_prep_minutes, pickup_slot_minutes,
                                            -- pickup_days_ahead, delivery_eta_minutes
  value TEXT NOT NULL
);

-- ============ IP-limitlar (_verify.js) ============
CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  count        INT NOT NULL DEFAULT 0
);

-- ============ mijozlar (telefon OTP orqali, mini app + veb) ============
CREATE TABLE IF NOT EXISTS customers (
  id           BIGSERIAL PRIMARY KEY,
  phone        TEXT UNIQUE NOT NULL,
  name         TEXT,
  tg_id        BIGINT,
  verified_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ DEFAULT now(),
  last_seen_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customers_tg_id_idx ON customers (tg_id);

CREATE TABLE IF NOT EXISTS otp_codes (
  phone        TEXT PRIMARY KEY,
  code_hash    TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  attempts     INT DEFAULT 0,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_id BIGINT;
ALTER TABLE bot_users ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ;
-- Ilovada "Chiqish" bosilgan vaqt; SMS kod bilan qayta kirilganda NULL
ALTER TABLE bot_users ADD COLUMN IF NOT EXISTS logged_out_at TIMESTAMPTZ;

-- ============ coinlar va fikr-mulohaza (005 migration bilan bir xil) ============
-- Coin = buyurtma summasining 1,5% (1 coin = 1 so'm), faqat 'done' buyurtmaga.
-- Balans 20 000 dan oshsa buyurtmada ishlatiladi, bekor qilinganda qaytadi.
ALTER TABLE bot_users ADD COLUMN IF NOT EXISTS coins_balance int NOT NULL DEFAULT 0;
ALTER TABLE orders  ADD COLUMN IF NOT EXISTS coins_used int NOT NULL DEFAULT 0;
ALTER TABLE orders  ADD COLUMN IF NOT EXISTS coins_earned int NOT NULL DEFAULT 0;
ALTER TABLE orders  ADD COLUMN IF NOT EXISTS coins_earned_at timestamptz;

CREATE TABLE IF NOT EXISTS coin_txs (
  id            BIGSERIAL PRIMARY KEY,
  tg_user_id    BIGINT NOT NULL,
  order_id      BIGINT,
  amount        int NOT NULL,
  kind          text NOT NULL,
  balance_after int NOT NULL,
  note          text,
  created_at    timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS coin_txs_user_idx  ON coin_txs (tg_user_id, id DESC);
CREATE INDEX IF NOT EXISTS coin_txs_order_idx ON coin_txs (order_id);

CREATE TABLE IF NOT EXISTS feedback (
  id         BIGSERIAL PRIMARY KEY,
  order_id   BIGINT UNIQUE NOT NULL,
  tg_user_id BIGINT NOT NULL,
  rating     int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment    text,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS feedback_tg_idx ON feedback (tg_user_id);

CREATE TABLE IF NOT EXISTS bot_states (
  tg_id      BIGINT PRIMARY KEY,
  state      text NOT NULL,
  data       jsonb,
  updated_at timestamptz DEFAULT now()
);
