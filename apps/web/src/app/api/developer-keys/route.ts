import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const TIER_RATE_LIMITS: Record<string, number> = {
  sandbox: 60,
  pro: 600,
  business: 3000,
};

function hashApiKey(rawKey: string): string {
  const salt = process.env.API_MASTER_SALT ?? 'local-dev-salt-change-in-production';
  return crypto.createHmac('sha256', salt).update(rawKey).digest('hex');
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }

    const { data, error } = await supabase
      .from('api_keys')
      .select('id, name, key_prefix, tier, rate_limit_per_min, created_at, last_used_at, revoked_at')
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ keys: data ?? [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unexpected error' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as { name?: unknown };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > 80) {
      return NextResponse.json(
        { error: 'INVALID_NAME', message: 'Key name must be between 1 and 80 characters.' },
        { status: 400 },
      );
    }

    const tier = 'sandbox';
    const rateLimitPerMin = TIER_RATE_LIMITS[tier] ?? 60;
    const rawKey = `is_live_${crypto.randomBytes(24).toString('base64url')}`;
    const keyPrefix = rawKey.slice(0, 15);
    const keyHash = hashApiKey(rawKey);

    const { data, error } = await supabase
      .from('api_keys')
      .insert({
        user_id: user.id,
        name,
        key_prefix: keyPrefix,
        key_hash: keyHash,
        tier,
        rate_limit_per_min: rateLimitPerMin,
      })
      .select('id, name, key_prefix, tier, rate_limit_per_min, created_at, last_used_at, revoked_at')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Raw key is returned exactly once — never stored in Postgres or logged.
    return NextResponse.json({ key: data, secret: rawKey }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unexpected error' },
      { status: 500 },
    );
  }
}
