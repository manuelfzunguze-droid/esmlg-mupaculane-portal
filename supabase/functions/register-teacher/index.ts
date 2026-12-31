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

function secretKey() {
  const legacyKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacyKey) return legacyKey;

  const secretKeys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (secretKeys) {
    const parsed = JSON.parse(secretKeys) as Record<string, string>;
    const key = parsed.default || Object.values(parsed)[0];
    if (key) return key;
  }

  throw new Error('A chave privada do Supabase não está configurada.');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response(405, { error: 'Método não permitido.' });

  const authorization = request.headers.get('Authorization') || '';
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return response(401, { error: 'Inicia sessão como administrador para continuar.' });

  let input: Record<string, unknown>;
  try {
    input = await request.json();
  } catch {
    return response(400, { error: 'Os dados enviados não são válidos.' });
  }

  const fullName = typeof input.full_name === 'string' ? input.full_name.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const specialization = typeof input.specialization === 'string'
    ? input.specialization.trim()
    : '';

  if (fullName.length < 2 || fullName.length > 160) {
    return response(400, { error: 'Indica o nome completo do professor.' });
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return response(400, { error: 'Indica um endereço de email válido.' });
  }
  if (specialization.length < 2 || specialization.length > 120) {
    return response(400, { error: 'Indica a área ou disciplina do professor.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  if (!supabaseUrl) return response(500, { error: 'A ligação ao Supabase não está configurada.' });

  let admin: ReturnType<typeof createClient>;
  try {
    admin = createClient(supabaseUrl, secretKey(), {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  } catch (error) {
    return response(500, { error: error instanceof Error ? error.message : 'Configuração inválida.' });
  }

  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) {
    return response(401, { error: 'A sessão expirou. Inicia sessão novamente.' });
  }

  const { data: caller, error: callerError } = await admin
    .from('profiles')
    .select('role')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (callerError || caller?.role !== 'admin') {
    return response(403, { error: 'Só um administrador pode registar professores.' });
  }

  const { data: existingProfile, error: profileLookupError } = await admin
    .from('profiles')
    .select('id, role')
    .eq('email', email)
    .maybeSingle();

  if (profileLookupError) {
    return response(500, { error: 'Não foi possível verificar a conta deste email.' });
  }

  let profileId: string;
  let invitationSent = false;

  if (existingProfile) {
    if (!['pending', 'teacher'].includes(existingProfile.role)) {
      return response(409, { error: 'Este email já está associado a uma conta com outro perfil.' });
    }

    const { data: existingTeacher, error: teacherLookupError } = await admin
      .from('teachers')
      .select('teacher_code')
      .eq('profile_id', existingProfile.id)
      .maybeSingle();

    if (teacherLookupError) {
      return response(500, { error: 'Não foi possível verificar o registo do professor.' });
    }
    if (existingTeacher) {
      return response(409, { error: `Este professor já está registado (${existingTeacher.teacher_code}).` });
    }

    profileId = existingProfile.id;
  } else {
    const { data: invitation, error: invitationError } = await admin.auth.admin.inviteUserByEmail(
      email,
      { data: { full_name: fullName } },
    );

    if (invitationError || !invitation.user) {
      const message = invitationError?.message?.toLowerCase().includes('already')
        ? 'Já existe uma conta com este email. Actualiza a lista de perfis ou verifica o registo no Supabase.'
        : invitationError?.message || 'Não foi possível enviar o convite por email.';
      return response(400, { error: message });
    }

    profileId = invitation.user.id;
    invitationSent = true;
  }

  const { error: profileUpdateError } = await admin
    .from('profiles')
    .upsert({ id: profileId, email, full_name: fullName, role: 'teacher' }, { onConflict: 'id' });

  if (profileUpdateError) {
    return response(500, {
      error: invitationSent
        ? 'O convite foi enviado, mas o perfil não ficou pronto. Tenta novamente ou verifica o Supabase.'
        : 'Não foi possível actualizar o perfil do professor.',
    });
  }

  const { data: teacher, error: teacherInsertError } = await admin
    .from('teachers')
    .insert({ profile_id: profileId, specialization })
    .select('teacher_code')
    .single();

  if (teacherInsertError || !teacher) {
    return response(500, {
      error: invitationSent
        ? 'O convite foi enviado, mas o registo profissional não foi concluído. Tenta novamente.'
        : 'Não foi possível concluir o registo profissional.',
    });
  }

  return response(200, {
    email,
    invitation_sent: invitationSent,
    teacher_code: teacher.teacher_code,
  });
});
