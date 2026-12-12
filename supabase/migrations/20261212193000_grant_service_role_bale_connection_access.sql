-- Least-privilege permissions required by the bale-account Edge Function.
-- The function uses the service-role client to inspect a user's verified Bale
-- connection and to consume an OTP when delivery fails.
GRANT SELECT ON TABLE public.messenger_connections TO service_role;
GRANT UPDATE (consumed_at) ON TABLE public.verification_codes TO service_role;
