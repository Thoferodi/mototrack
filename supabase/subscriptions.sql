-- ============================================================================
-- MotoTrack SaaS - Control de Suscripciones, Vencimientos y Registro de Pagos
-- Ejecutar en Supabase SQL Editor (Proyecto: ulqyrfkxsfomvqztsndm)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tabla public.workshop_subscriptions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workshop_subscriptions (
  workshop_id uuid PRIMARY KEY REFERENCES public.workshops(id) ON DELETE CASCADE,
  plan_tier text NOT NULL DEFAULT 'inicial'
    CHECK (plan_tier IN ('inicial', 'pro', 'multisede')),
  billing_cycle text NOT NULL DEFAULT 'monthly'
    CHECK (billing_cycle IN ('monthly', 'annual')),
  subscription_status text NOT NULL DEFAULT 'trial'
    CHECK (subscription_status IN ('trial', 'active', 'past_due', 'suspended', 'cancelled')),
  monthly_price_cop integer NOT NULL DEFAULT 89000
    CHECK (monthly_price_cop >= 0),
  current_period_start timestamptz NOT NULL DEFAULT now(),
  current_period_end timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  grace_days integer NOT NULL DEFAULT 5
    CHECK (grace_days >= 0 AND grace_days <= 30),
  activation_fee_paid boolean NOT NULL DEFAULT false,
  order_reference text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. Tabla public.subscription_payments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id uuid NOT NULL REFERENCES public.workshops(id) ON DELETE CASCADE,
  amount_cop integer NOT NULL CHECK (amount_cop >= 0),
  payment_method text NOT NULL
    CHECK (payment_method IN ('nequi', 'transferencia', 'bre_b', 'link_pago', 'efectivo', 'otro')),
  billing_cycle text NOT NULL
    CHECK (billing_cycle IN ('monthly', 'annual', 'activation', 'custom')),
  days_added integer NOT NULL DEFAULT 30 CHECK (days_added >= 0),
  reference text,
  notes text,
  paid_at timestamptz NOT NULL DEFAULT now(),
  recorded_by_email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. Índices de rendimiento
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_workshop_subscriptions_period_end
  ON public.workshop_subscriptions (current_period_end);

CREATE INDEX IF NOT EXISTS idx_subscription_payments_workshop_paid
  ON public.subscription_payments (workshop_id, paid_at DESC);

-- ----------------------------------------------------------------------------
-- 4. Seguridad RLS estricta
-- Ningún usuario autenticado de un taller puede modificar suscripciones ni pagos.
-- Todas las mutaciones ocurren exclusivamente vía service_role desde /superadmin.
-- ----------------------------------------------------------------------------
ALTER TABLE public.workshop_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.workshop_subscriptions, public.subscription_payments FROM anon, authenticated;
GRANT SELECT ON public.workshop_subscriptions TO authenticated;
GRANT ALL ON public.workshop_subscriptions, public.subscription_payments TO service_role;

DROP POLICY IF EXISTS "workshop_subscriptions_select_member" ON public.workshop_subscriptions;
CREATE POLICY "workshop_subscriptions_select_member"
  ON public.workshop_subscriptions FOR SELECT
  TO authenticated
  USING (workshop_id = (SELECT public.get_my_workshop_id()));

-- ----------------------------------------------------------------------------
-- 5. Backfill idempotente para talleres existentes
-- ----------------------------------------------------------------------------
INSERT INTO public.workshop_subscriptions (
  workshop_id,
  plan_tier,
  billing_cycle,
  subscription_status,
  monthly_price_cop,
  current_period_start,
  current_period_end,
  grace_days,
  activation_fee_paid,
  notes
)
SELECT
  w.id,
  CASE
    WHEN w.slug = 'taller-demo' THEN 'pro'
    WHEN w.plan_type = 'enterprise' THEN 'multisede'
    WHEN w.plan_type = 'pro' THEN 'pro'
    ELSE 'inicial'
  END,
  'monthly',
  CASE
    WHEN w.slug = 'taller-demo' THEN 'active'
    ELSE 'trial'
  END,
  CASE
    WHEN w.slug = 'taller-demo' THEN 149000
    WHEN w.plan_type = 'enterprise' THEN 299000
    WHEN w.plan_type = 'pro' THEN 149000
    ELSE 89000
  END,
  now(),
  CASE
    WHEN w.slug = 'taller-demo' THEN now() + interval '10 years'
    ELSE now() + interval '14 days'
  END,
  5,
  CASE
    WHEN w.slug = 'taller-demo' THEN true
    ELSE false
  END,
  CASE
    WHEN w.slug = 'taller-demo' THEN 'Taller demo exento de suspensión automática'
    ELSE 'Backfill inicial de suscripción'
  END
FROM public.workshops w
ON CONFLICT (workshop_id) DO NOTHING;
