CREATE TABLE "public"."api_keys" (
  "id"                 uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "user_id"            uuid                     NOT NULL,
  "name"               text                     NOT NULL,
  "key_prefix"         text                     NOT NULL,
  "key_hash"           text                     NOT NULL,
  "tier"               text                     NOT NULL DEFAULT 'sandbox'::text,
  "rate_limit_per_min" integer                  NOT NULL DEFAULT 60,
  "created_at"         timestamp with time zone NOT NULL DEFAULT now(),
  "last_used_at"       timestamp with time zone,
  "revoked_at"         timestamp with time zone,
  CONSTRAINT "api_keys_key_hash_key" UNIQUE (key_hash),
  CONSTRAINT "api_keys_name_check" CHECK (((char_length(name) >= 1) AND (char_length(name) <= 80))),
  CONSTRAINT "api_keys_pkey" PRIMARY KEY (id),
  CONSTRAINT "api_keys_rate_limit_per_min_check" CHECK ((rate_limit_per_min > 0)),
  CONSTRAINT "api_keys_tier_check" CHECK ((tier = ANY (ARRAY['sandbox'::text, 'pro'::text, 'business'::text])))
);

ALTER TABLE "public"."api_keys"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."favorite_stops" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "user_id"    uuid                     NOT NULL,
  "region"     text                     NOT NULL,
  "stop_id"    text                     NOT NULL,
  "stop_name"  text                     NOT NULL,
  "stop_code"  text,
  "lat"        double precision         NOT NULL,
  "lon"        double precision         NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "favorite_stops_lat_check" CHECK (((lat >= ('-90'::integer)::double precision) AND (lat <= (90)::double precision))),
  CONSTRAINT "favorite_stops_lon_check" CHECK (((lon >= ('-180'::integer)::double precision) AND (lon <= (180)::double precision))),
  CONSTRAINT "favorite_stops_pkey" PRIMARY KEY (id),
  CONSTRAINT "favorite_stops_user_id_region_stop_id_key" UNIQUE (user_id, region, stop_id)
);

ALTER TABLE "public"."favorite_stops"
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."api_keys"
  ADD CONSTRAINT "api_keys_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."favorite_stops"
  ADD CONSTRAINT "favorite_stops_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX api_keys_user_id_idx ON public.api_keys USING btree (user_id);

CREATE INDEX favorite_stops_user_id_idx ON public.favorite_stops USING btree (user_id);

CREATE POLICY "Users can create their own API keys" ON "public"."api_keys"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Users can delete their own API keys" ON "public"."api_keys"
  FOR DELETE
  TO "authenticated"
  USING ((auth.uid() = user_id));

CREATE POLICY "Users can update their own API keys" ON "public"."api_keys"
  FOR UPDATE
  TO "authenticated"
  USING ((auth.uid() = user_id))
  WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Users can view their own API keys" ON "public"."api_keys"
  FOR SELECT
  TO "authenticated"
  USING ((auth.uid() = user_id));

CREATE POLICY "Users can delete their own favorite stops" ON "public"."favorite_stops"
  FOR DELETE
  TO "authenticated"
  USING ((auth.uid() = user_id));

CREATE POLICY "Users can insert their own favorite stops" ON "public"."favorite_stops"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((auth.uid() = user_id));

CREATE POLICY "Users can view their own favorite stops" ON "public"."favorite_stops"
  FOR SELECT
  TO "authenticated"
  USING ((auth.uid() = user_id));

CREATE POLICY "Authenticated users can delete their own files in liveries" ON "storage"."objects"
  FOR DELETE
  TO "authenticated"
  USING (((bucket_id = 'liveries'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "Authenticated users can upload into their own folder in liverie" ON "storage"."objects"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((bucket_id = 'liveries'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));

CREATE POLICY "Public read access for liveries bucket" ON "storage"."objects"
  FOR SELECT
  TO PUBLIC
  USING ((bucket_id = 'liveries'::text));

ALTER PUBLICATION "supabase_realtime" ADD TABLE "public"."favorite_stops";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."api_keys" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."api_keys" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."api_keys" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."api_keys" TO "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."favorite_stops" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."favorite_stops" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."favorite_stops" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."favorite_stops" TO "service_role";
