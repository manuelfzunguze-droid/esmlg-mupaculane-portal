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

function studentEmail(code: string) {
  return `aluno.${code.toLowerCase()}@login.esmlg.invalid`;
}

function datePassword(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [, year, month, day] = match;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date) return null;
  if (parsed > new Date()) return null;
  return `${day}${month}${year}`;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response(405, { error: 'Método não permitido.' });

  const token = (request.headers.get('Authorization') || '').match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return response(401, { error: 'Inicia sessão como administrador para continuar.' });

  let input: Record<string, unknown>;
  try { input = await request.json(); }
  catch { return response(400, { error: 'Os dados enviados não são válidos.' }); }

  const code = typeof input.student_number === 'string' ? input.student_number.trim().toUpperCase() : '';
  const fullName = typeof input.full_name === 'string' ? input.full_name.trim() : '';
  const birthDate = typeof input.birth_date === 'string' ? input.birth_date : '';
  const address = typeof input.address === 'string' ? input.address.trim() : '';
  const studentId = typeof input.student_id === 'string' ? input.student_id : null;

  if (!/^[A-Z0-9][A-Z0-9-]{1,39}$/.test(code)) {
    return response(400, { error: 'O código deve ter 2 a 40 caracteres: letras, números ou hífen.' });
  }
  if (fullName.length < 2 || fullName.length > 160) return response(400, { error: 'Indica o nome completo do aluno.' });
  const initialPassword = datePassword(birthDate);
  if (!initialPassword) return response(400, { error: 'Indica uma data de nascimento válida.' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  if (!supabaseUrl) return response(500, { error: 'A ligação ao Supabase não está configurada.' });

  let admin: ReturnType<typeof createClient>;
  try {
    admin = createClient(supabaseUrl, secretKey(), { auth: { autoRefreshToken: false, persistSession: false } });
  } catch (error) {
    return response(500, { error: error instanceof Error ? error.message : 'Configuração inválida.' });
  }

  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return response(401, { error: 'A sessão expirou. Inicia sessão novamente.' });
  const { data: caller } = await admin.from('profiles').select('role').eq('id', authData.user.id).maybeSingle();
  if (caller?.role !== 'admin') return response(403, { error: 'Só um administrador pode criar acessos de aluno.' });

  const { data: duplicate } = await admin.from('students').select('id').eq('student_number', code).maybeSingle();
  if (duplicate && duplicate.id !== studentId) return response(409, { error: 'Este código já está atribuído a outro aluno.' });

  let existingStudent: { id: string; profile_id: string | null } | null = null;
  if (studentId) {
    const { data, error } = await admin.from('students').select('id,profile_id').eq('id', studentId).maybeSingle();
    if (error) return response(500, { error: 'Não foi possível consultar o registo do aluno.' });
    if (!data) return response(404, { error: 'O registo do aluno já não existe.' });
    if (data.profile_id) return response(409, { error: 'Este aluno já tem um acesso associado.' });
    existingStudent = data;
  }

  const email = studentEmail(code);
  const { data: newAuth, error: createError } = await admin.auth.admin.createUser({
    email,
    password: initialPassword,
    email_confirm: true,
    user_metadata: { full_name: fullName, student_code: code },
  });
  if (createError || !newAuth.user) {
    return response(409, { error: createError?.message.toLowerCase().includes('already')
      ? 'Este código já tem uma conta de acesso.'
      : createError?.message || 'Não foi possível criar a conta do aluno.' });
  }

  const profileId = newAuth.user.id;
  const { error: profileError } = await admin.from('profiles').upsert({
    id: profileId, email, full_name: fullName, role: 'student', must_change_password: true,
  }, { onConflict: 'id' });
  if (profileError) {
    await admin.auth.admin.deleteUser(profileId);
    return response(500, { error: 'A conta foi iniciada, mas o perfil não ficou pronto. Tenta novamente.' });
  }

  const studentValues = {
    profile_id: profileId,
    student_number: code,
    full_name: fullName,
    birth_date: birthDate,
    address: address || null,
  };
  const savedStudent = existingStudent
    ? await admin.from('students').update(studentValues).eq('id', existingStudent.id).select('id').single()
    : await admin.from('students').insert(studentValues).select('id').single();

  if (savedStudent.error || !savedStudent.data) {
    await admin.auth.admin.deleteUser(profileId);
    return response(500, { error: 'Não foi possível guardar o registo escolar. Confirma o código e tenta novamente.' });
  }

  return response(200, { student_number: code, full_name: fullName, initial_password_format: 'DDMMAAAA' });
});
