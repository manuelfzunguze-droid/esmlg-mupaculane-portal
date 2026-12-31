# Registo de professores

O formulário em `painel.html` chama a função `register-teacher`. A função confirma
o token da sessão, exige o perfil `admin`, envia o convite de acesso e guarda o
perfil e o registo profissional. A chave privada fica no ambiente do Supabase e
não é enviada ao navegador.

## Publicar a função

Com o Supabase CLI instalado e acesso ao projeto:

```sh
supabase login
supabase link --project-ref zmogodizkowedvxfauht
supabase functions deploy register-teacher
```

O Supabase fornece a chave privada à função. Não copies uma chave `service_role`
ou `sb_secret` para `painel.html`.

Depois, publica `painel.html` e `sw.js` no GitHub Pages para disponibilizar o novo
formulário aos administradores.

## Publicar informação da escola

Executa `public-information-migration.sql` uma vez no SQL Editor do projecto Supabase.
O script cria a tabela `school_announcements`, permite leitura pública apenas de
informações publicadas e restringe a gestão a administradores. A área `Avisos
públicos` do painel permite guardar rascunhos, publicar, retirar, editar e apagar
avisos, notícias e eventos.

## Remoção segura de registos

O painel permite apagar anos lectivos, turmas, disciplinas, alunos sem conta,
pedidos online, períodos e atribuições. A base impede a eliminação quando existem
matrículas, notas ou outras referências dependentes. Professores são desactivados
ou reactivados; o histórico académico e a conta ficam preservados.

## Acesso dos alunos

Executa `student-portal-migration.sql` no SQL Editor para activar a leitura
protegida da turma e das notas aprovadas. Depois publica as funções seguras:

```sh
supabase functions deploy register-student --project-ref zmogodizkowedvxfauht
supabase functions deploy change-student-password --project-ref zmogodizkowedvxfauht
```

O administrador regista o aluno com um código, nome e data de nascimento. A
senha inicial é a data no formato `DDMMAAAA`; no primeiro acesso, o aluno cria
uma senha pessoal. A conta usa um identificador interno e não envia email. A
área do aluno mostra a turma activa, as próprias notas e a pauta da turma com
notas aprovadas.
