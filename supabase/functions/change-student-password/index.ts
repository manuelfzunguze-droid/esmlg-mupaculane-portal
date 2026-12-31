import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function response(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response(405, { error: 'Método não permitido.' });

  const token = (request.headers.get('Authorization') || '').match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return response(401, { error: 'Inicia sessão para continuar.' });

  let password = '';
  try {
    const body = await request.json();
    password = typeof body.password === 'string' ? body.password : '';
  } catch {
    return response(400, { error: 'A nova senha não é válida.' });
  }
  if (password.length < 8 || password.length > 128) {
    return response(400, { error: 'A nova senha deve ter entre 8 e 128 caracteres.' });
  }

  const url = Deno.env.get('SUPABASE_URL');
  const legacyKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  let secret = legacyKey;
  if (!secret) {
    try {
      const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}') as Record<string, string>;
      secret = keys.default || Object.values(keys)[0];
    } catch { /* handled below */ }
  }
  if (!url || !secret) return response(500, { error: 'A ligação segura ao Supabase não está configurada.' });

  const admin = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return response(401, { error: 'A sessão expirou. Inicia sessão novamente.' });

  const { data: profile, error: profileError } = await admin.from('profiles')
    .select('role,must_change_password').eq('id', authData.user.id).maybeSingle();
  if (profileError || profile?.role !== 'student' || !profile.must_change_password) {
    return response(403, { error: 'Esta alteração só está disponível no primeiro acesso de aluno.' });
  }

  const { data: student, error: studentError } = await admin.from('students')
    .select('id').eq('profile_id', authData.user.id).maybeSingle();
  if (studentError || !student) return response(403, { error: 'A conta não está ligada a um registo de aluno.' });

  const { error: passwordError } = await admin.auth.admin.updateUserById(authData.user.id, { password });
  if (passwordError) return response(400, { error: passwordError.message || 'Não foi possível guardar a senha.' });

  const { error: updateError } = await admin.from('profiles')
    .update({ must_change_password: false }).eq('id', authData.user.id);
  if (updateError) return response(500, { error: 'A senha foi actualizada, mas a confirmação ficou pendente. Tenta novamente.' });

  return response(200, { success: true });
});
